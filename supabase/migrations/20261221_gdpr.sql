-- 9076 RoadBook 7.1.0 · Privacy (GDPR): informativa al primo accesso e richiesta di cancellazione dei dati.
-- 1) rc_members: gdpr_ok / gdpr_ok_at = il membro ha letto l'informativa («Ho capito») e quando.
-- 2) rc_gdpr(p_code, p_accept): stato dell'informativa per chi è entrato; con p_accept = true la registra.
-- 3) rc_gdpr_erase_request(p_code): il membro chiede la cancellazione dei suoi dati. NON cancella nulla:
--    crea un avviso per il Direttivo (audience 'dir'), che decide. Al massimo una richiesta al giorno.
-- Si può rieseguire senza danni. Nessun dato esistente toccato.

alter table public.rc_members add column if not exists gdpr_ok boolean not null default false;
alter table public.rc_members add column if not exists gdpr_ok_at timestamptz;

create or replace function public.rc_gdpr(p_code text, p_accept boolean default false)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare v_m rc_members;
begin
  v_m := rc_private.auth(p_code);
  if v_m.id is null then return rc_private.err('auth'); end if;
  if coalesce(p_accept, false) and not v_m.gdpr_ok then
    update rc_members set gdpr_ok = true, gdpr_ok_at = now() where id = v_m.id returning * into v_m;
  end if;
  return jsonb_build_object('ok', true, 'gdpr_ok', v_m.gdpr_ok, 'gdpr_ok_at', v_m.gdpr_ok_at);
end $function$;

create or replace function public.rc_gdpr_erase_request(p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare v_m rc_members; v_id uuid; v_who text;
begin
  v_m := rc_private.auth(p_code);
  if v_m.id is null then return rc_private.err('auth'); end if;
  v_who := trim(coalesce(v_m.last_name, '') || ' ' || coalesce(v_m.first_name, ''));
  select x.id into v_id from rc_notices x
    where x.created_by = v_m.id and x.audience = 'dir' and x.title like 'Privacy · %' and x.created_at > now() - interval '1 day' limit 1;
  if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id, 'again', true); end if;
  insert into rc_notices(title, body, pinned, expires_at, created_by, audience, recipients)
  values (left('Privacy · ' || v_who || ' chiede la cancellazione dei dati', 120),
    'Richiesta inviata dall''app il ' || to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI') || '. '
    || 'Da cancellare: foto profilo, posizioni delle emergenze (SOS, «Mi sono perso») e dati di contatto non più necessari. '
    || 'Restano: nome, quote pagate e partecipazioni ai Run (obblighi contabili). '
    || 'Il Direttivo decide e risponde al socio entro 30 giorni.',
    true, now() + interval '60 days', v_m.id, 'dir', null)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'again', false);
end $function$;

revoke all on function public.rc_gdpr(text, boolean) from public;
grant execute on function public.rc_gdpr(text, boolean) to anon, authenticated;
revoke all on function public.rc_gdpr_erase_request(text) from public;
grant execute on function public.rc_gdpr_erase_request(text) to anon, authenticated;
