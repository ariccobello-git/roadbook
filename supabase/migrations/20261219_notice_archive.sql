-- 9076 RoadBook 6.14.0 · Avvisi: colore per destinatario, archivio completo, letture solo per il Direttivo.
-- board = l'avviso va al Direttivo (audience 'dir', oppure una lista fatta solo di membri del Direttivo).
-- rc_notice_archive: tutti gli avvisi che il socio può vedere, anche scaduti, 30 per volta, con ricerca.
-- Correzione: dalla 6.0.0 rc_notice_list e rc_notice_reads leggevano rc_private.profiles, che non esiste (i profili sono in
-- public.rc_profiles): l'elenco avvisi andava in errore e in Home non compariva nessun avviso. Qui si usa rc_profiles.
-- Solo "create or replace": si può rieseguire senza danni. Nessuna tabella nuova, nessun dato toccato.

/* l'avviso va al Direttivo? */
create or replace function rc_private.notice_board(p_audience text, p_recipients uuid[])
 returns boolean language sql stable security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
  select coalesce(p_audience = 'dir' or (
    p_audience = 'custom' and coalesce(array_length(p_recipients, 1), 0) > 0
    and not exists (
      select 1 from unnest(p_recipients) r(id)
      where not exists (select 1 from rc_members mm join rc_profiles pp on pp.key = mm.title and pp.in_direttivo where mm.id = r.id)
    )), false);
$function$;

/* il membro (titolo, id) è tra i destinatari dell'avviso? */
create or replace function rc_private.notice_for(p_audience text, p_recipients uuid[], p_title text, p_id uuid)
 returns boolean language sql stable security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
  select coalesce(case
    when p_audience = 'dir' then exists (select 1 from rc_profiles pp where pp.key = p_title and pp.in_direttivo)
    when p_audience = 'soci' then not exists (select 1 from rc_profiles pp where pp.key = p_title and pp.in_direttivo)
    when p_audience = 'custom' then p_id = any(p_recipients)
    else true end, false);
$function$;

/* una riga avviso come la vede il membro m (chi gestisce vede anche letture e destinatari) */
create or replace function rc_private.notice_json(n rc_notices, p_me uuid, p_staff boolean)
 returns jsonb language sql stable security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
  select jsonb_build_object(
    'id', n.id, 'created_at', n.created_at, 'title', n.title, 'body', n.body,
    'pinned', n.pinned, 'expires_at', n.expires_at, 'audience', n.audience,
    'board', rc_private.notice_board(n.audience, n.recipients),
    'recipients', case when p_staff then n.recipients else null end,
    'read_at', (select x.read_at from rc_notice_reads x where x.notice_id = n.id and x.member_id = p_me),
    'reads', case when p_staff then (
      select count(*) from rc_notice_reads x join rc_members mm on mm.id = x.member_id and mm.active
      where x.notice_id = n.id and rc_private.notice_for(n.audience, n.recipients, mm.title, mm.id)) else null end,
    'target', case when p_staff then (
      select count(*) from rc_members mm
      where mm.active and rc_private.notice_for(n.audience, n.recipients, mm.title, mm.id)) else null end);
$function$;

/* il membro vede l'avviso? (chi gestisce li vede tutti, come prima) */
create or replace function rc_private.notice_visible(n rc_notices, p_me uuid, p_dir boolean, p_staff boolean)
 returns boolean language sql stable security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
  select coalesce(p_staff or case
    when n.audience = 'dir' then p_dir
    when n.audience = 'soci' then not p_dir
    when n.audience = 'custom' then p_me = any(n.recipients)
    else true end, false);
$function$;

revoke all on function rc_private.notice_board(text, uuid[]) from public, anon, authenticated;
revoke all on function rc_private.notice_for(text, uuid[], text, uuid) from public, anon, authenticated;
revoke all on function rc_private.notice_json(rc_notices, uuid, boolean) from public, anon, authenticated;
revoke all on function rc_private.notice_visible(rc_notices, uuid, boolean, boolean) from public, anon, authenticated;

/* avvisi in corso (Home): come prima, con board */
create or replace function public.rc_notice_list(p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_staff boolean; v_dir boolean; v_tot int;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  v_staff := rc_private.can(m.title, 'runs_edit');
  v_dir := exists (select 1 from rc_profiles where key = m.title and in_direttivo);
  select count(*) into v_tot from rc_members where active;
  return jsonb_build_object('ok', true, 'members', case when v_staff then v_tot else null end, 'items', coalesce((
    select jsonb_agg(rc_private.notice_json(n, m.id, v_staff) order by n.pinned desc, n.created_at desc)
    from (select * from rc_notices x
      where (x.expires_at is null or x.expires_at > now()) and rc_private.notice_visible(x, m.id, v_dir, v_staff)
      order by x.pinned desc, x.created_at desc limit 30) n), '[]'::jsonb));
end $function$;

/* archivio: anche gli scaduti, dal più recente, 30 per volta (p_before = data dell'ultimo già caricato), ricerca su titolo e testo */
create or replace function public.rc_notice_archive(p_code text, p_before timestamptz default null, p_q text default null)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_staff boolean; v_dir boolean; v_q text; v_items jsonb; v_n int;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  v_staff := rc_private.can(m.title, 'runs_edit');
  v_dir := exists (select 1 from rc_profiles where key = m.title and in_direttivo);
  v_q := nullif(trim(coalesce(p_q, '')), '');
  if v_q is not null and char_length(v_q) > 80 then return rc_private.err('dati_non_validi'); end if;
  v_q := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  select coalesce(jsonb_agg(rc_private.notice_json(n, m.id, v_staff) order by n.created_at desc, n.id), '[]'::jsonb), count(*)
    into v_items, v_n
    from (select * from rc_notices x
      where (p_before is null or x.created_at < p_before)
        and (v_q is null or x.title ilike v_q or coalesce(x.body, '') ilike v_q)
        and rc_private.notice_visible(x, m.id, v_dir, v_staff)
      order by x.created_at desc, x.id limit 31) n;
  /* ne ho chiesti 31: se ci sono tutti, ce ne sono altri */
  if v_n > 30 then v_items := v_items - 30; end if;
  return jsonb_build_object('ok', true, 'more', v_n > 30, 'items', v_items);
end $function$;

/* chi ha letto un avviso e quando, e chi no (solo i destinatari attivi): per chi gestisce gli avvisi */
create or replace function public.rc_notice_reads(p_code text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_aud text; v_rcp uuid[];
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'runs_edit') then return rc_private.err('forbidden'); end if;
  select audience, recipients into v_aud, v_rcp from rc_notices where id = p_id;
  if v_aud is null then return rc_private.err('non_trovato'); end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('member_id', mm.id, 'read_at', x.read_at)
      order by x.read_at is null, x.read_at desc, mm.last_name, mm.first_name)
    from rc_members mm left join rc_notice_reads x on x.member_id = mm.id and x.notice_id = p_id
    where mm.active and rc_private.notice_for(v_aud, v_rcp, mm.title, mm.id)
  ), '[]'::jsonb));
end $function$;

revoke all on function public.rc_notice_archive(text, timestamptz, text) from public;
grant execute on function public.rc_notice_archive(text, timestamptz, text) to anon, authenticated;
