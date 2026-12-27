// 6.0.0: Home (prima schermata), avvisi letti/non letti con tracciamento, bozze salvate sul dispositivo, sito del Chapter.
// Uso: node home.test.js [nomeDispositivo|all]   Variabili: BASE (default locale), ENGINE=native usa il motore vero del dispositivo (CI)
const pw = require(process.env.PW || 'playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/';
const NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = { 'iPhone SE': 'iPhone piccolo (320 px)', 'Pixel 7': 'Android telefono', 'iPad (gen 7)': 'iPad', 'Desktop Chrome': 'PC / Mac Chrome', 'Desktop Safari': 'Mac Safari', 'Desktop Firefox': 'PC Firefox' };
const DAY = 86400000;

function backend(page, log, who) {
  const members = [['Laura', 'Verdi', 'direttore'], ['Mario', 'Rossi', 'socio']].map((n, i) => ({ id: ID(i + 1), first_name: n[0], last_name: n[1], title: n[2], active: true, phone: '33300000' + i }));
  const staff = who !== 'socio';
  const me = staff ? { id: ID(1), first_name: 'Laura', last_name: 'Verdi', title: 'direttore', active: true, perms: ['members_view', 'phones_view', 'route_view', 'runs_edit', 'formation_edit', 'signups_manage', 'payments_manage', 'settings_edit', 'notices_manage'] }
    : { id: ID(2), first_name: 'Mario', last_name: 'Rossi', title: 'socio', active: true, perms: ['members_view'] };
  const now = Date.now(), iso = d => new Date(now + d).toISOString();
  /* tra 5 giorni ma entro l'anno in corso: report e quote contano per anno (a fine dicembre il test falliva) */
  const soon = Math.min(5 * DAY, Date.UTC(new Date().getFullYear(), 11, 31, 22, 30) - now);
  const base = { days: 1, stops: [], dest: null, rooms: [], extras: [], installments: [], formation: [], formation_published: false, difficulty: 'media', nav_tool: 'google', started_at: null };
  const st = { me, profiles: [{ key: 'direttore', name: 'Direttore', perms: [], builtin: true, in_direttivo: true, rank: 2 }, { key: 'socio', name: 'Socio', perms: ['members_view'], builtin: true, in_direttivo: false, rank: 7 }], members, settings: { chapter: { name: 'Roma Chapter' } }, acks: [], halts: [], lost: [], payments: [],
    runs: [Object.assign({}, base, { id: ID(50), title: 'Giro dei Castelli', run_date: iso(soon), status: 'programmato', meeting: { name: 'Fungo EUR', addr: 'Roma', kind: 'altro', lat: 41.83, lng: 12.47 }, meeting_point: 'Fungo EUR', fee: '30', max_participants: 20 }),
      Object.assign({}, base, { id: ID(51), title: 'Lago di Bracciano', run_date: iso(-20 * DAY), status: 'concluso', meeting: null }),
      Object.assign({}, base, { id: ID(52), title: 'Bozza Abruzzo', run_date: iso(30 * DAY), status: 'bozza', meeting: null })],
    signups: [{ run_id: ID(50), member_id: ID(2), status: 'si', passengers: 0 }, { run_id: ID(50), member_id: ID(1), status: 'si', passengers: 0 }, { run_id: ID(51), member_id: ID(2), status: 'si', passengers: 0 }, { run_id: ID(51), member_id: ID(1), status: 'si', passengers: 0 }] };
  if (!staff) st.runs = st.runs.filter(r => r.status !== 'bozza');
  const notices = [{ id: ID(80), created_at: iso(-DAY), title: 'Cena sociale', body: 'Venerdì alle 20 al ristorante.', pinned: true, expires_at: null, read_at: null, reads: 1 },
    { id: ID(81), created_at: iso(-3 * DAY), title: 'Tessere 2027', body: 'Rinnovo entro gennaio.', pinned: false, expires_at: null, read_at: iso(-2 * DAY), reads: 2, audience: 'dir', board: true }];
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
    else if (fn === 'rc_pay_list') out = { ok: true, payments: [], receipts: [], expenses: [], claims: [] };
    else if (fn === 'rc_notice_list') out = { ok: true, members: staff ? 2 : null, items: notices.map(n => Object.assign({}, n, { audience: n.audience || 'all', recipients: staff ? (n.recipients || null) : null, target: staff ? (n.target || 2) : null, reads: staff ? n.reads : null })) };
    else if (fn === 'rc_notice_read') { const n = notices.find(x => x.id === body.p_id); if (n && !n.read_at) { n.read_at = new Date().toISOString(); n.reads++; } out = { ok: true, read_at: n && n.read_at }; }
    else if (fn === 'rc_notice_reads') out = staff ? { ok: true, items: [{ member_id: ID(2), read_at: iso(-DAY / 2) }, { member_id: ID(1), read_at: null }] } : { ok: false, error: 'forbidden' };
    else if (fn === 'rc_notice_save') out = { ok: true, id: ID(82) };
    else if (fn === 'rc_run_save') {
      const p = body.p, id = p.id || ID(60 + st.runs.length), old = st.runs.find(r => r.id === id);
      const run = Object.assign(old || {}, base, p, { id, km: p.km === '' ? null : +p.km, fee: p.fee === '' ? null : p.fee, max_participants: p.max_participants === '' ? null : +p.max_participants });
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
    const st = backend(page, log, who);
    const login = async () => { await page.goto(BASE); await page.fill('#code', 'ABCD2345'); await page.click('button.btn.pri'); await page.waitForSelector('.tab[data-tab=home].on'); await page.waitForSelector('#h-notices'); };
    await login();
    return { ctx, page, log, st, login };
  }
  async function noOverflow(page, label) {
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert(w.sw <= w.cw + 1, `${devName} ${label}: scroll orizzontale ${JSON.stringify(w)}`);
  }
  const drafts = page => page.evaluate(() => RB.drafts.list().map(d => ({ id: d.id, kind: d.kind, title: d.title, data: d.data })));
  const waitDrafts = (page, n) => page.waitForFunction(k => RB.drafts.list().length === k, n, { timeout: 5000 });

  /* ---------- direttivo ---------- */
  let { ctx, page, log, st, login } = await open('staff');
  /* A. Home è la prima scheda: prossimo Run, avvisi, da fare, la mia situazione, recenti, sito */
  assert.equal(await page.$$eval('.tab', x => x[0].getAttribute('data-tab')), 'home');
  for (const id of ['#nx', '#h-notices', '#h-todo', '#h-me', '#h-recent', '#h-site']) assert.equal(await page.locator(id).count(), 1, 'A1 manca ' + id);
  assert(/Giro dei Castelli/.test(await page.locator('#nx').innerText()) && /2 persone \/ 20/.test(await page.locator('#nx').innerText()), 'A1 prossimo Run con partecipanti');
  assert(/Bozza Abruzzo/.test(await page.locator('#h-todo').innerText()), 'A1 bozza sul server in Da fare');
  assert(/Lago di Bracciano/.test(await page.locator('#h-recent').innerText()));
  assert.equal(await page.getAttribute('#h-site-btn', 'href'), 'https://www.romachapter.com/'); assert.equal(await page.getAttribute('#h-site-btn', 'target'), '_blank');
  assert.deepStrictEqual(await page.$$eval('.tab', x => x.map(e => e.dataset.tab)), ['home', 'run', 'meteo', 'soci', 'quote', 'altro']);
  await noOverflow(page, 'home'); ok('A1 Home con le 6 sezioni; Direttivo dentro Soci');
  /* A2. Release sempre visibile a piè di pagina, sopra il contenuto ma sotto finestre e barra schede, e non cliccabile */
  const rf = await page.evaluate(() => { const e = document.getElementById('relfoot'), r = e.getBoundingClientRect(), c = getComputedStyle(e), tb = document.querySelector('.tabs').getBoundingClientRect(), ov = tb.left < r.right && r.left < tb.right && tb.top < r.bottom && r.top < tb.bottom;
    return { txt: e.textContent, rel: RB.RELEASE, pos: c.position, pe: c.pointerEvents, vis: r.width > 0 && r.bottom <= innerHeight && r.right <= innerWidth && r.top >= 0, ov }; });
  assert.equal(rf.txt, 'v' + rf.rel); assert.equal(rf.pos, 'fixed'); assert.equal(rf.pe, 'none'); assert(rf.vis, 'A2 release fuori schermo ' + JSON.stringify(rf)); assert(!rf.ov, 'A2 release sovrapposta alla barra schede');
  await page.locator('.tab[data-tab=altro]').click(); await page.waitForTimeout(300); assert(await page.locator('#relfoot').isVisible(), 'A2 release sparita cambiando scheda');
  await page.locator('.tab[data-tab=home]').click(); await page.waitForSelector('#h-notices'); ok('A2 release a piè di pagina su ogni scheda');
  /* A3 (6.5.0, 6.11.0). Sigillo del Chapter in filigrana: dietro i contenuti, non cliccabile, appena percettibile, senza colore proprio (colore del testo, uguale in ogni tema) e senza scroll orizzontale */
  const wm = async () => page.evaluate(async () => { const e = document.getElementById('wm'), c = getComputedStyle(e), r = e.getBoundingClientRect(), cx = Math.min(innerWidth - 5, r.left + r.width / 2), cy = Math.min(innerHeight - 5, r.top + r.height / 2);
    return { pos: c.position, pe: c.pointerEvents, z: c.zIndex, op: +c.opacity, bg: c.backgroundColor, tx: getComputedStyle(document.body).color, blend: c.mixBlendMode, mask: (c.maskImage || c.webkitMaskImage || c.getPropertyValue('-webkit-mask-image') || ''), hidden: e.getAttribute('aria-hidden'), hit: document.elementFromPoint(cx, cy) === e, img: (await fetch('rc-watermark.png')).status }; });
  const w1 = await wm();
  assert.equal(w1.pos, 'fixed'); assert.equal(w1.pe, 'none'); assert.equal(w1.z, '-1'); assert.equal(w1.hidden, 'true'); assert(!w1.hit, 'A3 filigrana sopra i contenuti');
  assert(/rc-watermark\.png/.test(w1.mask), 'A3 maschera mancante ' + w1.mask); assert.equal(w1.img, 200); assert(w1.op > 0 && w1.op <= 0.06, 'A3 opacità ' + w1.op); assert.equal(w1.bg, w1.tx, 'A3 la filigrana ha un colore proprio'); assert.equal(w1.blend, 'normal');
  const th0 = await page.evaluate(() => document.documentElement.getAttribute('data-th'));
  await page.evaluate(t => document.documentElement.setAttribute('data-th', t), th0 === 'blu' ? 'verde' : 'blu');
  const w2 = await wm(); assert.equal(w2.bg, w1.bg, 'A3 la filigrana cambia colore col tema');
  await page.evaluate(t => document.documentElement.setAttribute('data-th', t), th0); await noOverflow(page, 'filigrana'); ok('A3 logo del Chapter in filigrana appena percettibile, senza colore');
  const lg = await page.evaluate(() => { const c = getComputedStyle(document.getElementById('h-logo')); return { f: c.filter, op: +c.opacity }; });
  assert(/grayscale\(1\)/.test(lg.f), 'A3 logo piccolo ancora a colori ' + lg.f); assert(lg.op > 0 && lg.op <= 0.3, 'A3 logo piccolo troppo visibile ' + lg.op); ok('A3 logo piccolo del Chapter appena visibile, senza colori');
  /* A4 (6.15.2). Niente lampi: entrando in una scheda le card compaiono con una sola dissolvenza; i ridisegni per dati nuovi
     (all'avvio 4-5 in mezzo secondo) la proseguono senza farla ripartire da trasparente; a scheda già aperta non animano più */
  const fl = await page.evaluate(() => new Promise(res => {
    const op = () => { const v = document.getElementById('view'), e = v && v.children[2]; return e ? +getComputedStyle(e).opacity : -1; };
    RB.ui.tab = 'altro'; RB.render(); RB.ui.tab = 'home'; RB.render();
    const s = [], t0 = performance.now(); let n = 0;
    (function f() { const t = performance.now() - t0; if (t > 120 * (n + 1) && n < 4) { n++; RB.render(); } s.push(op()); if (t < 900) requestAnimationFrame(f); else { RB.render(); res({ s, after: op() }); } })();
  }));
  assert(fl.s[0] < 0.6, 'A4 nessuna animazione entrando nella scheda ' + fl.s[0]);
  assert(fl.s.every((x, i) => !i || x >= fl.s[i - 1] - 0.02), 'A4 la dissolvenza riparte a ogni ridisegno ' + fl.s.map(x => x.toFixed(2)).join(' '));
  assert(fl.after > 0.98, 'A4 ridisegno a scheda aperta ancora animato ' + fl.after); ok('A4 avvio senza lampi: una sola dissolvenza anche con più ridisegni');

  /* B. Avvisi: uno non letto, pallino sulla scheda; aprendolo diventa letto e il server lo registra */
  assert.equal(await page.locator('#notices .notice.unread').count(), 1); assert.equal((await page.locator('#home-dot').innerText()).trim(), '1');
  assert(/Da leggere: 1/.test(await page.locator('#h-notices .hc-h').innerText()));
  await page.locator('#notices .notice.unread').click(); await page.waitForSelector('.sheet.in #nt-read');
  assert(/Venerdì alle 20/.test(await page.locator('#nt-read').innerText()));
  await page.waitForFunction(() => !document.querySelector('#home-dot'), null, { timeout: 4000 });
  assert(log.some(l => l.fn === 'rc_notice_read' && l.body.p_id === ID(80)), 'B1 lettura non inviata');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  assert.equal(await page.locator('#notices .notice.unread').count(), 0); ok('B1 avviso aperto: letto, pallino sparito, lettura registrata');
  const nr = log.filter(l => l.fn === 'rc_notice_read').length;
  await page.locator('#notices .notice').first().click(); await page.waitForSelector('.sheet.in #nt-read'); await page.waitForTimeout(300);
  assert.equal(log.filter(l => l.fn === 'rc_notice_read').length, nr, 'B2 seconda lettura reinviata'); await page.keyboard.press('Escape'); await page.waitForTimeout(400); ok('B2 riaperto: nessuna nuova registrazione');

  /* C. Chi ha letto: in Altro → Avvisi «letto da N su M» e l'elenco con l'ora */
  await page.evaluate(() => RB.noticesManage()); await page.waitForSelector('.sheet.in .nt-rd');
  assert(/letto da 2 su 2/.test(await page.locator('.sheet.in .list').last().innerText()), 'C1 contatore');
  assert.equal(await page.locator('.sheet.in .nt-rd').count(), 1, 'C1 contatore anche sugli avvisi a tutti (6.14.0: solo Direttivo)');
  await page.locator('.sheet.in .nt-rd').first().click(); await page.waitForSelector('#nt-reads .kpis');
  const rd = await page.locator('#nt-reads').innerText(); assert(/Rossi Mario/.test(rd) && /Verdi Laura/.test(rd) && /Non ancora letto/.test(rd), 'C1 elenco ' + rd);
  await page.keyboard.press('Escape'); await page.waitForTimeout(350); await page.keyboard.press('Escape'); await page.waitForTimeout(400); ok('C1 tracciamento letture per chi gestisce gli avvisi');

  /* D. Aprire e chiudere un modulo senza toccarlo non lascia bozze */
  await page.evaluate(() => RB.runForm(null)); await page.waitForSelector('#rf-title'); await page.waitForTimeout(1800);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  assert.equal((await drafts(page)).length, 0, 'D1 bozza vuota creata'); assert.equal(await page.locator('#dr-banner').count(), 0); ok('D1 nessuna bozza se non si scrive nulla');

  /* E. Nuovo Run: si scrive, l'app si chiude (ricarica), la Home chiede di riprendere */
  await page.evaluate(() => RB.runForm(null)); await page.waitForSelector('#rf-title');
  await page.fill('#rf-title', 'Giro delle Marche'); await page.fill('#rf-fee', '320');
  /* il salvataggio automatico può scattare dopo il titolo e prima della quota: si attende la bozza con entrambi (CI WebKit) */
  await page.waitForFunction(() => { const l = RB.drafts.list(); return l.length === 1 && l[0].data && l[0].data.fee === '320'; }, null, { timeout: 5000 });
  let dl = await drafts(page); assert.equal(dl[0].kind, 'form'); assert.equal(dl[0].title, 'Giro delle Marche'); assert.equal(dl[0].data.fee, '320');
  await page.reload(); await login();
  await page.waitForSelector('#dr-banner'); assert(/Hai una bozza da finire/.test(await page.locator('#dr-banner').innerText()) && /Giro delle Marche/.test(await page.locator('#dr-banner').innerText()));
  await noOverflow(page, 'banner bozza'); ok('E1 riapertura: banner con Riprendi / Scarta');
  await page.click('.tab[data-tab=run]'); await page.waitForSelector('#dr-list'); assert(/Giro delle Marche/.test(await page.locator('#dr-list').innerText()) && /Bozza/.test(await page.locator('#dr-list').innerText())); ok('E2 sezione Bozze in cima ai Run');
  await page.click('.tab[data-tab=home]'); await page.click('#dr-resume'); await page.waitForSelector('#rf-title');
  assert.equal(await page.inputValue('#rf-title'), 'Giro delle Marche'); assert.equal(await page.inputValue('#rf-fee'), '320'); assert.equal(await page.getAttribute('#rf-km', 'readonly'), ''); ok('E3 Riprendi: dati ritrovati');
  await page.fill('#rf-title', 'Giro delle Marche 2'); await page.waitForTimeout(300);
  await page.locator('.sheet:has(#rf-title) .sb.r').click(); await page.waitForFunction(() => !document.getElementById('rf-title'), null, { timeout: 6000 });
  assert.equal(log.filter(l => l.fn === 'rc_run_save').pop().body.p.title, 'Giro delle Marche 2'); assert.equal((await drafts(page)).length, 0, 'E4 bozza rimasta dopo il salvataggio');
  await page.waitForTimeout(300); assert.equal(await page.locator('#dr-list').count() + await page.locator('#dr-banner').count(), 0); ok('E4 salvato sul server: bozza locale eliminata');

  /* F. Modifica di un Run esistente: la bozza tiene l'id e riprende la modifica dello stesso Run */
  await page.evaluate(id => RB.runForm(id), ID(50)); await page.waitForSelector('#rf-title'); await page.fill('#rf-title', 'Castelli Romani'); await waitDrafts(page, 1);
  await page.locator('.sheet:has(#rf-title) .sb.l').click(); await page.waitForTimeout(500);
  /* cerca il toast giusto, non .last(): su WebKit lento l'ultimo può essere un altro toast */
  await page.waitForSelector('.toast:has-text("Bozza salvata sul telefono")', { timeout: 5000 }).catch(() => assert.fail('F1 avviso bozza salvata'));
  dl = await drafts(page); assert.equal(dl[0].data.id, ID(50));
  await page.evaluate(() => RB.draftResume(RB.drafts.list()[0])); await page.waitForSelector('#rf-title'); assert.equal(await page.inputValue('#rf-title'), 'Castelli Romani');
  await page.locator('.sheet:has(#rf-title) .sb.r').click(); await page.waitForFunction(() => !document.getElementById('rf-title'), null, { timeout: 6000 });
  const fs = log.filter(l => l.fn === 'rc_run_save').pop().body.p; assert.equal(fs.id, ID(50)); assert.equal(fs.status, 'programmato'); assert.equal((await drafts(page)).length, 0); ok('F1 modifica ripresa e salvata sullo stesso Run');

  /* G. Procedura guidata: passo e risposte ripresi; «Annulla tutto» scarta */
  await page.evaluate(() => RB.runWizard()); await page.waitForSelector('#wz-title'); await page.fill('#wz-title', 'Toscana in moto'); await page.click('#wz-next'); await page.waitForSelector('#wz-dt');
  await waitDrafts(page, 1); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  dl = await drafts(page); assert.equal(dl[0].kind, 'wizard'); assert.equal(dl[0].data.step, 1);
  await page.evaluate(() => RB.draftResume(RB.drafts.list()[0])); await page.waitForSelector('#wz-dt'); await page.click('#wz-back'); await page.waitForSelector('#wz-title');
  assert.equal(await page.inputValue('#wz-title'), 'Toscana in moto'); ok('G1 procedura guidata ripresa dal passo giusto');
  await page.click('#wz-back'); await page.waitForSelector('.sheet.in .ask'); await page.locator('.sheet.in .ask').last().locator('.btn.dng, .btn.pri').first().click(); await page.waitForTimeout(500);
  assert.equal((await drafts(page)).length, 0, 'G2 Annulla tutto non ha scartato'); ok('G2 «Annulla tutto» scarta la bozza');

  /* H. Avviso: bozza, poi Scarta dal banner con conferma */
  await page.evaluate(() => RB.noticeEdit(null)); await page.waitForSelector('#nt-t'); await page.fill('#nt-t', 'Raduno di primavera'); await waitDrafts(page, 1);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500); await page.waitForSelector('#dr-banner');
  assert(/Raduno di primavera/.test(await page.locator('#dr-banner').innerText()));
  await page.click('#dr-discard'); await page.waitForSelector('.sheet.in .ask'); await page.locator('.sheet.in .ask').last().locator('.btn.sec').click(); await page.waitForTimeout(400);
  assert.equal((await drafts(page)).length, 1, 'H1 annulla ha scartato');
  await page.click('#dr-discard'); await page.waitForSelector('.sheet.in .ask'); await page.locator('.sheet.in .ask').last().locator('.btn.dng, .btn.pri').first().click(); await page.waitForTimeout(500);
  assert.equal((await drafts(page)).length, 0); assert.equal(await page.locator('#dr-banner').count(), 0); ok('H1 avviso in bozza, Scarta con conferma');

  /* J. Destinatari: selezionare Direttivo, deselezionare un membro, salvare */
  await page.evaluate(() => RB.noticeEdit(null)); await page.waitForSelector('#nt-t'); await page.fill('#nt-t', 'Riunione direttivo');
  await page.waitForSelector('.aud-chips'); assert.equal(await page.locator('.aud-chip.sel').count(), 1, 'J1 un chip selezionato');
  assert(/Tutti/.test(await page.locator('.aud-chip.sel').innerText()), 'J1 default = Tutti');
  await page.locator('.aud-chip', { hasText: 'Direttivo' }).click(); await page.waitForSelector('.aud-list');
  assert(/Direttivo/.test(await page.locator('.aud-chip.sel').innerText()), 'J1 chip Direttivo');
  const rows = await page.locator('.aud-row').count(); assert(rows >= 1, 'J1 lista membri visibile: ' + rows);
  assert(await page.locator('.aud-chk.on').count() >= 1, 'J1 almeno un membro selezionato');
  const cnt = await page.locator('#aud-cnt').innerText(); assert(/\d+/.test(cnt), 'J1 contatore ' + cnt);
  /* 6.8.0: righe come nella scheda Membri; ricerca ≥ 16 px (sotto iPhone ingrandisce la pagina) */
  const fsz = await page.evaluate(() => [getComputedStyle(document.querySelector('.aud-row .rt b')).fontSize, getComputedStyle(document.querySelector('#aud-s')).fontSize].map(parseFloat));
  assert(fsz[0] >= 17 && fsz[1] >= 16, 'J1 caratteri destinatari ' + fsz);
  ok('J1 chip Direttivo: lista con spunte e contatore');
  /* deselezionare il primo membro */
  const before = await page.locator('.aud-chk.on').count();
  await page.locator('.aud-row').first().click(); await page.waitForTimeout(200);
  assert.equal(await page.locator('.aud-chk.on').count(), before - 1, 'J2 deselezionato');
  ok('J2 deselezionare un membro');
  /* chip Scegli: parte vuoto */
  await page.locator('.aud-chip', { hasText: 'Scegli' }).click(); await page.waitForSelector('.aud-list'); await page.waitForTimeout(200);
  assert.equal(await page.locator('.aud-chk.on').count(), 0, 'J3 Scegli vuoto');
  /* selezionare un membro */
  await page.locator('.aud-row').first().click(); await page.waitForTimeout(200);
  assert.equal(await page.locator('.aud-chk.on').count(), 1, 'J3 un membro scelto');
  ok('J3 Scegli: lista vuota, poi un membro');
  /* salvare con audience custom */
  await page.locator('.sheet:has(#nt-t) .sb.r').click();
  await page.waitForFunction(() => !document.getElementById('nt-t'), null, { timeout: 6000 });
  const ns = log.filter(l => l.fn === 'rc_notice_save').pop();
  assert.equal(ns.body.p_audience, 'custom', 'J4 audience salvata');
  assert(Array.isArray(ns.body.p_recipients) && ns.body.p_recipients.length === 1, 'J4 recipients: ' + JSON.stringify(ns.body.p_recipients));
  ok('J4 salvato con audience custom e 1 destinatario');
  /* chiudi il dialogo WhatsApp se compare */
  if (await page.locator('.sheet.in .ask').count()) { await page.locator('.sheet.in .ask .btn.sec, .sheet.in .sb.l').first().click(); await page.waitForTimeout(400); }

  /* I. Sito del Chapter anche in Altro; schede larghe abbastanza a 320 px */
  await page.click('.tab[data-tab=altro]'); await page.waitForSelector('#site-row'); assert.equal(await page.getAttribute('#site-row', 'href'), 'https://www.romachapter.com/');
  await page.click('.tab[data-tab=soci]'); await page.waitForSelector('#soc-seg'); await page.click('#soc-seg button[data-v=dir]'); await page.waitForSelector('.org, .empty'); ok('I1 sito in Altro; Soci e Direttivo nella stessa scheda');
  await page.setViewportSize({ width: 320, height: 640 }); await page.click('.tab[data-tab=home]'); await page.waitForTimeout(300); await noOverflow(page, 'home 320');
  const tw = await page.evaluate(() => [...document.querySelectorAll('.tab')].map(e => Math.round(e.getBoundingClientRect().width)));
  assert(tw.every(x => x >= 40) || (await page.evaluate(() => innerWidth)) > 900, 'I2 schede strette ' + tw); ok('I2 320 px: niente scorrimento orizzontale, schede ≥ 40 px');
  await ctx.close();

  /* ---------- socio ---------- */
  ({ ctx, page, log, st } = await open('socio'));
  assert.equal(await page.locator('#h-todo').count(), 0, 'S1 Da fare al socio'); assert.equal(await page.locator('#dr-banner').count(), 0);
  const me = await page.locator('#h-me').innerText(); assert(/30,00/.test(me) && /Run fatti nel/.test(me), 'S1 la mia situazione ' + me);
  assert.equal(await page.locator('#nx .nx-me .seg').count(), 1, 'S1 risposta al Run dalla Home'); ok('S1 socio: situazione con quota da pagare, niente Da fare');
  await page.click('#h-fees'); await page.waitForSelector('.tab[data-tab=quote].on'); ok('S2 tocco sulla quota apre Quote');
  await page.click('.tab[data-tab=altro]'); await page.click('#sa-chapter'); await page.waitForSelector('.sheet.in #ch-site');
  assert.equal(await page.getAttribute('#ch-site', 'href'), 'https://www.romachapter.com/'); ok('S3 Il Chapter: pulsante sito ufficiale in cima');
  await ctx.close(); await browser.close();
  return { res, errors };
}

if (require.main !== module) { module.exports = { backend }; return; }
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
