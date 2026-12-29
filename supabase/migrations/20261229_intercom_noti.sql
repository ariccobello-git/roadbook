-- 9076 RoadBook 8.4.0 · Intercom: chi dell'Organizzazione ha le notifiche attive (solo gli id, nessun dato del telefono).
-- Si può rilanciare. Non tocca dati esistenti.
create or replace function public.rc_ic_noti(p_code text) returns jsonb
language plpgsql security definer set search_path to 'public', 'rc_private' as $f$
declare m rc_members;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if coalesce(m.title, 'socio') = 'socio' then return rc_private.err('forbidden'); end if;
  return jsonb_build_object('ok', true, 'ids', (select coalesce(jsonb_agg(distinct p.member_id), '[]'::jsonb) from rc_push p
    join rc_members t on t.id = p.member_id where t.active and coalesce(t.title, 'socio') <> 'socio'));
end $f$;
revoke all on function public.rc_ic_noti(text) from public;
grant execute on function public.rc_ic_noti(text) to anon, authenticated;

select to_regprocedure('public.rc_ic_noti(text)') is not null as notifiche_ok;
