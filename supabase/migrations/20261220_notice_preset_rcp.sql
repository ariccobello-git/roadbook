-- 9076 RoadBook 6.15.1 · Avvisi: nei preset (Organizzazione, Direttivo, Solo soci) chi viene tolto dalla lista non riceve l'avviso.
-- recipients null = tutto il gruppo (anche chi entra dopo); recipients pieno = solo quelle persone, sempre dentro il gruppo.
-- Prima il server ignorava la lista per i preset e l'avviso arrivava a tutto il gruppo.
-- Si può rieseguire senza danni. Nessun dato toccato.

create or replace function rc_private.notice_for(p_audience text, p_recipients uuid[], p_title text, p_id uuid)
 returns boolean language sql stable security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
  select coalesce(case
    when p_audience = 'custom' then p_id = any(p_recipients)
    when p_audience in ('org', 'dir', 'soci') and p_recipients is not null and not (p_id = any(p_recipients)) then false
    when p_audience = 'org' then coalesce(p_title, 'socio') <> 'socio'
    when p_audience = 'dir' then exists (select 1 from rc_profiles pp where pp.key = p_title and pp.in_direttivo)
    when p_audience = 'soci' then not exists (select 1 from rc_profiles pp where pp.key = p_title and pp.in_direttivo)
    else true end, false);
$function$;
revoke all on function rc_private.notice_for(text, uuid[], text, uuid) from public, anon, authenticated;

create or replace function public.rc_notice_save(
  p_code text, p_id uuid default null, p_title text default null,
  p_body text default null, p_pinned boolean default false,
  p_days int default null, p_audience text default 'all',
  p_recipients uuid[] default null
)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private', 'extensions'
as $function$
declare m rc_members; v_id uuid; v_exp timestamptz; v_aud text; v_rcp uuid[];
begin
  m := rc_private.auth(p_code);
  if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'runs_edit') then return rc_private.err('forbidden'); end if;
  if coalesce(trim(p_title), '') = '' or char_length(trim(p_title)) > 120 or char_length(coalesce(p_body, '')) > 1000 then return rc_private.err('dati_non_validi'); end if;
  if p_days is not null and (p_days < 1 or p_days > 365) then return rc_private.err('dati_non_validi'); end if;
  v_exp := case when p_days is null then null else now() + make_interval(days => p_days) end;
  v_aud := coalesce(p_audience, 'all');
  if v_aud not in ('all','org','dir','soci','custom') then return rc_private.err('dati_non_validi'); end if;
  -- 'all': nessuna lista. custom: lista obbligatoria. Preset: lista facoltativa (null = tutto il gruppo).
  v_rcp := case when v_aud = 'all' or array_length(p_recipients, 1) is null then null else p_recipients end;
  if v_aud = 'custom' and v_rcp is null then return rc_private.err('dati_non_validi'); end if;
  if p_id is null then
    insert into rc_notices(title, body, pinned, expires_at, created_by, audience, recipients)
      values (trim(p_title), nullif(trim(coalesce(p_body, '')), ''), coalesce(p_pinned, false), v_exp, m.id, v_aud, v_rcp) returning id into v_id;
  else
    update rc_notices set title = trim(p_title), body = nullif(trim(coalesce(p_body, '')), ''),
      pinned = coalesce(p_pinned, false), expires_at = v_exp, audience = v_aud, recipients = v_rcp
      where id = p_id returning id into v_id;
    if v_id is null then return rc_private.err('non_trovato'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;
