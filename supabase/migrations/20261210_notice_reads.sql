-- 9076 RoadBook 6.0.0 · Avvisi letti: ogni socio vede quali avvisi non ha ancora letto,
-- chi gestisce gli avvisi (runs_edit) vede chi li ha aperti e quando.
-- Solo istruzioni "create or replace" / "if not exists": si può rieseguire senza danni.

create table if not exists public.rc_notice_reads (
  notice_id uuid not null references public.rc_notices(id) on delete cascade,
  member_id uuid not null references public.rc_members(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notice_id, member_id)
);
create index if not exists rc_notice_reads_member_idx on public.rc_notice_reads(member_id);
alter table public.rc_notice_reads enable row level security;
-- nessuna policy: si legge e si scrive solo con le funzioni qui sotto (security definer)
revoke all on public.rc_notice_reads from anon, authenticated;

/* elenco avvisi: per ognuno quando l'ho letto io; a chi li gestisce anche quante letture su quanti soci attivi */
create or replace function public.rc_notice_list(p_code text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_staff boolean; v_tot int;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  v_staff := rc_private.can(m.title, 'runs_edit');
  select count(*) into v_tot from rc_members where active;
  return jsonb_build_object('ok', true, 'members', case when v_staff then v_tot else null end, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', n.id, 'created_at', n.created_at, 'title', n.title, 'body', n.body, 'pinned', n.pinned, 'expires_at', n.expires_at,
      'read_at', (select x.read_at from rc_notice_reads x where x.notice_id = n.id and x.member_id = m.id),
      'reads', case when v_staff then (select count(*) from rc_notice_reads x join rc_members mm on mm.id = x.member_id and mm.active where x.notice_id = n.id) else null end)
      order by n.pinned desc, n.created_at desc)
    from (select * from rc_notices where expires_at is null or expires_at > now() order by pinned desc, created_at desc limit 30) n), '[]'::jsonb));
end $function$;

/* il socio apre un avviso: si registra la prima lettura (le successive non cambiano l'ora) */
create or replace function public.rc_notice_read(p_code text, p_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_at timestamptz;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not exists (select 1 from rc_notices where id = p_id) then return rc_private.err('non_trovato'); end if;
  insert into rc_notice_reads(notice_id, member_id) values (p_id, m.id) on conflict do nothing;
  select read_at into v_at from rc_notice_reads where notice_id = p_id and member_id = m.id;
  return jsonb_build_object('ok', true, 'read_at', v_at);
end $function$;

/* chi ha letto un avviso e quando, e chi non l'ha ancora aperto (solo soci attivi): per chi gestisce gli avvisi */
create or replace function public.rc_notice_reads(p_code text, p_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'runs_edit') then return rc_private.err('forbidden'); end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('member_id', mm.id, 'read_at', x.read_at) order by x.read_at is null, x.read_at desc, mm.last_name, mm.first_name)
    from rc_members mm left join rc_notice_reads x on x.member_id = mm.id and x.notice_id = p_id
    where mm.active), '[]'::jsonb));
end $function$;

revoke all on function public.rc_notice_read(text, uuid) from public;
revoke all on function public.rc_notice_reads(text, uuid) from public;
grant execute on function public.rc_notice_read(text, uuid) to anon, authenticated;
grant execute on function public.rc_notice_reads(text, uuid) to anon, authenticated;
