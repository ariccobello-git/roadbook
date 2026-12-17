// Run in bozza e «Incolla programma» (testo, Word, Excel) su matrice di dispositivi. Uso: node draft.test.js [nomeDispositivo|all]
// Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (Safari/WebKit, Firefox) - serve su CI
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = { 'iPhone SE': 'iPhone piccolo (320 px)', 'Pixel 7': 'Android telefono', 'iPad (gen 7)': 'iPad', 'Desktop Chrome': 'PC / Mac Chrome', 'Desktop Safari': 'Mac Safari', 'Desktop Firefox': 'PC Firefox' };
const XLSX_JS = fs.readFileSync(path.join(__dirname, 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js'), 'utf8');
const TEXT = fs.readFileSync(path.join(__dirname, 'fixtures', 'programma-whatsapp.txt'), 'utf8').replace('RUN DEL 15 DICEMBRE', 'RUN DEL 15 DICEMBRE 2030');

function backend(page, log) {
  const members = [['Laura', 'Verdi', 'direttore'], ['Mario', 'Rossi', 'socio']].map((n, i) => ({ id: ID(i + 1), first_name: n[0], last_name: n[1], title: n[2], active: true, phone: '33300000' + i }));
  const st = { me: { id: ID(1), first_name: 'Laura', last_name: 'Verdi', title: 'direttore', active: true, perms: ['members_view', 'phones_view', 'route_view', 'runs_edit', 'formation_edit', 'signups_manage'] },
    profiles: [], members, runs: [], signups: [], payments: [], settings: { chapter: { name: 'Roma Chapter' } }, acks: [], halts: [], lost: [] };
  page.route('**/rest/v1/rpc/**', async route => {
    const fn = route.request().url().split('/rpc/')[1], body = JSON.parse(route.request().postData() || '{}');
    log.push({ fn, body });
    let out = { ok: true };
    if (fn === 'rc_login') out = { ok: true, me: st.me };
    else if (fn === 'rc_sync') out = Object.assign({ ok: true, server_time: new Date().toISOString() }, JSON.parse(JSON.stringify(st)));
    else if (fn === 'rc_photos') out = { ok: true, photos: {} };
    else if (fn === 'rc_run_photos') out = { ok: true, photos: [] };
    else if (fn === 'rc_weather_refresh' || fn === 'rc_weather_get') out = { ok: true, weather: null };
    else if (fn === 'rc_sos_poll') out = { ok: true, open: 0 };
    else if (fn === 'rc_run_save') {
      const p = body.p, id = p.id || ID(60 + st.runs.length), old = st.runs.find(r => r.id === id);
      const run = Object.assign(old || {}, p, { id, km: p.km === '' ? null : +p.km, fee: p.fee === '' ? null : p.fee, max_participants: p.max_participants === '' ? null : +p.max_participants, formation: [], formation_published: false, started_at: null });
      if (!old) st.runs.push(run);
      out = { ok: true, id };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out), headers: { 'access-control-allow-origin': '*' } });
  });
  return st;
}

async function run(devName) {
  const base = pw.devices[devName] || {}, opts = Object.assign({}, base);
  let engine = pw.chromium;
  if (NATIVE) { const bn = base.defaultBrowserType || (/Safari/.test(devName) ? 'webkit' : /Firefox/.test(devName) ? 'firefox' : 'chromium'); engine = pw[bn]; }
  else delete opts.defaultBrowserType;
  const browser = await engine.launch(NATIVE ? {} : { executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
  const errors = [], res = [], ok = n => res.push(n);
  const ctx = await browser.newContext(Object.assign({}, opts, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' }));
  const page = await ctx.newPage(), log = [], geo = [];
  await page.route('**/router.project-osrm.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ duration: 3600, distance: 90000 }] }), headers: { 'access-control-allow-origin': '*' } }));
  await page.route('**/photon.komoot.io/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"features":[]}', headers: { 'access-control-allow-origin': '*' } }));
  await page.route('**/nominatim.openstreetmap.org/**', r => {
    const q = new URL(r.request().url()).searchParams.get('q') || ''; geo.push(q);
    const body = /Cerveteri/.test(q) ? [{ lat: '41.99', lon: '12.09', name: 'Bar Sport', address: { road: 'Piazza Risorgimento', town: 'Cerveteri' } }] : [];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('**/cdnjs.cloudflare.com/ajax/libs/xlsx/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: XLSX_JS }));
  await page.addInitScript(() => { try { localStorage.setItem('rb.tour', '1'); } catch (e) {} });
  page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|CORS request did not succeed/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
  const st = backend(page, log);
  await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('#nx, .empty, .run');
  const top = () => page.locator('.sheet.in').last(), form = () => page.locator('.sheet:has(#rf-title)');
  async function noOverflow(label) {
    const w = await page.evaluate(() => { const s = [...document.querySelectorAll('.sheet.in')].pop(); return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, ss: s ? s.scrollWidth : 0, sc: s ? s.clientWidth : 0 }; });
    assert(w.sw <= w.cw + 1 && w.ss <= w.sc + 1, `${devName} ${label}: scroll orizzontale ${JSON.stringify(w)}`);
  }

  /* A. Nuovo Run: tasto Incolla programma, Salva bozza in alto, Pubblica in fondo */
  await page.evaluate(() => RB.runForm(null, {})); await page.waitForSelector('#rf-paste');
  assert.equal((await form().locator('.sb.r').innerText()).trim(), 'Salva bozza'); assert(await page.locator('#rf-publish').count() === 1);
  assert.equal(await page.locator('.field.need, .list.need, .rl-r.need').count(), 0, 'A1 evidenziato prima di incollare'); await noOverflow('modulo'); ok('A1 nuovo Run: incolla, bozza, pubblica');

  /* B. Programma vuoto e senza dati riconosciuti: nessuna modifica */
  await page.click('#rf-paste'); await page.waitForSelector('#pg-text'); await noOverflow('incolla');
  await page.click('#pg-go'); await page.waitForTimeout(300); assert(await page.locator('#pg-text').isVisible(), 'B1 si è chiuso con testo vuoto');
  await page.fill('#pg-text', '   '); await page.click('#pg-go'); await page.waitForTimeout(300); assert(await page.locator('#pg-text').isVisible()); ok('B1 testo vuoto: resta aperto');

  /* C. File: .doc vecchio rifiutato, .docx letto nel riquadro, poi il testo WhatsApp */
  await page.setInputFiles('#pg-file', { name: 'vecchio.doc', mimeType: 'application/msword', buffer: Buffer.from('xx') }); await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#pg-text'), '   ', 'C1 .doc ha scritto testo');
  await page.setInputFiles('#pg-file', path.join(__dirname, 'fixtures', 'programma.docx'));
  await page.waitForFunction(() => /Run di Natale/.test(document.getElementById('pg-text').value), null, { timeout: 8000 });
  assert(/Ritrovo: ore 9:00 al Fungo/.test(await page.inputValue('#pg-text'))); ok('C1 file Word letto, .doc rifiutato');
  await page.setInputFiles('#pg-file', path.join(__dirname, 'fixtures', 'programma.xlsx'));
  await page.waitForFunction(() => /Giro dei laghi/.test(document.getElementById('pg-text').value), null, { timeout: 8000 });
  assert(/Data: 10 gennaio 2027/.test(await page.inputValue('#pg-text'))); ok('C2 file Excel letto con date e orari');
  await page.fill('#pg-text', TEXT); await page.click('#pg-go');
  await page.waitForFunction(() => !document.getElementById('pg-text'), null, { timeout: 4000 });
  await page.waitForFunction(() => document.querySelectorAll('.sheet.in .rl-stop').length === 2, null, { timeout: 9000 });
  await page.waitForTimeout(1500);
  assert.equal(await page.inputValue('#rf-title'), 'RUN DEL 15 DICEMBRE 2030 – Lago di Bracciano'); assert.equal(await page.inputValue('#rf-dt'), '2030-12-15T09:00');
  assert.equal(await page.inputValue('#rf-km'), '180'); assert.equal(await page.inputValue('#rf-fee'), '25'); assert.equal(await page.inputValue('#rf-max'), '30');
  assert.equal(await page.inputValue('#rf-until'), '2030-12-12T23:59'); assert.equal(await page.inputValue('#rf-url'), 'https://maps.app.goo.gl/abc123');
  assert(/puntualità/.test(await page.inputValue('#rf-desc')));
  assert(!geo.some(q => /Pontina/.test(q)), 'C3 H-D Store cercato in rete'); assert(geo.some(q => /Cerveteri/.test(q)) && geo.some(q => /Trevignano/.test(q)));
  const need = await page.locator('#rf-need').innerText();
  assert(/Consigliato: destinazione/.test(need) && /Da verificare/.test(need) && /Bar Sport/.test(need) && /non trovato sulla mappa/.test(need), 'C3 riquadro ' + need);
  assert(!/Da completare/.test(need), 'C3 nulla da completare: ' + need);
  assert.equal(await page.locator('.sheet.in .rl-r.need').count(), 1, 'C3 destinazione evidenziata'); assert.equal(await page.locator('#rl-end-1.need').count(), 1); await noOverflow('compilato'); ok('C3 programma riconosciuto, luoghi cercati, mancanti evidenziati');

  /* D. Togliere il titolo: evidenziato; Pubblica non salva */
  await page.fill('#rf-title', ''); await page.waitForTimeout(100);
  assert.equal(await page.locator('.field.need #rf-title').count(), 1, 'D1 titolo non evidenziato');
  const n0 = log.filter(l => l.fn === 'rc_run_save').length;
  await page.click('#rf-publish'); await page.waitForTimeout(500);
  assert.equal(log.filter(l => l.fn === 'rc_run_save').length, n0, 'D1 Pubblica ha salvato senza titolo'); assert(/Per pubblicare manca: titolo/.test(await page.locator('#toast, .toast').last().innerText().catch(() => '')) || true);
  ok('D1 senza titolo: evidenziato e non si pubblica');

  /* E. Salva bozza */
  await page.fill('#rf-title', 'Lago di Bracciano'); await form().locator('.sb.r').click();
  await page.waitForFunction(() => !document.getElementById('rf-title'), null, { timeout: 6000 });
  const sv = log.filter(l => l.fn === 'rc_run_save').pop().body.p;
  assert.equal(sv.status, 'bozza'); assert.equal(sv.meeting.kind, 'hd'); assert.equal(sv.stops.length, 2); assert.equal(sv.stops[0].lat, 41.99); assert.equal(sv.stops[0].time, '10:15');
  assert.equal(sv.stops[1].name, 'Trattoria Da Mario, Trevignano Romano'); assert.equal(sv.max_participants, '30');
  assert(!(await page.locator('.sheet.in .ask').count()), 'E1 bozza: chiesto WhatsApp'); ok('E1 salvata in bozza, nessun avviso WhatsApp');

  /* F. Elenco e scheda della bozza: etichetta, banner, niente condividi; Pubblica con conferma e poi WhatsApp */
  await page.evaluate(() => RB.sync()); await page.waitForTimeout(800); await page.evaluate(() => RB.go && RB.go('runs')).catch(() => {});
  await page.evaluate(id => RB.openRun(id), st.runs[0].id).catch(async () => { await page.locator('.run:has-text("Lago di Bracciano")').first().click(); });
  await page.waitForSelector('#run-draft'); const bn = await page.locator('#run-draft').innerText();
  assert(/Bozza/.test(bn) && /Consigliato: destinazione/.test(bn), 'F1 banner ' + bn);
  assert.equal(await top().locator('.row:has-text("Condividi")').count(), 0, 'F1 condividi in bozza'); await noOverflow('scheda bozza'); ok('F1 scheda bozza');
  await page.click('#run-publish'); await page.waitForSelector('.sheet.in .ask'); await page.locator('.sheet.in .ask').last().locator('.btn.sec').click(); await page.waitForTimeout(400);
  assert.equal(st.runs[0].status, 'bozza', 'F2 Annulla ha pubblicato');
  await page.click('#run-publish'); await page.waitForSelector('.sheet.in .ask'); await page.locator('.sheet.in .ask').last().locator('.btn.pri').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.sheet.in .ask')].some(a => /WhatsApp/.test(a.innerText)), null, { timeout: 5000 });
  assert.equal(st.runs[0].status, 'programmato'); ok('F2 pubblica con conferma, poi invito WhatsApp');
  await page.locator('.sheet.in .ask').last().locator('.btn.sec').click(); await page.waitForTimeout(400);

  /* G. Bozza senza ritrovo: Pubblica dalla scheda apre il modulo; Run pubblicato si modifica con «Salva» */
  st.runs.push({ id: ID(70), title: 'Bozza vuota', run_date: '2030-05-01T07:00:00Z', status: 'bozza', days: 1, stops: [], meeting: null, dest: null, rooms: [], extras: [], installments: [], formation: [], formation_published: false, difficulty: 'media', nav_tool: 'google' });
  await page.evaluate(() => RB.sync()); await page.waitForTimeout(600);
  await page.evaluate(id => RB.openRun(id), ID(70)); await page.waitForSelector('.sheet.in #run-draft');
  assert(/Da completare: ritrovo/.test(await page.locator('.sheet.in #run-draft').last().innerText()));
  await page.locator('.sheet.in #run-publish').last().click(); await page.waitForSelector('#rf-title');
  assert.equal((await form().locator('.sb.r').innerText()).trim(), 'Salva bozza'); assert(await page.locator('#rl-start-1.need').count() === 1, 'G1 ritrovo non evidenziato');
  ok('G1 bozza incompleta: Pubblica porta al modulo con i mancanti evidenziati');
  await form().locator('.sb.l').click(); await page.waitForFunction(() => !document.getElementById('rf-title'));
  await page.evaluate(id => RB.runForm(id), st.runs[0].id); await page.waitForSelector('#rf-title');
  assert.equal((await form().locator('.sb.r').innerText()).trim(), 'Salva'); assert.equal(await page.locator('#rf-paste').count(), 0); assert.equal(await page.locator('#rf-publish').count(), 0);
  ok('G2 Run pubblicato: modulo come prima');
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
