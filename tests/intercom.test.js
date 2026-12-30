// 8.6.0: Intercom a chiamata, solo per l'Organizzazione. Più telefoni insieme, con la vera funzione del server (supabase/functions/intercom) davanti a un finto Cloudflare.
// Con Chromium la voce passa davvero (WebRTC, microfono finto) e se ne misura il livello; con gli altri motori si provano schermate e regole.
// Uso: node intercom.test.js [dispositivo|all] · SHOTS=<cartella> salva le schermate · richiede Node 22.18 o successivo
const pw = require(process.env.PW || 'playwright');
const assert = require('assert'), path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/', NATIVE = process.env.ENGINE === 'native';
const ID = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DEVICES = ['iPhone SE', 'iPhone 14', 'iPhone 14 landscape', 'Pixel 7', 'iPad (gen 7)', 'Desktop Chrome', 'Desktop Safari', 'Desktop Firefox'];
const RID = ID(50), iso = min => new Date(Date.now() + min * 60000).toISOString();
const PEOPLE = [['Paolo', 'Presidente', 'direttore'], ['Mario', 'Rossi', 'c_photographer'], ['Anna', 'Conti', 'officer'], ['Luca', 'Gialli', 'head_road_captain'], ['Sara', 'Neri', 'safety'], ['Vera', 'Fuori', 'officer'], ['Ugo', 'Semplice', 'socio']];
const members = PEOPLE.map((n, i) => ({ id: ID(i + 1), first_name: n[0], last_name: n[1], title: n[2], active: true }));
const CODE = i => 'ABCD234' + i, who = code => members[+code.slice(-1)];
const state = (i, W) => ({ ok: true, server_time: iso(0), me: Object.assign({}, members[i], { perms: ['members_view'] }), profiles: [], members, signups: [0, 1, 2, 4, 6].map(k => ({ run_id: RID, member_id: ID(k + 1), status: 'si', passengers: 0 })), settings: { chapter: { name: 'Roma Chapter' } }, weather: {}, reports: [], acks: [RID + ':1'], halts: [], lost: [],
  runs: W.run ? [{ id: RID, title: '[TEST] Giro ai Castelli', run_date: iso(-10), days: 1, status: 'programmato', difficulty: 'media', stops: [], rooms: [], extras: [], installments: [], day_starts: {}, formation: [], started_at: iso(-10), started_day: 1, destination: 'Frascati' }] : [] });

/* ---------- finto Cloudflare: con Chromium inoltra la voce da una pagina a parte ---------- */
const SFU_PAGE = () => {
  /* come il vero Cloudflare: i pacchetti passano da un telefono all'altro così come sono, senza chiavi e senza poterli aprire. Una traccia finta dà il ritmo, il contenuto è quello ricevuto */
  const relay = () => { const Q = {}, N = {}; self.onmessage = () => postMessage(N); self.onrtctransform = e => { const x = e.transformer, o = x.options, q = []; if (o.to) (Q[o.to] = Q[o.to] || []).push(q); x.readable.pipeTo(new WritableStream({ async write(f) { const k = '#' + o.id + (o.from ? ' da ' : ' a ') + (o.from || o.to).replace(/0{5,}|[0-9a-f]{32}/g, ''); N[k] = (N[k] || 0) + 1; if (!o.ok) { o.ok = 1; postMessage(o.id); }
    if (o.from) { (Q[o.from] || []).forEach(l => { l.push(f.data.slice(0)); if (l.length > 10) l.shift(); }); return; } const d = q.shift(); if (d) { f.data = d; await w.write(f); } } })); const w = x.writable.getWriter(); }; };
  const S = {}, A = new AudioContext(), post = new Worker(URL.createObjectURL(new Blob(['(' + relay + ')()']))), live = new Set(); let n = 0, id = 0;
  /* con molti telefoni usciti ancora in memoria, ogni tanto Chrome non aggancia l'inoltro a una connessione nuova: finché non passa nulla si riaggancia */
  const T = (s, x, o) => { let k; const set = () => { live.add(k = ++id); x.transform = new RTCRtpScriptTransform(post, Object.assign({ id: k }, o)); }; set(); let t = 0; const iv = setInterval(() => { if (!live.has(k) || t > 5) return clearInterval(iv); if (s.pc.connectionState === 'connected' && s.pc.signalingState === 'stable') { live.delete(k); t++; window.redo = (window.redo || 0) + 1; set(); } }, 1500); };
  let told = null; post.onmessage = e => { if (typeof e.data === 'object') told(e.data); else live.delete(e.data); };
  /* se una voce manca: pacchetti passati nell'inoltro e stato delle ultime connessioni */
  window.sfuState = async () => { const N = await new Promise(r => { told = r; post.postMessage(0); }), P = []; for (const k of Object.keys(S).slice(-3)) { const m = []; (await S[k].pc.getStats()).forEach(x => { if (/^(in|out)bound-rtp/.test(x.type)) m.push(x.mid + ':' + (x.packetsReceived ?? x.packetsSent)); }); P.push([k.slice(-2), S[k].pc.connectionState, S[k].pc.signalingState, S[k].wait, S[k].pc.getTransceivers().map(t => t.mid + t.currentDirection).join(), m.join()]); } return JSON.stringify([Object.entries(N).slice(-16), P, [...live], A.state, window.redo]); };
  const osc = A.createOscillator(), beat = A.createMediaStreamDestination(); osc.connect(beat); osc.start();
  const ice = pc => new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, 1000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); });
  window.sfu = async (sid, op, b) => {
    if (op === 'new') { const id = 'sess' + String(++n).padStart(28, '0'); S[id] = { pc: new RTCPeerConnection({ bundlePolicy: 'max-bundle' }), local: {}, wait: false }; const pc = S[id].pc; /* telefono uscito: si smette di trasmettergli, senza chiudere, che qui può fermare anche le altre voci */ pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.getSenders().forEach(x => x.replaceTrack(null)); }; return { sessionId: id }; }
    const s = S[sid]; if (!s || s.wait && op !== 'renegotiate') return { errorCode: 'invalid', errorDescription: 'attesa risposta' };
    if (op === 'renegotiate') { await s.pc.setRemoteDescription(b.sessionDescription); s.wait = false; return { ok: 1 }; }
    if (b.sessionDescription) {
      await s.pc.setRemoteDescription(b.sessionDescription);
      const tr = b.tracks.map(x => { const t = s.pc.getTransceivers().find(y => y.mid === x.mid); T(s, t.receiver, { from: sid + x.trackName }); s.local[x.trackName] = 1; return { mid: x.mid, trackName: x.trackName }; });
      await s.pc.setLocalDescription(await s.pc.createAnswer()); await ice(s.pc);
      return { sessionDescription: { type: 'answer', sdp: s.pc.localDescription.sdp }, tracks: tr };
    }
    const add = b.tracks.map(x => { const t = S[x.sessionId] && S[x.sessionId].local[x.trackName]; const y = t && s.pc.addTransceiver(beat.stream.getAudioTracks()[0].clone(), { direction: 'sendonly' }); if (y) T(s, y.sender, { to: x.sessionId + x.trackName }); return [x, y]; });
    if (add.some(a => a[1])) { await s.pc.setLocalDescription(await s.pc.createOffer()); await ice(s.pc); s.wait = true; }
    return { requiresImmediateRenegotiation: s.wait, sessionDescription: s.wait ? { type: 'offer', sdp: s.pc.localDescription.sdp } : undefined, tracks: add.map(([x, t]) => t ? { sessionId: x.sessionId, trackName: x.trackName, mid: t.mid } : { sessionId: x.sessionId, trackName: x.trackName, errorCode: 'not_found_track_error' }) };
  };
};
/* motori senza microfono finto: connessione e microfono simulati */
const FAKE_RTC = () => {
  class PC extends EventTarget {
    constructor() { super(); this.tr = []; this.iceGatheringState = 'complete'; this.connectionState = 'new'; this.sent = 0; }
    addTransceiver() { const t = { mid: null, sender: { replaceTrack: () => Promise.resolve() } }; this.tr.push(t); return t; }
    createOffer() { return Promise.resolve({ type: 'offer', sdp: 'v=0' }); } createAnswer() { return Promise.resolve({ type: 'answer', sdp: 'v=0' }); }
    setLocalDescription(d) { this.localDescription = d; this.tr.forEach((t, i) => { t.mid = String(i); }); return Promise.resolve(); }
    setRemoteDescription(d) { if (d.type === 'offer' && this.ontrack) { const o = (window._ac = window._ac || new AudioContext()).createMediaStreamDestination().stream.getAudioTracks()[0]; for (let i = 0; i < 12; i++) this.ontrack({ receiver: {}, transceiver: { mid: String(i) }, track: o.clone() }); } setTimeout(() => { this.connectionState = 'connected'; if (this.onconnectionstatechange) this.onconnectionstatechange(); }, 20); return Promise.resolve(); }
    getStats() { return Promise.resolve(new Map([['a', { type: 'outbound-rtp', packetsSent: ++this.sent }]])); } close() { this.connectionState = 'closed'; }
  }
  window.RTCPeerConnection = PC; window.RTCRtpScriptTransform = class { constructor(w, o) { if (!(w instanceof Worker) || !o.keys.length) throw new Error('cifratura senza chiavi'); } };
  const g = () => { const t = new EventTarget(); Object.assign(t, { muted: false, kind: 'audio', stop() {}, clone() { return t; } }); return Promise.resolve({ getAudioTracks: () => [t] }); };
  /* sul prototipo: WebKit può ricreare navigator.mediaDevices e perdere quanto scritto sull'oggetto */
  const md = { getUserMedia: g }; Object.defineProperty(Navigator.prototype, 'mediaDevices', { configurable: true, get: () => md });
};
/* regola di Safari: play() riesce solo in un tocco o su un elemento già sbloccato da un tocco (evaluate di Playwright non conta) */
const SAFARI = () => { let T = 0; addEventListener('click', e => { if (e.isTrusted) T = performance.now(); }, true); const P = HTMLMediaElement.prototype, play = P.play;
  P.play = function () { if (performance.now() - T < 1000) this._ok = 1; if (!this._ok) { this.pause(); return Promise.reject(new DOMException('no', 'NotAllowedError')); } return play.call(this); }; };

let handler = null, sfuCall = null, sfuLog = [], down = false, sfuState = null;
const env = { SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: 'srv', IC_APP_SECRET: 'chiave-di-prova' };
async function server(W) {
  global.Deno = { env: { get: k => env[k] }, serve: f => { handler = f; } };
  const real = global.fetch;
  global.fetch = async (u, o = {}) => {
    u = String(u); const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
    if (u.startsWith('http://db.test/')) { const c = JSON.parse(o.body).p_code, m = who(c); if (!m || !/^ABCD234\d$/.test(c)) return J({ ok: false, error: 'auth' }); return J(u.endsWith('rc_login') ? { ok: true, me: m } : state(+c.slice(-1), W)); }
    if (u.startsWith('https://rtc.live.cloudflare.com/')) {
      assert.equal(o.headers.Authorization, 'Bearer chiave-di-prova'); if (down) return J({ errorCode: 'giu' }, 503);
      const [a, b] = u.split('/sessions/')[1].split('/'), op = a === 'new' ? 'new' : b, body = o.body ? JSON.parse(o.body) : null; sfuLog.push({ sid: a, op, body });
      const r = await sfuCall(a, op, body); return J(r, r.errorCode ? 406 : 200);
    }
    return real(u, o);
  };
  if (!handler) await import(require('url').pathToFileURL(path.join(__dirname, '../supabase/functions/intercom/index.ts')).href);
}
const call = async b => { const r = await handler(new Request('http://f', { method: 'POST', body: JSON.stringify(b) })); return Object.assign({ status: r.status }, await r.json()); };

async function rules(W) {
  let n = 0; sfuCall = async (s, op, b) => op === 'new' ? { sessionId: 'sess' + String(++n).padStart(28, '0') } : op === 'renegotiate' ? {} : { requiresImmediateRenegotiation: true, sessionDescription: { type: 'x', sdp: 'v=0' }, tracks: b.tracks.map((x, i) => ({ sessionId: x.sessionId, trackName: x.trackName, mid: String(i) })) };
  W.run = true;
  assert.equal((await call({ a: 'join', code: 'SBAGLIATO' })).error, 'auth'); assert.equal((await call({ a: 'join', code: CODE(5), run: RID })).error, 'forbidden', 'non iscritto'); assert.equal((await call({ a: 'join', code: CODE(1), run: "x' or 1=1" })).status, 400);
  for (const a of ['join', 'watch']) for (const run of [undefined, RID]) assert.equal((await call({ a, code: CODE(6), run })).error, 'forbidden', 'il semplice socio resta fuori');
  sfuLog = []; const w = await call({ a: 'watch', code: CODE(2) }), wr = await call({ a: 'watch', code: CODE(2), run: RID }); assert(w.ok && w.room && !w.pass && !w.sid && w.room !== wr.room); assert.equal(sfuLog.length, 0, 'in attesa non si usa Cloudflare'); assert.equal((await call({ a: 'watch', code: CODE(5), run: RID })).error, 'forbidden');
  assert.equal((await call({ a: 'pull', pass: 'falso.falso', tracks: [] })).error, 'pass'); assert.equal((await call(null)).status, 400);
  const soc = await call({ a: 'join', code: CODE(2) }), pres = await call({ a: 'join', code: CODE(0) }), run = await call({ a: 'join', code: CODE(0), run: RID });
  assert.equal(soc.room, pres.room); assert.equal(w.room, soc.room); assert.equal(wr.room, run.room); assert.notEqual(run.room, pres.room, 'il Run ha la sua stanza');
  const T = to => [{ sid: soc.sid, to }];
  assert.equal((await call({ a: 'pull', pass: soc.pass, tracks: T('dir') })).error, 'forbidden', 'chi ha un\'altra carica non sente ciò che è per il Presidente'); assert((await call({ a: 'pull', pass: pres.pass, tracks: T('dir') })).ok); assert.equal((await call({ a: 'pull', pass: pres.pass, tracks: T('toString') })).status, 400);
  assert.equal((await call({ a: 'pub', pass: soc.pass, sdp: 'v=0', tracks: [{ to: 'altro', mid: '0' }] })).status, 400); assert.equal((await call({ a: 'pub', pass: soc.pass, sdp: 'x', tracks: [{ to: 'all', mid: '0' }] })).status, 400);
  const p = JSON.parse(atob(soc.pass.split('.')[0])); p.t = 'direttore'; assert.equal((await call({ a: 'pull', pass: btoa(JSON.stringify(p)) + '.' + soc.pass.split('.')[1], tracks: T('dir') })).error, 'pass', 'lasciapassare modificato');
  sfuLog = []; await call({ a: 'pull', pass: run.pass, tracks: T('all') }); assert(sfuLog[0].body.tracks[0].trackName.startsWith(run.room), 'le voci si cercano solo nella propria stanza');
  /* destinatari scelti: stanza privata, entra solo chi è stato scelto */
  const sel = await call({ a: 'join', code: CODE(1), with: [ID(3), ID(5)] }), ans = await call({ a: 'join', code: CODE(2), g: sel.g }), rev = await call({ a: 'join', code: CODE(2), with: [ID(5), ID(2)] }), w4 = await call({ a: 'watch', code: CODE(4) });
  assert(sel.ok && ans.ok); assert.equal(sel.room, ans.room); assert.equal(rev.room, sel.room, 'stesse persone, stessa stanza'); assert.equal(rev.o, sel.o); assert(![soc.room, run.room, w.bell].includes(sel.room)); assert.deepEqual(sel.with, [ID(2), ID(3), ID(5)]);
  assert.equal(w4.bell, w.bell); assert(sel.rings.includes(w4.tag) && sel.rings.includes(w.tag)); assert.equal(sel.rings.length, 2); assert(!sel.rings.includes((await call({ a: 'watch', code: CODE(0) })).tag)); assert.equal((await call({ a: 'join', code: CODE(0), g: sel.g })).error, 'forbidden', 'chi non è scelto non entra');
  assert.equal((await call({ a: 'join', code: CODE(1), with: [ID(7)] })).error, 'forbidden', 'un socio non si può scegliere'); for (const x of [[], ['x'], 'x', Array(20).fill(ID(3))]) assert.equal((await call({ a: 'join', code: CODE(1), with: x })).status, 400); assert.equal((await call({ a: 'join', code: CODE(1), with: [ID(2)] })).error, 'forbidden', 'solo sé stessi');
  assert.equal((await call({ a: 'join', code: CODE(0), g: sel.pass })).error, 'forbidden'); assert.equal((await call({ a: 'pull', pass: sel.g, tracks: T('all') })).error, 'pass', 'i lasciapassare non si scambiano'); assert.equal((await call({ a: 'join', code: CODE(6), g: sel.g })).error, 'forbidden');
  /* cifratura: chi entra nella stessa stanza ha le stesse chiavi, una per giorno; chi ha una versione vecchia sta in un'altra stanza e non le riceve */
  const J = (i, x) => call(Object.assign({ a: 'join', code: CODE(i), e: 1 }, x)), e1 = await J(1), e2 = await J(2), er = await J(0, { run: RID }), es = await J(1, { with: [ID(3), ID(5)] }), eg = await J(2, { g: es.g }), ew = await call({ a: 'watch', code: CODE(2), e: 1 });
  assert.deepEqual(e1.keys, e2.keys); assert.deepEqual(es.keys, eg.keys); assert.equal(new Set([e1, er, es].flatMap(x => x.keys.map(k => k[1]))).size, 9, 'chiavi diverse per stanza e per giorno'); assert(e1.keys.every(k => /^[0-9a-f]{64}$/.test(k[1]) && k[0] >= 0 && k[0] < 256)); assert.equal(e1.keys[0][0], Math.floor(Date.now() / 864e5) % 256);
  assert(!soc.keys && !ew.keys && ew.room === e1.room && ew.room !== w.room && ew.bell !== w.bell); assert(!JSON.stringify(sfuLog).includes(e1.keys[0][1]), 'la chiave non arriva a Cloudflare');
  const real = Date.now; try { Date.now = () => real() + 864e5; const tom = await J(2); assert(e1.keys.some(k => k[0] === tom.keys[0][0] && k[1] === tom.keys[0][1]) && tom.keys.some(k => k[1] === e1.keys[0][1]), 'chi entra dopo mezzanotte si sente con chi c\'era già'); } finally { Date.now = real; }
  assert(!JSON.stringify([soc, pres]).includes('chiave-di-prova'), 'la chiave non esce'); down = true; assert.equal((await call({ a: 'join', code: CODE(1) })).error, 'server'); down = false; W.run = false;
}

async function run(dev) {
  const base = Object.assign({}, pw.devices[dev]), bn = base.defaultBrowserType || 'chromium'; delete base.defaultBrowserType;
  const engine = NATIVE ? bn : 'chromium', VOICE = engine === 'chromium';
  const browser = await pw[engine].launch(VOICE ? { args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] } : {});
  const errors = [], res = [], ok = n => { res.push(n); if (process.env.V) console.log(dev, n); }, W = { run: false }, socks = new Set(), pres = {}, phones = [], calls = [], favDb = {}, saved = []; let ref = 0, notiDb = [1, 2, 3, 4, 5, 6].map(ID);
  await server(W); await rules(W); ok('0 regole del server');
  if (VOICE) { const sp = await browser.newPage(); await sp.goto(BASE + 'manifest.webmanifest'); await sp.evaluate('(' + SFU_PAGE + ')()'); sfuCall = (s, op, b) => sp.evaluate(a => window.sfu(...a), [s, op, b]); sfuState = () => sp.evaluate(() => window.sfuState()); }
  const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + n + '-' + dev.replace(/\W+/g, '_') + '.png' }); };
  /* presenze come su Supabase Realtime */
  function realtime(ws) {
    let topic, key; const all = (ev, payload) => { for (const x of socks) if (x.topic === topic && !x.dead) x.ws.send(JSON.stringify({ topic, event: ev, payload, ref: null })); }, me = { ws };
    const bye = () => { if (!socks.has(me)) return; socks.delete(me); const old = (pres[topic] || {})[key]; if (old) { delete pres[topic][key]; all('presence_diff', { joins: {}, leaves: { [key]: { metas: [old] } } }); } }; me.bye = bye;
    ws.onMessage(s => { const m = JSON.parse(s); if (me.dead) return;
      if (m.event === 'heartbeat') ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref }));
      if (m.event === 'phx_join') { topic = me.topic = m.topic; key = m.payload.config.presence.key; socks.add(me); const P = pres[topic] = pres[topic] || {}; ws.send(JSON.stringify({ topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref })); ws.send(JSON.stringify({ topic, event: 'presence_state', payload: Object.fromEntries(Object.entries(P).map(([k, v]) => [k, { metas: [v] }])) })); }
      else if (m.event === 'presence') { const old = pres[topic][key], x = pres[topic][key] = Object.assign({ phx_ref: 'r' + (++ref) }, m.payload.payload); all('presence_diff', { joins: { [key]: { metas: [x] } }, leaves: old ? { [key]: { metas: [old] } } : {} }); } });
    ws.onClose(bye);
  }
  async function phone(i, o = {}) {
    const ctx = await browser.newContext(Object.assign({}, base, { locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block', reducedMotion: 'reduce' }, VOICE ? { permissions: ['microphone'] } : {}));
    const page = await ctx.newPage(); page.setDefaultTimeout(30000); phones.push(page);
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '' })); await page.routeWebSocket(/realtime/, realtime);
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    await page.route('**/functions/v1/intercom', async r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ headers: H }); const x = await handler(new Request('http://f', { method: 'POST', body: r.request().postData() })); await r.fulfill({ status: x.status, contentType: 'application/json', headers: H, body: await x.text() }).catch(() => {}); });
    await page.route('**/rest/v1/rpc/**', async r => { const fn = r.request().url().split('/rpc/')[1], s = state(i, W); let out = { ok: true };
      if (fn === 'rc_login') out.me = s.me; else if (fn === 'rc_sync') out = s; else if (fn === 'rc_photos') out.photos = {}; else if (fn === 'rc_ic_call') calls.push(Object.assign({ who: i }, r.request().postDataJSON())); else if (fn === 'rc_ic_favs') { const f = r.request().postDataJSON().p_favs; if (f) favDb[i] = f; out.favs = favDb[i] || []; } else if (fn === 'rc_ic_noti') out.ids = notiDb.slice(); else if (fn === 'rc_push_save') saved.push(i); else if (fn === 'rc_sos_poll') out = { ok: true, open: 0 }; else if (fn === 'rc_notice_list') out.items = []; else if (fn === 'rc_pay_list') out = { ok: true, payments: [], receipts: [], expenses: [], claims: [], dues: [] };
      await r.fulfill({ contentType: 'application/json', body: JSON.stringify(out), headers: H }); });
    await page.addInitScript(x => { try { localStorage.setItem('rb.tour', '1'); localStorage.setItem('rb.hint', '1'); if (x) localStorage.setItem('rb.pref', JSON.stringify(x)); } catch (e) {} }, o.pref || null); await page.addInitScript(SAFARI); if (!VOICE) await page.addInitScript(FAKE_RTC);
    page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load|favicon|net::|CORS request|Navigated away|access control checks/.test(m.text())) errors.push(m.text()); });
    if (o.sub) await page.addInitScript(() => { const reg = { pushManager: { getSubscription: () => Promise.resolve({ endpoint: 'https://push.test/1', toJSON: () => ({ endpoint: 'https://push.test/1', keys: {} }) }) } }; Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg), register: () => Promise.resolve(reg), addEventListener() {}, getRegistration: () => Promise.resolve(reg) } }); window.PushManager = window.PushManager || function () {}; window.Notification = Object.assign(function () {}, { permission: 'granted' }); });
    await page.goto(BASE); await page.fill('#code', CODE(i)); await page.click('button.btn.pri'); await page.waitForSelector('#h-ic'); return page;
  }
  const has = (p, s, sel = 'body') => p.waitForFunction(([s, q]) => { const e = document.querySelector(q); return e && e.innerText.includes(s); }, [s, sel]).catch(async () => { await shot(p, 'ko'); throw new Error('manca «' + s + '» in ' + sel + ': ' + (await p.evaluate(q => (document.querySelector(q) || document.body).innerText, sel)).slice(0, 400) + ' · altri: ' + (await Promise.all(phones.map(x => x.evaluate(() => (document.querySelector('#ic') || {}).innerText).catch(() => '')))).join(' | ').replace(/\n/g, ' ')); });
  /* destinatario non collegato: il pulsante lo chiama */
  const away = async (p, k, c = '#ic') => (await p.locator(c + ' [data-ic=' + k + ']').innerText()).includes('tocca per chiamare');
  /* se c'è già una chiamata l'avviso sta davanti al pulsante: si risponde */
  const enter = async p => { let e; for (let i = 0; i < 6; i++) { const y = await p.locator('#ic-yes').count(); try { await p.click(y ? '#ic-yes' : '#h-ic', { timeout: 4000 }); await p.waitForSelector('#ic', { timeout: 4000 }); return; } catch (x) { e = x; if (await p.locator('#ic').count()) return; } } await shot(p, 'ko'); throw e; };
  /* voci che si sentono davvero dagli altoparlanti */
  const heard = p => p.evaluate(async () => { const c = window._c || (window._c = new AudioContext()); await c.resume(); const L = [...document.querySelectorAll('.ic-pl')].filter(x => x.srcObject).map(x => { const s = c.createMediaStreamSource(x.srcObject), m = c.createAnalyser(); m.fftSize = 32768; s.connect(m); return [x, m, s]; }); await new Promise(r => setTimeout(r, 1300)); let n = 0; for (const [x, m, s] of L) { const w = new Float32Array(32768); m.getFloatTimeDomainData(w); s.disconnect(); if (Math.sqrt(w.reduce((q, y) => q + y * y, 0) / w.length) > .004 && !x.paused) n++; } return n; });
  const hears = async (p, n, l) => { if (!VOICE) return; let v; for (let i = 0; i < 10; i++) { v = await heard(p); if (v === n) return; } const st = await p.evaluate(() => [...document.querySelectorAll('.ic-pl')].filter(x => x.srcObject).map(x => ({ fermo: x.paused, ko: !!x.ko, err: x.error && x.error.code, pronto: x.readyState, tracce: x.srcObject.getAudioTracks().map(t => t.readyState + (t.muted ? ' muta' : '')) }))); assert.fail(dev + ' ' + l + ': voci ' + v + ' invece di ' + n + ' ' + JSON.stringify(st) + ' inoltro ' + await sfuState()); };
  async function layout(p, l, root = '#ic') {
    const bad = await p.evaluate(q => { const b = [], R = document.querySelector(q); if (R.scrollHeight > R.clientHeight + 1 || R.scrollWidth > R.clientWidth + 1) b.push('scorre'); const els = [...R.querySelectorAll('button,.ic-who')].map(e => [e.id || e.dataset.ic || e.className, e.getBoundingClientRect(), e]);
      els.forEach(([n, r, e], i) => { const s0 = e.closest('.ic-side'); if (s0) { const y = s0.scrollTop; e.scrollIntoView({ block: 'nearest' }); r = e.getBoundingClientRect(); s0.scrollTop = y; } if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) b.push('fuori ' + n); if (r.height < 43.5) b.push('piccolo ' + n); if (e.scrollWidth > e.clientWidth + 1) b.push('tagliato ' + n); els.slice(i + 1).forEach(([m, s]) => { if (Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) b.push(n + ' sopra ' + m); }); });
      const side = R.querySelector('.ic-side'); if (side && side.clientHeight < 60) b.push('elenco troppo basso ' + side.clientHeight); return b; }, root);
    if (bad.length) await shot(p, 'ko'); assert(!bad.length, dev + ' ' + l + ': ' + bad.join(', '));
  }

  /* A. senza Run: chiunque entra per primo, tutti parlano */
  const a = await phone(1); await shot(a, '0-home'); assert.equal(await a.locator('#ic-band').count(), 0);
  /* telefono che non sa cifrare: l'app lo dice e non apre nulla, mai voce in chiaro */
  await a.evaluate(() => { window._T = window.RTCRtpScriptTransform; window.RTCRtpScriptTransform = undefined; }); await a.click('#h-ic'); await has(a, 'non può cifrare la voce', '#toasts'); assert.equal(await a.locator('#ic,#ic-band').count(), 0); await a.evaluate(() => { window.RTCRtpScriptTransform = window._T; }); ok('A0 senza cifratura non parte');
  await a.click('#h-ic');
  /* WebKit su Windows non ha l'audio web: l'app deve dirlo e non aprire nulla. Il resto si prova su Linux e macOS */
  if (NATIVE && process.platform === 'win32' && engine === 'webkit' && !await a.evaluate(() => !!(window.AudioContext || window.webkitAudioContext))) { await has(a, 'non può cifrare la voce', '#toasts'); assert.equal(await a.locator('#ic,#ic-band').count(), 0); ok('A1 browser senza audio: avviso'); await browser.close(); return { res, errors }; }
  await has(a, 'Tocca chi vuoi chiamare', '#ic'); await has(a, 'In linea: 1', '#ic-n'); for (const k of ['all', 'dir', 'safety', 'hrc']) assert(await away(a, k)); await layout(a, 'da solo'); ok('A1 primo a entrare');
  const b = await phone(2); await b.click('#h-ic'); await has(a, 'Conti Anna', '#ic-list'); await has(b, 'Rossi Mario', '#ic-list'); assert(!await away(a, 'all')); assert(await away(a, 'dir'), 'Presidente non in linea'); await has(a, 'tocca per chiamare', '[data-ic=dir]'); ok('A2 chi è in linea');
  await b.click('#ic [data-ic=all]'); await has(a, 'Conti Anna', '.ic-who.on'); await has(b, 'Tocca per chiudere', '[data-ic=all]'); await hears(a, 1, 'socio → officer'); await hears(b, 0, 'non sente sé stesso'); await shot(a, '1-ascolta'); await shot(b, '2-parla'); await layout(a, 'ascolta'); await layout(b, 'parla');
  await a.click('#ic [data-ic=all]'); await has(b, 'Rossi Mario', '.ic-who.on'); await hears(b, 1, 'officer → socio'); await hears(a, 1, 'nei due versi insieme'); ok('A3 voce nei due versi');
  await a.click('#ic [data-ic=all]'); await b.click('#ic [data-ic=all]'); await has(a, 'Nessuno sta parlando', '.ic-who'); await hears(a, 0, 'microfoni chiusi'); ok('A4 secondo tocco: chiuso');

  /* B. destinatari */
  const p = await phone(0), s = await phone(4); await enter(p); await enter(s); await has(a, 'In linea: 4', '#ic-n'); assert(!await away(a, 'dir')); assert(!await away(a, 'safety')); assert(await away(a, 'hrc'));
  await a.click('#ic [data-ic=dir]'); await has(p, 'Rossi Mario', '.ic-who.on'); await has(b, 'parla con: Direttore', '#ic-list'); await has(b, 'Nessuno sta parlando', '.ic-who'); await hears(p, 1, 'il Presidente sente'); await hears(b, 0, 'gli altri no'); ok('B1 solo al Presidente');
  await a.click('#ic [data-ic=safety]'); await has(s, 'Rossi Mario', '.ic-who.on'); await has(p, 'Nessuno sta parlando', '.ic-who'); await hears(s, 1, 'cambio destinatario'); await hears(p, 0, 'il Presidente non sente più'); await a.click('#ic [data-ic=safety]'); ok('B2 cambio destinatario senza chiudere');

  /* C. fascia nell'app, chiamata, permesso, ricollegamento */
  await b.click('#ic-min'); await has(b, 'in linea: 4', '#ic-band'); await b.click('[data-tab=run]'); await p.click('#ic [data-ic=all]'); await has(b, 'Presidente Paolo', '#ic-band.on'); await hears(b, 1, 'si sente anche fuori dalla schermata'); await shot(b, '3-fascia');
  const over = await b.evaluate(() => { const r = document.getElementById('ic-band').getBoundingClientRect(), t = document.querySelector('.tabs').getBoundingClientRect(); return innerWidth < 900 && r.bottom > t.top; }); assert(!over, 'fascia sopra la barra'); await b.click('#ic-band'); await b.waitForSelector('#ic'); await p.click('#ic [data-ic=all]'); ok('C1 fascia sempre visibile');
  await a.evaluate(() => { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = c => g(c).then(s => { window._t = s.getAudioTracks()[0]; return s; }); });
  await a.click('#ic [data-ic=all]'); await has(b, 'Rossi Mario', '.ic-who.on'); await a.evaluate(() => { Object.defineProperty(_t, 'muted', { get: () => true }); _t.dispatchEvent(new Event('mute')); if (_t.onmute && !_t.dispatched) _t.onmute(); }); await has(a, 'Intercom in pausa', '.ic-who'); await has(a, 'forse da una telefonata', '#ic'); await has(b, 'microfono bloccato', '#ic-list'); await layout(a, 'in pausa'); await shot(a, '4-pausa');
  await p.click('#ic [data-ic=all]'); await has(a, 'Presidente Paolo', '.ic-who.on'); await hears(a, 1, 'in pausa si ascolta'); await p.click('#ic [data-ic=all]'); ok('C2 telefonata: microfono chiuso, ascolto attivo');
  await s.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError')); }); await s.click('#ic [data-ic=all]'); await has(s, 'Permesso del microfono negato', '#ic'); ok('C3 permesso negato');
  down = true; for (const x of [...socks]) x.ws.close(); if (VOICE) await b.evaluate(() => 0); await a.waitForTimeout(300); down = false; await has(b, 'In linea: 4', '#ic-n'); await p.click('#ic [data-ic=all]'); await has(b, 'Presidente Paolo', '.ic-who.on'); await hears(b, 1, 'dopo la caduta del canale'); await p.click('#ic [data-ic=all]'); ok('C4 canale caduto e ripreso');
  await p.waitForTimeout(1100); /* il tocco precedente non vale più */ await p.evaluate(() => { document.querySelectorAll('.ic-pl').forEach(x => { x._ok = 0; x.pause(); }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForSelector('#ic-hear'); await layout(p, 'da sbloccare'); await p.click('#ic-hear'); await p.waitForSelector('#ic-hear', { state: 'detached' }); ok('C5 audio fermato dal telefono: un tocco lo riprende');
  await s.click('#ic-exit'); await has(a, 'In linea: 3', '#ic-n'); assert.equal(await s.locator('#ic,#ic-band').count(), 0); assert.equal(await s.locator('.ic-pl').evaluateAll(l => l.filter(x => x.srcObject).length), 0, 'chi esce libera gli altoparlanti'); assert.equal(await s.evaluate(() => document.getElementById('app').inert), false); await p.evaluate(() => RB.logout('')); await has(a, 'In linea: 2', '#ic-n'); assert.equal(await p.locator('#ic,#ic-band').count(), 0); ok('C6 uscita e logout');

  /* D. Run in corso: tra i partecipanti, anche dalla Modalità Giro */
  await a.click('#ic-exit'); await b.click('#ic-exit'); W.run = true; await a.evaluate(() => RB.sync()); await a.waitForSelector('#ride #ic-join'); await layout(a, 'giro, da entrare', '#ride'); await a.click('#ride #ic-join'); await has(a, 'Tocca chi vuoi chiamare', '#ride-ic');
  await b.evaluate(() => RB.sync()); await b.click('#ride-exit'); await b.click('[data-tab=home]'); await enter(b); await has(b, 'Giro ai Castelli', '#ic'); await has(b, 'Neri Sara', '#ic-list'); await has(b, 'non in linea', '#ic-list .away'); await b.click('#ic [data-ic=all]'); await has(a, 'Conti Anna', '#ride-ic .ic-who.on'); await hears(a, 1, 'nel giro'); await layout(a, 'giro', '#ride'); await shot(a, '5-giro'); await a.click('#ride [data-ic=all]'); await has(b, 'Rossi Mario', '.ic-who.on'); await hears(b, 1, 'dal giro'); await shot(b, '6-run'); ok('D1 Modalità Giro');
  const f = await phone(5); await f.click('#h-ic'); await has(f, 'Tocca chi vuoi chiamare', '#ic'); await has(f, 'Roma Chapter', '#ic .rd-h'); await hears(f, 0, 'chi non partecipa non sente il Run'); ok('D2 chi non partecipa resta nel Chapter');
  await a.click('#ride-exit'); await has(a, 'Conti Anna', '#ic-band.on'); ok('D3 uscendo dal giro si resta collegati');

  /* E. limite di persone e inglese */
  const top = 'realtime:rb-ic-' + (await call({ a: 'join', e: 1, code: CODE(5) })).room; await f.click('#ic-exit'); for (let i = 0; i < 20; i++) (pres[top] = pres[top] || {})['x' + i] = { phx_ref: 'x' + i, m: ID(900 + i), n: 'Socio ' + i, t: 'socio', s: '', to: '', b: false };
  await f.click('#h-ic'); await has(f, 'massimo 20 persone', '#toasts'); await f.waitForSelector('#ic', { state: 'detached' }); delete pres[top].x0; await f.click('#h-ic'); await has(f, 'In linea: 20', '#ic-n'); await layout(f, 'venti persone'); await shot(f, '7-venti'); ok('E1 massimo 20');
  for (const k of Object.keys(pres[top])) if (k[0] === 'x' && pres[top][k].n.startsWith('Socio ')) delete pres[top][k]; await f.click('#ic-exit'); const e = await phone(3, { pref: { lang: 'en', theme: 'garage' } }); await e.click('#h-ic'); await has(e, 'Everyone', '#ic'); await has(e, 'Minimise', '#ic'); await layout(e, 'inglese'); await shot(e, '8-inglese'); ok('E2 inglese');

  /* F. chiamate */
  for (const x of phones) await x.evaluate(() => { const e = document.getElementById('ic-exit'); if (e) e.click(); }); W.run = false; calls.length = 0;
  await a.waitForTimeout(300);
  for (const x of [e, f, p]) { phones.splice(phones.indexOf(x), 1); await x.context().close(); }
  const home = async x => { await x.evaluate(() => RB.sync()); await x.evaluate(() => { RB.ui.tab = 'home'; RB.render(); }); await x.waitForSelector('#h-ic'); };
  await b.evaluate(() => { const e = document.getElementById('ic-exit') || document.getElementById('ic-band'); if (e) e.click(); }); if (await b.locator('#ic').count()) await b.click('#ic-exit'); if (await a.locator('#ic-band').count()) { await a.click('#ic-band'); await a.click('#ic-exit'); } if (await a.locator('#ic').count()) await a.click('#ic-exit');
  await home(a); await home(b); await home(s); await a.waitForTimeout(500); for (const x of [a, b, s]) assert.equal(await x.locator('#ic-ring').count(), 0, 'nessuna chiamata, nessun avviso');
  const g = await phone(6); assert(await g.locator('#h-ic.off').count()); assert.equal(await a.locator('#h-ic.off').count(), 0); await g.click('#h-ic'); await has(g, "riservato all'Organizzazione", '#toasts'); await g.evaluate(() => RB.icOpen()); assert.equal(await g.locator('#ic,#ic-ring').count(), 0); await shot(g, '9-socio'); ok('F0 per il socio il pulsante è spento');
  await a.click('#h-ic'); await has(a, 'Tocca chi vuoi chiamare', '#ic'); await a.waitForTimeout(300); assert.equal(await b.locator('#ic-ring').count(), 0, 'aprire non chiama'); await a.click('#ic [data-ic=all]'); await has(a, 'Chiamo: Tutti', '.ic-who.call'); await has(b, 'Rossi Mario chiama', '#ic-ring'); await has(s, 'Rossi Mario chiama', '#ic-ring');
  assert.deepEqual(calls, [{ who: 1, p_code: CODE(1), p_to: 'all', p_run: null }]); await layout(b, 'chiamata in arrivo', '#ic-ring'); await shot(a, '10-chiamo'); await shot(b, '11-chiamata'); assert.equal(await g.locator('#ic-ring').count(), 0); ok('F1 la chiamata arriva a chi ha l\'app aperta');
  await s.click('#ic-no'); await s.waitForSelector('#ic-ring', { state: 'detached' }); await has(s, 'In linea: 1', '#h-ic.live'); await shot(s, '13-home-in-corso'); await b.click('#ic-yes'); await b.waitForSelector('#ic'); await has(b, 'Rossi Mario', '.ic-who.on'); await hears(b, 1, 'chi risponde sente'); assert.equal(await b.locator('#ic-ring').count(), 0); await a.click('#ic [data-ic=all]'); await a.click('#ic [data-ic=all]'); await s.waitForTimeout(400); assert.equal(await s.locator('#ic-ring').count(), 0, '«Non ora» vale per tutta la chiamata'); assert.equal(calls.length, 1, 'riaprire il microfono non richiama'); ok('F2 Rispondi e Non ora');
  await a.click('#ic-exit'); await has(b, 'In linea: 1', '#ic-n'); const l = await phone(3); await l.waitForSelector('#ic-ring'); await has(l, 'Rossi Mario chiama', '#ic-ring'); await a.waitForTimeout(400); assert.equal(await a.locator('#ic-ring').count(), 0, 'chi è uscito non viene richiamato'); await b.click('#ic-exit'); await l.waitForSelector('#ic-ring', { state: 'detached' }); ok('F3 chi apre l\'app a chiamata in corso la vede; finita, l\'avviso sparisce');
  await b.click('#h-ic'); await b.waitForSelector('#ic [data-ic=safety]:not([disabled])'); await b.click('#ic [data-ic=safety]'); await has(s, 'Conti Anna chiama', '#ic-ring'); await a.waitForTimeout(300); assert.equal(await a.locator('#ic-ring').count() + await l.locator('#ic-ring').count(), 0, 'solo la carica chiamata'); assert.equal(calls[1].p_to, 'safety'); ok('F4 chiamata a una carica');
  /* canale caduto senza preavviso, come dopo lo schermo spento: al ritorno si riapre e la chiamata si vede */
  for (const x of socks) x.dead = 1; await l.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); for (const x of [a, s]) await x.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  /* due canali a testa: la stanza e il campanello */ const alive = () => [...socks].filter(x => !x.dead).length; for (let i = 0; i < 60 && alive() < 8; i++) await b.waitForTimeout(250); assert(alive() >= 8, 'canali riaperti ' + alive()); await b.waitForTimeout(300); await b.click('#ic [data-ic=safety]'); ok('F5 canale morto riaperto al ritorno');
  await b.evaluate(() => { RBL.IC_WAIT_MS = 500; }); await has(b, 'Nessuno ha risposto', '#toasts'); assert.equal(await b.locator('#ic,#ic-band').count(), 0); ok('F6 si chiude da solo');
  await l.evaluate(() => { location.hash = '#ic'; RB.openFromLink(); }); await has(l, 'La chiamata è già finita', '#toasts'); ok('F7 notifica toccata a chiamata finita');
  W.run = true; await a.evaluate(() => { localStorage.removeItem('rb.rideoff'); return RB.sync(); }); if (!await a.locator('#ride').count()) await a.evaluate(id => RB.rideOpen(id), RID); await a.waitForSelector('#ride #ic-join'); await b.evaluate(() => { RBL.IC_IDLE_MS = RBL.IC_WAIT_MS = 500; return RB.sync(); }); await b.click('#h-ic'); await b.waitForSelector('#ic [data-ic=all]:not([disabled])'); await b.click('#ic [data-ic=all]'); await has(a, 'Giro ai Castelli', '#ic-ring'); await layout(a, 'chiamata nel giro', '#ic-ring'); await shot(a, '12-giro'); await a.click('#ic-yes'); await has(a, 'Conti Anna', '#ride-ic .ic-who.on'); assert.equal(await a.locator('#ic').count(), 0, 'nel giro si resta nella Modalità Giro'); await hears(a, 1, 'risposta dal giro'); await b.click('#ic [data-ic=all]'); await b.waitForTimeout(6500); assert.equal(await b.locator('#ic').count(), 1, 'nel Run non si chiude da solo'); assert.deepEqual([calls[2].p_run, calls.length], [RID, 3]); ok('F8 chiamata durante il Run');

  /* G. destinatari scelti e preferiti, partendo dal Run: a è nel Run con b, l e s sono in Home */
  const nm = 'Staffette'; calls.length = 0;
  await b.click('#ic-pick'); await b.waitForSelector('.sheet.in #ic-people'); assert.equal(await b.locator('#ic-people .row').count(), 5, 'tutta l\'Organizzazione tranne chi chiama'); await b.locator('.sheet.in .sb.r').click(); await has(b, 'Scegli almeno una persona', '#toasts');
  await b.fill('#ic-s', 'neri'); assert.equal(await b.locator('#ic-people .row').count(), 1); await b.click('#ic-people .row'); await b.fill('#ic-s', ''); await b.click('#ic-people .row:has-text("Rossi Mario")'); await has(b, 'Chiama (2)', '.sheet.in .sb.r'); await shot(b, '14-scegli');
  await b.click('#ic-fsave'); await has(b, 'Scrivi un nome', '#toasts'); await b.fill('#ic-fname', nm); await b.click('#ic-fsave'); await b.waitForSelector('#ic-favlist .row'); assert.deepEqual(favDb[2].map(x => [x.name, x.ids.length]), [[nm, 2]]);
  const over2 = await b.evaluate(() => { const s = document.querySelector('.sheet.in'); return s.scrollWidth > s.clientWidth + 1; }); assert(!over2, 'foglio troppo largo'); await b.click('#ic-favlist .row'); await b.waitForSelector('#ic-fdel'); assert.equal(await b.inputValue('#ic-fname'), nm); await has(b, 'Chiama (2)', '.sheet.in .sb.r'); await b.waitForTimeout(process.env.SHOTS ? 4500 : 0); await shot(b, '15-preferito'); await b.locator('.sheet.in .sb.l').click(); await b.waitForSelector('.sheet', { state: 'detached' }); await layout(b, 'con preferito'); await shot(b, '16-intercom'); ok('G1 scelta a mano e preferito salvato');
  await b.click('#ic [data-fav="0"]'); await has(b, 'Chiamo: ' + nm, '#ic .ic-who.call'); await has(a, 'Conti Anna chiama', '#ic-ring'); await has(a, 'solo per le persone scelte', '#ic-ring'); await has(s, 'Conti Anna chiama', '#ic-ring'); await a.waitForTimeout(400); assert.equal(await l.locator('#ic-ring').count(), 0, 'chi non è scelto non sa nulla');
  assert.deepEqual(calls.map(c => [c.p_to, c.p_run, c.p_ids.slice().sort()]), [['sel', null, [ID(2), ID(5)]]]); await layout(b, 'chiamata a scelti'); await shot(b, '17-privata'); ok('G2 squilla solo ai scelti, anche a chi è nell\'Intercom del Run');
  await a.click('#ic-yes'); await a.waitForSelector('#ride #ic-back'); await has(a, 'Conti Anna', '#ride-ic .ic-who.on'); await hears(a, 1, 'chiamata privata dal giro'); await layout(a, 'privata nel giro', '#ride'); await shot(a, '18-giro-privata'); await s.click('#ic-yes'); await has(s, 'Conti Anna', '.ic-who.on'); await has(b, 'In linea: 3', '#ic-n'); await a.evaluate(() => { window._p = ['ride-sos', 'ride-exit', 'ic-back'].map(i => document.getElementById(i)); }); for (const ko of [true, false]) { await a.evaluate(k => { document.querySelectorAll('.ic-pl').forEach(x => { x.ko = k; }); RB.rideDraw(); }, ko); assert.equal(await a.locator('#ride #ic-hear').count(), ko ? 1 : 0); assert(await a.evaluate(() => _p.every(x => x.isConnected)), 'un pulsante che compare non rifà gli altri'); }
  await a.click('#ride [data-ic=all]'); assert(await a.evaluate(() => _p.every(x => x.isConnected)), 'i pulsanti non cambiati restano, il tocco non si perde'); await has(s, 'Rossi Mario', '.ic-who.on'); await hears(s, 2, 'tutti e tre si sentono'); await a.click('#ride [data-ic=all]'); ok('G3 si parla in privato');
  await a.click('#ic-back'); await a.waitForSelector('#ride [data-ic=hrc]:not([disabled])'); assert.equal(await a.locator('#ic-back').count(), 0); await has(b, 'In linea: 2', '#ic-n'); await a.waitForTimeout(400); assert.equal(await a.locator('#ic-ring').count(), 0, 'chi ha chiuso non viene richiamato'); await b.click('#ic-exit'); await b.waitForSelector('#ic [data-ic=hrc]:not([disabled])'); await has(b, 'Giro ai Castelli', '#ic'); await has(s, 'Non c\'è più nessuno', '.rd-ic'); await s.locator('#ic-exit,#ic-back').first().click(); await s.waitForSelector('.ic-who', { state: 'detached' }); ok('G4 finita la chiamata si torna nel Run');
  await b.click('#ic-min'); await b.evaluate(id => RB.rideOpen(id), RID); await b.waitForSelector('#ride #ic-swap'); await layout(b, 'giro con preferiti', '#ride'); await b.click('#ic-swap'); await b.waitForSelector('#ride [data-fav="0"]'); assert.equal(await b.locator('#ride [data-ic]').count(), 0); await layout(b, 'preferiti nel giro', '#ride'); await shot(b, '19-giro-preferiti'); await b.click('#ride [data-fav="0"]'); await has(b, 'Chiamo: ' + nm, '#ride-ic'); await has(a, 'Conti Anna chiama', '#ic-ring'); await a.click('#ic-no'); await b.click('#ic-back'); await b.waitForSelector('#ic-swap'); ok('G5 preferiti nella Modalità Giro');
  await b.click('#ride-exit'); await has(b, 'in linea', '#ic-band'); const bb = await b.locator('#ic-band').boundingBox(); await b.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await b.mouse.down(); await a.click('#ride [data-ic=all]'); await b.waitForSelector('#ic-band.on'); await b.mouse.up(); await b.waitForSelector('#ic', { timeout: 5000 }).catch(() => { throw new Error('tocco perso sulla fascia'); }); await a.click('#ride [data-ic=all]');
  await b.click('#ic-pick'); for (let i = 1; i < 4; i++) { await b.click('#ic-people .row:has-text("Gialli Luca")'); await b.fill('#ic-fname', 'Preferito lungo n' + i); await b.click('#ic-fsave'); await b.waitForFunction(n => document.querySelectorAll('#ic-favlist .row').length === n, i + 1); } await has(b, 'Hai già 4 preferiti', '.sheet.in'); assert.equal(await b.locator('#ic-fsave').count(), 0); await b.locator('.sheet.in .sb.l').click(); await b.waitForSelector('.sheet', { state: 'detached' }); await layout(b, 'quattro preferiti');
  await b.click('#ic-min'); await b.evaluate(id => RB.rideOpen(id), RID); await b.waitForSelector('#ic-swap'); await layout(b, 'quattro preferiti nel giro', '#ride'); await shot(b, '20-giro-quattro'); await b.click('#ride-exit'); await b.click('#ic-band'); await b.click('#ic-pick'); await b.locator('#ic-favlist .row').nth(3).click(); await b.click('#ic-fdel'); await b.waitForFunction(() => document.querySelectorAll('#ic-favlist .row').length === 3); assert.equal(favDb[2].length, 3); ok('G6 massimo quattro, si eliminano');

  /* H. notifiche spente: riquadro in Home e avviso a chi chiama */
  await b.click('#ic-s').catch(() => {}); if (await b.locator('.sheet.in').count()) { await b.locator('.sheet.in .sb.l').click(); await b.waitForSelector('.sheet', { state: 'detached' }); } await b.click('#ic-exit'); W.run = false;
  const st = (p, v) => p.evaluate(v => { RB.pushState = () => Promise.resolve(v); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await home(l); await st(l, 'on'); await l.waitForSelector('#h-push .card', { state: 'detached' }); await st(l, 'off'); await has(l, 'non sai che ti stanno chiamando', '#h-push'); await layout(l, 'riquadro notifiche', '#h-push'); await shot(l, '21-home-notifiche');
  await st(l, 'install'); await has(l, 'Come si fa', '#h-push'); await layout(l, 'riquadro installa', '#h-push'); await st(l, 'denied'); await has(l, 'sono bloccate', '#h-push'); assert.equal(await l.locator('#h-push-on').count(), 0);
  await st(l, 'off'); await l.waitForSelector('#h-push-on'); await l.evaluate(() => { RB.pushEnable = () => { RB.pushState = () => Promise.resolve('on'); return Promise.resolve({ ok: true }); }; }); notiDb = [ID(4)]; await l.click('#h-push-on'); await l.waitForSelector('#h-push-on', { state: 'detached' }); await has(l, 'Fatto', '#toasts'); ok('H1 riquadro in Home: attiva, installa, bloccate');
  await st(l, 'off'); await l.click('#h-push-later'); await l.waitForSelector('#h-push .card', { state: 'detached' }); await l.evaluate(() => RB.sync()); assert.equal(await l.locator('#h-push .card').count(), 0); await l.evaluate(() => localStorage.setItem('rb.icpush', String(Date.now() - 8 * 86400000))); await st(l, 'off'); await l.waitForSelector('#h-push .card'); ok('H2 «Più tardi» lo nasconde per una settimana');
  await b.evaluate(() => { RBL.IC_IDLE_MS = RBL.IC_WAIT_MS = 120000; }); await home(b); await b.click('#h-ic'); await b.waitForSelector('#ic [data-ic=safety]:not([disabled])'); await b.click('#ic [data-ic=safety]'); await has(b, 'non arriva a: Neri Sara', '#ic .rd-ic [role=alert]'); await layout(b, 'avviso a chi chiama'); await shot(b, '22-chiamo-senza-notifiche'); await b.click('#ic [data-ic=all]'); await has(b, '4 persone', '#ic .rd-ic [role=alert]');
  await b.click('#ic [data-ic=all]'); await b.waitForFunction(() => !document.querySelector('#ic .rd-ic [role=alert]')); await b.click('#ic-pick'); await b.waitForSelector('.sheet.in #ic-people'); assert.equal(await b.locator('#ic-people .row:has-text("notifiche spente")').count(), 4); assert(await b.evaluate(() => { const s = document.querySelector('.sheet.in'); return s.scrollWidth <= s.clientWidth + 1; }), 'foglio troppo largo'); await shot(b, '23-scegli-notifiche'); await b.locator('.sheet.in .sb.l').click(); await b.waitForSelector('.sheet', { state: 'detached' });
  notiDb = [1, 2, 3, 4, 5, 6].map(ID); await b.click('#ic [data-ic=safety]'); await b.waitForTimeout(500); assert.equal(await b.locator('#ic .rd-ic [role=alert]').count(), 0, 'tutti raggiungibili: nessun avviso'); await b.click('#ic-exit'); ok('H3 chi chiama vede chi non riceve la notifica');
  for (const x of [a, s, l]) await x.context().close(); phones.length = 0; phones.push(b); const n = await phone(5, { sub: true }); for (let i = 0; i < 40 && !saved.length; i++) await n.waitForTimeout(100); assert.deepEqual(saved, [5], 'il telefono passa a chi è entrato'); assert.equal(await n.locator('#h-push .card').count(), 0); ok('H4 telefono con notifiche già attive: registrato a nome di chi entra');
  await browser.close(); return { res, errors };
}
(async () => {
  const arg = process.argv[2] || 'all', list = arg === 'all' ? DEVICES.filter(d => NATIVE || !/Safari|Firefox/.test(d)) : [arg]; let fail = 0;
  for (const d of list) {
    try { const { res, errors } = await run(d); if (errors.length) { fail++; console.log('FAIL ' + d + ': ' + errors.join(' | ')); } else console.log('✓ ' + d + ' (' + res.length + ' prove)'); }
    catch (e) { fail++; console.log('FAIL ' + d + ': ' + e.stack.split('\n').slice(0, 12).join('\n')); }
  }
  console.log(fail ? 'FALLITI ' + fail : 'TUTTI OK'); process.exit(fail ? 1 : 0);
})();
