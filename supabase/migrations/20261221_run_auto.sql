-- 6.16.0 · automazioni del Run
-- A. partenza automatica all'ora di ritrovo (pg_cron ogni minuto); spostando l'orario prima della partenza il Run torna da far partire
-- B. senza «Iscrizioni entro» le iscrizioni si chiudono all'ora di ritrovo
-- C. «Si riparte» tra 0 e 120 minuti oppure a un orario (p_at)
-- D. formazione tipo del Chapter (rc_settings 'formation') e nuovo posto «affianco» al capogruppo
-- Le funzioni esistenti si correggono con sostituzioni di testo controllate (robuste ai \r\n del SQL Editor).

/* ---------- A. partenza automatica ---------- */
create or replace function rc_private.auto_start() returns int
language plpgsql security definer set search_path = public, rc_private as $$
declare r rc_runs; d int; n int := 0;
begin
  for r in select * from rc_runs where status = 'programmato' and run_date < now() + interval '1 hour' and run_date > now() - interval '31 days' for update skip locked loop
    d := rc_private.next_start_day(r, now());
    /* solo nei primi 15 minuti dall'ora del giorno: un Run salvato con un orario già passato non parte da solo */
    if d is null or now() < rc_private.day_start(r, d) or now() > rc_private.day_start(r, d) + interval '15 minutes' then continue; end if;
    update rc_runs set started_at = now(), started_by = null, started_day = d, updated_at = now() where id = r.id;
    update rc_run_halts set ended_at = now() where run_id = r.id and ended_at is null;
    perform rc_private.push_send('start', r.id::text);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function rc_private.auto_start() from public;

select cron.unschedule(jobid) from cron.job where jobname = 'rc-run-autostart';
select cron.schedule('rc-run-autostart', '* * * * *', 'select rc_private.auto_start()');

/* orario spostato più avanti prima della partenza (o dopo una partenza automatica in anticipo): si riparte da capo */
create or replace function rc_private.run_date_reset() returns trigger
language plpgsql security definer set search_path = public, rc_private as $$
begin
  if new.run_date is distinct from old.run_date and new.started_at is not null and coalesce(new.started_day, 1) = 1
     and rc_private.day_start(new, 1) > now() + interval '1 minute' then
    new.started_at := null; new.started_by := null; new.started_day := null;
    delete from rc_run_ack where run_id = new.id;
    update rc_run_halts set ended_at = coalesce(ended_at, now()) where run_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists rc_runs_date_reset on rc_runs;
create trigger rc_runs_date_reset before update of run_date on rc_runs for each row execute function rc_private.run_date_reset();

/* il promemoria «è ora di partire, tocca il pulsante» non serve più: il Run parte da solo */
do $$
declare d text := pg_get_functiondef('public.rc_push_msgs(text,text,text)'::regprocedure); x text;
begin
  x := regexp_replace(d, '/\* è ora di partire.*?msgs := msgs \|\| coalesce\(cm, ''\[\]''::jsonb\);(\s*elsif p_kind = ''start'')', '\1');
  if x = d then
    if strpos(d, 'è ora di partire') > 0 then raise exception 'rc_push_msgs: blocco start_due non trovato'; end if;
  else
    execute x;
  end if;
end $$;

/* ---------- B. iscrizioni chiuse al ritrovo se manca la scadenza ---------- */
do $$
declare d text := pg_get_functiondef('public.rc_signup(text,uuid,text,integer,uuid,text,jsonb)'::regprocedure);
  a text := 'v_closed := not sm and r.signup_until is not null and now() > r.signup_until;';
  b text := 'v_closed := not sm and now() > coalesce(r.signup_until, rc_private.day_start(r, 1));';
begin
  if strpos(d, b) > 0 then return; end if;
  if strpos(d, a) = 0 then raise exception 'rc_signup: riga v_closed non trovata'; end if;
  execute replace(d, a, b);
end $$;

/* ---------- C. «Si riparte» a minuti liberi o a un orario ---------- */
drop function if exists public.rc_run_halt(text, uuid, text, double precision, double precision, integer);
create or replace function public.rc_run_halt(p_code text, p_id uuid, p_action text, p_lat double precision default null, p_lng double precision default null, p_min integer default null, p_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public, rc_private as $$
declare m rc_members; r rc_runs; hid uuid; v_at timestamptz;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  select * into r from rc_runs where id = p_id for update;
  if r.id is null then return rc_private.err('non_trovato'); end if;
  if not rc_private.can_start(m, r) then return rc_private.err('forbidden'); end if;
  if r.status <> 'programmato' or r.started_at is null then return rc_private.err('dati_non_validi'); end if;
  if p_lat is not null and (p_lat not between -90 and 90 or p_lng is null or p_lng not between -180 and 180) then return rc_private.err('dati_non_validi'); end if;
  select id into hid from rc_run_halts where run_id = p_id and ended_at is null;
  if p_action = 'stop' then
    if hid is null then insert into rc_run_halts (run_id, day, lat, lng) values (p_id, coalesce(r.started_day, 1), p_lat, p_lng) returning id into hid; end if;
  elsif p_action = 'go' then
    update rc_run_halts set ended_at = now() where id = hid;
  elsif p_action = 'undo' then
    if hid is null then
      select id into hid from rc_run_halts where run_id = p_id and ended_at > now() - interval '3 minutes' order by ended_at desc limit 1;
      update rc_run_halts set ended_at = null where id = hid;
    end if;
  elsif p_action = 'call' then
    if p_at is not null then
      if p_at < now() - interval '1 minute' or p_at > now() + interval '3 hours' then return rc_private.err('dati_non_validi'); end if;
      v_at := greatest(p_at, now());
    else
      if p_min is null or p_min < 0 or p_min > 120 then return rc_private.err('dati_non_validi'); end if;
      v_at := now() + make_interval(mins => p_min);
    end if;
    if hid is null then insert into rc_run_halts (run_id, day, lat, lng) values (p_id, coalesce(r.started_day, 1), p_lat, p_lng) returning id into hid; end if;
    update rc_run_halts set restart_at = v_at, called_by = m.id, ended_at = case when v_at <= now() then now() else null end where id = hid;
    perform net.http_post(
      url := 'https://qaffjgvnexaditlovwea.supabase.co/functions/v1/sos-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-key', rc_private.vsec('rc_push_key')),
      body := jsonb_build_object('kind', 'restart', 'run', hid), timeout_milliseconds := 8000);
  else
    return rc_private.err('dati_non_validi');
  end if;
  return jsonb_build_object('ok', true, 'id', hid);
end $$;
revoke all on function public.rc_run_halt(text, uuid, text, double precision, double precision, integer, timestamptz) from public;
grant execute on function public.rc_run_halt(text, uuid, text, double precision, double precision, integer, timestamptz) to anon, authenticated;

/* ---------- D. formazione tipo ---------- */
/* {rc, side, scopa: id socio attivo o null, safety: [fino a 4 id]}; null se non valida */
create or replace function rc_private.clean_formation_tpl(v jsonb) returns jsonb
language plpgsql stable set search_path = public, rc_private as $$
declare o jsonb := '{}'::jsonb; k text; v_uid uuid; s jsonb := '[]'::jsonb; e jsonb;
begin
  if v is null or jsonb_typeof(v) <> 'object' then return null; end if;
  foreach k in array array['rc', 'side', 'scopa'] loop
    if v ? k and jsonb_typeof(v->k) <> 'null' then
      if jsonb_typeof(v->k) <> 'string' then return null; end if;
      if (v->>k) <> '' then
        v_uid := (v->>k)::uuid;
        if not exists (select 1 from rc_members where rc_members.id = v_uid and active) then return null; end if;
        o := o || jsonb_build_object(k, v_uid);
      end if;
    end if;
  end loop;
  if v ? 'safety' and jsonb_typeof(v->'safety') <> 'null' then
    if jsonb_typeof(v->'safety') <> 'array' or jsonb_array_length(v->'safety') > 4 then return null; end if;
    for e in select value from jsonb_array_elements(v->'safety') loop
      if jsonb_typeof(e) <> 'string' then return null; end if;
      v_uid := (e #>> '{}')::uuid;
      if not exists (select 1 from rc_members where rc_members.id = v_uid and active) then return null; end if;
      if not s @> jsonb_build_array(v_uid) then s := s || jsonb_build_array(v_uid); end if;
    end loop;
  end if;
  if jsonb_array_length(s) > 0 then o := o || jsonb_build_object('safety', s); end if;
  /* una persona in un solo posto */
  if (select count(*) <> count(distinct x) from (select o->>'rc' x where o ? 'rc' union all select o->>'side' where o ? 'side' union all select o->>'scopa' where o ? 'scopa'
      union all select jsonb_array_elements_text(coalesce(o->'safety', '[]'::jsonb))) q) then return null; end if;
  return o;
exception when invalid_text_representation then return null;
end $$;

/* posti della formazione tipo per un Run nuovo: capogruppo, affianco, safety, scopa (solo soci ancora attivi) */
create or replace function rc_private.formation_from_tpl() returns jsonb
language plpgsql stable security definer set search_path = public, rc_private as $$
declare v jsonb; out jsonb := '[]'::jsonb; e text;
begin
  select value into v from rc_settings where key = 'formation';
  if v is null or v = '{}'::jsonb then return '[]'::jsonb; end if;
  out := jsonb_build_array(jsonb_build_object('kind', 'road_captain', 'member_id', (select id from rc_members where id::text = v->>'rc' and active)));
  if v ? 'side' then out := out || jsonb_build_array(jsonb_build_object('kind', 'affianco', 'member_id', (select id from rc_members where id::text = v->>'side' and active))); end if;
  for e in select jsonb_array_elements_text(coalesce(v->'safety', '[]'::jsonb)) loop
    if exists (select 1 from rc_members where id::text = e and active) then out := out || jsonb_build_array(jsonb_build_object('kind', 'safety', 'member_id', e)); end if;
  end loop;
  out := out || jsonb_build_array(jsonb_build_object('kind', 'scopa', 'member_id', (select id from rc_members where id::text = v->>'scopa' and active)));
  return out;
end $$;

create or replace function rc_private.run_formation_tpl() returns trigger
language plpgsql security definer set search_path = public, rc_private as $$
begin
  if new.status in ('programmato', 'bozza') and coalesce(jsonb_array_length(new.formation), 0) = 0 then
    new.formation := rc_private.formation_from_tpl(); new.formation_published := false;
  end if;
  return new;
end $$;
drop trigger if exists rc_runs_formation_tpl on rc_runs;
create trigger rc_runs_formation_tpl before insert on rc_runs for each row execute function rc_private.run_formation_tpl();

do $$
declare d text := pg_get_functiondef('public.rc_formation_save(text,uuid,jsonb,boolean)'::regprocedure);
  a text := 'not in (''road_captain'',''safety'',''scopa'',''socio'')';
  b text := 'not in (''road_captain'',''affianco'',''safety'',''scopa'',''socio'')';
begin
  if strpos(d, b) > 0 then return; end if;
  if strpos(d, a) = 0 then raise exception 'rc_formation_save: elenco posti non trovato'; end if;
  execute replace(d, a, b);
end $$;

do $$
declare d text := pg_get_functiondef('public.rc_settings_save(text,text,jsonb)'::regprocedure);
  a1 text := 'p_key not in (''chapter'',''payment_info'',''weather'',''dealer'')';
  b1 text := 'p_key not in (''chapter'',''payment_info'',''weather'',''dealer'',''formation'')';
  a2 text := 'insert into rc_settings (key, value)';
  b2 text := 'if p_key = ''formation'' then p_value := rc_private.clean_formation_tpl(p_value); if p_value is null then return rc_private.err(''dati_non_validi''); end if; end if;' || chr(10) || '  insert into rc_settings (key, value)';
begin
  if strpos(d, b1) > 0 then return; end if;
  if strpos(d, a1) = 0 or strpos(d, a2) = 0 then raise exception 'rc_settings_save: testo non trovato'; end if;
  execute replace(replace(d, a1, b1), a2, b2);
end $$;
