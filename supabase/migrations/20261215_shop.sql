-- 9076 RoadBook 7.0.0 · Shop del Chapter e incassi dei Run affidati
-- 1) Shop: catalogo (gadget, vestiario, accessori) con foto, taglie e quantità, ordini dei soci,
--    presa in carico con data di consegna, pagamento contanti/bonifico (metodi scelti dall'organizzazione),
--    distinta caricata dal socio, «pagamento ricevuto» spuntato da chi gestisce lo shop (permesso shop_manage).
-- 2) Run: «Incassi affidati a» (rc_runs.collectors): i soci scelti confermano i pagamenti di quel Run
--    fino a 30 giorni dopo la fine del Run. Il tesoriere (payments_manage) continua a vedere tutto.
-- 3) Notifiche push: nuovo ordine, ordine preso in carico, pagamento shop verificato, pagamento Run registrato.
-- Solo "if not exists", "create or replace" e patch che si saltano se già applicate: si può rilanciare.

/* ---------------- permesso shop_manage ---------------- */
create or replace function rc_private.all_perms()
 returns text[] language sql immutable set search_path to ''
as $function$
 select array['members_view','phones_view','personal_view','route_view','formation_draft_view','runs_edit','formation_edit','signups_manage','members_edit','settings_edit','profiles_manage','photos_moderate','reports_view','emergency_manage','payments_manage','route_author','review_approve','shop_manage'] $function$;

update public.rc_profiles set perms = array(select distinct x from unnest(perms || array['shop_manage']) x order by x)
 where key in ('admin', 'presidente', 'c_activities_officer') and not ('shop_manage' = any(perms));

/* ---------------- incassi affidati per Run ---------------- */
alter table public.rc_runs add column if not exists collectors uuid[] not null default '{}';

/* può confermare i pagamenti di questo Run: il tesoriere sempre, l'incaricato fino a 30 giorni dopo la fine */
create or replace function rc_private.can_pay(m public.rc_members, p_run uuid)
 returns boolean language sql stable security definer set search_path to 'public', 'rc_private'
as $function$
  select coalesce(m.id is not null and (rc_private.can(m.title, 'payments_manage') or exists (
    select 1 from public.rc_runs r where r.id = p_run and m.id = any(r.collectors)
      and r.run_date + make_interval(days => coalesce(r.days, 1)::int + 30) > now())), false) $function$;

create or replace function rc_private.pay_runs(m public.rc_members)
 returns uuid[] language sql stable security definer set search_path to 'public', 'rc_private'
as $function$
  select coalesce(array(select r.id from public.rc_runs r where m.id = any(r.collectors)
    and r.run_date + make_interval(days => coalesce(r.days, 1)::int + 30) > now()), '{}'::uuid[]) $function$;

create or replace function public.rc_pay_list(p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; mgr boolean; col uuid[];
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  mgr := rc_private.can(m.title,'payments_manage');
  col := case when mgr then '{}'::uuid[] else rc_private.pay_runs(m) end;
  return jsonb_build_object('ok', true, 'collect', to_jsonb(col),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'run_id',p.run_id,'member_id',p.member_id,'amount',p.amount,'paid_on',p.paid_on,'method',p.method,'note',p.note) order by p.paid_on, p.created_at) from rc_payments p where mgr or p.member_id = m.id or p.run_id = any(col)), '[]'::jsonb),
    'receipts', coalesce((select jsonb_agg(jsonb_build_object('run_id',r.run_id,'member_id',r.member_id,'name',r.name,'size',length(r.data),'uploaded_at',r.uploaded_at)) from rc_receipts r where mgr or r.member_id = m.id or r.run_id = any(col)), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'run_id',c.run_id,'member_id',c.member_id,'amount',c.amount,'method',c.method,'note',c.note,'created_at',c.created_at) order by c.created_at) from rc_pay_claims c where c.done_at is null and (mgr or c.member_id = m.id or c.run_id = any(col))), '[]'::jsonb),
    'expenses', case when mgr then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'run_id',e.run_id,'label',e.label,'amount',e.amount,'paid_on',e.paid_on,'note',e.note) order by e.paid_on, e.created_at) from rc_expenses e), '[]'::jsonb) else '[]'::jsonb end);
end $function$;

create or replace function public.rc_pay_save(p_code text, p_run uuid, p_member uuid, p_amount numeric, p_paid_on date, p_method text, p_note text default null)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_id uuid;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can_pay(m, p_run) then return rc_private.err('forbidden'); end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000 or p_method not in ('contanti','bonifico','abbuono') or p_paid_on is null or p_paid_on > current_date + 1 then return rc_private.err('dati_non_validi'); end if;
  if not exists (select 1 from rc_signups where run_id = p_run and member_id = p_member) then return rc_private.err('non_trovato'); end if;
  insert into rc_payments(run_id,member_id,amount,paid_on,method,note,created_by) values (p_run,p_member,round(p_amount,2),p_paid_on,p_method,left(nullif(trim(coalesce(p_note,'')),''),200),m.id)
    returning id into v_id;
  /* al socio: pagamento registrato (non per abbuoni e rimborsi) */
  if p_amount > 0 and p_method <> 'abbuono' and p_member <> m.id then perform rc_private.push_send('pay_ok', v_id::text); end if;
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.rc_pay_delete(p_code text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_run uuid;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  select run_id into v_run from rc_payments where id = p_id;
  if v_run is null then return jsonb_build_object('ok', true); end if;
  if not rc_private.can_pay(m, v_run) then return rc_private.err('forbidden'); end if;
  delete from rc_payments where id = p_id; return jsonb_build_object('ok', true);
end $function$;

create or replace function public.rc_pay_claim_done(p_code text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_run uuid;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  select run_id into v_run from rc_pay_claims where id = p_id;
  if v_run is null then return jsonb_build_object('ok', true); end if;
  if not rc_private.can_pay(m, v_run) then return rc_private.err('forbidden'); end if;
  update rc_pay_claims set done_at = now(), done_by = m.id where id = p_id and done_at is null;
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.rc_receipt_get(p_code text, p_run uuid, p_member uuid default null)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; tgt uuid; r rc_receipts;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  tgt := coalesce(p_member, m.id);
  if tgt <> m.id and not rc_private.can_pay(m, p_run) then return rc_private.err('forbidden'); end if;
  select * into r from rc_receipts where run_id = p_run and member_id = tgt;
  if not found then return rc_private.err('non_trovato'); end if;
  return jsonb_build_object('ok', true, 'name', r.name, 'data', r.data);
end $function$;

create or replace function public.rc_receipt_delete(p_code text, p_run uuid, p_member uuid default null)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; tgt uuid;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  tgt := coalesce(p_member, m.id);
  if tgt <> m.id and not rc_private.can_pay(m, p_run) then return rc_private.err('forbidden'); end if;
  delete from rc_receipts where run_id = p_run and member_id = tgt; return jsonb_build_object('ok', true);
end $function$;

/* distinta: PDF oppure foto (JPEG/PNG) */
create or replace function rc_private.doc_ok(p_data text)
 returns boolean language sql immutable set search_path to ''
as $function$
  select coalesce(p_data is not null and length(p_data) >= 100 and p_data !~ '[^A-Za-z0-9+/=]'
    and (p_data ~ '^JVBER' or p_data ~ '^/9j/' or p_data ~ '^iVBORw0KGgo'), false) $function$;

create or replace function public.rc_receipt_save(p_code text, p_run uuid, p_name text, p_data text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.doc_ok(p_data) then return rc_private.err('dati_non_validi'); end if;
  if length(p_data) > 2000000 then return rc_private.err('file_troppo_grande'); end if;
  if not exists (select 1 from rc_signups where run_id = p_run and member_id = m.id and status = 'si') then return rc_private.err('non_trovato'); end if;
  insert into rc_receipts(run_id,member_id,name,data) values (p_run,m.id,left(coalesce(nullif(trim(p_name),''),'distinta'),80),p_data)
   on conflict (run_id,member_id) do update set name = excluded.name, data = excluded.data, uploaded_at = now();
  return jsonb_build_object('ok', true);
end $function$;

/* ---------------- shop: tabelle ---------------- */
create table if not exists public.rc_shop_items (
  id uuid primary key default gen_random_uuid(),
  cat text not null check (cat in ('gadget', 'vestiario', 'accessori')),
  name text not null check (length(name) between 1 and 80),
  descr text check (length(descr) <= 600),
  price numeric(8,2) not null check (price >= 0 and price <= 9999),
  photo text,
  variants jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_by uuid references public.rc_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.rc_shop_orders (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.rc_members(id) on delete cascade,
  status text not null default 'inviato' check (status in ('inviato', 'preso', 'consegnato', 'annullato')),
  method text not null check (method in ('contanti', 'bonifico')),
  total numeric(10,2) not null default 0,
  note text check (length(note) <= 300),
  delivery_on date,
  taken_by uuid references public.rc_members(id) on delete set null,
  taken_at timestamptz,
  delivered_at timestamptz,
  paid boolean not null default false,
  paid_at timestamptz,
  paid_by uuid references public.rc_members(id) on delete set null,
  rc_name text,
  rc_data text,
  rc_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists rc_shop_orders_member_idx on public.rc_shop_orders(member_id);
create index if not exists rc_shop_orders_status_idx on public.rc_shop_orders(status);
create table if not exists public.rc_shop_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.rc_shop_orders(id) on delete cascade,
  item_id uuid references public.rc_shop_items(id) on delete set null,
  name text not null,
  variant text not null default '',
  qty int not null check (qty between 1 and 20),
  price numeric(8,2) not null
);
create index if not exists rc_shop_lines_order_idx on public.rc_shop_lines(order_id);
alter table public.rc_shop_items enable row level security;
alter table public.rc_shop_orders enable row level security;
alter table public.rc_shop_lines enable row level security;
-- nessuna policy: si legge e si scrive solo con le funzioni qui sotto (security definer)
revoke all on public.rc_shop_items, public.rc_shop_orders, public.rc_shop_lines from anon, authenticated;

/* ---------------- shop: funzioni ---------------- */
/* metodi di pagamento accettati dallo shop (scelti dall'organizzazione) */
create or replace function rc_private.shop_methods()
 returns text[] language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(nullif(array(select x from jsonb_array_elements_text(case when jsonb_typeof(s.value->'methods') = 'array' then s.value->'methods' else '[]'::jsonb end) x
    where x in ('contanti', 'bonifico')), '{}'::text[]), array['contanti', 'bonifico'])
  from (select (select value from public.rc_settings where key = 'shop') as value) s $function$;

create or replace function public.rc_shop_settings_save(p_code text, p_value jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_methods text[];
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'shop_manage') then return rc_private.err('forbidden'); end if;
  if jsonb_typeof(p_value) is distinct from 'object' or jsonb_typeof(p_value->'methods') is distinct from 'array' then return rc_private.err('dati_non_validi'); end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_methods from jsonb_array_elements_text(p_value->'methods') x;
  if cardinality(v_methods) = 0 or not (v_methods <@ array['contanti', 'bonifico']) then return rc_private.err('dati_non_validi'); end if;
  if length(coalesce(p_value->>'note', '')) > 300 then return rc_private.err('dati_non_validi'); end if;
  insert into rc_settings (key, value) values ('shop', jsonb_build_object('methods', to_jsonb(v_methods), 'note', btrim(coalesce(p_value->>'note', ''))))
    on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true);
end $function$;

create or replace function rc_private.shop_order_json(o public.rc_shop_orders)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object('id', o.id, 'member_id', o.member_id,
    'name', (select trim(coalesce(mm.last_name, '') || ' ' || coalesce(mm.first_name, '')) from rc_members mm where mm.id = o.member_id),
    'status', o.status, 'method', o.method, 'total', o.total, 'note', o.note, 'delivery_on', o.delivery_on,
    'taken_by', o.taken_by, 'taken_at', o.taken_at, 'delivered_at', o.delivered_at,
    'paid', o.paid, 'paid_at', o.paid_at, 'paid_by', o.paid_by,
    'paid_by_name', (select trim(coalesce(mm.last_name, '') || ' ' || coalesce(mm.first_name, '')) from rc_members mm where mm.id = o.paid_by),
    'rc_name', o.rc_name, 'rc_at', o.rc_at, 'created_at', o.created_at,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'name', l.name, 'v', l.variant, 'qty', l.qty, 'price', l.price) order by l.name, l.variant)
      from rc_shop_lines l where l.order_id = o.id), '[]'::jsonb)) $function$;

create or replace function public.rc_shop_list(p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; mgr boolean;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  mgr := rc_private.can(m.title, 'shop_manage');
  return jsonb_build_object('ok', true, 'manager', mgr, 'methods', to_jsonb(rc_private.shop_methods()),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'cat', i.cat, 'name', i.name, 'descr', i.descr, 'price', i.price,
        'photo', i.photo, 'variants', i.variants, 'active', i.active, 'updated_at', i.updated_at) order by i.cat, lower(i.name))
      from rc_shop_items i where i.active or mgr), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(rc_private.shop_order_json(o) order by o.created_at desc)
      from rc_shop_orders o where (o.member_id = m.id or mgr)
        and (o.status in ('inviato', 'preso') or not o.paid and o.status = 'consegnato' or o.created_at > now() - interval '365 days')), '[]'::jsonb));
end $function$;

/* taglie: [{v: 'M', q: 3}], senza taglie [{v: '', q: 5}] */
create or replace function rc_private.clean_variants(p jsonb)
 returns jsonb language plpgsql immutable set search_path to ''
as $function$
declare out jsonb := '[]'::jsonb; e jsonb; v text; q int; seen text[] := '{}';
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 20 then raise exception 'varianti'; end if;
  for e in select x from jsonb_array_elements(p) x loop
    if jsonb_typeof(e) <> 'object' then raise exception 'varianti'; end if;
    v := left(btrim(coalesce(e->>'v', '')), 20);
    q := (e->>'q')::int;
    if q is null or q < 0 or q > 9999 or v = any(seen) then raise exception 'varianti'; end if;
    seen := seen || v;
    out := out || jsonb_build_array(jsonb_build_object('v', v, 'q', q));
  end loop;
  if jsonb_array_length(out) = 0 then out := '[{"v": "", "q": 0}]'::jsonb; end if;
  return out;
end $function$;

create or replace function public.rc_shop_item_save(p_code text, p jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_id uuid; v_photo text; v_var jsonb;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'shop_manage') then return rc_private.err('forbidden'); end if;
  if coalesce(btrim(p->>'name'), '') = '' or coalesce(p->>'price', '') = '' then return rc_private.err('dati_mancanti'); end if;
  if coalesce(p->>'cat', '') not in ('gadget', 'vestiario', 'accessori') then return rc_private.err('dati_non_validi'); end if;
  v_photo := nullif(p->>'photo', '');
  if v_photo is not null and (v_photo !~ '^/9j/' or v_photo ~ '[^A-Za-z0-9+/=]' or length(v_photo) > 400000) then return rc_private.err('dati_non_validi'); end if;
  v_var := rc_private.clean_variants(coalesce(p->'variants', '[]'::jsonb));
  v_id := nullif(p->>'id', '')::uuid;
  if v_id is null then
    insert into rc_shop_items (cat, name, descr, price, photo, variants, active, created_by)
    values (p->>'cat', left(btrim(p->>'name'), 80), left(nullif(btrim(coalesce(p->>'descr', '')), ''), 600), round((p->>'price')::numeric, 2), v_photo, v_var,
            coalesce((p->>'active')::boolean, true), m.id)
    returning id into v_id;
  else
    update rc_shop_items set cat = p->>'cat', name = left(btrim(p->>'name'), 80), descr = left(nullif(btrim(coalesce(p->>'descr', '')), ''), 600),
      price = round((p->>'price')::numeric, 2), photo = case when p ? 'photo' then v_photo else photo end, variants = v_var,
      active = coalesce((p->>'active')::boolean, active), updated_at = now()
    where id = v_id;
    if not found then return rc_private.err('non_trovato'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range or raise_exception then return rc_private.err('dati_non_validi');
end $function$;

/* un articolo già ordinato si nasconde, altrimenti si elimina */
create or replace function public.rc_shop_item_delete(p_code text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'shop_manage') then return rc_private.err('forbidden'); end if;
  if exists (select 1 from rc_shop_lines where item_id = p_id) then
    update rc_shop_items set active = false, updated_at = now() where id = p_id;
    return jsonb_build_object('ok', true, 'hidden', true);
  end if;
  delete from rc_shop_items where id = p_id;
  return jsonb_build_object('ok', true);
end $function$;

/* invio dell'ordine: prezzi dal catalogo, disponibilità scalata subito (resta prenotata al socio) */
create or replace function public.rc_shop_order_send(p_code text, p_lines jsonb, p_method text, p_note text default null)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_id uuid; ln record; it rc_shop_items; vi int; vq int; v_tot numeric := 0; n int;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 30 then return rc_private.err('dati_non_validi'); end if;
  if p_method is null or not (p_method = any(rc_private.shop_methods())) then return rc_private.err('dati_non_validi'); end if;
  select count(*) into n from rc_shop_orders where member_id = m.id and created_at > now() - interval '1 day';
  if n >= 10 then return rc_private.err('troppi_tentativi'); end if;
  begin
    insert into rc_shop_orders (member_id, method, note) values (m.id, p_method, left(nullif(btrim(coalesce(p_note, '')), ''), 300)) returning id into v_id;
    for ln in select (e->>'item')::uuid as item, left(btrim(coalesce(e->>'v', '')), 20) as v, (e->>'qty')::int as q from jsonb_array_elements(p_lines) e loop
      if ln.q is null or ln.q < 1 or ln.q > 20 then raise exception 'dati_non_validi'; end if;
      select * into it from rc_shop_items where id = ln.item and active for update;
      if it.id is null then raise exception 'non_trovato'; end if;
      vi := null; vq := null;
      select a.idx - 1, (a.x->>'q')::int into vi, vq from jsonb_array_elements(it.variants) with ordinality a(x, idx) where coalesce(a.x->>'v', '') = ln.v limit 1;
      if vi is null then raise exception 'non_trovato'; end if;
      if vq < ln.q then raise exception 'esaurito'; end if;
      update rc_shop_items set variants = jsonb_set(variants, array[vi::text, 'q'], to_jsonb(vq - ln.q)) where id = it.id;
      insert into rc_shop_lines (order_id, item_id, name, variant, qty, price) values (v_id, it.id, it.name, ln.v, ln.q, it.price);
      v_tot := v_tot + it.price * ln.q;
    end loop;
    update rc_shop_orders set total = round(v_tot, 2) where id = v_id;
  exception when raise_exception or invalid_text_representation then
    return rc_private.err(case when sqlerrm in ('esaurito', 'non_trovato') then sqlerrm else 'dati_non_validi' end);
  end;
  perform rc_private.push_send('shop_new', v_id::text);
  return jsonb_build_object('ok', true, 'id', v_id, 'total', round(v_tot, 2));
end $function$;

/* annullare: il socio finché l'ordine non è preso in carico, chi gestisce lo shop finché non è consegnato.
   La disponibilità torna nel catalogo. */
create or replace function public.rc_shop_order_cancel(p_code text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; o rc_shop_orders; l record; vi int;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  select * into o from rc_shop_orders where id = p_id for update;
  if o.id is null then return rc_private.err('non_trovato'); end if;
  if not ((o.member_id = m.id and o.status = 'inviato') or (rc_private.can(m.title, 'shop_manage') and o.status in ('inviato', 'preso'))) then return rc_private.err('forbidden'); end if;
  for l in select * from rc_shop_lines where order_id = o.id and item_id is not null loop
    vi := null;
    select a.idx - 1 into vi from rc_shop_items i cross join jsonb_array_elements(i.variants) with ordinality a(x, idx) where i.id = l.item_id and coalesce(a.x->>'v', '') = l.variant limit 1;
    if vi is not null then
      update rc_shop_items set variants = jsonb_set(variants, array[vi::text, 'q'], to_jsonb(coalesce((variants->vi->>'q')::int, 0) + l.qty)) where id = l.item_id;
    end if;
  end loop;
  update rc_shop_orders set status = 'annullato' where id = o.id;
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.rc_shop_order_take(p_code text, p_id uuid, p_date date)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; o rc_shop_orders;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'shop_manage') then return rc_private.err('forbidden'); end if;
  if p_date is null or p_date < current_date - 1 or p_date > current_date + 365 then return rc_private.err('dati_non_validi'); end if;
  select * into o from rc_shop_orders where id = p_id for update;
  if o.id is null then return rc_private.err('non_trovato'); end if;
  if o.status not in ('inviato', 'preso') then return rc_private.err('dati_non_validi'); end if;
  update rc_shop_orders set status = 'preso', delivery_on = p_date, taken_by = coalesce(taken_by, m.id), taken_at = coalesce(taken_at, now()) where id = o.id;
  perform rc_private.push_send('shop_taken', o.id::text);
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.rc_shop_order_deliver(p_code text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'shop_manage') then return rc_private.err('forbidden'); end if;
  update rc_shop_orders set status = 'consegnato', delivered_at = now(), taken_by = coalesce(taken_by, m.id), taken_at = coalesce(taken_at, now())
    where id = p_id and status in ('inviato', 'preso');
  if not found then return rc_private.err('dati_non_validi'); end if;
  return jsonb_build_object('ok', true);
end $function$;

/* «pagamento ricevuto»: contanti spuntato a mano, bonifico dopo aver visto la distinta */
create or replace function public.rc_shop_order_paid(p_code text, p_id uuid, p_paid boolean)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; o rc_shop_orders;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'shop_manage') then return rc_private.err('forbidden'); end if;
  select * into o from rc_shop_orders where id = p_id for update;
  if o.id is null then return rc_private.err('non_trovato'); end if;
  if o.status = 'annullato' or p_paid is null then return rc_private.err('dati_non_validi'); end if;
  if o.paid = p_paid then return jsonb_build_object('ok', true); end if;
  update rc_shop_orders set paid = p_paid, paid_at = case when p_paid then now() end, paid_by = case when p_paid then m.id end where id = o.id;
  if p_paid then perform rc_private.push_send('shop_paid', o.id::text); end if;
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.rc_shop_receipt_save(p_code text, p_id uuid, p_name text, p_data text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if p_data is null then
    update rc_shop_orders set rc_name = null, rc_data = null, rc_at = null where id = p_id and member_id = m.id and not paid;
    return jsonb_build_object('ok', true);
  end if;
  if not rc_private.doc_ok(p_data) then return rc_private.err('dati_non_validi'); end if;
  if length(p_data) > 2000000 then return rc_private.err('file_troppo_grande'); end if;
  update rc_shop_orders set rc_name = left(coalesce(nullif(btrim(p_name), ''), 'distinta'), 80), rc_data = p_data, rc_at = now()
    where id = p_id and member_id = m.id and status <> 'annullato' and not paid;
  if not found then return rc_private.err('non_trovato'); end if;
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.rc_shop_receipt_get(p_code text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; o rc_shop_orders;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  select * into o from rc_shop_orders where id = p_id;
  if o.id is null or o.rc_data is null then return rc_private.err('non_trovato'); end if;
  if o.member_id <> m.id and not rc_private.can(m.title, 'shop_manage') then return rc_private.err('forbidden'); end if;
  return jsonb_build_object('ok', true, 'name', o.rc_name, 'data', o.rc_data);
end $function$;

/* nella sincronizzazione: ordini da prendere in carico (chi gestisce lo shop) e miei ordini aperti */
create or replace function rc_private.sync_shop(m public.rc_members)
 returns jsonb language sql stable security definer set search_path to 'public', 'rc_private'
as $function$
  select jsonb_build_object('shop', jsonb_build_object(
    'open', case when rc_private.can(m.title, 'shop_manage') then (select count(*) from rc_shop_orders where status = 'inviato') else 0 end,
    'topay', case when rc_private.can(m.title, 'shop_manage') then (select count(*) from rc_shop_orders where status <> 'annullato' and not paid and rc_data is not null) else 0 end,
    'mine', (select count(*) from rc_shop_orders where member_id = m.id and status in ('inviato', 'preso')))) $function$;

/* ---------------- notifiche ---------------- */
create or replace function rc_private.push_shop(p_kind text, p_ref text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare o rc_shop_orders; pay rc_payments; nm text; n int; msgs jsonb := '[]'::jsonb; rt text;
begin
  if p_ref !~ '^[0-9a-f-]{36}$' then return msgs; end if;
  if p_kind = 'pay_ok' then
    select * into pay from rc_payments where id = p_ref::uuid;
    if pay.id is null then return msgs; end if;
    select title into rt from rc_runs where id = pay.run_id;
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth,
      'title', '9076 RoadBook · pagamento confermato',
      'body', 'Registrato il tuo pagamento di ' || to_char(pay.amount, 'FM999G990D00') || ' € per «' || coalesce(rt, 'Run') || '».',
      'tag', 'payok-' || pay.id, 'ttl', 86400, 'url', './#quote')), '[]'::jsonb)
      into msgs from rc_push p where p.member_id = pay.member_id;
    return msgs;
  end if;
  select * into o from rc_shop_orders where id = p_ref::uuid;
  if o.id is null then return msgs; end if;
  if p_kind = 'shop_new' then
    select trim(coalesce(last_name, '') || ' ' || coalesce(first_name, '')) into nm from rc_members where id = o.member_id;
    select coalesce(sum(qty), 0) into n from rc_shop_lines where order_id = o.id;
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth,
      'title', '9076 RoadBook · nuovo ordine shop',
      'body', nm || ' ha ordinato ' || n || case when n = 1 then ' articolo' else ' articoli' end || ' · ' || to_char(o.total, 'FM999G990D00') || ' € (' || o.method || ').',
      'tag', 'shop-' || o.id, 'ttl', 86400, 'url', './#shop')), '[]'::jsonb)
      into msgs from rc_members t join rc_push p on p.member_id = t.id
      where t.active and t.id <> o.member_id and rc_private.can(t.title, 'shop_manage');
  elsif p_kind in ('shop_taken', 'shop_paid') then
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth,
      'title', '9076 RoadBook · il tuo ordine',
      'body', case when p_kind = 'shop_taken' then 'Ordine preso in carico. Consegna prevista: ' || to_char(o.delivery_on, 'DD/MM/YYYY') || '.'
                   else 'Pagamento verificato: ' || to_char(o.total, 'FM999G990D00') || ' €. Grazie!' end,
      'tag', p_kind || '-' || o.id, 'ttl', 86400, 'url', './#shop')), '[]'::jsonb)
      into msgs from rc_push p where p.member_id = o.member_id;
  end if;
  return msgs;
end $function$;

/* ---------------- patch di funzioni esistenti (solo il frammento, saltata se già fatta) ---------------- */
do $mig$
declare
  r record; o oid; def text;
begin
  for r in select * from (values
    /* «Ho pagato»: la notifica va anche a chi ha l'incarico degli incassi di quel Run */
    ('public.rc_push_msgs', $a$select c.id, c.amount, c.method, r.title,$a$, $b$select c.id, c.run_id, c.amount, c.method, r.title,$b$),
    ('public.rc_push_msgs', $a$where t.active and rc_private.can(t.title, 'payments_manage');$a$, $b$where t.active and rc_private.can_pay(t, cl.run_id);$b$),
    /* nuovi tipi di notifica */
    ('rc_private.push_extra', $a$if p_kind not in ('lost', 'lost_go', 'lost_eta', 'lost_here', 'lost_off')$a$, $b$if p_kind in ('pay_ok', 'shop_new', 'shop_taken', 'shop_paid') then return rc_private.push_shop(p_kind, p_ref); end if;
  if p_kind not in ('lost', 'lost_go', 'lost_eta', 'lost_here', 'lost_off')$b$),
    /* Run: incaricati degli incassi */
    ('public.rc_run_save', $a$update rc_runs set signup_until = nullif(p->>'signup_until', '')::timestamptz where id = v_id;$a$, $b$update rc_runs set signup_until = nullif(p->>'signup_until', '')::timestamptz where id = v_id; update rc_runs set collectors = coalesce(array(select mm.id from rc_members mm where mm.active and mm.id::text in (select jsonb_array_elements_text(case when jsonb_typeof(p->'collectors') = 'array' then p->'collectors' else '[]'::jsonb end)) order by mm.last_name, mm.first_name limit 5), '{}'::uuid[]) where id = v_id and p ? 'collectors';$b$),
    ('public.rc_sync', $a$'signup_until', r.signup_until)$a$, $b$'signup_until', r.signup_until, 'collectors', r.collectors)$b$),
    ('public.rc_sync', $a$|| rc_private.sync_extra(m);$a$, $b$|| rc_private.sync_extra(m) || rc_private.sync_shop(m);$b$)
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

/* ---------------- permessi di esecuzione ---------------- */
do $g$
declare f text;
begin
  foreach f in array array[
    'public.rc_shop_settings_save(text, jsonb)', 'public.rc_shop_list(text)', 'public.rc_shop_item_save(text, jsonb)', 'public.rc_shop_item_delete(text, uuid)',
    'public.rc_shop_order_send(text, jsonb, text, text)', 'public.rc_shop_order_cancel(text, uuid)', 'public.rc_shop_order_take(text, uuid, date)',
    'public.rc_shop_order_deliver(text, uuid)', 'public.rc_shop_order_paid(text, uuid, boolean)', 'public.rc_shop_receipt_save(text, uuid, text, text)',
    'public.rc_shop_receipt_get(text, uuid)'] loop
    execute 'revoke all on function ' || f || ' from public';
    execute 'grant execute on function ' || f || ' to anon, authenticated';
  end loop;
  foreach f in array array['rc_private.can_pay(public.rc_members, uuid)', 'rc_private.pay_runs(public.rc_members)', 'rc_private.doc_ok(text)', 'rc_private.shop_methods()',
    'rc_private.shop_order_json(public.rc_shop_orders)', 'rc_private.clean_variants(jsonb)', 'rc_private.sync_shop(public.rc_members)', 'rc_private.push_shop(text, text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
  end loop;
end
$g$;
