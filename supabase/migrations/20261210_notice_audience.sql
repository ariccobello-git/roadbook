-- 9076 RoadBook 6.0.0 · Destinatari avvisi: chi crea un avviso sceglie il pubblico.
-- audience: 'all' (tutti, default), 'dir' (direttivo), 'soci' (non direttivo), 'custom' (lista esplicita).
-- recipients: uuid[] con gli ID dei membri scelti (null = tutti, per retrocompatibilità).

alter table public.rc_notices add column if not exists audience text not null default 'all';
alter table public.rc_notices add column if not exists recipients uuid[] default null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'rc_notices_audience_check') then
    alter table public.rc_notices add constraint rc_notices_audience_check check (audience in ('all','dir','soci','custom'));
  end if;
end $$;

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
  if v_aud not in ('all','dir','soci','custom') then return rc_private.err('dati_non_validi'); end if;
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

create or replace function public.rc_notice_list(p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_staff boolean; v_dir boolean; v_tot int;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  v_staff := rc_private.can(m.title, 'runs_edit');
  v_dir := exists (select 1 from rc_private.profiles where key = m.title and in_direttivo);
  select count(*) into v_tot from rc_members where active;
  return jsonb_build_object('ok', true, 'members', case when v_staff then v_tot else null end, 'items', coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', n.id, 'created_at', n.created_at, 'title', n.title, 'body', n.body,
        'pinned', n.pinned, 'expires_at', n.expires_at, 'audience', n.audience,
        'recipients', case when v_staff then n.recipients else null end,
        'read_at', (select x.read_at from rc_notice_reads x where x.notice_id = n.id and x.member_id = m.id),
        'reads', case when v_staff then (
          select count(*) from rc_notice_reads x
          join rc_members mm on mm.id = x.member_id and mm.active
          where x.notice_id = n.id
            and case
              when n.audience = 'dir' then exists (select 1 from rc_private.profiles pp where pp.key = mm.title and pp.in_direttivo)
              when n.audience = 'soci' then not exists (select 1 from rc_private.profiles pp where pp.key = mm.title and pp.in_direttivo)
              when n.audience = 'custom' then mm.id = any(n.recipients)
              else true end
        ) else null end,
        'target', case when v_staff then (
          select count(*) from rc_members mm where mm.active
            and case
              when n.audience = 'dir' then exists (select 1 from rc_private.profiles pp where pp.key = mm.title and pp.in_direttivo)
              when n.audience = 'soci' then not exists (select 1 from rc_private.profiles pp where pp.key = mm.title and pp.in_direttivo)
              when n.audience = 'custom' then mm.id = any(n.recipients)
              else true end
        ) else null end)
      order by n.pinned desc, n.created_at desc)
    from (select * from rc_notices
      where (expires_at is null or expires_at > now())
        and case
          when audience = 'all' then true
          when audience = 'dir' then v_dir or v_staff
          when audience = 'soci' then (not v_dir) or v_staff
          when audience = 'custom' then m.id = any(recipients) or v_staff
          else true end
      order by pinned desc, created_at desc limit 30) n), '[]'::jsonb));
end $function$;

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
    where mm.active
      and case
        when v_aud = 'dir' then exists (select 1 from rc_private.profiles pp where pp.key = mm.title and pp.in_direttivo)
        when v_aud = 'soci' then not exists (select 1 from rc_private.profiles pp where pp.key = mm.title and pp.in_direttivo)
        when v_aud = 'custom' then mm.id = any(v_rcp)
        else true end
  ), '[]'::jsonb));
end $function$;

revoke all on function public.rc_notice_save(text, uuid, text, text, boolean, int, text, uuid[]) from public;
grant execute on function public.rc_notice_save(text, uuid, text, text, boolean, int, text, uuid[]) to anon, authenticated;
