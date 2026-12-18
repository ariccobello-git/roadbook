-- 9076 RoadBook 6.13.0 · Quote associative e backup annuale
-- 1) rc_dues: quota associativa per socio e anno (importo, pagata il, metodo). Una riga per socio e anno.
--    La gestisce chi ha payments_manage; la vede tutta chi ha anche solo reports_view; il socio vede solo la sua.
--    Le quote arrivano al client dentro rc_pay_list (chiave 'dues').
-- 2) rc_annual_snapshot: ogni anno, alle 00:00 del 31/12 (ora di Roma), si congelano presenze, quote e
--    composizione del Chapter. Alle 00:05 del 1/1 lo stesso anno si aggiorna per includere il 31/12.
--    L'archivio non si tocca con «Azzera dati» e resta interrogabile nel database.
-- Si può rilanciare: tabelle e job si creano una volta sola, le patch si saltano se già applicate.

create table if not exists public.rc_dues (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.rc_members(id) on delete cascade,
  year smallint not null check (year between 2000 and 2100),
  amount numeric(10,2) not null check (amount >= 0 and amount <= 10000),
  paid_at date,
  method text check (method in ('contanti', 'bonifico')),
  note text,
  created_by uuid,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (member_id, year)
);
alter table public.rc_dues enable row level security;
revoke all on public.rc_dues from anon, authenticated;

create table if not exists public.rc_annual_snapshot (
  year smallint primary key,
  taken_at timestamptz not null default now(),
  data jsonb not null
);
alter table public.rc_annual_snapshot enable row level security;
revoke all on public.rc_annual_snapshot from anon, authenticated;

/* ---------------- quote: segna pagata / da pagare (crea la riga se manca) ---------------- */
create or replace function public.rc_dues_set(p_code text, p_member uuid, p_year int, p_amount numeric, p_paid boolean, p_paid_at date, p_method text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_at date; v_method text;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'payments_manage') then return rc_private.err('forbidden'); end if;
  if p_year is null or p_year < 2000 or p_year > extract(year from current_date)::int + 1 or p_amount is null or p_amount < 0 or p_amount > 10000 then return rc_private.err('dati_non_validi'); end if;
  if not exists (select 1 from rc_members where id = p_member) then return rc_private.err('non_trovato'); end if;
  if coalesce(p_paid, false) then
    v_at := coalesce(p_paid_at, current_date);
    v_method := coalesce(nullif(p_method, ''), 'contanti');
    if v_at > current_date + 1 or v_method not in ('contanti', 'bonifico') then return rc_private.err('dati_non_validi'); end if;
  end if;
  insert into rc_dues (member_id, year, amount, paid_at, method, created_by, updated_by)
  values (p_member, p_year, round(p_amount, 2), v_at, v_method, m.id, m.id)
  on conflict (member_id, year) do update set amount = excluded.amount, paid_at = excluded.paid_at, method = excluded.method, updated_by = m.id, updated_at = now();
  return jsonb_build_object('ok', true);
end $function$;

/* ---------------- quote: importo dell'anno per tutti i soci attivi ---------------- */
-- crea la quota a chi non l'ha ancora e aggiorna l'importo di quelle non pagate; le pagate restano come sono
create or replace function public.rc_dues_year(p_code text, p_year int, p_amount numeric)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; v_add int; v_upd int;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'payments_manage') then return rc_private.err('forbidden'); end if;
  if p_year is null or p_year < 2000 or p_year > extract(year from current_date)::int + 1 or p_amount is null or p_amount <= 0 or p_amount > 10000 then return rc_private.err('dati_non_validi'); end if;
  update rc_dues set amount = round(p_amount, 2), updated_by = m.id, updated_at = now() where year = p_year and paid_at is null and amount <> round(p_amount, 2);
  get diagnostics v_upd = row_count;
  insert into rc_dues (member_id, year, amount, created_by, updated_by)
  select x.id, p_year, round(p_amount, 2), m.id, m.id from rc_members x where x.active
  on conflict (member_id, year) do nothing;
  get diagnostics v_add = row_count;
  return jsonb_build_object('ok', true, 'added', v_add, 'updated', v_upd);
end $function$;

/* ---------------- quote: togliere la quota di un anno a un socio (es. esonerato) ---------------- */
create or replace function public.rc_dues_delete(p_code text, p_member uuid, p_year int)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  if not rc_private.can(m.title, 'payments_manage') then return rc_private.err('forbidden'); end if;
  delete from rc_dues where member_id = p_member and year = p_year;
  return jsonb_build_object('ok', true);
end $function$;

revoke all on function public.rc_dues_set(text, uuid, int, numeric, boolean, date, text) from public;
revoke all on function public.rc_dues_year(text, int, numeric) from public;
revoke all on function public.rc_dues_delete(text, uuid, int) from public;
grant execute on function public.rc_dues_set(text, uuid, int, numeric, boolean, date, text) to anon, authenticated;
grant execute on function public.rc_dues_year(text, int, numeric) to anon, authenticated;
grant execute on function public.rc_dues_delete(text, uuid, int) to anon, authenticated;

/* ---------------- rc_pay_list: anche le quote associative ---------------- */
create or replace function public.rc_pay_list(p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare m rc_members; mgr boolean; seeall boolean;
begin
  m := rc_private.auth(p_code); if m.id is null then return rc_private.err('auth'); end if;
  mgr := rc_private.can(m.title,'payments_manage');
  seeall := mgr or rc_private.can(m.title,'reports_view');
  return jsonb_build_object('ok', true,
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'run_id',p.run_id,'member_id',p.member_id,'amount',p.amount,'paid_on',p.paid_on,'method',p.method,'note',p.note) order by p.paid_on, p.created_at) from rc_payments p where mgr or p.member_id = m.id), '[]'::jsonb),
    'receipts', coalesce((select jsonb_agg(jsonb_build_object('run_id',r.run_id,'member_id',r.member_id,'name',r.name,'size',length(r.data),'uploaded_at',r.uploaded_at)) from rc_receipts r where mgr or r.member_id = m.id), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'run_id',c.run_id,'member_id',c.member_id,'amount',c.amount,'method',c.method,'note',c.note,'created_at',c.created_at) order by c.created_at) from rc_pay_claims c where c.done_at is null and (mgr or c.member_id = m.id)), '[]'::jsonb),
    'expenses', case when mgr then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'run_id',e.run_id,'label',e.label,'amount',e.amount,'paid_on',e.paid_on,'note',e.note) order by e.paid_on, e.created_at) from rc_expenses e), '[]'::jsonb) else '[]'::jsonb end,
    'dues', coalesce((select jsonb_agg(jsonb_build_object('member_id',d.member_id,'year',d.year,'amount',d.amount,'paid_at',d.paid_at,'method',d.method) order by d.year desc) from rc_dues d where seeall or d.member_id = m.id), '[]'::jsonb));
end $function$;

/* ---------------- «Azzera dati» → Pagamenti: anche le quote associative (l'archivio annuale resta) ---------------- */
do $mig$
declare o oid; def text;
  a_old text := $a$delete from rc_receipts; get diagnostics n = row_count; c := c || jsonb_build_object('receipts', n);$a$;
  a_new text := $b$delete from rc_receipts; get diagnostics n = row_count; c := c || jsonb_build_object('receipts', n);
    delete from rc_dues; get diagnostics n = row_count; c := c || jsonb_build_object('dues', n);$b$;
  b_old text := $a$+ (select count(*) from rc_pay_claims),$a$;
  b_new text := $b$+ (select count(*) from rc_pay_claims) + (select count(*) from rc_dues),$b$;
begin
  o := 'public.rc_reset(text, text[], text)'::regprocedure; def := pg_get_functiondef(o);
  if position('rc_dues' in def) = 0 then
    if position(a_old in def) = 0 then raise exception 'frammento non trovato in rc_reset'; end if;
    execute replace(def, a_old, a_new);
  end if;
  o := 'public.rc_reset_counts(text)'::regprocedure; def := pg_get_functiondef(o);
  if position('rc_dues' in def) = 0 then
    if position(b_old in def) = 0 then raise exception 'frammento non trovato in rc_reset_counts'; end if;
    execute replace(def, b_old, b_new);
  end if;
end
$mig$;

/* ---------------- backup annuale ---------------- */
-- anno di un Run secondo l'ora di Roma (un Run alle 00:30 del 1/1 è dell'anno nuovo)
create or replace function rc_private.annual_snapshot(p_year int)
 returns void language plpgsql security definer set search_path to 'public', 'rc_private'
as $function$
declare v jsonb;
begin
  with runs as (
    select r.* from rc_runs r
    where r.status <> 'bozza' and extract(year from r.run_date at time zone 'Europe/Rome')::int = p_year
  ), att as (
    select s.member_id, count(*) filter (where s.status = 'si') signed, count(*) filter (where s.checked_in) present
    from rc_signups s join runs r on r.id = s.run_id where r.status <> 'annullato' group by s.member_id
  )
  select jsonb_build_object(
    'year', p_year,
    'composition', (select jsonb_build_object(
        'active', count(*) filter (where x.active),
        'effettivi', count(*) filter (where x.active and x.status = 'effettivo'),
        'prospect', count(*) filter (where x.active and x.status = 'prospect'),
        'new_in_year', count(*) filter (where extract(year from x.joined_on)::int = p_year),
        'by_title', coalesce((select jsonb_object_agg(q.title, q.n) from (select y.title, count(*) n from rc_members y where y.active group by y.title) q), '{}'::jsonb))
      from rc_members x),
    'runs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'run_date', r.run_date, 'status', r.status, 'km', r.km,
        'signed', (select count(*) from rc_signups s where s.run_id = r.id and s.status = 'si'),
        'present', (select count(*) from rc_signups s where s.run_id = r.id and s.checked_in),
        'passengers', (select coalesce(sum(s.passengers), 0) from rc_signups s where s.run_id = r.id and s.status = 'si')) order by r.run_date) from runs r), '[]'::jsonb),
    'dues', coalesce((select jsonb_agg(jsonb_build_object('member_id', d.member_id, 'name', trim(coalesce(x.last_name, '') || ' ' || coalesce(x.first_name, '')),
        'amount', d.amount, 'paid_at', d.paid_at, 'method', d.method) order by x.last_name, x.first_name)
      from rc_dues d join rc_members x on x.id = d.member_id where d.year = p_year), '[]'::jsonb),
    'dues_totals', (select jsonb_build_object('n', count(*), 'paid_n', count(*) filter (where paid_at is not null),
        'paid_amount', coalesce(sum(amount) filter (where paid_at is not null), 0), 'unpaid_n', count(*) filter (where paid_at is null),
        'unpaid_amount', coalesce(sum(amount) filter (where paid_at is null), 0)) from rc_dues where year = p_year),
    'run_payments', (select coalesce(sum(p.amount), 0) from rc_payments p where extract(year from p.paid_on)::int = p_year),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', trim(coalesce(x.last_name, '') || ' ' || coalesce(x.first_name, '')),
        'title', x.title, 'status', x.status, 'active', x.active, 'joined_on', x.joined_on, 'effective_on', x.effective_on,
        'runs_signed', coalesce(a.signed, 0), 'runs_present', coalesce(a.present, 0)) order by x.last_name, x.first_name)
      from rc_members x left join att a on a.member_id = x.id where x.active or a.member_id is not null), '[]'::jsonb)
  ) into v;
  insert into rc_annual_snapshot (year, taken_at, data) values (p_year, now(), v)
  on conflict (year) do update set taken_at = excluded.taken_at, data = excluded.data;
end $function$;
revoke all on function rc_private.annual_snapshot(int) from public, anon, authenticated;

-- pg_cron lavora in UTC: a dicembre Roma è UTC+1
--   23:00 UTC del 30/12 = 00:00 del 31/12 a Roma (backup dell'anno)
--   23:05 UTC del 31/12 = 00:05 del 1/1 a Roma (stesso backup aggiornato con il 31/12)
do $mig$
begin
  if not exists (select 1 from cron.job where jobname = 'rc-annual-snapshot') then
    perform cron.schedule('rc-annual-snapshot', '0 23 30 12 *', $c$select rc_private.annual_snapshot(extract(year from now() at time zone 'Europe/Rome')::int)$c$);
  end if;
  if not exists (select 1 from cron.job where jobname = 'rc-annual-snapshot-close') then
    perform cron.schedule('rc-annual-snapshot-close', '5 23 31 12 *', $c$select rc_private.annual_snapshot(extract(year from now() at time zone 'Europe/Rome')::int - 1)$c$);
  end if;
end
$mig$;
