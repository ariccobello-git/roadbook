// 8.0.0: Modalità Giro. Figure: Presidente, Officer iscritto, Officer non iscritto, Head Road Captain, socio iscritto. Uso: node ride.test.js [dispositivo|all]
// SHOTS=<cartella> salva le schermate
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = ['iPhone SE', 'iPhone 14', 'iPhone 14 landscape', 'Pixel 7', 'iPad (gen 7)', 'Desktop Chrome', 'Desktop Safari', 'Desktop Firefox'];
const RID = ID(50), iso = min => new Date(Date.now() + min * 60000).toISOString();
const PL = { hd: ['Harley-Davidson Store Roma', 41.77996, 12.4466], frascati: ['Frascati centro', 41.8068, 12.6805], tivoli: ['Tivoli', 41.963, 12.796], subiaco: ['Subiaco', 41.925, 13.094], fiuggi: ['Fiuggi', 41.8, 13.223], ostia: ['Ostia Lido', 41.73, 12.276] };
const P = (k, x) => Object.assign({ name: PL[k][0], addr: 'Piazza di prova, ' + PL[k][0], kind: 'bar', lat: PL[k][1], lng: PL[k][2], day: 1 }, x);

function mk(who, o) {
  const members = [['Paolo', 'Presidente', 'presidente'], ['Mario', 'Rossi', 'c_photographer'], ['Anna', 'Conti', 'c_historian'], ['Luca', 'Gialli', 'head_road_captain'], ['Sara', 'Neri', 'socio']].map((n, i) => ({ id: ID(i + 1), first_name: n[0], last_name: n[1], title: n[2], active: true, phone: '3331112233' }));
  const me = members[{ pres: 0, off: 1, fuori: 2, hrc: 3, socio: 4 }[who]];
  const run = Object.assign({ id: RID, title: '[TEST] Modalità Giro ai Castelli e Ciociaria', run_date: iso(-10), days: 1, status: 'programmato', difficulty: 'media', nav_tool: 'google', route_public: true, meeting: P('hd'), meeting_point: 'Harley-Davidson Store Roma', dest: P('hd'), destination: 'Harley-Davidson Store Roma',
    stops: [P('frascati', { time: '10:15' }), P('tivoli', { time: '11:30' }), P('subiaco', { time: '13:00' }), P('fiuggi', { time: '15:30' })], rooms: [], extras: [], installments: [], day_starts: {}, formation: [], formation_published: false, starter_id: null, started_at: iso(-10), started_by: null, started_day: 1 }, o.run);
  const perms = who === 'pres' ? ['members_view', 'phones_view', 'route_view', 'runs_edit', 'signups_manage', 'emergency_manage'] : who === 'hrc' ? ['members_view', 'route_view', 'runs_edit', 'emergency_manage'] : ['members_view'];
  return { me: Object.assign({}, me, { perms }), profiles: [], members, runs: [run], signups: [1, 2, 5].map(i => ({ run_id: RID, member_id: ID(i), status: 'si', passengers: 0 })), settings: { chapter: { name: 'Roma Chapter' } }, weather: {}, reports: [], acks: o.ack === false ? [] : [RID + ':1', RID + ':2'], halts: [], lost: [], sosOpen: 0 };
}

async function run(dev) {
  const base = Object.assign({}, pw.devices[dev]), bn = base.defaultBrowserType; delete base.defaultBrowserType;
  const browser = await (NATIVE ? pw[bn] : pw.chromium).launch(NATIVE ? {} : { args: ['--no-sandbox'] });
  const errors = [], res = [], ok = n => res.push(n);
  const shot = async (page, n) => { if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + n + '-' + dev.replace(/\W+/g, '_') + '.png' }); };
  async function login(who, o = {}) {
    const ctx = await browser.newContext(Object.assign({}, base, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block', geolocation: { latitude: 41.85, longitude: 12.6, accuracy: 15 }, permissions: o.gps === false ? [] : ['geolocation'] }));
    const page = await ctx.newPage(), st = mk(who, o), log = []; page.setDefaultTimeout(8000);
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
    await page.route('**/rest/v1/rpc/**', async r => {
      const fn = r.request().url().split('/rpc/')[1], b = JSON.parse(r.request().postData() || '{}'), R = st.runs[0]; log.push({ fn, b }); let out = { ok: true };
      if (st.offline) return r.abort();
      if (fn === 'rc_login') out.me = st.me; else if (fn === 'rc_sync') out = Object.assign({ ok: true, server_time: iso(0) }, st); else if (fn === 'rc_photos') out.photos = {}; else if (fn === 'rc_run_photos') out.photos = [];
      else if (fn === 'rc_sos_poll') out = { ok: true, open: st.sosOpen, last_at: st.sosOpen ? iso(0) : null }; else if (fn === 'rc_sos_list') out.items = []; else if (fn === 'rc_notice_list') out.items = [];
      else if (fn === 'rc_pay_list') out = { ok: true, payments: [], receipts: [], expenses: [], claims: [], dues: [] };
      else if (fn === 'rc_run_start') Object.assign(R, { started_at: iso(0), started_by: st.me.id, started_day: 1 });
      else if (fn === 'rc_run_ack') st.acks.push(RID + ':' + R.started_day);
      else if (fn === 'rc_run_halt') { const x = st.halts.find(q => !q.ended_at); if (x && b.p_action === 'call') { x.restart_at = iso(b.p_min); if (!b.p_min) x.ended_at = iso(0); } }
      await r.fulfill({ contentType: 'application/json', body: JSON.stringify(out), headers: { 'access-control-allow-origin': '*' } });
    });
    await page.addInitScript(p => { try { localStorage.setItem('rb.tour', '1'); localStorage.setItem('rb.hint', '1'); if (p && !localStorage.getItem('rb.pref')) localStorage.setItem('rb.pref', JSON.stringify(p)); } catch (e) {} }, o.pref);
    page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load|favicon|net::|CORS request|Navigated away|access control checks/.test(m.text())) errors.push(m.text()); });
    await enter(page); return { ctx, page, st, log };
  }
  async function enter(page) { await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('#h-notices', { state: 'attached' }); }
  const sync = page => page.evaluate(() => RB.sync());
  /* tutto dentro lo schermo, niente scorrimento, bersagli grandi, nessuna sovrapposizione */
  async function layout(page, l) {
    const bad = await page.evaluate(() => {
      const b = [], W = innerWidth, H = innerHeight, R = document.getElementById('ride'), q = s => [...R.querySelectorAll(s)];
      if (R.scrollHeight > R.clientHeight + 1 || R.scrollWidth > R.clientWidth + 1) b.push('scorre ' + R.scrollHeight + '/' + R.clientHeight);
      const els = q('.rd-exit,.rd-al,.rd-stops,.rd-gps,.rd-nav,.rd-ic button,.rd-sos').map(e => [e.className || e.dataset.ic, e.getBoundingClientRect()]);
      els.forEach(([n, r], i) => { if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) b.push('fuori ' + n); if (r.height < 43.5 || r.width < 43.5) b.push('piccolo ' + n + ' ' + r.height);
        els.slice(i + 1).forEach(([m, s]) => { if (Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) b.push(n + ' sopra ' + m); }); });
      q('.rd-ic button,.rd-nav,.rd-exit').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) b.push('testo tagliato ' + e.textContent); });
      const s = R.querySelector('.rd-stops'); if (s && s.scrollHeight > s.clientHeight + 1) b.push('cartello tagliato ' + s.scrollHeight + '/' + s.clientHeight);
      return b;
    });
    if (bad.length) await shot(page, 'ko');
    assert(!bad.length, dev + ' ' + l + ': ' + bad.join(', '));
  }
  const next = page => page.locator('#ride .rd-next b').innerText();

  /* A. Officer: la partenza arriva dal server mentre l'app è aperta */
  let { ctx, page, st, log } = await login('off', { gps: false, ack: false, run: { started_at: null, started_day: null, run_date: iso(10) } });
  assert.equal(await page.locator('#ride,#ride-block').count(), 0); ok('A1 Officer: prima della partenza niente');
  Object.assign(st.runs[0], { started_at: iso(0), started_day: 1 }); await sync(page);
  await page.waitForSelector('#start-alert.in'); await page.click('#start-ack'); await page.waitForFunction(() => !document.getElementById('start-alert')); await page.waitForSelector('#ride #ride-nav'); ok('A2 si apre da sola, dietro a «Ho visto»');
  assert.equal(await next(page), 'Frascati centro'); assert(/10:15/.test(await page.locator('.rd-k').innerText())); await layout(page, 'Officer'); await shot(page, '1-officer');
  assert(await page.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight - 6); return !!e.closest('#ride') && document.getElementById('app').inert; }), 'app ancora toccabile'); ok('A3 schermata intera, senza scorrimento');
  const shown = await page.locator('.rd-list .rd-l').count(), more = await page.locator('.rd-more').innerText(); assert(shown === 4 ? more === '' : new RegExp(shown === 3 ? "un'altra tappa" : 'altre ' + (4 - shown) + ' tappe').test(more), shown + ' ' + more); ok('A4 tappe visibili ' + (shown + 1) + ' di 5');
  let href = await page.getAttribute('#ride-nav', 'href'); assert(/destination=41\.779960%2C12\.446600&waypoints=41\.806800/.test(href) && href.split('%7C').length === 4, href); ok('A5 Google Maps con le tappe che mancano');
  assert.equal(await page.locator('#ride-ic button').count(), 4); assert.equal(await page.locator('#ride-ic button:not([disabled])').count(), 0); ok('A6 quattro pulsanti intercom, ancora spenti');
  /* posizione solo dopo il tocco */
  const km0 = await page.locator('.rd-next .rd-km').innerText(); await ctx.grantPermissions(['geolocation']); await page.click('#ride-gps'); await page.waitForFunction(k => document.querySelector('.rd-next .rd-km').innerText !== k, km0);
  assert.equal(await page.locator('#ride-gps').count(), 0); assert(!log.some(x => x.fn === 'rc_live_set'), 'posizione inviata'); await layout(page, 'con posizione'); ok('A7 km da dove sono dopo il tocco, posizione non inviata');
  await ctx.setGeolocation({ latitude: 41.8069, longitude: 12.6806, accuracy: 10 }); await page.waitForFunction(() => document.querySelector('.rd-next b').textContent === 'Tivoli'); ok('A8 arrivati a Frascati: la prossima è Tivoli');
  /* sosta e SOS */
  st.halts.push({ id: ID(700), run_id: RID, day: 1, lat: 41.963, lng: 12.796, started_at: iso(0), ended_at: null, restart_at: iso(10) }); await sync(page);
  await page.waitForSelector('div.rd-al.halt [data-cd]'); assert.equal(await next(page), 'Subiaco'); await layout(page, 'sosta'); await shot(page, '2-sosta'); ok('A9 sosta del gruppo: conto alla rovescia e tappa avanti');
  await page.click('#ride-sos'); await page.waitForSelector('.sheet.in #sos-lost'); await page.click('#sos-lost', { trial: true });
  await page.locator('.sheet.in .sb.l').click(); await page.waitForFunction(() => !document.querySelector('.sheet')); ok('A10 SOS sopra la schermata');
  /* correzione a mano */
  await page.click('#ride-stops'); await page.waitForSelector('.sheet.in #ride-all'); assert.equal(await page.locator('#ride-all .row').count(), 6); await page.waitForTimeout(400); await shot(page, '3-tappe');
  await page.locator('#ride-all .row:has-text("Tivoli")').click(); await page.waitForFunction(() => document.querySelector('.rd-next b').textContent === 'Tivoli'); await sync(page); assert.equal(await next(page), 'Tivoli', 'la vecchia sosta non deve vincere'); ok('A11 prossima tappa corretta a mano');
  /* uscita e ritorno */
  await page.waitForFunction(() => !document.querySelector('.sheet')); await page.click('#ride-exit'); await page.waitForFunction(() => !document.getElementById('ride')); await sync(page); await page.waitForTimeout(200);
  assert.equal(await page.locator('#ride').count(), 0); assert.equal(await page.evaluate(() => document.getElementById('app').inert), false); await enter(page); await page.waitForSelector('#ride-block .ride-open'); assert.equal(await page.locator('#ride').count(), 0); ok('A12 uscita: non si riapre da sola, nemmeno riaprendo l\'app');
  await page.click('#ride-block .ride-open'); await page.waitForSelector('#ride #ride-nav'); assert.equal(await next(page), 'Tivoli'); ok('A13 si riapre dalla Home allo stesso punto');
  st.runs[0].status = 'annullato'; await sync(page); await page.waitForFunction(() => !document.getElementById('ride')); ok('A14 Run annullato: si chiude'); await ctx.close();

  /* B. Presidente: la fa partire lui, comandi della sosta, avvisi */
  ({ ctx, page, st, log } = await login('pres', { run: { started_at: null, started_day: null, run_date: iso(5) } }));
  await page.waitForSelector('#ride-block .ride-open'); await page.click('#ride-block .ride-open'); await page.waitForSelector('#ride'); assert(/Partenza alle/.test(await page.locator('.rd-h').innerText())); ok('B1 Presidente: la apre prima della partenza');
  await page.click('#ride-exit'); await page.click('#start-block .start-btn'); await page.locator('.sheet.in .ask .btn.pri').click(); await page.waitForSelector('#ride'); await page.waitForFunction(() => /Partiti alle/.test(document.querySelector('.rd-h').textContent)); ok('B2 facendo partire il Run si apre');
  st.halts.push({ id: ID(701), run_id: RID, day: 1, lat: null, lng: null, started_at: iso(0), ended_at: null, restart_at: null }); st.sosOpen = 1; await sync(page); await page.evaluate(() => RB.sosPoll()); await page.waitForTimeout(300); await sync(page);
  await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForSelector('.rd-al.er'); await layout(page, 'Presidente con avvisi'); await shot(page, '4-presidente'); ok('B3 emergenza e sosta visibili');
  await page.click('button.rd-al.halt'); await page.waitForSelector('.sheet.in .halt-b[data-min="0"]'); await page.locator('.sheet.in .halt-b[data-min="0"]').click(); await page.waitForFunction(() => !document.querySelector('.rd-al.halt') && !document.querySelector('.sheet.in')); assert(log.some(x => x.fn === 'rc_run_halt' && x.b.p_action === 'call')); ok('B4 «Si riparte» senza uscire');
  await page.evaluate(() => RB.logout('')); await page.waitForSelector('#code'); assert.equal(await page.locator('#ride').count(), 0); ok('B5 logout: si chiude'); await ctx.close();

  /* C. chi non partecipa non viene disturbato; l'Head RC la apre a mano */
  ({ ctx, page } = await login('fuori')); await sync(page); await page.waitForTimeout(200); assert.equal(await page.locator('#ride,#ride-block').count(), 0); ok('C1 Officer non iscritto: niente'); await ctx.close();
  ({ ctx, page } = await login('hrc', { run: { started_at: null, started_day: null, run_date: iso(20) } })); await page.click('#ride-block .ride-open'); await page.waitForSelector('#ride'); assert.equal(await page.locator('#start-block').count(), 0); ok('C2 Head RC: la apre prima della partenza'); await ctx.close();
  ({ ctx, page } = await login('socio')); await page.waitForSelector('#nx .nx-t'); await sync(page); await page.waitForTimeout(200); assert.equal(await page.locator('#ride,#ride-block').count(), 0); await page.evaluate(id => { RB.openRun(id); RB.rideOpen(id); }, RID); await page.waitForSelector('.sheet.in'); assert.equal(await page.locator('#ride,.ride-open').count(), 0); assert.equal(await page.locator('#nx-sos').count(), 1); ok('C3 socio iscritto: niente Modalità Giro, resta la card con SOS'); await ctx.close();
  /* D. casi limite */
  ({ ctx, page } = await login('off', { run: { route_public: false, stops: [], meeting: null, dest: null, destination: 'Frascati' } })); await page.waitForSelector('#ride'); assert.equal(await next(page), 'Frascati'); assert.equal(await page.locator('.rd-km').count(), 0); assert(/destination=Frascati$/.test(await page.getAttribute('#ride-nav', 'href'))); await layout(page, 'senza percorso'); ok('D1 percorso non condiviso: solo la destinazione'); await ctx.close();
  ({ ctx, page } = await login('off', { run: { nav_tool: 'none', stops: Array.from({ length: 30 }, (_, i) => ({ name: 'Sosta numero ' + (i + 1) + ' con un nome davvero molto lungo da mostrare', lat: 42 + i / 20, lng: 12.5, day: 1 })) } })); await page.waitForSelector('#ride-stops'); assert.equal(await page.locator('#ride-nav').count(), 0); await layout(page, '30 tappe'); await shot(page, '5-trenta-tappe'); ok('D2 30 tappe e navigazione disattivata'); await ctx.close();
  ({ ctx, page } = await login('off', { run: { meeting: null, meeting_point: '', dest: null, destination: '', stops: [] } })); await page.waitForSelector('#ride .rd-sign'); assert(/Nessuna tappa/.test(await page.locator('.rd-sign').innerText())); await layout(page, 'vuoto'); ok('D3 Run senza luoghi'); await ctx.close();
  ({ ctx, page } = await login('off', { run: { days: 3, started_day: 2, run_date: iso(-1450), stops: [P('frascati', { end: true }), P('tivoli', { day: 2 }), P('subiaco', { day: 2, end: true }), P('fiuggi', { day: 3 })] } })); await page.waitForSelector('#ride'); assert.equal(await next(page), 'Tivoli'); assert(/giorno 2/i.test(await page.locator('.rd-h').innerText())); assert(!/Fiuggi/.test(await page.locator('#ride').innerText())); ok('D4 più giorni: solo le tappe di oggi'); await ctx.close();
  ({ ctx, page, st } = await login('off')); await page.waitForSelector('#ride'); st.offline = true; await page.reload(); await page.click('#resume'); await page.waitForSelector('#ride #ride-nav'); ok('D5 senza rete: si apre dai dati salvati'); await ctx.close();
  ({ ctx, page } = await login('off', { run: { started_at: iso(-60 * 8), run_date: iso(-60 * 8) } })); await page.waitForSelector('#ride'); ok('D6 dopo 8 ore il giro è ancora aperto'); await ctx.close();
  await browser.close(); return { res, errors };
}
(async () => {
  const arg = process.argv[2] || 'all', list = arg === 'all' ? DEVICES.filter(d => NATIVE || !/Safari|Firefox/.test(d)) : [arg]; let fail = 0;
  for (const d of list) {
    try { const { res, errors } = await run(d); if (errors.length) { fail++; console.log('FAIL ' + d + ': ' + errors.join(' | ')); } else console.log('✓ ' + d + ' (' + res.length + ' prove)'); if (process.env.V) console.log(res.join('\n')); }
    catch (e) { fail++; console.log('FAIL ' + d + ': ' + e.stack.split('\n').slice(0, 12).join('\n')); }
  }
  console.log(fail ? 'FALLITI ' + fail : 'TUTTI OK'); process.exit(fail ? 1 : 0);
})();
