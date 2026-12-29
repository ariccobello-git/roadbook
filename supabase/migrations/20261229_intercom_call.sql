-- 9076 RoadBook 8.2.0 · Intercom a chiamata: notifica all'Organizzazione anche ad app chiusa.
-- Si può rilanciare. Non tocca dati esistenti.
create table if not exists rc_private.ic_calls (
  id uuid primary key default gen_random_uuid(), run_id uuid, target text not null, member_id uuid not null, at timestamptz not null default now());
alter table rc_private.ic_calls enable row level security;

-- partecipa al Run: iscritto «Ci sono», incaricato della partenza o in formazione (come nella funzione «intercom»)
create or replace function rc_private.ic_rides(p_member uuid, r public.rc_runs) returns boolean
language sql stable security definer set search_path to 'public', 'rc_private' as $f$
  select coalesce(r.starter_id = p_member, false)
    or exists (select 1 from rc_signups g where g.run_id = r.id and g.member_id = p_member and g.status = 'si')
    or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(to_jsonb(r.formation)) = 'array' then to_jsonb(r.formation) else '[]'::jsonb end) f where f->>'member_id' = p_member::text)
$f$;

create or replace function public.rc_ic_call(p_code text, p_to text, p_run uuid default null) returns jsonb
language plpgsql security definer set search_path to 'public', 'rc_private' as $f$
declare m rc_members; r rc_runs; v_id uuid;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if coalesce(m.title, 'socio') = 'socio' then return rc_private.err('forbidden'); end if;
  if p_to is null or p_to not in ('all', 'pres', 'safety', 'hrc') then return rc_private.err('dati_non_validi'); end if;
  if p_run is not null then
    select * into r from rc_runs where id = p_run;
    if r.id is null or r.status <> 'programmato' or not rc_private.ic_rides(m.id, r) then return rc_private.err('forbidden'); end if;
  end if;
  -- una notifica ogni 30 secondi per la stessa chiamata: i tocchi ripetuti non disturbano nessuno
  perform pg_advisory_xact_lock(hashtext('rc_ic_call'));
  delete from rc_private.ic_calls where at < now() - interval '1 day';
  if exists (select 1 from rc_private.ic_calls c where c.target = p_to and c.run_id is not distinct from p_run and c.at > now() - interval '30 seconds') then
    return jsonb_build_object('ok', true, 'sent', false);
  end if;
  insert into rc_private.ic_calls (run_id, target, member_id) values (p_run, p_to, m.id) returning id into v_id;
  perform net.http_post(
    url := 'https://qaffjgvnexaditlovwea.supabase.co/functions/v1/sos-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-key', rc_private.vsec('rc_push_key')),
    body := jsonb_build_object('kind', 'ic', 'run', v_id), timeout_milliseconds := 8000);
  return jsonb_build_object('ok', true, 'sent', true);
end $f$;
revoke all on function public.rc_ic_call(text, text, uuid) from public;
grant execute on function public.rc_ic_call(text, text, uuid) to anon, authenticated;

-- a chi arriva la notifica: Organizzazione, tranne chi chiama; nel Run solo chi partecipa; solo la carica chiamata
create or replace function rc_private.push_ic(p_ref text) returns jsonb
language sql stable security definer set search_path to 'public', 'rc_private' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth,
      'title', trim(coalesce(b.last_name, '') || ' ' || coalesce(b.first_name, '')) || ' chiama sull''Intercom',
      'body', case when r.id is null then 'Tocca per rispondere.' else '«' || r.title || '». Tocca per rispondere.' end,
      'tag', 'ic', 'ttl', 120, 'url', './#ic')), '[]'::jsonb)
    from rc_private.ic_calls c join rc_members b on b.id = c.member_id left join rc_runs r on r.id = c.run_id
    join rc_members t on t.active and t.id <> c.member_id and coalesce(t.title, 'socio') <> 'socio'
      and (c.target = 'all' or t.title = case c.target when 'pres' then 'presidente' when 'safety' then 'safety' when 'hrc' then 'head_road_captain' end)
      and (c.run_id is null or rc_private.ic_rides(t.id, r))
    join rc_push p on p.member_id = t.id
    where c.id::text = p_ref and c.at > now() - interval '2 minutes'
$f$;

-- push_extra: una riga in più per il tipo «ic», il resto non cambia
do $do$
declare src text; v_new text;
begin
  select replace(pg_get_functiondef('rc_private.push_extra(text,text)'::regprocedure), chr(13), '') into src;
  if position('push_ic(p_ref)' in src) = 0 then
    v_new := replace(src, E'\nbegin\n', E'\nbegin\n  if p_kind = ''ic'' then return rc_private.push_ic(p_ref); end if;\n');
    if v_new = src then raise exception 'push_extra: punto non trovato'; end if;
    execute v_new;
  end if;
end $do$;
revoke all on function rc_private.push_ic(text), rc_private.ic_rides(uuid, public.rc_runs) from public;

select to_regprocedure('public.rc_ic_call(text,text,uuid)') is not null as chiamata_ok,
       pg_get_functiondef('rc_private.push_extra(text,text)'::regprocedure) like '%push_ic(p_ref)%' as notifica_ok;
