-- 9076 RoadBook 8.3.0 · Intercom: chiamata a destinatari scelti, preferiti, Direttore al posto del Presidente.
-- Si può rilanciare. Non tocca dati esistenti.
alter table rc_private.ic_calls add column if not exists ids uuid[];

-- preferiti: ognuno vede e modifica solo i propri
create table if not exists rc_private.ic_favs (
  member_id uuid primary key references public.rc_members(id) on delete cascade, favs jsonb not null default '[]'::jsonb);
alter table rc_private.ic_favs enable row level security;

create or replace function public.rc_ic_favs(p_code text, p_favs jsonb default null) returns jsonb
language plpgsql security definer set search_path to 'public', 'rc_private' as $f$
declare m rc_members; v_favs jsonb;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if coalesce(m.title, 'socio') = 'socio' then return rc_private.err('forbidden'); end if;
  if p_favs is not null then
    if jsonb_typeof(p_favs) <> 'array' or jsonb_array_length(p_favs) > 4 then return rc_private.err('dati_non_validi'); end if;
    if exists (select 1 from jsonb_array_elements(p_favs) f where case
        when jsonb_typeof(f->'name') is distinct from 'string' or jsonb_typeof(f->'ids') is distinct from 'array' then true
        else length(trim(f->>'name')) not between 1 and 18 or jsonb_array_length(f->'ids') not between 1 and 19
          or exists (select 1 from jsonb_array_elements_text(f->'ids') i where coalesce(i, '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') end)
    then return rc_private.err('dati_non_validi'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('name', trim(f->>'name'), 'ids', f->'ids') order by n), '[]'::jsonb) into v_favs from jsonb_array_elements(p_favs) with ordinality x(f, n);
    insert into rc_private.ic_favs (member_id, favs) values (m.id, v_favs) on conflict (member_id) do update set favs = excluded.favs;
  end if;
  return jsonb_build_object('ok', true, 'favs', coalesce((select favs from rc_private.ic_favs where member_id = m.id), '[]'::jsonb));
end $f$;
revoke all on function public.rc_ic_favs(text, jsonb) from public;
grant execute on function public.rc_ic_favs(text, jsonb) to anon, authenticated;

-- p_to = 'sel': notifica alle sole persone in p_ids. 'pres' resta per chi ha ancora aperta la 8.2.0
drop function if exists public.rc_ic_call(text, text, uuid);
create or replace function public.rc_ic_call(p_code text, p_to text, p_run uuid default null, p_ids uuid[] default null) returns jsonb
language plpgsql security definer set search_path to 'public', 'rc_private' as $f$
declare m rc_members; r rc_runs; v_id uuid; v_ids uuid[];
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if coalesce(m.title, 'socio') = 'socio' then return rc_private.err('forbidden'); end if;
  if p_to is null or p_to not in ('all', 'dir', 'pres', 'safety', 'hrc', 'sel') then return rc_private.err('dati_non_validi'); end if;
  if p_to = 'sel' then
    select array_agg(distinct i order by i) into v_ids from unnest(p_ids) i where i <> m.id;
    if p_run is not null or v_ids is null or cardinality(v_ids) > 19 then return rc_private.err('dati_non_validi'); end if;
  end if;
  if p_run is not null then
    select * into r from rc_runs where id = p_run;
    if r.id is null or r.status <> 'programmato' or not rc_private.ic_rides(m.id, r) then return rc_private.err('forbidden'); end if;
  end if;
  -- una notifica ogni 30 secondi per la stessa chiamata: i tocchi ripetuti non disturbano nessuno
  perform pg_advisory_xact_lock(hashtext('rc_ic_call'));
  delete from rc_private.ic_calls where at < now() - interval '1 day';
  if exists (select 1 from rc_private.ic_calls c where c.target = p_to and c.run_id is not distinct from p_run and c.ids is not distinct from v_ids
      and (p_to <> 'sel' or c.member_id = m.id) and c.at > now() - interval '30 seconds') then
    return jsonb_build_object('ok', true, 'sent', false);
  end if;
  insert into rc_private.ic_calls (run_id, target, member_id, ids) values (p_run, p_to, m.id, v_ids) returning id into v_id;
  perform net.http_post(
    url := 'https://qaffjgvnexaditlovwea.supabase.co/functions/v1/sos-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-key', rc_private.vsec('rc_push_key')),
    body := jsonb_build_object('kind', 'ic', 'run', v_id), timeout_milliseconds := 8000);
  return jsonb_build_object('ok', true, 'sent', true);
end $f$;
revoke all on function public.rc_ic_call(text, text, uuid, uuid[]) from public;
grant execute on function public.rc_ic_call(text, text, uuid, uuid[]) to anon, authenticated;

-- a chi arriva la notifica: Organizzazione, tranne chi chiama; nel Run solo chi partecipa; solo la carica o le persone chiamate
create or replace function rc_private.push_ic(p_ref text) returns jsonb
language sql stable security definer set search_path to 'public', 'rc_private' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth,
      'title', trim(coalesce(b.last_name, '') || ' ' || coalesce(b.first_name, '')) || ' chiama sull''Intercom',
      'body', case when r.id is null then 'Tocca per rispondere.' else '«' || r.title || '». Tocca per rispondere.' end,
      'tag', 'ic', 'ttl', 120, 'url', './#ic')), '[]'::jsonb)
    from rc_private.ic_calls c join rc_members b on b.id = c.member_id left join rc_runs r on r.id = c.run_id
    join rc_members t on t.active and t.id <> c.member_id and coalesce(t.title, 'socio') <> 'socio'
      and (c.target = 'all' or (c.target = 'sel' and t.id = any(c.ids))
        or t.title = case c.target when 'dir' then 'direttore' when 'pres' then 'presidente' when 'safety' then 'safety' when 'hrc' then 'head_road_captain' end)
      and (c.run_id is null or rc_private.ic_rides(t.id, r))
    join rc_push p on p.member_id = t.id
    where c.id::text = p_ref and c.at > now() - interval '2 minutes'
$f$;
revoke all on function rc_private.push_ic(text) from public;

select to_regprocedure('public.rc_ic_call(text,text,uuid,uuid[])') is not null and to_regprocedure('public.rc_ic_call(text,text,uuid)') is null as chiamata_ok,
       to_regprocedure('public.rc_ic_favs(text,jsonb)') is not null as preferiti_ok;
