-- 9076 RoadBook 8.6.0 · Informativa privacy aggiornata (notifiche, voce dell'Intercom cifrata e mai registrata): tutti la rileggono e la confermano.
-- Da eseguire dopo la pubblicazione della 8.6.0. Rilanciarla la ripropone a chi l'ha già confermata.
update public.rc_members set gdpr_ok = false where gdpr_ok;
select count(*) filter (where gdpr_ok) = 0 as informativa_da_rileggere from public.rc_members;
