-- 9076 RoadBook 6.15.0 · Avvisi: nuovo destinatario «Organizzazione» (audience 'org').
-- Organizzazione = tutti i membri attivi tranne i semplici soci (titolo 'socio'), come il filtro della scheda Membri.
-- Colore verde e nessuna conferma di lettura: quelle restano solo per il Direttivo (board).
-- Si può rieseguire senza danni. Nessun dato toccato.

alter table public.rc_notices drop constraint if exists rc_notices_audience_check;
alter table public.rc_notices add constraint rc_notices_audience_check check (audience in ('all','org','dir','soci','custom'));

/* il membro (titolo, id) è tra i destinatari dell'avviso? */
create or replace function rc_private.notice_for(p_audience text, p_recipients uuid[], p_title text, p_id uuid)
 returns boolean language sql stable security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
  select coalesce(case
    when p_audience = 'org' then coalesce(p_title, 'socio') <> 'socio'
    when p_audience = 'dir' then exists (select 1 from rc_profiles pp where pp.key = p_title and pp.in_direttivo)
    when p_audience = 'soci' then not exists (select 1 from rc_profiles pp where pp.key = p_title and pp.in_direttivo)
    when p_audience = 'custom' then p_id = any(p_recipients)
    else true end, false);
$function$;

/* il membro vede l'avviso? Chi gestisce li vede tutti; gli altri se sono tra i destinatari (stessa regola di notice_for) */
drop function if exists rc_private.notice_visible(rc_notices, uuid, boolean, boolean);
create or replace function rc_private.notice_visible(n rc_notices, p_me uuid, p_title text, p_staff boolean)
 returns boolean language sql stable security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
  select coalesce(p_staff or rc_private.notice_for(n.audience, n.recipients, p_title, p_me), false);
$function$;
revoke all on function rc_private.notice_for(text, uuid[], text, uuid) from public, anon, authenticated;
revoke all on function rc_private.notice_visible(rc_notices, uuid, text, boolean) from public, anon, authenticated;

create or replace function public.rc_notice_list(p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_staff boolean; v_tot int;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  v_staff := rc_private.can(m.title, 'runs_edit');
  select count(*) into v_tot from rc_members where active;
  return jsonb_build_object('ok', true, 'members', case when v_staff then v_tot else null end, 'items', coalesce((
    select jsonb_agg(rc_private.notice_json(n, m.id, v_staff) order by n.pinned desc, n.created_at desc)
    from (select * from rc_notices x
      where (x.expires_at is null or x.expires_at > now()) and rc_private.notice_visible(x, m.id, m.title, v_staff)
      order by x.pinned desc, x.created_at desc limit 30) n), '[]'::jsonb));
end $function$;

create or replace function public.rc_notice_archive(p_code text, p_before timestamptz default null, p_q text default null)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_staff boolean; v_q text; v_items jsonb; v_n int;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  v_staff := rc_private.can(m.title, 'runs_edit');
  v_q := nullif(trim(coalesce(p_q, '')), '');
  if v_q is not null and char_length(v_q) > 80 then return rc_private.err('dati_non_validi'); end if;
  v_q := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  select coalesce(jsonb_agg(rc_private.notice_json(n, m.id, v_staff) order by n.created_at desc, n.id), '[]'::jsonb), count(*)
    into v_items, v_n
    from (select * from rc_notices x
      where (p_before is null or x.created_at < p_before)
        and (v_q is null or x.title ilike v_q or coalesce(x.body, '') ilike v_q)
        and rc_private.notice_visible(x, m.id, m.title, v_staff)
      order by x.created_at desc, x.id limit 31) n;
  if v_n > 30 then v_items := v_items - 30; end if;
  return jsonb_build_object('ok', true, 'more', v_n > 30, 'items', v_items);
end $function$;

/* salvataggio: accetta anche 'org' */
create or replace function public.rc_notice_save(
  p_code text, p_id uuid default null, p_title text default null,
  p_body text default null, p_pinned boolean default false,
  p_days int default null, p_audience text default 'all',
  p_recipients uuid[] default null
)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_id uuid; v_exp timestamptz; v_aud text; v_rcp uuid[];
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'runs_edit') then return rc_private.err('forbidden'); end if;
  if coalesce(trim(p_title), '') = '' or char_length(trim(p_title)) > 120 or char_length(coalesce(p_body, '')) > 1000 then return rc_private.err('dati_non_validi'); end if;
  if p_days is not null and (p_days < 1 or p_days > 365) then return rc_private.err('dati_non_validi'); end if;
  v_exp := case when p_days is null then null else now() + make_interval(days => p_days) end;
  v_aud := coalesce(p_audience, 'all');
  if v_aud not in ('all','org','dir','soci','custom') then return rc_private.err('dati_non_validi'); end if;
  -- per custom servono destinatari; per gli altri null (calcolato al volo)
  v_rcp := case when v_aud = 'custom' then p_recipients else null end;
  if v_aud = 'custom' and (v_rcp is null or array_length(v_rcp, 1) is null) then return rc_private.err('dati_non_validi'); end if;
  if p_id is null then
    insert into rc_notices(title, body, pinned, expires_at, created_by, audience, recipients)
      values (trim(p_title), nullif(trim(coalesce(p_body, '')), ''), coalesce(p_pinned, false), v_exp, m.id, v_aud, v_rcp) returning id into v_id;
  else
    update rc_notices set title = trim(p_title), body = nullif(trim(coalesce(p_body, '')), ''),
      pinned = coalesce(p_pinned, false), expires_at = v_exp, audience = v_aud, recipients = v_rcp
      where id = p_id returning id into v_id;
    if v_id is null then return rc_private.err('non_trovato'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;
