// 8.6.0: cifratura della voce dell'Intercom da telefono a telefono (ic-crypto.js).
// 1) formato: ciò che esce non contiene la voce in chiaro, manomissioni e chiavi sbagliate si scartano. 2) con WebRTC vero: chi ha la chiave sente, chi non l'ha no.
// Uso: node crypto.test.js [chromium|webkit|firefox|all] · ENGINE=native prova tutti e tre i motori
const pw = require(process.env.PW || 'playwright'), assert = require('assert');
const BASE = process.env.BASE || 'http://127.0.0.1:8123/', NATIVE = process.env.ENGINE === 'native';
const K = c => c.repeat(64);
/* senza permesso del microfono il browser nasconde l'indirizzo dietro un nome .local, che sui Mac di prova non si risolve: si rimette quello vero */
const HOST = (Object.values(require('os').networkInterfaces()).flat().find(x => x.family === 'IPv4' && !x.internal) || { address: '127.0.0.1' }).address;

async function run(name) {
  const browser = await pw[name].launch(name === 'chromium' ? { args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : {});
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage(), done = [];
  /* pagina vuota della stessa origine: serve solo a caricare il processo di cifratura */
  await page.route('**/vuota.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' })); await page.goto(BASE + 'vuota.html');
  await page.addScriptTag({ url: BASE + 'ic-crypto.js' });
  const u = await page.evaluate(async ([a, b, c]) => {
    const pass = async (op, keys, frames) => { const out = []; let end; const fin = new Promise(r => { end = r; });
      self.onrtctransform({ transformer: { options: { op, keys }, readable: new ReadableStream({ start(s) { frames.forEach(d => s.enqueue({ data: d.slice().buffer })); s.close(); } }), writable: new WritableStream({ write(f) { out.push(new Uint8Array(f.data)); }, close() { end(); } }) } }); await fin; return out; };
    const hex = x => [...x].map(v => v.toString(16).padStart(2, '0')).join(''), frames = [1, 2, 3, 60, 400].map((n, i) => Uint8Array.from({ length: n }, (_, j) => (j * 7 + i) & 255)), today = [[5, a], [4, b], [6, c]];
    const enc = await pass('enc', today, frames), twice = await pass('enc', today, [frames[3], frames[3]]), other = await pass('enc', today, [frames[3]]), iv = x => hex(x.slice(-13, -1));
    const spoil = []; for (const at of [0, 1, 30, enc[3].length - 20, enc[3].length - 5, enc[3].length - 1]) { const x = enc[3].slice(); x[at] ^= 1; spoil.push(x); }
    return { sizes: enc.map((x, i) => x.length - frames[i].length), clear: enc.slice(3).some((x, i) => hex(x).includes(hex(frames[i + 3].slice(1, 9)))), head: enc.every((x, i) => x[0] === frames[i][0]),
      back: (await pass('dec', today, enc)).map(hex).join() === frames.map(hex).join(), next: (await pass('dec', [[6, c], [5, a], [7, b]], enc)).length, wrong: (await pass('dec', [[5, b]], enc)).length, old: (await pass('dec', [[9, a]], enc)).length,
      spoiled: (await pass('dec', today, spoil)).length, plain: (await pass('dec', today, frames)).length, empty: (await pass('enc', today, [new Uint8Array(0)])).length, ivs: new Set([...enc, ...twice, ...other].map(iv)).size, same: hex(twice[0]) === hex(twice[1]) };
  }, [K('a'), K('b'), K('c')]);
  assert.deepEqual(u, { sizes: [29, 29, 29, 29, 29], clear: false, head: true, back: true, next: 5, wrong: 0, old: 0, spoiled: 0, plain: 0, empty: 0, ivs: 8, same: false }); done.push('formato, chiavi e manomissioni');

  const r = await page.evaluate(async ([a, b, host]) => {
    if (!window.RTCPeerConnection || !window.RTCRtpScriptTransform) return null;
    const vault = new Worker('ic-crypto.js'), A = new AudioContext(), o = A.createOscillator(), d = A.createMediaStreamDestination(); o.connect(d); o.start(); A.resume().catch(() => {});
    const link = async (tx, rx) => {
      const p = new RTCPeerConnection(), q = new RTCPeerConnection(); const real = x => x.replace(/[\w-]+\.local/g, host), give = (from, to) => { from.onicecandidate = e => { if (e.candidate && e.candidate.candidate) to.addIceCandidate({ candidate: real(e.candidate.candidate), sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex }).catch(() => {}); }; }; give(p, q); give(q, p);
      const t = p.addTransceiver(d.stream.getAudioTracks()[0].clone(), { direction: 'sendonly' }); if (tx) t.sender.transform = new RTCRtpScriptTransform(vault, { op: 'enc', keys: tx });
      const el = new Audio(); el.volume = .1; q.ontrack = e => { if (rx) e.receiver.transform = new RTCRtpScriptTransform(vault, { op: 'dec', keys: rx }); el.srcObject = new MediaStream([e.track]); el.play().catch(() => {}); };
      await p.setLocalDescription(await p.createOffer()); await q.setRemoteDescription(p.localDescription); await q.setLocalDescription(await q.createAnswer()); await p.setRemoteDescription(q.localDescription);
      let best = { packets: 0, energy: 0 }; for (let i = 0; i < 24; i++) { await new Promise(r => setTimeout(r, 250)); (await q.getStats()).forEach(s => { if (s.type === 'inbound-rtp') best = { packets: s.packetsReceived || 0, energy: s.totalAudioEnergy || 0 }; }); if (tx && rx && tx[0][1] === rx[0][1] && best.energy > .05) break; }
      p.close(); q.close(); return best;
    };
    const plain = await link(null, null); if (!plain.packets || !plain.energy) return { plain };
    return { plain, good: await link([[1, a]], [[1, a]]), bad: await link([[1, a]], [[1, b]]), clear: await link(null, [[1, a]]) };
  }, [K('a'), K('b'), HOST]);
  /* un motore senza rete o senza audio, qui, non può dire nulla: si dichiara, non si finge */
  if (!r || !r.good) done.push('WebRTC non provabile in questo motore ' + JSON.stringify(r));
  else { assert(r.good.energy > .05, 'con la chiave giusta non si sente: ' + JSON.stringify(r)); assert(r.bad.packets > 50 && r.bad.energy < .001, 'con la chiave sbagliata si sente qualcosa: ' + JSON.stringify(r)); assert(r.clear.packets > 50 && r.clear.energy < .001, 'voce in chiaro accettata: ' + JSON.stringify(r)); done.push('WebRTC vero: sente solo chi ha la chiave'); }
  if (name === 'chromium') assert(r && r.good, 'Chromium deve provare la voce vera: ' + JSON.stringify(r));
  await browser.close(); return done;
}
(async () => {
  const arg = process.argv[2] || 'all', list = arg !== 'all' ? [arg] : NATIVE ? ['chromium', 'webkit', 'firefox'] : ['chromium']; let fail = 0;
  for (const n of list) try { console.log('✓ ' + n + ': ' + (await run(n)).join(' · ')); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); }
  console.log(fail ? 'FALLITI ' + fail : 'TUTTI OK'); process.exit(fail ? 1 : 0);
})();
