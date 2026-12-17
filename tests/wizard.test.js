// Procedura guidata "Nuovo Run" (5.7.0) su matrice di dispositivi. Uso: node wizard.test.js [nomeDispositivo|all]
// Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (Safari/WebKit, Firefox) - serve su CI
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = { 'iPhone SE': 'iPhone piccolo (320 px)', 'Pixel 7': 'Android telefono', 'iPad (gen 7)': 'iPad', 'Desktop Chrome': 'PC / Mac Chrome', 'Desktop Safari': 'Mac Safari', 'Desktop Firefox': 'PC Firefox' };

function backend(page, log) {
  const st = { me: { id: ID(1), first_name: 'Laura', last_name: 'Verdi', title: 'direttore', active: true, perms: ['members_view', 'phones_view', 'route_view', 'runs_edit', 'formation_edit', 'signups_manage'] },
    profiles: [], members: [{ id: ID(1), first_name: 'Laura', last_name: 'Verdi', title: 'direttore', active: true }], runs: [], signups: [], payments: [], settings: { chapter: { name: 'Roma Chapter' } }, acks: [], halts: [], lost: [] };
  page.route('**/rest/v1/rpc/**', async route => {
    const fn = route.request().url().split('/rpc/')[1], body = JSON.parse(route.request().postData() || '{}');
    log.push({ fn, body });
    let out = { ok: true };
    if (fn === 'rc_login') out = { ok: true, me: st.me };
    else if (fn === 'rc_sync') out = Object.assign({ ok: true, server_time: new Date().toISOString() }, JSON.parse(JSON.stringify(st)));
    else if (/photos/.test(fn)) out = { ok: true, photos: [] };
    else if (/weather/.test(fn)) out = { ok: true, weather: null };
    else if (fn === 'rc_sos_poll') out = { ok: true, open: 0 };
    else if (fn === 'rc_run_save') { const id = body.p.id || ID(60 + st.runs.length); st.runs.push(Object.assign({}, body.p, { id })); out = { ok: true, id }; }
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
  const errors = [], res = [], ok = n => { res.push(n); };
  const ctx = await browser.newContext(Object.assign({}, opts, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' }));
  const page = await ctx.newPage(), log = [];
  await page.route('**/router.project-osrm.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"code":"Ok","routes":[]}', headers: { 'access-control-allow-origin': '*' } }));
  await page.route('**/photon.komoot.io/**', r => {
    const q = new URL(r.request().url()).searchParams.get('q') || '';
    const feats = /frascati/i.test(q) ? [{ geometry: { coordinates: [12.68, 41.81] }, properties: { name: 'Bar Centrale', street: 'Piazza Roma', city: 'Frascati' } }] : [];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: feats }), headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route('**/nominatim.openstreetmap.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } }));
  await page.addInitScript(() => { try { localStorage.setItem('rb.tour', '1'); } catch (e) {} });
  page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|CORS request did not succeed/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
  const st = backend(page, log);
  try {
  await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('#nx, .empty, .run');
  const top = () => page.locator('.sheet.in').last();
  async function noOverflow(label) {
    const w = await page.evaluate(() => { const s = [...document.querySelectorAll('.sheet.in')].pop(); return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, ss: s ? s.querySelector('.sbody').scrollWidth : 0, sc: s ? s.querySelector('.sbody').clientWidth : 0 }; });
    assert(w.sw <= w.cw + 1 && w.ss <= w.sc + 1, `${devName} ${label}: scroll orizzontale ${JSON.stringify(w)}`);
  }
  const prog = () => page.locator('.wiz-prog span').innerText();
  async function next() { const p = await prog(); await page.click('#wz-next'); await page.waitForFunction(x => { const e = document.querySelector('.wiz-prog span'); return e && e.textContent !== x; }, p, { timeout: 8000 }); }
  async function toSummary() { let guard = 0; while ((await prog()) !== 'Passo 5 di 5' && guard++ < 8) await next(); await page.waitForSelector('#wz-publish'); }

  /* A. Il menu Nuovo Run offre la procedura guidata */
  await page.click('button[aria-label="Nuovo Run"]'); await page.waitForSelector('.sheet.in .row.act');
  assert.equal(await page.locator('.sheet.in .row.act:has-text("Procedura guidata")').count(), 1);
  assert.equal(await page.locator('.sheet.in .row.act:has-text("Modulo veloce")').count(), 0, 'senza Run passati niente copia; «da zero» presente');
  assert.equal(await page.locator('.sheet.in .row.act:has-text("da zero")').count(), 1);
  await noOverflow('menu'); ok('A menu con procedura guidata');

  /* B. Avvio guidata: passo 1 titolo, barra di avanzamento */
  await page.click('.sheet.in .row.act:has-text("Procedura guidata")'); await page.waitForSelector('#wz-title');
  assert.equal(await prog(), 'Passo 1 di 5'); assert.equal(await page.locator('#wz-next').count(), 1); assert.equal(await page.locator('#wz-back').innerText(), 'Annulla');
  await page.click('#wz-next'); await page.waitForTimeout(200); assert(await page.locator('#wz-title').isVisible(), 'B avanti senza titolo'); // bloccato
  await page.fill('#wz-title', 'Giro dei Castelli'); await noOverflow('titolo'); await page.click('#wz-next'); await page.waitForSelector('#wz-dt');
  assert.equal(await prog(), 'Passo 2 di 5'); ok('B passo 1: titolo obbligatorio, barra');

  /* C. Data e giorni */
  await page.click('.sheet:has(#wz-dt) .ib[aria-label="+"]'); await page.waitForFunction(() => document.getElementById('wz-days').textContent === '2');
  await noOverflow('data'); await page.click('#wz-next'); await page.waitForSelector('.rl-wrap'); assert.equal(await top().locator('.stt').innerText(), 'Il percorso');
  assert.equal(await page.locator('.sheet.in .rl-wrap').count(), 2, 'C un blocco del percorso per giorno'); ok('C passo 2: data e giorni');

  /* D. Percorso come linea unica: ritrovo con un tocco (H-D Store) */
  await page.click('#rl-start-1'); await page.waitForSelector('.pp'); await page.waitForTimeout(300);
  await page.locator('.sheet:has(.pp)').locator('.pp-def .btn', { hasText: 'H-D Store Roma' }).click(); await page.waitForTimeout(500);
  assert(/H-D Store Roma/.test(await page.locator('#rl-start-1').innerText())); await noOverflow('ritrovo'); ok('D passo 3: ritrovo in un tocco sulla linea');

  /* E. Tappe: «Aggiungi tappa» apre subito la ricerca (niente schede vuote); orario e giorno nel foglio della tappa */
  const stopsD1 = () => page.locator('.sheet.in .rl-wrap').first().locator('.rl-stop');
  async function addBar(q) {
    await page.click('#rl-add-1'); await page.waitForSelector('.pp'); await page.waitForTimeout(300);
    await page.locator('.sheet:has(.pp)').locator('#pp-q').fill(q); await page.locator('.sheet:has(.pp)').locator('.pp-sf button').click(); await page.waitForTimeout(700);
    await page.locator('.sheet:has(.pp)').locator('.pp-r', { hasText: 'Bar Centrale' }).click(); await page.waitForTimeout(300);
    await page.locator('.sheet:has(.pp)').locator('.sb.r').click(); await page.waitForSelector('.sheet:has(.pp)', { state: 'detached' }); await page.waitForTimeout(300);
  }
  async function setTime(i, v) {
    await stopsD1().nth(i).click(); await page.waitForSelector('#rl-time'); await page.waitForTimeout(300);
    const sh = page.locator('.sheet:has(#rl-time)'); /* non '.sheet.in' last(): durante l'animazione prenderebbe il foglio sotto */
    if (i === 0 && v === '10:30') { assert(await sh.locator('.seg button:has-text("Giorno 2")').count() === 1, 'E selettore giorno assente'); assert.equal(await sh.locator('.seg button.on').innerText(), 'Giorno 1'); }
    await page.fill('#rl-time', v); await sh.locator('.sb.r').click(); await page.waitForSelector('#rl-time', { state: 'detached' }); await page.waitForTimeout(300);
  }
  assert.equal(await stopsD1().count(), 0); await addBar('bar frascati');
  assert.equal(await stopsD1().count(), 1); assert(/ora\?/.test(await stopsD1().first().innerText()), 'E tappa senza orario');
  await setTime(0, '10:30'); assert(/10:30/.test(await stopsD1().first().innerText()));
  /* l'ordine lo decide chi crea il Run: un orario fuori ordine non sposta la tappa ma la segnala */
  await addBar('frascati'); await setTime(1, '09:00');
  assert.equal(await stopsD1().nth(1).locator('.rl-tm').innerText(), '⚠︎ 09:00', 'E la tappa non deve spostarsi da sola, segnata col triangolo');
  assert.equal(await page.locator('.sheet.in .rl-stop.rl-warn').count(), 1, 'E orario fuori ordine non segnalato'); assert.equal(await page.locator('.sheet.in .rl-whint').count(), 1);
  /* Riordina: frecce su/giù, ritrovo e arrivo fissi */
  await page.click('#rl-ord-1'); await page.waitForSelector('.rl-mv');
  assert(await page.locator('.rl-mv button').first().isDisabled(), 'E prima freccia su attiva');
  await page.locator('.sheet.in .rl-wrap').first().locator('.rl-mv button').nth(2).click(); await page.waitForTimeout(200);
  await page.click('#rl-ord-1'); await page.waitForTimeout(200);
  assert.deepEqual(await stopsD1().locator('.rl-tm').allInnerTexts(), ['09:00', '10:30'], 'E riordino'); assert.equal(await page.locator('.sheet.in .rl-stop.rl-warn').count(), 0);
  /* Elimina: subito, con «Annulla» per tornare indietro */
  await stopsD1().first().click(); await page.waitForSelector('#rl-del'); await page.waitForTimeout(250); await page.click('#rl-del');
  await page.waitForFunction(() => document.querySelectorAll('.sheet.in .rl-wrap')[0].querySelectorAll('.rl-stop').length === 1);
  await page.click('.toast-b'); await page.waitForFunction(() => document.querySelectorAll('.sheet.in .rl-wrap')[0].querySelectorAll('.rl-stop').length === 2);
  assert.equal(await stopsD1().first().locator('.rl-tm').innerText(), '09:00', 'E annulla rimette la tappa al suo posto');
  await stopsD1().first().click(); await page.waitForSelector('#rl-del'); await page.waitForTimeout(250); await page.click('#rl-del');
  await page.waitForFunction(() => document.querySelectorAll('.sheet.in .rl-wrap')[0].querySelectorAll('.rl-stop').length === 1);
  /* dove si dorme: l'arrivo del giorno 1 è il pernottamento; il giorno 2 parte da lì */
  assert(/Arrivo giorno 1/.test(await page.locator('#rl-end-1').innerText()), 'E dove si dorme assente');
  await page.click('#rl-end-1'); await page.waitForSelector('.pp'); await page.waitForTimeout(300);
  await page.locator('.sheet:has(.pp)').locator('#pp-q').fill('frascati hotel'); await page.locator('.sheet:has(.pp)').locator('.pp-sf button').click(); await page.waitForTimeout(700);
  await page.locator('.sheet:has(.pp)').locator('.pp-r', { hasText: 'Bar Centrale' }).click(); await page.waitForTimeout(300);
  await page.locator('.sheet:has(.pp)').locator('.sb.r').click(); await page.waitForSelector('.sheet:has(.pp)', { state: 'detached' }); await page.waitForTimeout(300);
  assert(/Bar Centrale/.test(await page.locator('#rl-end-1').innerText()), 'E pernottamento non salvato');
  assert(/Bar Centrale/.test(await page.locator('#rl-start-2').innerText()), 'E il giorno 2 deve partire dal pernottamento');
  await noOverflow('percorso'); ok('E percorso: aggiungi, orario, riordina, elimina con annulla, pernottamento');

  /* F. Destinazione saltabile */
  await page.click('#wz-next'); await page.waitForSelector('#wz-fee'); assert.equal(await prog(), 'Passo 4 di 5'); ok('F destinazione saltabile');

  /* G. Dettagli: quota, posti; e tutte le voci del Run (costi, km, percorso, incaricato, dove si dorme) */
  await page.fill('#wz-fee', '25'); await page.fill('#wz-max', '30'); await noOverflow('dettagli');
  /* costi: apro l'editor e aggiungo una sistemazione */
  await page.click('#wz-pay'); await page.waitForSelector('.sheet.in .pe-other');
  await page.locator('.sheet.in .pe-other').click(); await page.waitForSelector('.sheet.in .pe-room');
  await page.locator('.sheet.in .pe-room .pe-name').last().fill('Doppia'); await page.locator('.sheet.in .pe-room .pe-price').last().fill('80');
  await page.locator('.sheet.in .sb.r').last().click(); await page.waitForSelector('#wz-pay');
  assert(/sistemazioni/.test(await page.locator('#wz-pay').innerText()), 'G editor costi non salvato');
  /* km: non si scrivono, si calcolano dalle tappe (qui manca l'arrivo del giorno 2: non calcolabili) */
  assert.equal(await page.locator('#wz-km input').count(), 0, 'G campo km ancora scrivibile');
  assert(/I km si calcolano appena scegli partenza e arrivo/.test(await page.locator('#wz-km').innerText()), 'G km senza arrivo');
  const kmx = await page.evaluate(async () => { const A = { lat: 41.9, lng: 12.5 }, C = { lat: 42.1, lng: 12.5 };
    const x = await RB.geo.runKm({ days: 1, meeting: A, dest: C, stops: [] }), p = await RB.geo.withTimes({ days: 1, meeting: { ...A }, dest: { ...C }, stops: [], km: '' });
    return { km: x.km, road: x.road, est: RBL.runKm({ days: 1, meeting: A, dest: C }), saved: p.km }; });
  assert(kmx.km > 20 && kmx.km === kmx.est && kmx.road === false && kmx.saved === String(kmx.est), 'G km in linea d\'aria se OSRM non risponde ' + JSON.stringify(kmx));
  /* percorso visibile ai soci, link */
  await page.locator('.sheet.in .row:has-text("Condividi il percorso") .sw').click();
  await page.fill('#wz-url', 'https://maps.google.com/?q=castelli');
  /* orario di partenza del giorno 2 (più giorni) */
  await page.locator('.sheet.in input[data-day="2"]').fill('08:30');
  await page.click('#wz-next'); await page.waitForSelector('#wz-publish'); assert.equal(await prog(), 'Passo 5 di 5'); ok('G passo 4: tutte le voci del Run');

  /* H. Riepilogo: valori leggibili, tocco su una riga per modificare */
  const sum = await page.locator('.sheet.in').last().innerText();
  assert(/Giro dei Castelli/.test(sum) && /H-D Store Roma/.test(sum) && /Bar Centrale/.test(sum) && /25,00/.test(sum) && /2 giorni/.test(sum), 'H riepilogo ' + sum.replace(/\n+/g, ' | ').slice(0, 200));
  await page.locator('.sheet.in .row:has-text("Giro dei Castelli")').click(); await page.waitForSelector('#wz-title'); assert.equal(await page.inputValue('#wz-title'), 'Giro dei Castelli');
  await page.fill('#wz-title', 'Giro dei Castelli Romani');
  await toSummary(); assert(/Giro dei Castelli Romani/.test(await page.locator('.sheet.in').last().innerText())); ok('H riepilogo leggibile, modifica da una riga');

  /* I. Pubblica: salva pubblicato e propone WhatsApp */
  await page.click('#wz-publish'); await page.waitForFunction(() => [...document.querySelectorAll('.sheet.in .ask')].some(a => /WhatsApp/.test(a.innerText)), null, { timeout: 5000 });
  const sv = log.filter(l => l.fn === 'rc_run_save').pop().body.p;
  assert.equal(sv.status, 'programmato'); assert.equal(sv.title, 'Giro dei Castelli Romani'); assert.equal(sv.days, 2); assert.equal(sv.meeting.kind, 'hd'); assert.equal(sv.fee, '25'); assert.equal(sv.max_participants, '30');
  /* tutte le voci del Run arrivano al salvataggio */
  assert.equal(sv.km, '', 'I km non calcolabili senza arrivo'); assert.equal(sv.route_public, true, 'I percorso ai soci'); assert.equal(sv.route_url, 'https://maps.google.com/?q=castelli', 'I link percorso');
  assert.equal(sv.rooms.length, 1, 'I sistemazioni'); assert.equal(sv.rooms[0].name, 'Doppia'); assert.equal(sv.rooms[0].price, '80');
  assert.equal(sv.day_starts['2'], '08:30', 'I orario giorno 2');
  const sleepStop = sv.stops.filter(s => s.end); assert.equal(sleepStop.length, 1, 'I dove si dorme'); assert.equal(sleepStop[0].day, 1);
  const normStop = sv.stops.filter(s => !s.end); assert.equal(normStop.length, 1, 'I tappa'); assert.equal(normStop[0].day, 1); assert.ok(sv.stops.indexOf(normStop[0]) < sv.stops.indexOf(sleepStop[0]), 'I ordine: la tappa prima del pernottamento'); assert.equal(normStop[0].time, '10:30'); assert.equal(normStop[0].lat, 41.81);
  await page.locator('.sheet.in .ask .btn.sec').last().click(); await page.waitForTimeout(400); ok('I pubblica: Run programmato + invito WhatsApp');

  /* L. Senza ritrovo: Pubblica bloccato, torna al passo ritrovo */
  await page.evaluate(() => RB.runWizard()); await page.waitForSelector('#wz-title'); await page.fill('#wz-title', 'Senza ritrovo');
  await toSummary(); assert(/Da completare.*ritrovo/s.test(await page.locator('.sheet.in').last().innerText()), 'L banner manca ritrovo');
  const n1 = log.filter(l => l.fn === 'rc_run_save').length; await page.click('#wz-publish'); await page.waitForSelector('.sheet.in .row:has-text("Ritrovo")');
  assert.equal(log.filter(l => l.fn === 'rc_run_save').length, n1, 'L ha pubblicato senza ritrovo'); assert.equal(await prog(), 'Passo 3 di 5'); ok('L pubblica bloccato senza ritrovo, salta al passo giusto');

  /* M. Salva bozza con dati minimi (titolo + data) */
  const n2 = log.filter(l => l.fn === 'rc_run_save').length;
  await toSummary(); await page.click('#wz-draft');
  await page.waitForTimeout(600); const dr = log.filter(l => l.fn === 'rc_run_save').pop().body.p;
  assert(log.filter(l => l.fn === 'rc_run_save').length === n2 + 1 && dr.status === 'bozza' && dr.title === 'Senza ritrovo'); ok('M salva bozza con dati minimi');

  /* N. Annulla con dati inseriti chiede conferma */
  await page.evaluate(() => RB.runWizard()); await page.waitForSelector('#wz-title'); await page.fill('#wz-title', 'Prova');
  await page.click('#wz-back'); await page.waitForSelector('.sheet.in .ask'); assert(/annullare|perdi/i.test(await page.locator('.sheet.in:has(.ask)').last().innerText()));
  await page.locator('.sheet.in .ask .btn.sec').last().click(); await page.waitForTimeout(300); assert(await page.locator('#wz-title').isVisible(), 'N Continua ha chiuso'); ok('N annulla chiede conferma');
  } catch (e) { console.log('  [' + devName + '] ultimo passo ok: ' + (res[res.length-1]||'nessuno')); await ctx.close().catch(()=>{}); await browser.close().catch(()=>{}); throw e; }
  await ctx.close(); await browser.close();
  return { res, errors };
}

(async () => {
  const arg = process.argv[2] || 'all';
  const list = arg === 'all' ? Object.keys(DEVICES).filter(d => NATIVE || !/Safari|Firefox/.test(d)) : [arg];
  let fail = 0; const rows = [];
  for (const d of list) {
    try { const { res, errors } = await run(d); if (errors.length) { fail++; rows.push(`FAIL  ${d}: errori console\n   ` + errors.slice(0, 3).join('\n   ')); } else rows.push(`OK    ${d} (${DEVICES[d] || ''}): ${res.length} controlli`); }
    catch (e) { fail++; rows.push(`FAIL  ${d}: ${String(e.message).split('\n')[0]}`); }
  }
  console.log(rows.join('\n')); console.log(fail ? `PROBLEMI ${fail}` : 'TUTTI OK'); process.exit(fail ? 1 : 0);
})();
