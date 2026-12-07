-- 5.4.0: «Mi sono perso» anche senza Run partito, come quarto tipo di emergenza
alter table public.rc_sos drop constraint if exists rc_sos_kind_check;
alter table public.rc_sos add constraint rc_sos_kind_check check (kind in ('moto', 'salute_mia', 'salute_altro', 'perso'));
do $m$
declare d text := pg_get_functiondef('public.rc_sos_send'::regproc);
begin
  if position('''perso''' in d) = 0 then
    d := replace(d, $q$p_kind not in ('moto','salute_mia','salute_altro')$q$, $q$p_kind not in ('moto','salute_mia','salute_altro','perso')$q$);
    if position('''perso''' in d) = 0 then raise exception 'rc_sos_send: controllo del tipo non trovato'; end if;
    execute d;
  end if;
end $m$;
