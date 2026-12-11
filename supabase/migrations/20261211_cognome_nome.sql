-- 6.4.0 · I nomi composti dal server (SOS, notifiche push, aiuti «Mi sono perso»)
-- diventano «Cognome Nome», come nel resto dell'app.
-- Riscrive solo il frammento che compone il nome, partendo dalla definizione attuale
-- di ogni funzione: nessun altro cambiamento. Si può rilanciare senza effetti.
do $mig$
declare
  r record; o oid; def text;
begin
  for r in select * from (values
    ('rc_private.sos_dossier', $a$'name', m.first_name || ' ' || m.last_name$a$, $b$'name', m.last_name || ' ' || m.first_name$b$),
    ('public.rc_sos_get', $a$select first_name || ' ' || last_name into hb$a$, $b$select last_name || ' ' || first_name into hb$b$),
    ('public.rc_sos_set', $a$'by', m.first_name || ' ' || m.last_name$a$, $b$'by', m.last_name || ' ' || m.first_name$b$),
    ('public.rc_sos_suggest', $a$(m.first_name || ' ' || m.last_name) nm$a$, $b$(m.last_name || ' ' || m.first_name) nm$b$),
    ('public.rc_push_msgs', $a$trim(coalesce(mm.first_name,'') || ' ' || coalesce(mm.last_name,'')) as nm$a$, $b$trim(coalesce(mm.last_name,'') || ' ' || coalesce(mm.first_name,'')) as nm$b$),
    ('public.rc_push_msgs', $a$trim(coalesce(sm.first_name, '') || ' ' || coalesce(sm.last_name, ''))$a$, $b$trim(coalesce(sm.last_name, '') || ' ' || coalesce(sm.first_name, ''))$b$),
    ('rc_private.sync_extra', $a$trim(coalesce(hm.first_name, '') || ' ' || coalesce(hm.last_name, ''))$a$, $b$trim(coalesce(hm.last_name, '') || ' ' || coalesce(hm.first_name, ''))$b$),
    ('rc_private.push_extra', $a$trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')) into nm$a$, $b$trim(coalesce(last_name, '') || ' ' || coalesce(first_name, '')) into nm$b$)
  ) v(fn, old, new) loop
    select p.oid into o from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname || '.' || p.proname = r.fn;
    if o is null then raise exception 'funzione % non trovata', r.fn; end if;
    def := pg_get_functiondef(o);
    if position(r.new in def) > 0 then continue; end if;  -- già aggiornata
    if position(r.old in def) = 0 then raise exception 'frammento non trovato in %: %', r.fn, r.old; end if;
    execute replace(def, r.old, r.new);
  end loop;
end
$mig$;
