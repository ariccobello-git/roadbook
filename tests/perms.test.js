// 7.2.0: permesso avvisi (Segretario), percorso condiviso con i soci, partenza del Presidente, bozze degli avvisi.
// Uso: node perms.test.js [nomeDispositivo|all]   Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (CI)
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const { backend } = require('./home.test.js');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = { 'iPhone SE': 'iPhone piccolo (320 px)', 'Pixel 7': 'Android telefono', 'iPad (gen 7)': 'iPad', 'Desktop Chrome': 'PC / Mac Chrome', 'Desktop Safari': 'Mac Safari', 'Desktop Firefox': 'PC Firefox' };

async function run(devName) {
  const base = pw.devices[devName] || {}, opts = Object.assign({}, base);
  let engine = pw.chromium;
  if (NATIVE) { const bn = base.defaultBrowserType || (/Safari/.test(devName) ? 'webkit' : /Firefox/.test(devName) ? 'firefox' : 'chromium'); engine = pw[bn]; }
  else delete opts.defaultBrowserType;
  const browser = await engine.launch(NATIVE ? {} : { executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
  const errors = [], res = [], ok = n => res.push(n);
  async function open(title, perms, change) {
    const ctx = await browser.newContext(Object.assign({}, opts, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' }));
    const page = await ctx.newPage();
    await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.addInitScript(() => { try { localStorage.setItem('rb.tour', '1'); localStorage.setItem('rb.hint', '1'); } catch (e) {} });
    page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|CORS request did not succeed|access control checks|Navigated away from page/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
    const st = backend(page, [], 'socio');
    Object.assign(st.me, { title, perms }); Object.assign(st.members[1], { title });
    if (!st.profiles.some(p => p.key === title)) st.profiles.push({ key: title, name: title, perms, builtin: true, in_direttivo: true, rank: 3 });
    if (change) change(st);
    await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home].on'); await page.waitForSelector('#h-notices');
    return { ctx, page };
  }
  const tools = async page => { await page.evaluate(() => { RB.ui.tab = 'altro'; RB.render(); }); await page.waitForSelector('#x-tools'); return page.locator('#x-tools').innerText(); };
  const route = st => { Object.assign(st.runs[0], { route_public: true, stops: [{ name: 'Frascati centro', addr: 'Frascati', kind: 'bar', day: 1, time: '10:00', lat: 41.8, lng: 12.68 }], dest: { name: 'Nemi', addr: 'Nemi', kind: 'altro', lat: 41.72, lng: 12.72 } }); };

  /* P1. Il Segretario pubblica avvisi ma non crea Run */
  let { ctx, page } = await open('segretario', ['members_view', 'notices_manage']);
  let txt = await tools(page);
  assert(/Avvisi/.test(txt), 'P1 il Segretario non trova Avvisi'); assert(!/Importa/.test(txt), 'P1 il Segretario vede l\'importazione dei Run');
  await page.click('#x-tools .row:has-text("Avvisi")'); await page.click('#nt-new'); await page.waitForSelector('#nt-t');
  await page.fill('#nt-t', 'Assemblea dei soci'); await page.waitForFunction(() => RB.drafts.list().length === 1, null, { timeout: 5000 });
  /* chi scrive nell'istante in cui il foglio si apre non perde la bozza */
  assert(await page.evaluate(() => { RB.noticeEdit(null); const e = [...document.querySelectorAll('#nt-t')].pop(); e.value = 'Scritto subito'; e.dispatchEvent(new Event('input', { bubbles: true })); return new Promise(r => setTimeout(() => r(RB.drafts.list().some(d => d.title === 'Scritto subito')), 300)); }), 'P1 bozza persa se si scrive subito');
  ok('P1 Segretario: avvisi e bozze sì, Run no'); await ctx.close();

  /* P2. Il socio non gestisce avvisi e vede le tappe solo se il percorso è condiviso */
  ({ ctx, page } = await open('socio', ['members_view'], route));
  await page.evaluate(() => { RB.ui.tab = 'altro'; RB.render(); }); await page.waitForSelector('#me-list');
  assert.equal(await page.locator('#x-tools').count(), 0, 'P2 il socio vede gli strumenti di gestione');
  await page.evaluate(id => RB.openRun(id), ID(50)); await page.waitForSelector('.sheet.in .tl');
  assert(/Frascati centro/.test(await page.locator('.sheet.in .tl').innerText()), 'P2 tappe condivise non visibili');
  ok('P2 Socio: tappe del percorso condiviso, niente gestione avvisi'); await ctx.close();

  /* P3. All'ora di ritrovo il Presidente trova «Fai partire», l'Head Road Captain non incaricato no */
  for (const [title, want] of [['presidente', 1], ['head_road_captain', 0]]) {
    ({ ctx, page } = await open(title, ['members_view', 'route_view', 'runs_edit', 'notices_manage'], st => { st.runs[0].run_date = new Date(Date.now() + 60000).toISOString(); }));
    assert.equal(await page.evaluate(id => RBL.canStart(RB.S.me, RB.run(id)) && !!RBL.startPhase(RB.run(id)) ? 1 : 0, ID(50)), want, 'P3 partenza ' + title);
    await page.evaluate(id => RB.openRun(id), ID(50)); await page.waitForSelector('.sheet.in .list');
    assert.equal(await page.locator('.sheet.in .start-btn').count(), want, 'P3 pulsante ' + title); await ctx.close();
  }
  ok('P3 Presidente: può far partire il Run');
  await browser.close();
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('✓ ' + devName + ' (' + DEVICES[devName] + '): ' + res.join(' · '));
}
if (require.main === module) (async () => {
  const a = process.argv[2] || 'iPhone SE', list = a === 'all' ? Object.keys(DEVICES) : [a];
  for (const d of list) await run(d);
  console.log('TUTTI OK');
})().catch(e => { console.error(e); process.exit(1); });
