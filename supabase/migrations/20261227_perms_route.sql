-- 9076 RoadBook 7.2.0 · correzioni trovate con l'ambiente di prova
-- 1. «Condividi il percorso con i soci» ora vale davvero: tappe, ritrovo e link arrivano anche a chi non ha route_view
-- 2. il Presidente può far partire i Run, come Direttore e Vice direttore
-- 3. il Safety Officer vede il percorso (anche prima del rilascio, perché prepara la formazione); l'Head Road Captain gestisce la formazione
-- 4. nuovo permesso notices_manage: gli avvisi non dipendono più da runs_edit; lo ricevono chi crea i Run e il Segretario
-- Si può rieseguire senza danni. Le sostituzioni sono su una sola riga (robuste ai \r\n del SQL Editor).

/* ---------- 1 e 3. percorso in rc_sync ---------- */
do $$
declare d text := pg_get_functiondef('public.rc_sync(text)'::regprocedure); r record;
begin
  for r in select * from (values
    ('involved := ''route_author'' = any(pm) or ''review_approve'' = any(pm);', 'involved := ''route_author'' = any(pm) or ''review_approve'' = any(pm) or ''formation_edit'' = any(pm);'),
    ('when not rt then (e ', 'when not rt and not r.route_public then (e '),
    ('when involved or (r.review ? ''release'') then e', 'when involved or r.route_public or (r.review ? ''release'') then e')) v(a, b) loop
    if strpos(d, r.b) > 0 then continue; end if;
    if strpos(d, r.a) = 0 then raise exception 'rc_sync: riga non trovata: %', r.a; end if;
    d := replace(d, r.a, r.b);
  end loop;
  execute d;
end $$;

/* ---------- 2. partenza ---------- */
create or replace function rc_private.can_start(m public.rc_members, r public.rc_runs) returns boolean
language sql stable set search_path to 'public', 'rc_private'
as $$ select coalesce(m.id is not null and m.active and (m.title in ('admin', 'presidente', 'direttore', 'vice_direttore') or m.id = r.starter_id), false) $$;

/* ---------- 4. permesso per gli avvisi ---------- */
create or replace function rc_private.all_perms() returns text[]
language sql immutable set search_path to ''
as $$ select array['members_view','phones_view','personal_view','route_view','formation_draft_view','runs_edit','formation_edit','signups_manage','members_edit','settings_edit','profiles_manage','photos_moderate','reports_view','emergency_manage','payments_manage','route_author','review_approve','notices_manage'] $$;

do $$
declare d text; f regprocedure; a text := 'when ''profiles_manage'' = any(p) or ''reports_view'' = any(p) then'; b text := 'when ''profiles_manage'' = any(p) or ''reports_view'' = any(p) or ''notices_manage'' = any(p) then'; n int := 0;
begin
  d := pg_get_functiondef('rc_private.close_perms(text[])'::regprocedure);
  if strpos(d, b) = 0 then
    if strpos(d, a) = 0 then raise exception 'close_perms: riga non trovata'; end if;
    execute replace(d, a, b);
  end if;
  /* tutte le funzioni degli avvisi: runs_edit diventa notices_manage */
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace s on s.oid = p.pronamespace
      where s.nspname = 'public' and p.proname in ('rc_notice_save', 'rc_notice_delete', 'rc_notice_list', 'rc_notice_archive', 'rc_notice_reads') loop
    d := pg_get_functiondef(f);
    if strpos(d, 'rc_private.can(m.title, ''notices_manage'')') = 0 then
      if strpos(d, 'rc_private.can(m.title, ''runs_edit'')') = 0 then raise exception '%: controllo non trovato', f; end if;
      execute replace(d, 'rc_private.can(m.title, ''runs_edit'')', 'rc_private.can(m.title, ''notices_manage'')');
    end if;
    n := n + 1;
  end loop;
  if n < 5 then raise exception 'funzioni degli avvisi trovate: %', n; end if;
end $$;

/* ---------- profili: permessi attuali e valori predefiniti ---------- */
do $$
declare r record;
begin
  for r in select key, builtin, preset, perms, array(select x from (values
        ('notices_manage', key in ('segretario', 'c_secretary_treasurer') or 'runs_edit' = any(perms)),
        ('route_view', key = 'safety'), ('formation_edit', key = 'head_road_captain')) v(x, si) where si) add from rc_profiles loop
    if cardinality(r.add) = 0 then continue; end if;
    update rc_profiles set perms = rc_private.close_perms(r.perms || r.add),
      preset = case when r.preset ? 'perms' then jsonb_set(r.preset, '{perms}', to_jsonb(rc_private.close_perms(array(select jsonb_array_elements_text(r.preset->'perms')) || r.add))) else r.preset end
    where key = r.key;
  end loop;
end $$;

/* controllo: devono comparire cinque «true» */
select strpos(pg_get_functiondef('public.rc_sync(text)'::regprocedure), 'when not rt and not r.route_public') > 0 as percorso_soci,
  strpos(pg_get_functiondef('rc_private.can_start(rc_members,rc_runs)'::regprocedure), 'presidente') > 0 as partenza_presidente,
  (select 'route_view' = any(perms) from rc_profiles where key = 'safety') as safety_percorso,
  (select 'formation_edit' = any(perms) from rc_profiles where key = 'head_road_captain') as head_rc_formazione,
  (select bool_and('notices_manage' = any(perms)) from rc_profiles where key in ('segretario', 'c_secretary_treasurer', 'admin', 'presidente')) as avvisi_segretario;
