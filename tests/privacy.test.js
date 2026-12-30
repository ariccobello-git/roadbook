// 7.1.0: privacy (GDPR). Informativa al primo accesso (non si chiude senza «Ho capito»), Profilo → Privacy e dati,
// richiesta di cancellazione al Direttivo (soci), nota di conservazione nel Report del Chapter, email privacy del Chapter.
// Uso: node privacy.test.js [nomeDispositivo|all]   Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (CI)
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const { backend } = require('./home.test.js');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const DEVICES = { 'iPhone SE': 'iPhone piccolo (320 px)', 'Pixel 7': 'Android telefono', 'iPad (gen 7)': 'iPad', 'Desktop Chrome': 'PC / Mac Chrome', 'Desktop Safari': 'Mac Safari', 'Desktop Firefox': 'PC Firefox' };

async function run(devName) {
  const base = pw.devices[devName] || {}, opts = Object.assign({}, base);
  let engine = pw.chromium;
  if (NATIVE) { const bn = base.defaultBrowserType || (/Safari/.test(devName) ? 'webkit' : /Firefox/.test(devName) ? 'firefox' : 'chromium'); engine = pw[bn]; }
  else delete opts.defaultBrowserType;
  const browser = await engine.launch(NATIVE ? {} : { executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
  const errors = [], res = [], ok = n => res.push(n);
  /* gdpr: false = informativa da leggere, true = già letta, null = server senza la funzione (risposta generica) */
  async function open(who, gdpr, lang, push) {
    const ctx = await browser.newContext(Object.assign({}, opts, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' }));
    const page = await ctx.newPage(), log = [];
    for (const u of ['maps.google.com', 'photon.komoot.io', 'nominatim.openstreetmap.org', 'router.project-osrm.org'])
      await page.route('**/' + u + '/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: u === 'photon.komoot.io' ? '{"features":[]}' : '[]', headers: { 'access-control-allow-origin': '*' } }));
    await page.addInitScript(l => { try { localStorage.setItem('rb.tour', '1'); localStorage.setItem('rb.hint', '1'); if (l) localStorage.setItem('rb.pref', JSON.stringify({ lang: l })); } catch (e) {} }, lang || null);
    if (push) await page.addInitScript(p => {
      const f = window._push = { asked: 0, answer: p.answer, sub: p.sub ? {} : null };
      const mk = () => ({ endpoint: 'https://push.test/1', toJSON: () => ({ endpoint: 'https://push.test/1', keys: {} }), unsubscribe: () => { f.sub = null; return Promise.resolve(true); } });
      const reg = { pushManager: { getSubscription: () => Promise.resolve(f.sub && mk()), subscribe: () => { f.sub = {}; return Promise.resolve(mk()); } } };
      Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg), register: () => Promise.resolve(reg), getRegistration: () => Promise.resolve(reg), addEventListener() {} } });
      window.PushManager = window.PushManager || function () {};
      const N = function () {}; N.permission = p.permission; N.requestPermission = () => { if (N.permission === 'default') { f.asked++; N.permission = f.answer; } return Promise.resolve(N.permission); }; Object.defineProperty(window, 'Notification', { value: N, configurable: true });
    }, push);
    page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|CORS request did not succeed|access control checks|Navigated away from page/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
    const st = backend(page, log, who);
    st.gdpr = gdpr; st.erase = 0;
    /* registrato dopo il backend della Home: Playwright prova per prime le regole più recenti */
    await page.route('**/rest/v1/rpc/rc_gdpr*', async route => {
      const fn = route.request().url().split('/rpc/')[1], body = JSON.parse(route.request().postData() || '{}');
      log.push({ fn, body });
      let out = { ok: true };
      if (fn === 'rc_gdpr' && st.gdpr !== null) { if (body.p_accept === true) st.gdpr = true; out = { ok: true, gdpr_ok: st.gdpr, gdpr_ok_at: st.gdpr ? new Date().toISOString() : null }; }
      else if (fn === 'rc_gdpr_erase_request') { st.erase++; out = { ok: true, id: 'x', again: st.erase > 1 }; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out), headers: { 'access-control-allow-origin': '*' } });
    });
    const login = async () => { await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home].on'); };
    await login();
    return { ctx, page, log, st, login };
  }
  async function noOverflow(page, label) {
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert(w.sw <= w.cw + 1, `${devName} ${label}: scroll orizzontale ${JSON.stringify(w)}`);
  }
  const noSheet = page => page.waitForFunction(() => !document.querySelector('.sheet.in'), null, { timeout: 5000 });

  /* ---------- socio al primo accesso ---------- */
  let { ctx, page, log, st, login } = await open('socio', false);
  await page.waitForSelector('.sheet.in #gd-first');
  const txt = await page.locator('#gd-first').innerText();
  for (const k of ['Roma Chapter', 'terzi', 'cookie', '1 anno', 'cancellare', 'Contatto: il Direttivo']) assert(txt.includes(k), 'P1 informativa senza «' + k + '»');
  assert.equal(await page.locator('.sheet:has(#gd-first) button.sb.l').count(), 0, 'P1 c\'è il pulsante Chiudi');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  assert(await page.locator('.sheet.in #gd-first').isVisible(), 'P1 Esc chiude l\'informativa');
  await page.mouse.click(5, 5); await page.waitForTimeout(400);
  assert(await page.locator('.sheet.in #gd-first').isVisible(), 'P1 tocco fuori chiude l\'informativa');
  const box = await page.locator('#gd-ok').boundingBox(); assert(box && box.height >= 44, 'P1 pulsante Ho capito < 44 px');
  await noOverflow(page, 'informativa'); ok('P1 informativa al primo accesso, si chiude solo con «Ho capito»');
  await page.locator('#gd-ok').scrollIntoViewIfNeeded(); await page.click('#gd-ok'); await noSheet(page);
  assert(log.some(l => l.fn === 'rc_gdpr' && l.body.p_accept === true), 'P2 accettazione non inviata');
  assert.equal(await page.evaluate(() => localStorage.getItem('rb.gdpr2.' + RB.S.me.id)), '1');
  /* nuovo accesso sullo stesso telefono: nessuna domanda al server, nessuna informativa */
  const n0 = log.filter(l => l.fn === 'rc_gdpr').length;
  await page.evaluate(() => RB.logout('')); await login(); await page.waitForTimeout(800);
  assert.equal(await page.locator('#gd-first').count(), 0, 'P2 informativa di nuovo'); assert.equal(log.filter(l => l.fn === 'rc_gdpr').length, n0, 'P2 richiesta inutile al server');
  ok('P2 «Ho capito» registrato sul server e sul telefono; non ricompare');

  /* Profilo → Privacy e dati → Cancella i miei dati: richiesta al Direttivo con conferma */
  await page.click('.tab[data-tab=altro]'); await page.waitForSelector('#gd-row'); await page.click('#gd-row');
  await page.waitForSelector('.sheet.in #gd-sheet'); assert(/cookie/.test(await page.locator('#gd-sheet').innerText()), 'P3 informativa in Profilo');
  await page.click('#gd-erase'); await page.waitForSelector('.sheet.in #gd-erase-box');
  const er = await page.locator('#gd-erase-box').innerText();
  for (const k of ['foto', 'emergenze', 'Quote pagate', '30 giorni']) assert(er.includes(k), 'P3 cosa si cancella/resta senza «' + k + '»');
  await page.click('.sheet:has(#gd-erase-box) .sb.r'); await page.waitForSelector('.sheet.in .ask');
  await page.click('.sheet.in .ask .btn.sec'); await page.waitForTimeout(400); assert.equal(st.erase, 0, 'P3 inviata senza conferma');
  await page.click('.sheet:has(#gd-erase-box) .sb.r'); await page.waitForSelector('.sheet.in .ask'); await page.click('.sheet.in .ask .btn.dng');
  await page.waitForSelector('.toast:has-text("Richiesta inviata al Direttivo")'); assert.equal(st.erase, 1);
  await page.waitForFunction(() => !document.querySelector('.sheet.in #gd-erase-box'));
  ok('P3 socio: Cancella i miei dati spiega cosa si cancella e cosa resta, chiede conferma e invia al Direttivo');
  await ctx.close();

  /* ---------- server senza la funzione nuova: l'app non si blocca ---------- */
  ({ ctx, page } = await open('socio', null)); await page.waitForTimeout(800);
  assert.equal(await page.locator('#gd-first').count(), 0, 'P4 informativa con server vecchio'); ok('P4 server non aggiornato: nessun blocco');
  await ctx.close();

  /* ---------- direttivo: informativa già letta, niente Cancella, nota nel Report, email privacy ---------- */
  ({ ctx, page, log, st } = await open('staff', true)); await page.waitForTimeout(800);
  assert.equal(await page.locator('#gd-first').count(), 0, 'P5 informativa già letta mostrata');
  await page.click('.tab[data-tab=altro]'); await page.waitForSelector('#gd-row'); await page.click('#gd-row'); await page.waitForSelector('.sheet.in #gd-sheet');
  assert.equal(await page.locator('#gd-erase').count(), 0, 'P5 Cancella i miei dati allo staff');
  await page.keyboard.press('Escape'); await noSheet(page);
  await page.evaluate(() => RB.chapterReport()); await page.waitForSelector('.sheet.in #gd-note');
  assert(/10 anni/.test(await page.locator('#gd-note').innerText()) && /1 anno/.test(await page.locator('#gd-note').innerText()), 'P5 nota conservazione');
  await page.keyboard.press('Escape'); await noSheet(page); ok('P5 Direttivo: Privacy senza cancellazione, nota di conservazione nel Report del Chapter');
  await page.evaluate(() => { document.querySelectorAll('.row').forEach(r => { if (/Impostazioni chapter/.test(r.textContent)) r.click(); }); });
  await page.waitForSelector('.sheet.in #ch-privacy');
  assert(+(await page.$eval('#ch-privacy', e => parseFloat(getComputedStyle(e).fontSize))) >= 16, 'P6 campo < 16 px (zoom su iPhone)');
  await page.fill('#ch-privacy', 'non-valida'); await page.click('.sheet:has(#ch-privacy) .sb.r'); await page.waitForSelector('.toast:has-text("Email non valida")');
  await page.fill('#ch-privacy', 'privacy@romachapter.com'); await page.click('.sheet:has(#ch-privacy) .sb.r'); await noSheet(page);
  const sv = log.filter(l => l.fn === 'rc_settings_save').pop(); assert(sv, 'P6 impostazioni non salvate');
  assert.equal(sv.body.p_value.privacy_email, 'privacy@romachapter.com'); assert.equal(sv.body.p_value.name, 'Roma Chapter');
  await page.evaluate(() => { RB.S.d.settings.chapter = { name: 'Roma Chapter', privacy_email: 'privacy@romachapter.com' }; RB.privacySheet(); });
  await page.waitForSelector('.sheet.in #gd-sheet'); assert(/Contatto: privacy@romachapter\.com/.test(await page.locator('#gd-sheet').innerText()), 'P6 email nell\'informativa');
  ok('P6 email privacy nelle impostazioni del Chapter, controllata e mostrata nell\'informativa');
  await ctx.close();

  /* ---------- inglese ---------- */
  ({ ctx, page } = await open('socio', false, 'en'));
  await page.waitForSelector('.sheet.in #gd-first');
  const en = await page.locator('#gd-first').innerText();
  assert(/third parties/.test(en) && /Got it/i.test(await page.locator('#gd-ok').innerText()), 'P7 informativa in inglese');
  await noOverflow(page, 'informativa en'); ok('P7 informativa in inglese');
  await ctx.close();

  /* ---------- notifiche: chieste a tutti dopo l'accesso, una volta sola ---------- */
  const saves = () => log.filter(l => l.fn === 'rc_push_save').length, dels = () => log.filter(l => l.fn === 'rc_push_delete').length, until = async (f, m) => { for (let i = 0; i < 40 && !f(); i++) await page.waitForTimeout(100); assert(f(), m); };
  const again = async () => { await page.evaluate(() => RB.logout('')); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home].on'); await page.waitForTimeout(600); };
  ({ ctx, page, log } = await open('socio', false, null, { permission: 'default', answer: 'granted' }));
  await page.waitForSelector('.sheet.in #gd-first'); assert.equal(await page.locator('#pa').count(), 0, 'P8 due richieste insieme'); await page.click('#gd-ok');
  await page.waitForSelector('.sheet.in #pa'); const pa = await page.locator('#pa').innerText(); assert(/Promemoria dei Run/.test(pa) && !/Intercom/.test(pa) && /Consenti/.test(pa) && /da Profilo\./.test(pa), 'P8 testo socio: ' + pa);
  assert.equal(await page.evaluate(() => _push.asked), 0, 'P8 il telefono chiede senza un tocco'); assert((await page.locator('#pa-on').boundingBox()).height >= 44); await noOverflow(page, 'notifiche');
  if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: process.env.SHOTS + '/pa-socio-' + devName.replace(/\W+/g, '_') + '.png' }); }
  await page.click('#pa-on'); await page.waitForSelector('.toast:has-text("Notifiche attivate")'); await noSheet(page); assert.equal(await page.evaluate(() => _push.asked), 1); assert.equal(saves(), 1);
  await again(); await until(() => saves() === 2, 'P8 telefono non registrato a chi rientra'); assert.equal(await page.locator('#pa').count(), 0); ok('P8 socio: dopo l\'informativa un tocco attiva le notifiche; al nuovo accesso il telefono passa a chi entra');
  await page.click('.tab[data-tab=altro]'); await page.click('#push-btn[data-s=on]'); await page.waitForSelector('#push-btn[data-s=off]'); assert.equal(dels(), 1);
  await again(); assert.equal(saves(), 2, 'P9 riattivate da sole'); assert.equal(await page.locator('#pa').count(), 0, 'P9 richiesta di nuovo');
  await page.evaluate(() => { _push.sub = {}; }); await again(); await until(() => dels() === 2, 'P9 telefono lasciato attivo da un altro'); ok('P9 chi le spegne dal Profilo non le ritrova accese e non viene richiesto');
  await ctx.close();
  ({ ctx, page, log } = await open('staff', true, 'en', { permission: 'default', answer: 'denied' })); await page.waitForSelector('.sheet.in #pa');
  const pe = await page.locator('#pa').innerText(); assert(/Intercom calls/.test(pe) && /Allow/.test(pe) && /in Manage\./.test(pe), 'P10 ' + pe); await noOverflow(page, 'notifiche en');
  await page.click('.sheet:has(#pa) .sb.l'); await noSheet(page); assert.equal(await page.evaluate(() => _push.asked), 0); await again(); assert.equal(await page.locator('#pa').count(), 0, 'P10 richiesta ripetuta'); assert.equal(saves(), 0);
  await page.evaluate(() => { localStorage.removeItem('rb.push.' + RB.S.me.id); }); await again(); await page.waitForSelector('.sheet.in #pa'); await page.click('#pa-on'); await page.waitForSelector('.toast:has-text("Permission denied")'); await noSheet(page); assert.equal(saves(), 0); ok('P10 «Più tardi» e «Non consentire»: l\'app va avanti e non insiste');
  await ctx.close();
  ({ ctx, page, log } = await open('socio', true, null, { permission: 'granted' })); await until(() => saves() === 1, 'P11 già consentite: non attivate da sole'); assert.equal(await page.locator('#pa').count(), 0); ok('P11 già consentite sul telefono: attive da sole');
  await ctx.close(); await browser.close();
  return { res, errors };
}

(async () => {
  const arg = process.argv[2] || 'all';
  const list = arg === 'all' ? Object.keys(DEVICES).filter(d => NATIVE || !/Safari|Firefox/.test(d)) : [arg];
  let fail = 0; const rows = [];
  for (const d of list) {
    try { const { res, errors } = await run(d); if (errors.length) { fail++; rows.push(`FAIL  ${d}: errori console\n   ` + errors.slice(0, 3).join('\n   ')); } else rows.push(`OK    ${d} (${DEVICES[d]}): ${res.length} controlli\n   ` + res.join('\n   ')); }
    catch (e) { fail++; rows.push(`FAIL  ${d}: ${String(e.message).split('\n').slice(0, 6).join(' | ')}`); }
  }
  console.log(rows.join('\n')); console.log(fail ? `PROBLEMI ${fail}` : 'TUTTI OK'); process.exit(fail ? 1 : 0);
})();
