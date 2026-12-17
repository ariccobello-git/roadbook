-- 9076 RoadBook 6.10.0 · Prospect ed Effettivi, profili con preset
-- 1) Socio: stato 'prospect' (predefinito alla prima iscrizione) o 'effettivo', con la data del passaggio (effective_on).
--    I soci già presenti diventano Effettivi, con la data da compilare.
-- 2) Profilo: «Solo Effettivi» (only_full). Acceso nel preset per Direttivo, Head Road Captain e Safety.
--    Un profilo del Direttivo è sempre «Solo Effettivi». Il profilo predefinito Officer esce dal Direttivo.
-- 3) Profili predefiniti personalizzabili (tranne Amministratore), con il preset salvato in rc_profiles.preset
--    e «Ripristina preset» (rc_profile_reset).
-- Si può rilanciare: le colonne si aggiungono una volta sola, le patch si saltano se già applicate.

do $mig$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rc_members' and column_name = 'status') then
    -- chi c'è già è Effettivo; da qui in poi la prima iscrizione è Prospect
    alter table public.rc_members add column status text not null default 'effettivo';
    alter table public.rc_members alter column status set default 'prospect';
    alter table public.rc_members add constraint rc_members_status_check check (status in ('prospect', 'effettivo'));
  end if;
  alter table public.rc_members add column if not exists effective_on date;

  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rc_profiles' and column_name = 'only_full') then
    alter table public.rc_profiles add column only_full boolean not null default false;
    -- un Officer può essere anche Prospect: il profilo predefinito esce dal Direttivo
    update public.rc_profiles set in_direttivo = false where key = 'officer';
    update public.rc_profiles set only_full = true where in_direttivo or key in ('head_road_captain', 'safety');
  end if;
  alter table public.rc_profiles add column if not exists preset jsonb;
  update public.rc_profiles set preset = jsonb_build_object('perms', to_jsonb(perms), 'in_direttivo', in_direttivo, 'only_full', only_full)
   where builtin and preset is null;
end
$mig$;

/* ---------------- rc_sync_base: stato del socio e campi del profilo ---------------- */
do $mig$
declare
  r record; o oid; def text;
begin
  for r in select * from (values
    ($a$'in_direttivo', in_direttivo, 'rank', rank)$a$, $b$'in_direttivo', in_direttivo, 'rank', rank, 'only_full', only_full, 'preset', preset)$b$),
    ($a$'has_photo', x.photo is not null)$a$, $b$'has_photo', x.photo is not null, 'status', x.status)$b$),
    ($a$'release_year', x.release_year) else$a$, $b$'release_year', x.release_year, 'effective_on', x.effective_on) else$b$)
  ) v(old, new) loop
    o := 'public.rc_sync_base'::regproc;
    def := pg_get_functiondef(o);
    if position(r.new in def) > 0 then continue; end if;  -- già aggiornata
    if position(r.old in def) = 0 then raise exception 'frammento non trovato in rc_sync_base: %', r.old; end if;
    execute replace(def, r.old, r.new);
  end loop;
end
$mig$;

/* ---------------- regole sullo stato ---------------- */
-- errore (codice) se la combinazione carica/stato/data non è valida, altrimenti null
create or replace function rc_private.status_err(p_title text, p_status text, p_eff date, p_joined date)
 returns text language sql stable set search_path to 'public', 'pg_catalog'
as $function$
  select case
    when p_status not in ('prospect', 'effettivo') then 'dati_non_validi'
    when p_status = 'prospect' and coalesce((select only_full from public.rc_profiles where key = p_title), false) then 'solo_effettivi'
    when p_eff is not null and p_eff > current_date then 'data_effettivo_futura'
    when p_eff is not null and p_joined is not null and p_eff < p_joined then 'data_effettivo_prima'
  end $function$;
revoke all on function rc_private.status_err(text, text, date, date) from public;

/* ---------------- salvataggio socio ---------------- */
create or replace function public.rc_member_save(p_code text, p jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_id uuid; v_title text; t rc_members; v_active boolean; v_status text; v_eff date; v_joined date; v_err text;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'members_edit') then return rc_private.err('forbidden'); end if;
  v_title := coalesce(nullif(p->>'title', ''), 'socio');
  if not exists (select 1 from rc_profiles where key = v_title) then return rc_private.err('titolo_non_valido'); end if;
  if not rc_private.covers(m.title, v_title) then return rc_private.err('forbidden'); end if;
  if coalesce(trim(p->>'first_name'), '') = '' or coalesce(trim(p->>'last_name'), '') = '' then return rc_private.err('nome_mancante'); end if;
  v_active := coalesce((p->>'active')::boolean, true);
  v_id := nullif(p->>'id', '')::uuid;
  v_joined := nullif(p->>'joined_on', '')::date;
  if v_id is not null then
    select * into t from rc_members where id = v_id;
    if not found then return rc_private.err('non_trovato'); end if;
  end if;
  -- stato e data: se il client non li manda (versione in cache) restano quelli salvati
  v_status := case when p ? 'status' then coalesce(nullif(p->>'status', ''), 'prospect') when v_id is null then 'prospect' else t.status end;
  v_eff := case when p ? 'effective_on' then nullif(p->>'effective_on', '')::date when v_id is null then null else t.effective_on end;
  if v_status = 'prospect' then v_eff := null; end if;
  v_err := rc_private.status_err(v_title, v_status, v_eff, v_joined);
  if v_err is not null then return rc_private.err(v_err); end if;
  if v_id is null then
    insert into rc_members (first_name, last_name, phone, email, birth_date, tessera, bike, notes, joined_on, title, active, access_code, hog_until, release_year, status, effective_on)
    values (trim(p->>'first_name'), trim(p->>'last_name'), nullif(trim(p->>'phone'), ''), nullif(trim(p->>'email'), ''), nullif(p->>'birth_date', '')::date,
            nullif(trim(p->>'tessera'), ''), nullif(trim(p->>'bike'), ''), nullif(trim(p->>'notes'), ''), v_joined, v_title, v_active, rc_private.new_code(), nullif(p->>'hog_until', '')::date, nullif(p->>'release_year', '')::smallint, v_status, v_eff)
    returning id into v_id;
  else
    if not rc_private.covers(m.title, t.title) then return rc_private.err('forbidden'); end if;
    if rc_private.can(t.title, 'profiles_manage') and t.active and (not rc_private.can(v_title, 'profiles_manage') or not v_active) and rc_private.is_last_admin(v_id) then
      return rc_private.err('ultimo_admin');
    end if;
    update rc_members set first_name = trim(p->>'first_name'), last_name = trim(p->>'last_name'), phone = nullif(trim(p->>'phone'), ''), email = nullif(trim(p->>'email'), ''),
      birth_date = nullif(p->>'birth_date', '')::date, tessera = nullif(trim(p->>'tessera'), ''), bike = nullif(trim(p->>'bike'), ''), notes = nullif(trim(p->>'notes'), ''),
      joined_on = v_joined, title = v_title, active = v_active, hog_until = nullif(p->>'hog_until', '')::date, release_year = nullif(p->>'release_year', '')::smallint,
      status = v_status, effective_on = v_eff, updated_at = now()
    where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
exception
  when unique_violation then return rc_private.err('tessera_duplicata');
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then return rc_private.err('dati_non_validi');
end $function$;

/* ---------------- passaggio di stato dalla scheda del socio ---------------- */
create or replace function public.rc_member_status(p_code text, p_id uuid, p_status text, p_date date)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; t rc_members; v_eff date; v_err text;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'members_edit') then return rc_private.err('forbidden'); end if;
  select * into t from rc_members where id = p_id;
  if not found then return rc_private.err('non_trovato'); end if;
  if not rc_private.covers(m.title, t.title) then return rc_private.err('forbidden'); end if;
  v_eff := case when p_status = 'effettivo' then coalesce(p_date, current_date) end;
  v_err := rc_private.status_err(t.title, coalesce(p_status, ''), v_eff, t.joined_on);
  if v_err is not null then return rc_private.err(v_err); end if;
  update rc_members set status = p_status, effective_on = v_eff, updated_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $function$;
revoke all on function public.rc_member_status(text, uuid, text, date) from public;
grant execute on function public.rc_member_status(text, uuid, text, date) to anon, authenticated;

/* ---------------- import da Excel: colonne facoltative Stato ed Effettivo dal ---------------- */
create or replace function public.rc_members_import(p_code text, p_rows jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; r jsonb; ins int := 0; upd int := 0; skip int := 0; errs jsonb := '[]'::jsonb; n int := 0;
  fn text; ln text; ts text; ttl text; tid uuid; tm rc_members; st text; ef date; jo date; v_err text;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'members_edit') then return rc_private.err('forbidden'); end if;
  if jsonb_typeof(p_rows) <> 'array' then return rc_private.err('dati_non_validi'); end if;
  if jsonb_array_length(p_rows) > 1000 then return rc_private.err('troppe_righe'); end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      fn := trim(coalesce(r->>'first_name', '')); ln := trim(coalesce(r->>'last_name', '')); ts := nullif(trim(coalesce(r->>'tessera', '')), '');
      ttl := nullif(trim(coalesce(r->>'title', '')), '');
      st := nullif(trim(coalesce(r->>'status', '')), ''); ef := nullif(r->>'effective_on', '')::date;
      if fn = '' or ln = '' then skip := skip + 1; errs := errs || jsonb_build_object('row', n, 'error', 'nome_mancante'); continue; end if;
      if ttl is not null and not exists (select 1 from rc_profiles where key = ttl) then skip := skip + 1; errs := errs || jsonb_build_object('row', n, 'error', 'titolo_non_valido'); continue; end if;
      if ttl is not null and not rc_private.covers(m.title, ttl) then skip := skip + 1; errs := errs || jsonb_build_object('row', n, 'error', 'forbidden'); continue; end if;
      tid := null;
      if ts is not null then select id into tid from rc_members where lower(tessera) = lower(ts); end if;
      if tid is null then select id into tid from rc_members where lower(first_name) = lower(fn) and lower(last_name) = lower(ln) limit 1; end if;
      if tid is null then
        st := coalesce(st, case when ef is not null then 'effettivo' else 'prospect' end);
        if st = 'prospect' then ef := null; end if;
        jo := nullif(r->>'joined_on', '')::date;
        v_err := rc_private.status_err(coalesce(ttl, 'socio'), st, ef, jo);
        if v_err is not null then skip := skip + 1; errs := errs || jsonb_build_object('row', n, 'error', v_err); continue; end if;
        insert into rc_members (first_name, last_name, phone, email, birth_date, tessera, bike, notes, joined_on, title, access_code, hog_until, release_year, status, effective_on)
        values (fn, ln, nullif(trim(r->>'phone'), ''), nullif(trim(r->>'email'), ''), nullif(r->>'birth_date', '')::date, ts, nullif(trim(r->>'bike'), ''), nullif(trim(r->>'notes'), ''),
                jo, coalesce(ttl, 'socio'), rc_private.new_code(), nullif(r->>'hog_until', '')::date, nullif(r->>'release_year', '')::smallint, st, ef);
        ins := ins + 1;
      else
        select * into tm from rc_members where id = tid;
        if not rc_private.covers(m.title, tm.title) then skip := skip + 1; errs := errs || jsonb_build_object('row', n, 'error', 'forbidden'); continue; end if;
        if ttl is not null and rc_private.can(tm.title, 'profiles_manage') and not rc_private.can(ttl, 'profiles_manage') and tm.active and rc_private.is_last_admin(tid) then ttl := null; end if;
        -- celle vuote: restano i valori salvati
        st := coalesce(st, case when ef is not null then 'effettivo' end, tm.status);
        ef := case when st = 'prospect' then null else coalesce(ef, tm.effective_on) end;
        jo := coalesce(nullif(r->>'joined_on', '')::date, tm.joined_on);
        v_err := rc_private.status_err(coalesce(ttl, tm.title), st, ef, jo);
        if v_err is not null then skip := skip + 1; errs := errs || jsonb_build_object('row', n, 'error', v_err); continue; end if;
        update rc_members set first_name = fn, last_name = ln,
          phone = coalesce(nullif(trim(r->>'phone'), ''), phone), email = coalesce(nullif(trim(r->>'email'), ''), email),
          birth_date = coalesce(nullif(r->>'birth_date', '')::date, birth_date), tessera = coalesce(ts, tessera), bike = coalesce(nullif(trim(r->>'bike'), ''), bike),
          notes = coalesce(nullif(trim(r->>'notes'), ''), notes), joined_on = jo,
          title = coalesce(ttl, title), hog_until = coalesce(nullif(r->>'hog_until', '')::date, hog_until), release_year = coalesce(nullif(r->>'release_year', '')::smallint, release_year),
          status = st, effective_on = ef, updated_at = now()
        where id = tid;
        upd := upd + 1;
      end if;
    exception when others then
      skip := skip + 1; errs := errs || jsonb_build_object('row', n, 'error', 'dati_non_validi');
    end;
  end loop;
  return jsonb_build_object('ok', true, 'inserted', ins, 'updated', upd, 'skipped', skip, 'errors', errs);
end $function$;

/* ---------------- profili: predefiniti personalizzabili, «Solo Effettivi» ---------------- */
create or replace function public.rc_profile_save(p_code text, p jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_key text; v_name text; v_perms text[]; v_dir boolean; v_only boolean; old rc_profiles; base text;
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'profiles_manage') then return rc_private.err('forbidden'); end if;
  v_key := nullif(p->>'key', '');
  if v_key is not null then
    select * into old from rc_profiles where key = v_key;
    if not found then return rc_private.err('non_trovato'); end if;
    if v_key = 'admin' or not (old.perms <@ rc_private.perms(m.title)) then return rc_private.err('forbidden'); end if;
  end if;
  -- il nome di un profilo predefinito non cambia (è tradotto nell'app)
  v_name := case when old.builtin then old.name else trim(coalesce(p->>'name', '')) end;
  if length(v_name) < 1 or length(v_name) > 40 then return rc_private.err('nome_non_valido'); end if;
  if jsonb_typeof(p->'perms') is distinct from 'array' then return rc_private.err('dati_non_validi'); end if;
  select coalesce(array_agg(distinct x), '{}') into v_perms from jsonb_array_elements_text(p->'perms') x;
  if not (v_perms <@ rc_private.all_perms()) then return rc_private.err('dati_non_validi'); end if;
  v_perms := rc_private.close_perms(v_perms);
  if not (v_perms <@ rc_private.perms(m.title)) then return rc_private.err('forbidden'); end if;
  v_dir := coalesce((p->>'in_direttivo')::boolean, false);
  -- il Direttivo è composto solo da Effettivi; se il client non manda il campo (versione in cache) resta quello salvato
  v_only := case when p ? 'only_full' then coalesce((p->>'only_full')::boolean, false) else coalesce(old.only_full, false) end or v_dir;
  if v_key is null then
    if (select count(*) from rc_profiles where not builtin) >= 30 then return rc_private.err('limite_profili'); end if;
    base := 'c_' || left(trim(both '_' from regexp_replace(lower(v_name), '[^a-z0-9]+', '_', 'g')), 24);
    loop
      v_key := base || '_' || substr(md5(random()::text || clock_timestamp()::text), 1, 4);
      exit when not exists (select 1 from rc_profiles where key = v_key);
    end loop;
    insert into rc_profiles (key, name, perms, in_direttivo, only_full) values (v_key, v_name, v_perms, v_dir, v_only);
  else
    if 'profiles_manage' = any(old.perms) and not ('profiles_manage' = any(v_perms))
       and not exists (select 1 from rc_members mm join rc_profiles pp on pp.key = mm.title where mm.active and pp.key <> v_key and 'profiles_manage' = any(pp.perms)) then
      return rc_private.err('ultimo_admin');
    end if;
    if v_only and not old.only_full and exists (select 1 from rc_members where title = v_key and status = 'prospect') then
      return rc_private.err('prospect_nel_profilo');
    end if;
    update rc_profiles set name = v_name, perms = v_perms, in_direttivo = v_dir, only_full = v_only where key = v_key;
  end if;
  return jsonb_build_object('ok', true, 'key', v_key);
exception when unique_violation then return rc_private.err('nome_duplicato');
end $function$;

create or replace function public.rc_profile_reset(p_code text, p_key text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; old rc_profiles; v_perms text[];
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'profiles_manage') then return rc_private.err('forbidden'); end if;
  select * into old from rc_profiles where key = p_key;
  if not found then return rc_private.err('non_trovato'); end if;
  if not old.builtin or old.preset is null or p_key = 'admin' then return rc_private.err('forbidden'); end if;
  select coalesce(array_agg(x), '{}') into v_perms from jsonb_array_elements_text(old.preset->'perms') x;
  v_perms := rc_private.close_perms(v_perms);
  if not (old.perms <@ rc_private.perms(m.title)) or not (v_perms <@ rc_private.perms(m.title)) then return rc_private.err('forbidden'); end if;
  if 'profiles_manage' = any(old.perms) and not ('profiles_manage' = any(v_perms))
     and not exists (select 1 from rc_members mm join rc_profiles pp on pp.key = mm.title where mm.active and pp.key <> p_key and 'profiles_manage' = any(pp.perms)) then
    return rc_private.err('ultimo_admin');
  end if;
  if coalesce((old.preset->>'only_full')::boolean, false) and exists (select 1 from rc_members where title = p_key and status = 'prospect') then
    return rc_private.err('prospect_nel_profilo');
  end if;
  update rc_profiles set perms = v_perms, in_direttivo = coalesce((old.preset->>'in_direttivo')::boolean, false),
    only_full = coalesce((old.preset->>'only_full')::boolean, false) where key = p_key;
  return jsonb_build_object('ok', true);
end $function$;
revoke all on function public.rc_profile_reset(text, text) from public;
grant execute on function public.rc_profile_reset(text, text) to anon, authenticated;
