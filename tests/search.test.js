// 6.6.0: ricerca globale. Lente sempre visibile nella barra in alto, risultati per Sezioni / Run / Soci / Domande frequenti, apertura diretta.
// Uso: node search.test.js [nomeDispositivo|all]   Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (CI)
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
  async function open(who) {
    const ctx = await browser.newContext(Object.assign({}, opts, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' }));
    const page = await ctx.newPage(), log = [];
    await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.route('**/photon.komoot.io/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"features":[]}', headers: { 'access-control-allow-origin': '*' } }));
    await page.route('**/nominatim.openstreetmap.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } }));
    await page.route('**/router.project-osrm.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ duration: 3600, distance: 90000 }] }), headers: { 'access-control-allow-origin': '*' } }));
    await page.addInitScript(() => { try { localStorage.setItem('rb.tour', '1'); localStorage.setItem('rb.hint', '1'); } catch (e) {} });
    page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|CORS request did not succeed|access control checks|Navigated away from page/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
    backend(page, log, who);
    await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home].on'); await page.waitForSelector('#h-notices');
    return { ctx, page };
  }
  const SH = '.sheet.in:has(#gs)';
  /* attesa con nome del passo: in CI si vede subito quale controllo non è arrivato */
  const until = (page, label, fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 }).catch(() => assert.fail(label + ': attesa scaduta'));
  const opened = (page, label, txt) => until(page, label, t => [...document.querySelectorAll('.sheet.in')].some(s => !s.querySelector('#gs') && s.textContent.includes(t)), txt);
  async function search(page, q) {
    if (!await page.locator(SH).count()) { await page.click('#gs-btn'); await page.waitForSelector(SH); }
    await page.fill('#gs-q', q);
  }
  const groupTitles = (page, key) => page.$$eval(`${SH} [data-gs=${key}] .gs-r .rt b`, x => x.map(e => e.textContent));
  async function closeAll(page) { while (await page.locator('.sheet.in').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(350); } }

  /* ---------- direttivo ---------- */
  let { ctx, page } = await open('staff');
  /* S1. lente sempre visibile, in ogni scheda, dentro lo schermo e senza coprire nome o SOS */
  for (const tb of ['home', 'run', 'altro']) {
    await page.click(`.tab[data-tab=${tb}]`); await page.waitForSelector(`.tab[data-tab=${tb}].on`);
    const b = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { f: r('#gs-btn'), s: r('#sos-btn'), w: r('#who'), vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth }; });
    assert(b.f.width >= 44 && b.f.height >= 44, 'S1 lente troppo piccola ' + JSON.stringify(b.f));
    assert(b.f.left >= b.w.right - 1 && b.f.right <= b.s.left + 1 && b.s.right <= b.vw + 1, `S1 ${tb}: lente sovrapposta o fuori schermo ` + JSON.stringify(b));
    assert(b.sw <= b.vw + 1, `S1 ${tb}: scroll orizzontale`);
  }
  ok('S1 lente visibile in ogni scheda');
  /* S2. si apre con il campo attivo e il suggerimento */
  await page.click('#gs-btn'); await page.waitForSelector(SH);
  if (!/iPad|iPhone|Pixel/.test(devName)) assert(await page.evaluate(() => document.activeElement && document.activeElement.id === 'gs-q'), 'S2 campo non attivo');
  await page.fill('#gs-q', 'c'); assert(await page.locator(`${SH} .empty`).count() === 1 && !(await page.locator(`${SH} .gs-r`).count()), 'S2 una lettera non deve cercare');
  ok('S2 apertura e minimo 2 lettere');
  /* S3. Run per titolo, per luogo di ritrovo, senza accenti/maiuscole; bozza visibile allo staff */
  await search(page, 'CASTELLI'); assert.deepEqual(await groupTitles(page, 'run'), ['Giro dei Castelli'], 'S3 titolo');
  await search(page, 'fungo eur'); assert.deepEqual(await groupTitles(page, 'run'), ['Giro dei Castelli'], 'S3 ritrovo');
  await search(page, 'abruzzo'); assert.deepEqual(await groupTitles(page, 'run'), ['Bozza Abruzzo'], 'S3 bozza staff');
  await search(page, 'giro bracciano'); assert.equal((await groupTitles(page, 'run')).length, 0, 'S3 tutte le parole devono comparire');
  assert(await page.evaluate(() => RB.searchHit(RB.searchNorm('Citta Nicolo').split(' '), 'Città di Nicolò')), 'S3 accenti');
  ok('S3 Run per titolo, ritrovo, accenti');
  /* S4. apertura diretta del Run: la ricerca si chiude */
  await search(page, 'castelli'); await page.click(`${SH} [data-gs=run] .gs-r`);
  await until(page, 'S4 ricerca chiusa', () => !document.querySelector('.sheet.in #gs'));
  await opened(page, 'S4 Run aperto', 'Giro dei Castelli');
  await closeAll(page); ok('S4 apre il Run');
  /* S5. soci per cognome o nome, apre la scheda */
  await search(page, 'rossi'); assert.deepEqual(await groupTitles(page, 'soci'), ['Rossi Mario'], 'S5 cognome');
  await search(page, 'mario'); assert.deepEqual(await groupTitles(page, 'soci'), ['Rossi Mario'], 'S5 nome');
  await page.click(`${SH} [data-gs=soci] .gs-r`);
  await opened(page, 'S5 scheda socio aperta', 'Mario');
  await closeAll(page); ok('S5 soci');
  /* S6. sezioni: porta alla scheda */
  await search(page, 'meteo'); assert((await groupTitles(page, 'sez')).includes('Meteo'), 'S6 sezione Meteo');
  await page.click(`${SH} [data-gs=sez] .gs-r`); await page.waitForSelector('.tab[data-tab=meteo].on');
  await search(page, 'nuovo run'); assert((await groupTitles(page, 'sez')).includes('Nuovo Run'), 'S6 Nuovo Run per lo staff');
  await closeAll(page); ok('S6 sezioni');
  /* S7. domande frequenti: apre l'Aiuto con la risposta già aperta */
  await search(page, 'iscrivo'); const fq = await groupTitles(page, 'faq'); assert(fq.includes('Come mi iscrivo a un Run?'), 'S7 faq ' + fq);
  await page.click(`${SH} [data-gs=faq] .gs-r`); await page.waitForSelector('.sheet.in #help details[open]');
  assert.equal(await page.inputValue('#help-q'), 'Come mi iscrivo a un Run?', 'S7 domanda nel campo');
  await closeAll(page); ok('S7 domande frequenti');
  /* S8. nessun risultato */
  await search(page, 'zzzqqq'); assert.equal(await page.locator(`${SH} .gs-r`).count(), 0); assert(await page.locator(`${SH} .empty`).count() === 1, 'S8 vuoto');
  ok('S8 nessun risultato');
  /* S9. aggancio per altre sezioni (es. Shopping) e «Mostra altri» */
  await closeAll(page);
  await page.evaluate(() => { window.__shop = 0; RB.searchAdd(w => ({ title: 'Shopping', items: w.indexOf('maglia') >= 0 ? [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ title: 'Maglia ' + n, icon: 'store', go: () => { window.__shop = n; } })) : [] })); });
  await search(page, 'maglia');
  assert.equal(await page.locator(`${SH} [data-gs=p0] .gs-r`).count(), 5, 'S9 massimo 5');
  await page.click(`${SH} [data-gs=p0] .row.act`); assert.equal(await page.locator(`${SH} [data-gs=p0] .gs-r`).count(), 8, 'S9 mostra altri');
  await page.click(`${SH} [data-gs=p0] .gs-r >> nth=7`); assert.equal(await page.evaluate(() => window.__shop), 8, 'S9 apertura');
  ok('S9 aggancio Shopping');
  /* S10. Invio apre il primo risultato */
  await search(page, 'castelli'); await page.press('#gs-q', 'Enter');
  await opened(page, 'S10 Invio apre il Run', 'Giro dei Castelli');
  await closeAll(page); ok('S10 Invio');
  await ctx.close();

  /* ---------- socio (vista semplice) ---------- */
  ({ ctx, page } = await open('socio'));
  await page.waitForSelector('#gs-btn');
  await search(page, 'abruzzo'); assert.equal(await page.locator(`${SH} .gs-r`).count(), 0, 'SO bozza visibile al socio');
  await search(page, 'nuovo run'); assert(!(await groupTitles(page, 'sez')).includes('Nuovo Run'), 'SO Nuovo Run al socio');
  await search(page, 'chapter'); assert((await groupTitles(page, 'sez')).includes('Il Chapter'), 'SO Il Chapter');
  await page.click(`${SH} [data-gs=sez] .gs-r:has-text("Il Chapter")`); await page.waitForSelector('.sheet.in #chapter');
  await closeAll(page);
  await search(page, 'verdi'); assert.deepEqual(await groupTitles(page, 'soci'), ['Verdi Laura'], 'SO soci');
  ok('SO socio: permessi rispettati');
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
