// 6.12.0: Prospect ed Effettivi (stato, data del passaggio, cariche «Solo Effettivi») e profili con preset.
// Uso: node members.test.js [nomeDispositivo|all]   Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (CI)
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const L = require('../logic.js');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = { 'iPhone SE': 'iPhone piccolo (320 px)', 'Pixel 7': 'Android telefono', 'Desktop Chrome': 'PC / Mac Chrome', 'Desktop Safari': 'Mac Safari', 'Desktop Firefox': 'PC Firefox' };
/* «oggi» nello stesso fuso della pagina (Europe/Rome), non in quello del server di CI: tra le 23 e mezzanotte UTC erano giorni diversi */
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });

function backend(page, log) {
  const RC = ['members_view', 'route_view', 'phones_view', 'personal_view', 'signups_manage', 'photos_moderate', 'emergency_manage'];
  const prof = (key, name, perms, dir, only, rank, preset) => ({ key, name, perms, builtin: true, in_direttivo: dir, only_full: only, rank, preset: preset || { perms, in_direttivo: dir, only_full: only } });
  const st = {
    me: { id: ID(1), first_name: 'Ada', last_name: 'Admin', title: 'admin', active: true, perms: L.PERMS.slice() },
    profiles: [prof('admin', 'Amministratore', L.PERMS.slice(), false, false, 0), prof('presidente', 'Presidente', ['members_view', 'members_edit', 'phones_view', 'personal_view'], true, true, 1),
      prof('safety', 'Safety Officer', ['members_view', 'emergency_manage', 'phones_view', 'personal_view'], false, true, 6),
      prof('road_captain', 'Road Captain', ['members_view', 'route_view'], false, false, 7, { perms: RC, in_direttivo: false, only_full: false }),
      prof('socio', 'Socio', ['members_view'], false, false, 9)],
    members: [{ id: ID(1), first_name: 'Ada', last_name: 'Admin', title: 'admin', active: true, status: 'effettivo', effective_on: '2020-01-01', joined_on: '2019-05-01' },
      { id: ID(2), first_name: 'Paolo', last_name: 'Nuovi', title: 'road_captain', active: true, status: 'prospect', joined_on: '2026-03-01', bike: 'Street Bob' },
      { id: ID(3), first_name: 'Sara', last_name: 'Sicura', title: 'safety', active: true, status: 'effettivo', effective_on: null },
      { id: ID(4), first_name: 'Ugo', last_name: 'Bianchi', title: 'socio', active: true, status: 'effettivo', effective_on: '2024-06-01' }],
    settings: { chapter: { name: 'Roma Chapter' } }, runs: [], signups: [], acks: [], halts: [], lost: [], payments: [], reports: [], weather: {}
  };
  const errOf = (title, status, eff, joined) => { const p = st.profiles.find(x => x.key === title); return L.statusErr(p, status, eff || '', joined || '', today()); };
  page.route('**/rest/v1/rpc/**', async route => {
    const fn = route.request().url().split('/rpc/')[1], body = JSON.parse(route.request().postData() || '{}');
    log.push({ fn, body });
    let out = { ok: true };
    if (fn === 'rc_login') out = { ok: true, me: st.me };
    else if (fn === 'rc_sync') out = Object.assign({ ok: true, server_time: new Date().toISOString() }, JSON.parse(JSON.stringify(st)));
    else if (fn === 'rc_photos') out = { ok: true, photos: {} };
    else if (fn === 'rc_sos_poll') out = { ok: true, open: 0 };
    else if (fn === 'rc_notice_list') out = { ok: true, members: 4, items: [] };
    else if (fn === 'rc_pay_list') out = { ok: true, payments: [], receipts: [], expenses: [], claims: [] };
    else if (fn === 'rc_member_status') {
      const m = st.members.find(x => x.id === body.p_id), e = errOf(m.title, body.p_status, body.p_date, m.joined_on);
      if (e) out = { ok: false, error: e }; else { m.status = body.p_status; m.effective_on = body.p_status === 'effettivo' ? body.p_date : null; }
    } else if (fn === 'rc_member_save') {
      const p = body.p, e = errOf(p.title, p.status, p.effective_on, p.joined_on);
      if (e) out = { ok: false, error: e };
      else { const id = p.id || ID(10 + st.members.length), old = st.members.find(x => x.id === id); const m = Object.assign(old || {}, p, { id, effective_on: p.status === 'effettivo' ? p.effective_on || null : null }); if (!old) st.members.push(m); out = { ok: true, id }; }
    } else if (fn === 'rc_profile_reset') {
      const p = st.profiles.find(x => x.key === body.p_key); Object.assign(p, { perms: p.preset.perms.slice(), in_direttivo: p.preset.in_direttivo, only_full: p.preset.only_full });
    } else if (fn === 'rc_profile_save') {
      const p = body.p; if (!p.key) { st.profiles.push({ key: 'c_x_ab12', name: p.name, perms: p.perms, builtin: false, in_direttivo: p.in_direttivo, only_full: p.only_full, rank: 8, preset: null }); out = { ok: true, key: 'c_x_ab12' }; }
      else { Object.assign(st.profiles.find(x => x.key === p.key), { perms: p.perms, in_direttivo: p.in_direttivo, only_full: p.only_full }); out = { ok: true, key: p.key }; }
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
  const page = await ctx.newPage(), log = [];
  await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));
  await page.addInitScript(() => { try { localStorage.setItem('rb.tour', '1'); localStorage.setItem('rb.hint', '1'); } catch (e) {} });
  page.on('pageerror', e => errors.push(devName + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|CORS request did not succeed|access control checks|Navigated away from page/.test(m.text())) errors.push(devName + ' console: ' + m.text()); });
  const st = backend(page, log);
  await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home].on');
  const noOverflow = async label => { const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); assert(w.sw <= w.cw + 1, `${devName} ${label}: scroll orizzontale ${JSON.stringify(w)}`); };
  const toast = () => page.evaluate(() => Array.from(document.querySelectorAll('.toast')).map(x => x.textContent).join(' | '));
  const top = '.sheet.in:last-of-type';

  /* M1. Elenco: chip Prospect, filtro per stato con conteggio */
  await page.evaluate(() => { RB.ui.tab = 'soci'; RB.render(); }); await page.waitForSelector('#mem-status');
  const rowP = page.locator('.row', { hasText: 'Nuovi Paolo' });
  assert(/Prospect · Road Captain/.test(await rowP.innerText()), 'M1 Prospect nel sottotitolo');
  assert(!/Prospect/.test(await page.locator('.row', { hasText: 'Bianchi Ugo' }).innerText()), 'M1 Prospect su un Effettivo');
  assert(/Prospect 1/.test(await page.locator('#mem-status').innerText()), 'M1 conteggio');
  await page.locator('#mem-status button[data-v=prospect]').click();
  assert.equal(await page.locator('.list .row').count(), 1, 'M1 filtro Prospect');
  await page.locator('#mem-status button[data-v=effettivo]').click();
  assert.equal(await page.locator('.list .row').count(), 3, 'M1 filtro Effettivi');
  await page.locator('#mem-status button[data-v=all]').click();
  await noOverflow('elenco'); ok('M1 elenco con Prospect e filtro per stato');

  /* M2. Passa a Effettivo: data di oggi, futuro rifiutato, poi salvato */
  await page.evaluate(id => RB.memberDetail(id), ID(2)); await page.waitForSelector('.sheet.in .row:has-text("Passa a Effettivo")');
  assert(/Stato\s*Prospect/.test(await page.locator('.sheet.in').last().innerText()), 'M2 riga stato');
  await page.locator('.sheet.in .row:has-text("Passa a Effettivo")').click(); await page.waitForSelector('#mk-date');
  assert.equal(await page.inputValue('#mk-date'), today(), 'M2 data di base');
  assert(/Nuovi Paolo/.test(await page.locator('#mk-full').innerText()));
  await page.fill('#mk-date', '2099-01-01'); await page.locator('.sheet:has(#mk-full) .sb.r').click(); await page.waitForTimeout(300);
  assert(/futuro/.test(await toast()), 'M2 data futura');
  assert(!log.some(l => l.fn === 'rc_member_status'), 'M2 inviato con data futura');
  await page.fill('#mk-date', '2026-09-15'); await page.locator('.sheet:has(#mk-full) .sb.r').click();
  await page.waitForFunction(() => !document.querySelector('#mk-full'), null, { timeout: 5000 });
  const ls = log.filter(l => l.fn === 'rc_member_status').pop(); assert.equal(ls.body.p_status, 'effettivo'); assert.equal(ls.body.p_date, '2026-09-15');
  await page.waitForFunction(() => /Effettivo dal/.test(document.querySelector('.sheet.in:last-of-type').innerText), null, { timeout: 5000 });
  assert.equal(await page.locator('.sheet.in .row:has-text("Passa a Effettivo")').count(), 0, 'M2 pulsante ancora presente');
  ok('M2 Passa a Effettivo con data, futuro rifiutato');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);

  /* M3. Nuovo socio: Prospect di base, cariche «Solo Effettivi» bloccate */
  await page.evaluate(() => RB.memberForm(null)); await page.waitForSelector('#mf-status');
  assert.equal(await page.locator('#mf-status button.on').getAttribute('data-v'), 'prospect', 'M3 stato di base');
  assert(!(await page.locator('#mf-eff').isVisible()), 'M3 data visibile per un Prospect');
  const dis = await page.$$eval('#mf-title option', o => o.filter(x => x.disabled).map(x => x.value).sort());
  assert.deepStrictEqual(dis, ['presidente', 'safety'], 'M3 cariche bloccate ' + dis);
  await page.locator('#mf-status button[data-v=effettivo]').click();
  assert(await page.locator('#mf-eff').isVisible(), 'M3 data nascosta'); assert.equal(await page.inputValue('#mf-eff'), today());
  assert.equal(await page.$$eval('#mf-title option', o => o.filter(x => x.disabled).length), 0, 'M3 Effettivo con cariche bloccate');
  await page.selectOption('#mf-title', 'safety');
  await page.locator('#mf-status button[data-v=prospect]').click(); await page.waitForTimeout(200);
  assert(/riservata agli Effettivi/.test(await toast()), 'M3 avviso Solo Effettivi');
  assert.equal(await page.locator('#mf-status button.on').getAttribute('data-v'), 'effettivo', 'M3 è diventato Prospect');
  await page.fill('#mf-fn', 'Zeno'); await page.fill('#mf-ln', 'Rapidi'); await noOverflow('modulo');
  await page.locator('.sheet:has(#mf-status) .sb.r').click();
  await page.waitForFunction(() => !document.querySelector('#mf-status'), null, { timeout: 5000 });
  const sv = log.filter(l => l.fn === 'rc_member_save').pop().body.p;
  assert.equal(sv.status, 'effettivo'); assert.equal(sv.effective_on, today()); assert.equal(sv.title, 'safety');
  ok('M3 nuovo socio: Prospect di base, cariche riservate bloccate');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);

  /* M4. Profili: preset modificato, ripristino, Amministratore bloccato, nuovo profilo «Parti da» */
  await page.evaluate(() => RB.profilesSheet()); await page.waitForSelector('.sheet.in .row:has-text("Road Captain")');
  assert(/Modificato/.test(await page.locator('.sheet.in .row:has-text("Road Captain")').innerText()), 'M4 chip Modificato');
  assert(/Predefinito/.test(await page.locator('.sheet.in .row:has-text("Socio")').innerText()));
  await page.locator('.sheet.in .row:has-text("Road Captain")').click(); await page.waitForSelector('#pr-reset');
  assert.equal(await page.locator('#pr-name').count(), 0, 'M4 nome di un predefinito modificabile');
  assert(await page.locator('.sheet:has(#pr-reset) .perm .sw').count() > 5, 'M4 permessi del predefinito non modificabili');
  await page.locator('#pr-reset').click(); await page.locator('.sheet.in.menu .btn.pri').click();
  await page.waitForFunction(() => !document.querySelector('#pr-reset'), null, { timeout: 5000 });
  assert(log.some(l => l.fn === 'rc_profile_reset' && l.body.p_key === 'road_captain'), 'M4 reset non inviato');
  await page.waitForFunction(() => /Predefinito/.test(Array.from(document.querySelectorAll('.sheet.in .row')).find(r => /Road Captain/.test(r.textContent)).textContent), null, { timeout: 5000 });
  ok('M4 predefinito personalizzato e ripristinato');
  await page.locator('.sheet.in .row:has-text("Amministratore")').click(); await page.waitForTimeout(400);
  assert.equal(await page.locator('.sheet.in').last().locator('.sw').count(), 0, 'M4 Amministratore modificabile');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.evaluate(() => RB.profileForm(null)); await page.waitForSelector('#pr-from');
  await page.selectOption('#pr-from', 'safety'); await page.waitForTimeout(150);
  assert(/Sì/.test(await page.locator('#pr-only').innerText()) || await page.locator('#pr-only .sw.on').count() === 1, 'M4 preset Safety senza Solo Effettivi');
  await page.selectOption('#pr-from', 'road_captain'); await page.waitForTimeout(150);
  assert.equal(await page.locator('#pr-only .sw.on').count(), 0, 'M4 preset RC con Solo Effettivi');
  /* il foglio si ridisegna dopo la scelta del preset: su Safari lento 150 ms non bastano, si attende il conteggio (max 5 s) */
  const cnt = () => page.$$eval('.sheet:has(#pr-from) .perm', r => r.filter(x => x.querySelector('.sw.on')).length);
  await page.waitForFunction(() => [...document.querySelectorAll('.sheet:has(#pr-from) .perm')].filter(x => x.querySelector('.sw.on')).length === 7, null, { timeout: 5000 }).catch(() => {});
  const on = await cnt();
  assert.equal(on, 7, 'M4 permessi dal preset RC: ' + on);
  await page.locator('.sheet.in .pass:has-text("Mostra nel Direttivo") .sw').last().click(); await page.waitForTimeout(150);
  assert.equal(await page.locator('#pr-only .sw').count(), 0, 'M4 Direttivo: Solo Effettivi deve essere fisso');
  await page.fill('#pr-name', 'Prova'); await noOverflow('profilo');
  await page.locator('.sheet:has(#pr-from) .sb.r').click(); await page.waitForFunction(() => !document.querySelector('#pr-from'), null, { timeout: 5000 });
  const ps = log.filter(l => l.fn === 'rc_profile_save').pop().body.p;
  assert.equal(ps.only_full, true); assert.equal(ps.in_direttivo, true); assert.equal(ps.perms.length, 7);
  ok('M4 nuovo profilo dal preset, Direttivo sempre Solo Effettivi');

  await browser.close();
  if (errors.length) throw new Error(errors.join('\n'));
  return res;
}

module.exports = { backend };
if (require.main === module) (async () => {
  const arg = process.argv[2] || 'iPhone SE';
  const list = arg === 'all' ? Object.keys(DEVICES) : [arg];
  let fail = 0;
  for (const d of list) {
    try { const r = await run(d); console.log('✓', d, '-', r.length, 'controlli:', r.join(' · ')); }
    catch (e) { fail++; console.log('✗', d, e.message); }
  }
  process.exit(fail ? 1 : 0);
})();
