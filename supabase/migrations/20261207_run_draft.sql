-- 9076 RoadBook 5.5.0 · Run in bozza: visibile solo a chi può modificare i Run, niente iscrizioni né avvisi finché non è pubblicato.
-- Le funzioni sono modificate con regexp_replace e schemi su una sola riga (\s+), quindi funzionano anche con i ritorni a capo \r\n del SQL Editor.
-- Se uno schema non trova il punto da modificare, la migrazione si ferma con un errore e non cambia nulla.

alter table public.rc_runs drop constraint if exists rc_runs_status_check;
alter table public.rc_runs add constraint rc_runs_status_check check (status = any (array['programmato'::text, 'annullato'::text, 'concluso'::text, 'bozza'::text]));

do $mig$
declare
  src text; dst text;
  vis constant text := '(r.status <> ''bozza'' or ''runs_edit'' = any(pm))';
begin
  /* sincronizzazione: i Run in bozza, con iscrizioni e meteo, arrivano solo a chi ha runs_edit */
  src := pg_get_functiondef('public.rc_sync_base(text)'::regprocedure);
  dst := regexp_replace(src, 'from rc_runs r\),\s*''\[\]''::jsonb\),\s*''signups''', 'from rc_runs r where ' || vis || '), ''[]''::jsonb), ''signups''');
  dst := regexp_replace(dst, 'join rc_runs r on r\.id = s\.run_id\),\s*''\[\]''::jsonb\)\s*\);', 'join rc_runs r on r.id = s.run_id where ' || vis || '), ''[]''::jsonb) );');
  dst := regexp_replace(dst, 'from rc_runs r where r\.run_date > now\(\) - interval ''5 days'' and', 'from rc_runs r where ' || vis || ' and r.run_date > now() - interval ''5 days'' and');
  if position('bozza' in src) > 0 then raise notice 'rc_sync_base già aggiornata';
  elsif (length(dst) - length(replace(dst, 'bozza', ''))) / 5 <> 3 then raise exception 'rc_sync_base: punti da modificare non trovati (%)', (length(dst) - length(replace(dst, 'bozza', ''))) / 5;
  else execute dst; end if;

  src := pg_get_functiondef('public.rc_sync(text)'::regprocedure);
  dst := regexp_replace(src, 'join rc_runs r on r\.id = s\.run_id\),\s*''\[\]''::jsonb\),\s*''acks''', 'join rc_runs r on r.id = s.run_id where ' || vis || '), ''[]''::jsonb), ''acks''');
  if position('bozza' in src) > 0 then raise notice 'rc_sync già aggiornata';
  elsif dst = src then raise exception 'rc_sync: punto da modificare non trovato';
  else execute dst; end if;

  /* niente iscrizioni a un Run in bozza, nemmeno da chi gestisce le iscrizioni */
  src := pg_get_functiondef('public.rc_signup(text,uuid,text,integer,uuid,text,jsonb)'::regprocedure);
  dst := regexp_replace(src, '(if not found then return rc_private\.err\(''non_trovato''\); end if;)(\s*if not sm and r\.status <> ''programmato'')', '\1 if r.status = ''bozza'' then return rc_private.err(''run_chiuso''); end if;\2');
  if position('bozza' in src) > 0 then raise notice 'rc_signup già aggiornata';
  elsif dst = src then raise exception 'rc_signup: punto da modificare non trovato';
  else execute dst; end if;

  /* un Run già pubblicato con iscrizioni non torna in bozza: i soci iscritti lo perderebbero di vista */
  src := pg_get_functiondef('public.rc_run_save(text,jsonb)'::regprocedure);
  dst := regexp_replace(src, '(v_id := nullif\(p->>''id'', ''''\)::uuid;)', '\1 if v_status = ''bozza'' and v_id is not null and exists (select 1 from rc_runs x where x.id = v_id and x.status <> ''bozza'') and exists (select 1 from rc_signups g where g.run_id = v_id) then return rc_private.err(''dati_non_validi''); end if;');
  if position('bozza' in src) > 0 then raise notice 'rc_run_save già aggiornata';
  elsif dst = src then raise exception 'rc_run_save: punto da modificare non trovato';
  else execute dst; end if;
end $mig$;
