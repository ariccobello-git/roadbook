// 6.13.0: scheda Profilo / Gestione, «Il mio QR» in Home, quote associative, il mio report, report del Chapter.
// Uso: node dues.test.js [nomeDispositivo|all]   Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (CI)
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const { backend } = require('./home.test.js');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = { 'iPhone SE': 'iPhone piccolo (320 px)', 'Pixel 7': 'Android telefono', 'iPad (gen 7)': 'iPad', 'Desktop Chrome': 'PC / Mac Chrome', 'Desktop Safari': 'Mac Safari', 'Desktop Firefox': 'PC Firefox' };
const Y = new Date().getFullYear();

/* quote finte: stesse regole del database (rc_dues_year, rc_dues_set, rc_dues_delete, rc_pay_list) */
function duesBackend(page, log, who) {
  const dues = [{ member_id: ID(2), year: Y, amount: 50, paid_at: null, method: null }, { member_id: ID(1), year: Y - 1, amount: 45, paid_at: null, method: null }];
  const staff = who !== 'socio', reply = (route, out) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out), headers: { 'access-control-allow-origin': '*' } });
  page.route(/\/rpc\/(rc_pay_list|rc_dues_year|rc_dues_set|rc_dues_delete)$/, async route => {
    const fn = route.request().url().split('/rpc/')[1], b = JSON.parse(route.request().postData() || '{}');
    log.push({ fn, body: b });
    if (fn === 'rc_pay_list') return reply(route, { ok: true, payments: [], receipts: [], expenses: [], claims: [], dues: dues.filter(d => staff || d.member_id === ID(2)) });
    if (!staff) return reply(route, { ok: false, error: 'forbidden' });
    if (fn === 'rc_dues_year') {
      let added = 0, updated = 0;
      dues.forEach(d => { if (d.year === b.p_year && !d.paid_at && d.amount !== b.p_amount) { d.amount = b.p_amount; updated++; } });
      [ID(1), ID(2)].forEach(id => { if (!dues.some(d => d.member_id === id && d.year === b.p_year)) { dues.push({ member_id: id, year: b.p_year, amount: b.p_amount, paid_at: null, method: null }); added++; } });
      return reply(route, { ok: true, added, updated });
    }
    if (fn === 'rc_dues_set') {
      let d = dues.find(x => x.member_id === b.p_member && x.year === b.p_year);
      if (!d) { d = { member_id: b.p_member, year: b.p_year }; dues.push(d); }
      Object.assign(d, { amount: b.p_amount, paid_at: b.p_paid ? b.p_paid_at : null, method: b.p_paid ? b.p_method : null });
      return reply(route, { ok: true });
    }
    const i = dues.findIndex(x => x.member_id === b.p_member && x.year === b.p_year); if (i >= 0) dues.splice(i, 1);
    return reply(route, { ok: true });
  });
  return dues;
}

async function run(devName) {
  const base = pw.devices[devName] || {}, opts = Object.assign({}, base);
  let engine = pw.chromium;
  if (NATIVE) { const bn = base.defaultBrowserType || (/Safari/.test(devName) ? 'webkit' : /Firefox/.test(devName) ? 'firefox' : 'chromium'); engine = pw[bn]; }
  else delete opts.defaultBrowserType;
  const browser = await engine.launch(NATIVE ? {} : { executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
  const errors = [], res = [], ok = n => res.push(n);
  async function open(who) {
    const ctx = await browser.newContext(Object.assign({}, opts, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block', acceptDownloads: true }));
    const page = await ctx.newPage(), log = [];
    await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.route('**/photon.komoot.io/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"features":[]}', headers: { 'access-control-allow-origin': '*' } }));
    await page.route('**/nominatim.openstreetmap.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } }));
    await page.route('**/router.project-osrm.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ duration: 3600, distance: 90000 }] }), headers: { 'access-control-allow-origin': '*' } }));
    await page.addInitScript(() => { try { localStorage.setItem('rb.tour', '1'); localStorage.setItem('rb.hint', '1'); } catch (e) {} });
    page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|CORS request did not succeed|access control checks|Navigated away from page/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
    backend(page, log, who);
    const dues = duesBackend(page, log, who);
    await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home].on'); await page.waitForSelector('#h-notices');
    return { ctx, page, log, dues };
  }
  async function noOverflow(page, label) {
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert(w.sw <= w.cw + 1, `${devName} ${label}: scroll orizzontale ${JSON.stringify(w)}`);
  }
  const top = page => page.locator('.sheet.in').last();
  const closeTop = async page => { const n = await page.locator('.sheet.in').count(); await top(page).locator('.sb.l').click(); await page.waitForFunction(k => document.querySelectorAll('.sheet.in').length < k, n); };

  /* ---------- socio ---------- */
  let { ctx, page, log } = await open('socio');
  /* B. «Il mio QR» sopra la piega, un tocco apre la tessera */
  const qb = await page.locator('#h-qr').boundingBox(), vh = page.viewportSize().height;
  assert(qb && qb.y >= 0 && qb.y + qb.height <= vh, 'B1 Il mio QR sopra la piega ' + JSON.stringify(qb)); assert(qb.height >= 44, 'B1 bersaglio ≥ 44 px');
  await page.click('#h-qr'); await page.waitForSelector('.sheet.in #x-qr svg', { timeout: 8000 });
  const q = await page.locator('#x-qr').boundingBox(); assert(q.width >= 240 && Math.abs(q.width - q.height) < 3, 'B2 QR grande e quadrato ' + q.width);
  await closeTop(page); ok('B «Il mio QR» in Home');
  /* A. scheda «Profilo» */
  { const lb = (await page.locator('.tab[data-tab=altro]').textContent()).trim(); assert.equal(lb, 'Profilo', 'A1 etichetta Profilo: ' + lb); }
  await page.click('.tab[data-tab=altro]'); await page.waitForSelector('#me-list');
  assert.equal(await page.locator('.view h1').first().innerText(), 'Profilo'); await noOverflow(page, 'profilo');
  /* C. la mia quota in Profilo e in Quote */
  const mine = await page.locator('#du-mine').innerText(); assert(mine.includes('Quota associativa ' + Y) && /Da pagare/.test(mine) && /50,00/.test(mine), 'C1 la mia quota ' + mine);
  await page.click('#du-mine'); await page.waitForSelector('.tab[data-tab=quote].on'); await page.waitForSelector('#du-block #du-mine');
  assert.equal(await page.locator('#du-open').count(), 0, 'C2 il socio non gestisce le quote'); await noOverflow(page, 'quote socio'); ok('A+C socio: Profilo, quota da pagare in Profilo e in Quote');
  /* D. il mio report */
  await page.click('.tab[data-tab=altro]'); await page.click('#sa-report'); await page.waitForSelector('.sheet.in #rp-spend');
  assert((await page.textContent('#rp-total')).includes('30,00'), 'D1 totale: Run da 30 € a cui ha detto Sì');
  assert(/Quote associative/.test(await page.textContent('#rp-spend')) && /Run, pasti e altro/.test(await page.textContent('#rp-spend')));
  await noOverflow(page, 'il mio report'); await closeTop(page); ok('D socio: il mio report con le spese');
  assert.equal(log.filter(l => /^rc_dues_/.test(l.fn)).length, 0, 'nessuna scrittura quote dal socio');
  await ctx.close();

  /* ---------- tesoriere / direttivo ---------- */
  let dues;
  ({ ctx, page, log, dues } = await open('staff'));
  assert.equal((await page.locator('.tab[data-tab=altro]').textContent()).trim(), 'Gestione', 'A2 etichetta Gestione'); ok('A staff: scheda Gestione');
  await page.click('.tab[data-tab=quote]'); await page.click('#du-open'); await page.waitForSelector('.sheet.in #du-sheet #du-sum');
  await noOverflow(page, 'gestione quote');
  /* imposta quota dell'anno: 60 € a tutti gli attivi, le non pagate si aggiornano */
  await page.click('#du-setyear'); await page.waitForSelector('.sheet.in #du-y-amt');
  await page.fill('#du-y-amt', '60'); await top(page).locator('.sb.r').click();
  await page.waitForFunction(() => document.querySelectorAll('#du-list .du-row').length === 2 && /60,00/.test(document.querySelector('#du-list').innerText));
  const yr = log.filter(l => l.fn === 'rc_dues_year').pop(); assert.deepStrictEqual([yr.body.p_year, yr.body.p_amount], [Y, 60], 'C3 imposta quota');
  assert.equal(dues.filter(d => d.year === Y).length, 2); ok('C3 imposta quota dell\'anno');
  /* segna pagata con data e metodo */
  await page.locator('#du-list .du-row', { hasText: 'Rossi' }).click(); await page.waitForSelector('.sheet.in #du-edit');
  await page.click('#du-e-paid'); await page.waitForSelector('#du-e-more:visible');
  await top(page).locator('#du-e-more .seg button[data-v=bonifico]').click();
  await top(page).locator('.sb.r').click();
  await page.waitForFunction(() => /Pagata il/.test((document.querySelector('#du-list .du-row') && document.querySelector('#du-list').innerText) || ''));
  const set = log.filter(l => l.fn === 'rc_dues_set').pop().body;
  assert(set.p_paid === true && set.p_method === 'bonifico' && /^\d{4}-\d{2}-\d{2}$/.test(set.p_paid_at) && set.p_amount === 60, 'C4 segna pagata ' + JSON.stringify(set));
  assert.equal((await page.locator('#du-paid b').innerText()).trim(), '1'); ok('C4 segna pagata (bonifico, data di oggi)');
  /* filtro «Da pagare» */
  await top(page).locator('#du-filter button[data-v=due]').click();
  assert.equal(await page.locator('#du-list .du-row').count(), 1); assert((await page.locator('#du-list').innerText()).includes('Verdi'), 'C5 filtro da pagare');
  assert.equal(await page.locator('#du-xls').count(), 1); ok('C5 filtro ed esportazione');
  /* togli quota (con conferma) */
  await page.locator('#du-list .du-row', { hasText: 'Verdi' }).click(); await page.waitForSelector('.sheet.in #du-e-del');
  await page.click('#du-e-del'); await page.waitForSelector('.sheet.in .ask'); await top(page).locator('.ask .btn.dng').click();
  await page.waitForFunction(() => !document.querySelector('.sheet.in #du-edit'));
  assert.equal(log.filter(l => l.fn === 'rc_dues_delete').length, 1); assert.equal(dues.filter(d => d.year === Y).length, 1); ok('C6 togli quota con conferma');
  await closeTop(page);
  /* report del Chapter: quote e arretrati */
  await page.click('.tab[data-tab=altro]'); await page.click('#x-ch-report'); await page.waitForSelector('.sheet.in #rc-dues');
  await page.waitForFunction(() => /Verdi/.test(document.querySelector('#rc-arrears').innerText));
  assert((await page.locator('#rc-arrears').innerText()).includes(String(Y - 1)), 'D2 arretrato dell\'anno prima');
  assert.equal((await page.locator('#rc-comp b').first().innerText()).trim(), '2'); await noOverflow(page, 'report chapter'); ok('D2 report del Chapter: composizione, quote, arretrati');
  await ctx.close(); await browser.close();
  return { res, errors };
}

(async () => {
  const arg = process.argv[2] || 'all';
  const list = arg === 'all' ? Object.keys(DEVICES).filter(d => NATIVE || !/Safari|Firefox/.test(d)) : [arg];
  let fail = 0; const rows = [];
  for (const d of list) {
    try { const { res, errors } = await run(d); if (errors.length) { fail++; rows.push(`FAIL  ${d}: errori console\n   ` + errors.slice(0, 3).join('\n   ')); } else rows.push(`OK    ${d} (${DEVICES[d] || ''}): ${res.length} controlli`); }
    catch (e) { fail++; rows.push(`FAIL  ${d}: ${String(e.message).split('\n').slice(0, 6).join(' | ')}`); }
  }
  console.log(rows.join('\n')); console.log(fail ? `PROBLEMI ${fail}` : 'TUTTI OK'); process.exit(fail ? 1 : 0);
})();
