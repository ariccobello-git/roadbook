// 6.14.0: avvisi colorati per destinatario (arancio Direttivo, verde tutti), archivio completo dalla Home, letture solo per il Direttivo.
// Uso: node notices.test.js [nomeDispositivo|all]   Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (CI)
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const { backend } = require('./home.test.js');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = { 'iPhone SE': 'iPhone piccolo (320 px)', 'Pixel 7': 'Android telefono', 'iPad (gen 7)': 'iPad', 'Desktop Chrome': 'PC / Mac Chrome', 'Desktop Safari': 'Mac Safari', 'Desktop Firefox': 'PC Firefox' };
const DAY = 86400000;

/* avvisi finti: 3 in corso (Direttivo, tutti, solo soci) e un archivio di 45, con uno scaduto */
function notices(page, log, staff) {
  const now = Date.now(), iso = d => new Date(now + d).toISOString();
  const cur = [
    { id: ID(900), created_at: iso(-1 * 3600e3), title: 'Convocazione Direttivo', body: 'Lunedì alle 21 in sede.', pinned: false, expires_at: null, read_at: null, audience: 'dir', board: true, reads: 1, target: 2 },
    { id: ID(901), created_at: iso(-2 * 3600e3), title: 'Cena sociale', body: 'Venerdì alle 20.', pinned: false, expires_at: null, read_at: null, audience: 'all', board: false, reads: 1, target: 2 },
    { id: ID(902), created_at: iso(-3 * 3600e3), title: 'Tessere soci', body: 'Rinnovo.', pinned: false, expires_at: null, read_at: iso(-DAY), audience: 'soci', board: false, reads: 1, target: 1 }];
  const arch = cur.slice();
  for (let i = 0; i < 42; i++) arch.push({ id: ID(910 + i), created_at: iso(-(i + 1) * DAY), title: 'Avviso vecchio ' + (i + 1), body: i === 4 ? 'Gita al lago' : 'Testo', pinned: false,
    expires_at: iso(-(i + 1) * DAY + 3600e3), read_at: iso(-(i + 1) * DAY), audience: i % 3 ? 'all' : 'dir', board: !(i % 3), reads: 0, target: 2 });
  const st = { cur, arch, offline: false };
  const strip = n => Object.assign({}, n, { reads: staff ? n.reads : null, target: staff ? n.target : null });
  page.route('**/rest/v1/rpc/rc_notice_*', async route => {
    const fn = route.request().url().split('/rpc/')[1], body = JSON.parse(route.request().postData() || '{}');
    log.push({ fn, body });
    let out = { ok: true };
    if (fn === 'rc_notice_list') out = { ok: true, members: staff ? 2 : null, items: st.cur.map(strip) };
    else if (fn === 'rc_notice_archive') {
      if (st.offline) return route.abort('failed');
      const q = (body.p_q || '').toLowerCase();
      const a = st.arch.filter(n => (!body.p_before || n.created_at < body.p_before) && (!q || (n.title + ' ' + (n.body || '')).toLowerCase().includes(q)));
      out = { ok: true, more: a.length > 30, items: a.slice(0, 30).map(strip) };
    }
    else if (fn === 'rc_notice_read') { const n = st.arch.find(x => x.id === body.p_id); if (n && !n.read_at) n.read_at = new Date().toISOString(); out = { ok: true, read_at: n && n.read_at }; }
    else if (fn === 'rc_notice_reads') out = staff ? { ok: true, items: [{ member_id: ID(2), read_at: iso(-DAY / 2) }, { member_id: ID(1), read_at: null }] } : { ok: false, error: 'forbidden' };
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
  async function open(who, scheme) {
    const ctx = await browser.newContext(Object.assign({}, opts, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block', colorScheme: scheme || 'light' }));
    const page = await ctx.newPage(), log = [];
    await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
    await page.route('**/photon.komoot.io/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"features":[]}', headers: { 'access-control-allow-origin': '*' } }));
    await page.route('**/nominatim.openstreetmap.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]', headers: { 'access-control-allow-origin': '*' } }));
    await page.route('**/router.project-osrm.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ duration: 3600, distance: 90000 }] }), headers: { 'access-control-allow-origin': '*' } }));
    await page.addInitScript(() => { try { localStorage.setItem('rb.tour', '1'); localStorage.setItem('rb.hint', '1'); } catch (e) {} });
    page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|CORS request did not succeed|access control checks|Navigated away from page|NetworkError|Load failed|Failed to fetch/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
    backend(page, log, who);
    const st = notices(page, log, who !== 'socio'); /* registrata dopo: vince sulle rc_notice_* della Home */
    await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home].on');
    await page.waitForSelector('#notices .notice[data-id="' + ID(900) + '"]');
    return { ctx, page, log, st };
  }
  async function noOverflow(page, label) {
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert(w.sw <= w.cw + 1, `${devName} ${label}: scroll orizzontale ${JSON.stringify(w)}`);
  }
  const close = async (page, sel) => { await page.keyboard.press('Escape'); await page.waitForFunction(s => !document.querySelector('.sheet.in ' + s), sel, { timeout: 4000 }); };
  /* 6.15.0 (proposta C): bordo e sfondo tenui del colore del destinatario; nessun bordo blu (accento) */
  const colors = page => page.evaluate(() => {
    const probe = c => { const e = document.createElement('i'); e.style.color = 'var(' + c + ')'; document.body.appendChild(e); const v = getComputedStyle(e).color; e.remove(); return v; };
    const left = id => { const e = document.querySelector('#notices .notice[data-id="' + id + '"]'), c = e && getComputedStyle(e); return c && [c.borderTopColor, c.borderLeftColor, c.borderLeftWidth, c.backgroundImage].join(' | '); };
    const ids = Array.from(document.querySelectorAll('#notices .notice')).map(e => e.dataset.id);
    return { ok: probe('--ok'), wa: probe('--wa'), b: left(ids[0]), a: left(ids[1]), s: left(ids[2]), acc: probe('--acc'),
      labels: Array.from(document.querySelectorAll('#notices .nt-aud')).map(e => e.textContent) };
  });

  /* ---------- direttivo ---------- */
  for (const scheme of ['light', 'dark']) {
    const { ctx, page } = await open('staff', scheme);
    const c = await colors(page);
    const OR = 'rgba(230, 138, 0, 0.38)', GR = 'rgba(47, 180, 85, 0.32)';
    assert(c.b.startsWith(OR + ' | ' + OR + ' | 1px') && /rgba\(230, 138, 0, 0\.13\)/.test(c.b), `N1 ${scheme} Direttivo non arancio ${JSON.stringify(c)}`);
    assert(c.a.startsWith(GR + ' | ' + GR + ' | 1px') && /rgba\(47, 180, 85, 0\.11\)/.test(c.a), `N1 ${scheme} tutti non verde ${c.a}`); assert(c.s.startsWith(GR), `N1 ${scheme} soci non verde`);
    assert(![c.a, c.b, c.s].some(x => x.includes(c.acc)), 'N1 bordo blu (accento) ancora presente'); assert.deepStrictEqual(c.labels, ['Direttivo', 'Tutti', 'Solo soci'], 'N1 etichette');
    await noOverflow(page, 'home ' + scheme); ok('N1 colori ' + scheme + ': card tenue arancio Direttivo, verde tutti, etichetta scritta, niente bordo blu');
    await ctx.close();
  }
  let { ctx, page, log, st } = await open('staff');
  /* N2. Vedi tutti → archivio: 30 per volta, «Carica altri» chiede quelli più vecchi, gli scaduti hanno «Scaduto» */
  assert.equal((await page.locator('#h-nt-all').innerText()).trim(), 'Vedi tutti');
  await page.click('#h-nt-all'); await page.waitForSelector('.sheet:has(#nt-arch) #nt-all .notice');
  assert.equal(await page.locator('#nt-all .notice').count(), 30, 'N2 prima pagina');
  const a1 = log.filter(l => l.fn === 'rc_notice_archive').pop().body; assert.equal(a1.p_before, null); assert.equal(a1.p_q, null);
  assert.equal(await page.locator('#nt-all .notice.exp').first().locator('.nt-meta').innerText().then(t => /Scaduto/.test(t)), true, 'N2 scaduto senza etichetta');
  const last = await page.evaluate(() => { const r = document.querySelectorAll('#nt-all .notice'); return r[r.length - 1].dataset.id; });
  await page.click('#nt-more'); await page.waitForFunction(() => document.querySelectorAll('#nt-all .notice').length === 45, null, { timeout: 5000 });
  const a2 = log.filter(l => l.fn === 'rc_notice_archive').pop().body; assert.equal(a2.p_before, st.arch.find(n => n.id === last).created_at, 'N2 p_before');
  assert.equal(await page.locator('#nt-more').count(), 0, 'N2 «Carica altri» resta alla fine');
  const ids = await page.$$eval('#nt-all .notice', x => x.map(e => e.dataset.id)); assert.equal(new Set(ids).size, 45, 'N2 doppioni');
  await noOverflow(page, 'archivio'); ok('N2 archivio dalla Home: 30 + 15, scaduti con etichetta, nessun doppione');
  /* N3. Ricerca sul server; nessun risultato con il messaggio */
  await page.fill('#nt-q', 'lago'); await page.waitForFunction(() => document.querySelectorAll('#nt-all .notice').length === 1, null, { timeout: 5000 });
  assert.equal(log.filter(l => l.fn === 'rc_notice_archive').pop().body.p_q, 'lago');
  assert(/Avviso vecchio 5/.test(await page.locator('#nt-all').innerText()));
  await page.fill('#nt-q', 'zzzz'); await page.waitForSelector('#nt-all .empty'); assert(/Nessun avviso trovato/.test(await page.locator('#nt-all').innerText()));
  const fs = await page.$eval('#nt-q', e => parseFloat(getComputedStyle(e).fontSize)); assert(fs >= 16, 'N3 campo sotto 16 px: zoom su iPhone');
  ok('N3 ricerca negli avvisi');
  await close(page, '#nt-arch');
  /* N4. Avviso al Direttivo: «Letto il … · chi l'ha inviato lo vede»; avviso a tutti: niente */
  await page.click('#notices .notice[data-id="' + ID(900) + '"]'); await page.waitForSelector('.sheet:has(#nt-read) #nt-rc');
  const rc = await page.locator('#nt-rc').innerText(); assert(/Letto il .* alle \d\d:\d\d · chi l'ha inviato lo vede/.test(rc), 'N4 ' + rc);
  assert(/Direttivo/.test(await page.locator('#nt-read .nt-chips').innerText()));
  assert(log.some(l => l.fn === 'rc_notice_read' && l.body.p_id === ID(900)), 'N4 lettura non registrata');
  await close(page, '#nt-read');
  await page.click('#notices .notice[data-id="' + ID(901) + '"]'); await page.waitForSelector('.sheet:has(#nt-read) .nt-chips');
  assert.equal(await page.locator('#nt-rc').count(), 0, 'N4 conferma anche sugli avvisi a tutti'); await close(page, '#nt-read');
  ok('N4 conferma di lettura solo sugli avvisi al Direttivo');
  /* N5. Gestione: contatore e «Chi l'ha letto» solo sul Direttivo */
  await page.evaluate(() => RB.noticesManage()); await page.waitForSelector('.sheet.in .nt-mg');
  assert.equal(await page.locator('.sheet.in .nt-mg').count(), 3); assert.equal(await page.locator('.sheet.in .nt-rd').count(), 1, 'N5 contatore sugli avvisi a tutti');
  const mg = await page.locator('.sheet.in .nt-mg.nt-b').innerText(); assert(/Direttivo/.test(mg) && /letto da 1 su 2/.test(mg), 'N5 ' + mg);
  assert(!/letto da/.test(await page.locator('.sheet.in .nt-mg.nt-a').first().innerText()), 'N5 contatore su un avviso a tutti');
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.sheet.in'), null, { timeout: 5000 }); ok('N5 letture visibili solo sugli avvisi al Direttivo');
  /* N6. Senza rete l'archivio mostra almeno quelli in corso e un messaggio */
  st.offline = true; await page.click('#h-nt-all'); await page.waitForSelector('.toast');
  await page.waitForFunction(() => document.querySelectorAll('#nt-all .notice').length === 3, null, { timeout: 5000 }); await close(page, '#nt-arch');
  st.offline = false; ok('N6 archivio senza rete: avvisi in corso e messaggio');
  /* N7. Nessun avviso in corso: il riquadro resta, con «Vedi tutti» */
  /* la Home si ridisegna solo senza finestre aperte: si aspetta che siano chiuse tutte (su CI lente l'animazione dura di più) */
  await page.waitForFunction(() => !document.querySelector('.sheet.in'), null, { timeout: 5000 });
  st.cur.length = 0; await page.evaluate(() => RB.noticesLoad(true).then(() => { RB.ui.tab = 'home'; RB.render(); }));
  const st7 = await page.evaluate(() => ({ n: (RB.notices.items || []).length, sheets: document.querySelectorAll('.sheet.in').length, tab: RB.ui.tab, none: !!document.querySelector('#h-notices .nt-none') }));
  assert(st7.none, 'N7 riquadro vuoto non mostrato ' + JSON.stringify(st7));
  assert(/Nessun avviso in corso/.test(await page.locator('#h-notices').innerText())); assert.equal(await page.locator('#h-nt-all').count(), 1);
  assert.equal(await page.locator('#home-dot').count(), 0); ok('N7 nessun avviso in corso: l\'archivio resta raggiungibile');
  /* N8 (6.15.0). Destinatario «Organizzazione»: tutti tranne i semplici soci (qui 1 su 2), salvato come 'org', etichetta in Home */
  await page.evaluate(() => RB.noticeEdit(null)); await page.waitForSelector('.sheet:has(#nt-t) .aud-chips');
  assert.deepStrictEqual(await page.$$eval('.aud-chip', x => x.map(e => e.textContent)), ['Tutti', 'Organizzazione', 'Direttivo', 'Solo soci', 'Scegli'], 'N8 chip');
  await page.locator('.aud-chip', { hasText: 'Organizzazione' }).click(); await page.waitForSelector('.aud-list');
  assert(/Visibile a 1 persone/.test(await page.locator('#aud-cnt').innerText()), 'N8 conteggio ' + await page.locator('#aud-cnt').innerText());
  assert(/Verdi Laura/.test(await page.locator('#aud-list').innerText()) && !/Rossi Mario/.test(await page.locator('#aud-list').innerText()), 'N8 lista: solo chi non è socio');
  await page.fill('#nt-t', 'Briefing staff'); await page.locator('.sheet:has(#nt-t) .sb.r').click();
  await page.waitForFunction(() => !document.querySelector('.sheet.in #nt-t'), null, { timeout: 5000 });
  /* dopo un avviso nuovo l'app chiede se mandarlo su WhatsApp: si chiude senza inviare */
  await page.waitForSelector('.sheet.in .ask'); await page.keyboard.press('Escape');
  const sv8 = log.filter(l => l.fn === 'rc_notice_save').pop().body; assert.equal(sv8.p_audience, 'org'); assert.equal(sv8.p_recipients, null, 'N8 gruppo intero = lista vuota (vale anche per chi entra dopo)');
  st.cur.push({ id: ID(950), created_at: new Date().toISOString(), title: 'Briefing staff', body: null, pinned: false, expires_at: null, read_at: null, audience: 'org', board: false, reads: 0, target: 1 });
  await page.waitForFunction(() => !document.querySelector('.sheet.in'), null, { timeout: 5000 });
  await page.evaluate(() => RB.noticesLoad(true).then(() => RB.render())); await page.waitForSelector('#notices .notice[data-id="' + ID(950) + '"]');
  assert.equal(await page.locator('#notices .notice[data-id="' + ID(950) + '"] .nt-aud').innerText(), 'Organizzazione');
  assert(await page.locator('#notices .notice[data-id="' + ID(950) + '"]').evaluate(e => e.classList.contains('nt-a')), 'N8 Organizzazione non verde');
  ok('N8 destinatario Organizzazione');
  /* N9 (6.15.1). Preset con una persona tolta: si salva la lista delle sole persone spuntate, non tutto il gruppo */
  await page.evaluate(id => { const v = RB.members().find(m => m.last_name === 'Verdi'); RB.S.d.members.push(Object.assign({}, v, { id, first_name: 'Anna', last_name: 'Bianchi' })); }, ID(77));
  await page.evaluate(() => RB.noticeEdit(null)); await page.waitForSelector('.sheet.in:has(#nt-t) .aud-chips');
  await page.locator('.sheet.in .aud-chip', { hasText: 'Organizzazione' }).click(); await page.waitForSelector('.sheet.in .aud-list');
  assert(/Visibile a 2 persone/.test(await page.locator('.sheet.in #aud-cnt').innerText()), 'N9 conteggio ' + await page.locator('.sheet.in #aud-cnt').innerText());
  await page.locator('.sheet.in #aud-list .aud-row', { hasText: 'Bianchi' }).click();
  assert(/Visibile a 1 persone/.test(await page.locator('.sheet.in #aud-cnt').innerText()), 'N9 conteggio dopo la spunta tolta');
  await page.fill('.sheet.in #nt-t', 'Solo Laura'); await page.locator('.sheet.in:has(#nt-t) .sb.r').click();
  await page.waitForSelector('.sheet.in .ask'); await page.keyboard.press('Escape');
  const sv9 = log.filter(l => l.fn === 'rc_notice_save').pop().body;
  assert.equal(sv9.p_audience, 'org'); assert.equal(sv9.p_recipients.length, 1, 'N9 lista'); assert.notEqual(sv9.p_recipients[0], ID(77), 'N9 la persona tolta è nella lista');
  await page.waitForFunction(() => !document.querySelector('.sheet.in'), null, { timeout: 5000 });
  ok('N9 preset con una persona tolta');
  await ctx.close();

  /* ---------- socio: stessa Home, niente letture altrui ---------- */
  ({ ctx, page, log, st } = await open('socio'));
  assert.equal((await page.locator('#home-dot').innerText()).trim(), '2', 'S1 pallino sulla Home');
  await page.click('#h-nt-all'); await page.waitForSelector('#nt-all .notice');
  assert.equal(await page.locator('#nt-all .nt-rd').count(), 0); await close(page, '#nt-arch');
  ok('S1 socio: pallino dei non letti sulla Home, archivio senza contatori');
  await ctx.close(); await browser.close();
  return { res, errors };
}

if (require.main !== module) { module.exports = { notices }; return; }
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
