// Test Shop del Chapter (catalogo, carrello, ordine, distinta, gestione) e incassi affidati per Run. Uso: node shop.test.js [dispositivo|all]
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DAY = 86400000, iso = off => new Date(Date.now() + off * DAY).toISOString(), ymd = off => iso(off).slice(0, 10);
const DEVICES = ['Pixel 7', 'iPhone 14', 'iPad (gen 7)', 'Desktop Chrome'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* who: soc (socio), act (Activities Officer con shop_manage), col (socio incaricato degli incassi di un Run), dir (direttore con runs_edit) */
function backend(page, who, log, opt) {
  opt = opt || {};
  const names = [['Simona', 'Vitale'], ['Mario', 'Rossi'], ['Anna', 'Conti'], ['Luca', 'Gialli']];
  const members = names.map((n, i) => ({ id: ID(i + 1), first_name: n[0], last_name: n[1], title: i === 0 ? 'c_activities_officer' : i === 3 ? 'direttore' : 'socio', active: true, phone: '333111220' + i }));
  const meIdx = { soc: 2, act: 0, col: 1, dir: 3 }[who];
  const perms = { soc: ['members_view'], act: ['members_view', 'shop_manage'], col: ['members_view'], dir: ['members_view', 'route_view', 'runs_edit', 'signups_manage'] }[who];
  const run = { id: ID(50), title: 'Giro dei Castelli', run_date: iso(6), days: 1, status: 'programmato', fee: '40', rooms: [], extras: [], installments: [], stops: [], meeting_point: 'Roma', destination: 'Frascati', km: 80, difficulty: 'media', nav_tool: 'google', collectors: [ID(2)] };
  const signups = [2, 3].map(i => ({ run_id: run.id, member_id: ID(i), status: 'si', passengers: 0, checked_in: false }));
  const items = [
    { id: ID(70), cat: 'vestiario', name: 'T-shirt Roma Chapter', descr: 'Cotone nero, logo sul petto', price: 25, photo: null, variants: [{ v: 'S', q: 0 }, { v: 'M', q: 3 }, { v: 'L', q: 1 }], active: true },
    { id: ID(71), cat: 'gadget', name: 'Toppa 9076', descr: '', price: 8, photo: null, variants: [{ v: '', q: 10 }], active: true },
    { id: ID(72), cat: 'accessori', name: 'Portachiavi', descr: '', price: 5, photo: null, variants: [{ v: '', q: 0 }], active: false }];
  const orders = opt.orders ? opt.orders.slice() : [];
  const settings = { chapter: { name: 'Roma Chapter' }, payment_info: { methods: ['contanti', 'bonifico'], iban: 'IT60X0542811101000000123456', holder: 'HOG Roma Chapter' } };
  if (opt.shop) settings.shop = opt.shop;
  const st = { me: Object.assign({}, members[meIdx], { perms }), profiles: [], members, runs: [run], signups, settings, weather: {}, reports: [] };
  const claims = [{ id: 'c1', run_id: run.id, member_id: ID(3), amount: 40, method: 'contanti', note: null, created_at: iso(-1) }];
  page.route('**/rest/v1/rpc/**', async route => {
    const fn = route.request().url().split('/rpc/')[1], body = JSON.parse(route.request().postData() || '{}');
    log.push({ fn, body });
    let out = { ok: true };
    const shopOut = () => ({ ok: true, manager: perms.includes('shop_manage'), methods: (settings.shop && settings.shop.methods) || ['contanti', 'bonifico'], items: perms.includes('shop_manage') ? items : items.filter(i => i.active), orders: perms.includes('shop_manage') ? orders : orders.filter(o => o.member_id === st.me.id) });
    if (fn === 'rc_login') out = { ok: true, me: st.me };
    else if (fn === 'rc_sync') out = Object.assign({ ok: true, server_time: new Date().toISOString(), shop: { open: orders.filter(o => o.status === 'inviato').length, topay: orders.filter(o => !o.paid && o.rc_name).length, mine: orders.filter(o => o.member_id === st.me.id && /inviato|preso/.test(o.status)).length } }, st);
    else if (fn === 'rc_shop_list') out = shopOut();
    else if (fn === 'rc_shop_order_send') {
      const o = { id: ID(90 + orders.length), member_id: st.me.id, name: 'Conti Anna', status: 'inviato', method: body.p_method, note: body.p_note, paid: false, created_at: iso(0), lines: body.p_lines.map(l => { const it = items.find(i => i.id === l.item); return { item_id: it.id, name: it.name, v: l.v, qty: l.qty, price: it.price }; }) };
      o.total = o.lines.reduce((s, l) => s + l.qty * l.price, 0); orders.unshift(o); out = { ok: true, id: o.id, total: o.total };
    }
    else if (fn === 'rc_shop_order_cancel') { const o = orders.find(x => x.id === body.p_id); o.status = 'annullato'; }
    else if (fn === 'rc_shop_receipt_save') { const o = orders.find(x => x.id === body.p_id); o.rc_name = body.p_name; }
    else if (fn === 'rc_shop_receipt_get') out = { ok: true, name: 'distinta.jpg', data: PNG.toString('base64') };
    else if (fn === 'rc_shop_order_take') { const o = orders.find(x => x.id === body.p_id); o.status = 'preso'; o.delivery_on = body.p_date; }
    else if (fn === 'rc_shop_order_paid') { const o = orders.find(x => x.id === body.p_id); o.paid = body.p_paid; o.paid_at = iso(0); o.paid_by_name = 'Vitale Simona'; }
    else if (fn === 'rc_shop_order_deliver') { const o = orders.find(x => x.id === body.p_id); o.status = 'consegnato'; }
    else if (fn === 'rc_shop_item_save') { const p = body.p; items.push(Object.assign({}, p, { id: ID(80 + items.length), price: +p.price })); out = { ok: true, id: ID(80) }; }
    else if (fn === 'rc_shop_settings_save') settings.shop = body.p_value;
    else if (fn === 'rc_pay_list') out = { ok: true, collect: who === 'col' ? [run.id] : [], payments: [], receipts: [], expenses: [], claims: who === 'col' ? claims : [] };
    else if (fn === 'rc_run_save') out = { ok: true, id: run.id };
    else if (fn === 'rc_sos_poll') out = { ok: true, open: 0 };
    else if (fn === 'rc_photos') out = { ok: true, photos: {} };
    else if (fn === 'rc_emergency_get') out = { ok: true, profile: null, consent: false };
    else if (fn === 'rc_weather_refresh' || fn === 'rc_weather_get') out = { ok: true, weather: null };
    else if (fn === 'rc_notice_list') out = { ok: true, items: [] };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out), headers: { 'access-control-allow-origin': '*' } });
  });
  return { st, orders, items, settings };
}

async function run(devName) {
  const base = pw.devices[devName] || {}, opts = Object.assign({}, base);
  let engine = pw.chromium;
  if (NATIVE) { const bn = base.defaultBrowserType || 'chromium'; engine = pw[bn]; } else delete opts.defaultBrowserType;
  const browser = await engine.launch(NATIVE ? {} : { executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [], res = [], ok = n => res.push(n);
  async function open(who, opt, hash) {
    const log = [], ctx = await browser.newContext(Object.assign({}, opts, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' }));
    const page = await ctx.newPage(); await page.addInitScript(() => { try { localStorage.setItem('rb.tour', '1'); } catch (e) {} });
    page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|access control checks|Navigated away/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
    const be = backend(page, who, log, opt);
    await page.goto(BASE + (hash || '')); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home]');
    return { ctx, page, log, be };
  }
  const sheet = id => '.sheet.in:has(#' + id + ')';
  async function confirm(page) { await page.waitForSelector('.sheet.in.menu .ask'); await page.click('.sheet.in.menu .ask .btn:not(.sec)'); }

  /* ---- socio: catalogo, taglia, carrello, invio con scelta del metodo ---- */
  let { ctx, page, log, be } = await open('soc');
  await page.click('.tab[data-tab=altro]'); await page.waitForSelector('#sa-shop'); await page.click('#sa-shop');
  await page.waitForSelector('#shop-grid .shop-card');
  assert.strictEqual(await page.locator('#shop-grid .shop-card').count(), 2, 'solo articoli visibili');
  await page.click('.shop-card[data-item="' + ID(70) + '"]'); await page.waitForSelector(sheet('shop-item'));
  assert(await page.isDisabled('#shop-sizes button[data-v=S]'), 'taglia esaurita disattivata');
  await page.click('#shop-add'); await page.waitForTimeout(200);
  assert(!(await page.evaluate(() => localStorage.getItem('rb.cart.' + RB.S.me.id))), 'senza taglia non aggiunge');
  await page.click('#shop-sizes button[data-v=M]'); await page.waitForSelector('#shop-qty');
  await page.click(sheet('shop-item') + ' .stp .ib >> nth=1'); await page.click(sheet('shop-item') + ' .stp .ib >> nth=1');
  assert.strictEqual(await page.textContent('#shop-qty'), '3'); assert(await page.isDisabled(sheet('shop-item') + ' .stp .ib >> nth=1'), 'massimo = disponibilità');
  await page.click('#shop-add'); await page.waitForSelector(sheet('shop-item'), { state: 'detached' });
  ok('scheda articolo: taglie e quantità');
  await page.click('#shop-seg button[data-v=cart]'); await page.waitForSelector('#shop-cart');
  assert((await page.textContent('#shop-tot')).replace(/\s/g, '').includes('75,00'), 'totale 3×25');
  await page.click('#shop-send'); await page.waitForTimeout(200);
  assert(!log.some(l => l.fn === 'rc_shop_order_send'), 'senza metodo non invia');
  await page.click('.shop-method button[data-v=bonifico]'); await page.fill('#shop-note', 'Ritiro al Run');
  await page.click('#shop-send'); await confirm(page); await page.waitForSelector('#shop-mine');
  const sd = log.find(l => l.fn === 'rc_shop_order_send').body;
  assert(sd.p_method === 'bonifico' && sd.p_lines.length === 1 && sd.p_lines[0].v === 'M' && sd.p_lines[0].qty === 3 && sd.p_note === 'Ritiro al Run', JSON.stringify(sd));
  assert(!(await page.evaluate(() => localStorage.getItem('rb.cart.' + RB.S.me.id))), 'carrello svuotato');
  ok('carrello e invio ordine');
  /* ordine: dati bonifico, distinta come foto, annullamento */
  await page.click('#shop-mine .shop-ord'); await page.waitForSelector(sheet('shop-order'));
  assert((await page.textContent('#so-iban')).includes('IT60'), 'IBAN'); assert((await page.textContent('#so-causale')).includes('Conti Anna'), 'causale con nome');
  const fc = page.waitForEvent('filechooser'); await page.click('#so-rc-add'); await (await fc).setFiles({ name: 'distinta.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('#so-rc-open');
  const rs = log.find(l => l.fn === 'rc_shop_receipt_save').body; assert(/^\/9j\//.test(rs.p_data) && rs.p_name === 'distinta.png', 'foto ridotta in JPEG');
  ok('distinta del bonifico come foto');
  await page.click('#so-cancel'); await confirm(page); await page.waitForTimeout(400);
  assert(log.some(l => l.fn === 'rc_shop_order_cancel'), 'annulla ordine'); assert(!(await page.locator('#so-cancel').count()), 'annullato: niente pulsante');
  ok('annulla ordine');
  await ctx.close();

  /* ---- un solo metodo scelto dall'organizzazione: nessuna scelta per il socio ---- */
  ({ ctx, page, log, be } = await open('soc', { shop: { methods: ['contanti'], note: 'Ritiro al ritrovo' } }));
  await page.click('.tab[data-tab=altro]'); await page.click('#sa-shop'); await page.waitForSelector('#shop-grid');
  assert((await page.textContent('#shop')).includes('Ritiro al ritrovo'), 'nota ritiro');
  await page.click('.shop-card[data-item="' + ID(71) + '"]'); await page.waitForSelector('#shop-add'); await page.click('#shop-add');
  await page.click('#shop-seg button[data-v=cart]'); await page.waitForSelector('#shop-method-fixed');
  assert(!(await page.locator('.shop-method').count()), 'nessuna scelta');
  await page.click('#shop-send'); await confirm(page); await page.waitForSelector('#shop-mine');
  assert.strictEqual(log.find(l => l.fn === 'rc_shop_order_send').body.p_method, 'contanti'); ok('metodo unico deciso dal Chapter');
  await ctx.close();

  /* ---- Activities Officer: Home, presa in carico, pagamento, consegna, nuovo articolo, impostazioni ---- */
  const ord = { id: ID(95), member_id: ID(3), name: 'Conti Anna', status: 'inviato', method: 'bonifico', total: 33, note: null, paid: false, rc_name: 'distinta.jpg', created_at: iso(-1), lines: [{ item_id: ID(70), name: 'T-shirt Roma Chapter', v: 'M', qty: 1, price: 25 }, { item_id: ID(71), name: 'Toppa 9076', v: '', qty: 1, price: 8 }] };
  ({ ctx, page, log, be } = await open('act', { orders: [ord] }));
  await page.waitForSelector('#h-shop-open'); assert((await page.textContent('#h-shop-open')).includes('1'), 'Home: ordini da prendere'); await page.waitForSelector('#h-shop-rc');
  await page.click('#h-shop-open'); await page.waitForSelector('#shop-orders .shop-ord');
  await page.click('#shop-orders .shop-ord'); await page.waitForSelector(sheet('shop-morder'));
  await page.fill('#so-date', ymd(5)); await page.click('#so-take'); await page.waitForSelector('#so-delivery');
  assert.strictEqual(log.find(l => l.fn === 'rc_shop_order_take').body.p_date, ymd(5)); ok('presa in carico con data');
  await page.click('#so-rc-view'); await page.waitForSelector(sheet('doc-view')); await page.click(sheet('doc-view') + ' .sb.l'); await page.waitForSelector(sheet('doc-view'), { state: 'detached' });
  await page.click('#so-paid'); await confirm(page); await page.waitForTimeout(400);
  assert.strictEqual(log.find(l => l.fn === 'rc_shop_order_paid').body.p_paid, true);
  assert((await page.textContent('#so-paystate')).includes('Vitale Simona'), 'chi ha verificato'); ok('distinta vista e pagamento ricevuto');
  await page.click('#so-deliver'); await confirm(page); await page.waitForTimeout(400);
  assert(log.some(l => l.fn === 'rc_shop_order_deliver')); ok('consegnato');
  await page.click(sheet('shop-morder') + ' .sb.l'); await page.waitForSelector(sheet('shop-morder'), { state: 'detached' });
  await page.click('#shop-new'); await page.waitForSelector(sheet('shop-edit-box'));
  await page.click('.si-cat button[data-v=vestiario]'); await page.fill('#si-name', 'Felpa'); await page.fill('#si-price', '45.5');
  await page.click('#si-sizes'); await page.waitForSelector('#sv-q-1'); await page.fill('#sv-q-1', '4'); await page.fill('#sv-q-2', '2');
  await page.click(sheet('shop-edit-box') + ' .sb.r'); await page.waitForSelector(sheet('shop-edit-box'), { state: 'detached' });
  const it = log.find(l => l.fn === 'rc_shop_item_save').body.p;
  assert(it.name === 'Felpa' && it.price === '45.50' && it.cat === 'vestiario' && it.variants.length === 5 && it.variants[1].v === 'M' && it.variants[1].q === 4 && it.variants[0].q === 0, JSON.stringify(it));
  ok('nuovo articolo con taglie');
  await page.click('#shop-settings'); await page.waitForSelector(sheet('shop-set'));
  await page.click('#ss-contanti'); await page.click('#ss-bonifico');
  await page.click(sheet('shop-set') + ' .sb.r'); await page.waitForTimeout(200); assert(!log.some(l => l.fn === 'rc_shop_settings_save'), 'nessun metodo: non salva');
  await page.click('#ss-bonifico'); await page.click(sheet('shop-set') + ' .sb.r'); await page.waitForTimeout(400);
  assert.deepStrictEqual(log.find(l => l.fn === 'rc_shop_settings_save').body.p_value.methods, ['bonifico']); ok('metodi scelti dal Chapter');
  await ctx.close();

  /* ---- notifica: il link #shop apre la gestione ---- */
  ({ ctx, page, log, be } = await open('act', { orders: [ord] }, '#shop'));
  await page.waitForSelector('#shop-orders'); ok('link della notifica');
  await ctx.close();

  /* ---- incaricato degli incassi di un Run ---- */
  ({ ctx, page, log, be } = await open('col'));
  await page.waitForSelector('#h-claims');
  await page.click('.tab[data-tab=quote]'); await page.waitForSelector('#pay-claims');
  assert(!(await page.locator('#pay-ledger-open').count()), 'niente giornale di cassa');
  await page.click('#pay-runs .row'); await page.waitForSelector('#pay-run');
  assert(!(await page.locator('#pay-exp-open').count()), 'niente spese'); ok('incaricato: conferma solo il suo Run');
  await ctx.close();
  ({ ctx, page, log, be } = await open('soc'));
  await page.evaluate(() => RB.paySheet('00000000-0000-4000-8000-000000000050')); await page.waitForSelector('#pp-cash');
  assert((await page.textContent('#pp-cash')).includes('Rossi Mario'), 'contanti all\'incaricato'); ok('socio: a chi dare i contanti');
  await ctx.close();
  ({ ctx, page, log, be } = await open('dir'));
  await page.evaluate(() => RB.runForm('00000000-0000-4000-8000-000000000050')); await page.waitForSelector('#rf-collectors');
  assert((await page.textContent('#rf-collectors')).includes('Rossi Mario'));
  await page.click('#rf-collectors'); await page.waitForSelector('.sheet.in .search input');
  await page.click('.sheet.in:has(.search) .row:has-text("Conti Anna")'); await page.click('.sheet.in:has(.search) .sb.l'); await page.waitForTimeout(350);
  assert((await page.textContent('#rf-collectors')).includes('Conti Anna'), 'aggiunto');
  await page.evaluate(() => RB.render());
  ok('Run: incassi affidati a');
  await ctx.close();
  await browser.close();
  return { res, errors };
}

(async () => {
  const arg = process.argv[2] || 'all', list = arg === 'all' ? DEVICES : [arg]; let bad = 0;
  for (const d of list) {
    try { const r = await run(d); if (r.errors.length) { bad++; console.log('FAIL ', d, r.errors.join(' | ')); } else console.log('OK   ', d + ':', r.res.length, 'controlli'); }
    catch (e) { bad++; console.log('FAIL ', d + ':', String(e.message || e).split('\n').slice(0, 3).join(' | ').slice(0, 400)); }
  }
  console.log(bad ? 'PROBLEMI ' + bad : 'TUTTI OK'); process.exit(bad ? 1 : 0);
})();
