/* Roadbook · prova audio per l'Intercom (pagina temporanea, separata dall'app: non legge e non scrive dati del Chapter).
   Telefono = quello in moto; base = l'altro dispositivo, che manda dei bip e misura la voce ricevuta.
   Chiamata a voce: la prima forma dell'Intercom, con il microfono che si apre e si chiude a tocchi.
   La voce passa direttamente tra i due dispositivi; Supabase Realtime serve solo a farli incontrare. */
(function () {
  'use strict';
  var WS = 'wss://qaffjgvnexaditlovwea.supabase.co/realtime/v1/websocket?vsn=1.0.0&apikey=sb_publishable_r4XO0rNOCaUg19TW9-ULUg_kZDBcjUU';
  var ICE = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] }, KEY = 'rb.prova', VOICE = 0.004;
  var main = document.getElementById('m'), au = document.getElementById('au');
  var HEAR = ['Sì, sempre', 'A tratti', 'No'];
  var STEPS = [
    { id: 'aperta', mic: true, title: 'App aperta', todo: ['Tieni questa pagina davanti.', 'Conta ad alta voce fino a 20.'], ask: 'Sentivi i bip nel casco?', ans: HEAR },
    { id: 'maps-ascolto', mic: false, title: 'Maps davanti, solo ascolto', todo: ['Apri Google Maps.', 'Resta su Maps 30 secondi e ascolta.', 'Torna qui.'], ask: 'Con Maps davanti sentivi i bip?', ans: HEAR },
    { id: 'maps-voce', mic: true, title: 'Maps davanti, microfono aperto', todo: ['Apri Google Maps.', 'Conta ad alta voce fino a 30.', 'Torna qui.'], ask: 'Con Maps davanti sentivi i bip?', ans: HEAR },
    { id: 'spento', mic: false, title: 'Schermo spento', todo: ['Spegni lo schermo con il tasto laterale.', 'Aspetta 30 secondi e ascolta.', 'Riaccendi e torna qui.'], ask: 'A schermo spento sentivi i bip?', ans: HEAR },
    { id: 'musica', mic: false, title: 'Musica', todo: ['Fai partire la tua musica.', 'Torna qui e ascolta 15 secondi.', 'Premi «Apri il microfono» e ascolta altri 15 secondi.'], ask: 'Con il microfono aperto, la musica…', ans: ['Continuava bene', 'Si sentiva male o piano', 'Si è fermata'], open: true },
    { id: 'telefonata', mic: true, title: 'Telefonata', todo: ['Fatti chiamare e rispondi.', 'Durante la chiamata ascolta 15 secondi.', 'Chiudi la chiamata, torna qui e aspetta 10 secondi.'], ask: 'I bip si sentivano?', ans: ['Durante e dopo la chiamata', 'Solo dopo la chiamata', 'Mai'] }
  ];

  function h(tag, attrs) {
    var e = document.createElement(tag), i;
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'onclick') e.onclick = attrs[k]; else if (attrs[k] != null) e.setAttribute(k, attrs[k]); });
    for (i = 2; i < arguments.length; i++) [].concat(arguments[i]).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'object' ? c : document.createTextNode(c)); });
    return e;
  }
  function show() { main.textContent = ''; for (var i = 0; i < arguments.length; i++) if (arguments[i]) main.appendChild(arguments[i]); main.appendChild(h('p', { class: 'rel' }, 'Prova audio 3')); window.scrollTo(0, 0); }
  function btn(txt, cls, fn, id) { return h('button', { type: 'button', class: 'btn ' + cls, id: id, onclick: fn }, txt); }

  /* ---------- incontro tra i due dispositivi ---------- */
  function signal(code, onmsg, onready) {
    var ws, n = 1, topic = 'realtime:rb-prova-' + code, joined = false, beat;
    function raw(event, payload, tp) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic: tp || topic, event: event, payload: payload, ref: String(++n), join_ref: '1' })); }
    function open() {
      clearInterval(beat); joined = false; ws = new WebSocket(WS);
      ws.onopen = function () {
        raw('phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } });
        beat = setInterval(function () { raw('heartbeat', {}, 'phoenix'); }, 20000);
      };
      ws.onmessage = function (e) {
        var m = JSON.parse(e.data);
        if (m.topic !== topic) return;
        if (m.event === 'phx_reply' && !joined) { joined = m.payload.status === 'ok'; onready(joined, JSON.stringify(m.payload.response || '')); }
        else if (m.event === 'broadcast') onmsg(m.payload.payload || {});
      };
      ws.onclose = function () { clearInterval(beat); joined = false; setTimeout(open, 2000); };
    }
    open();
    return function (msg) { if (joined) raw('broadcast', { type: 'broadcast', event: 'm', payload: msg }); };
  }
  /* si aspetta la raccolta degli indirizzi, così basta un solo messaggio per parte */
  function gathered(pc) {
    return new Promise(function (ok) {
      if (pc.iceGatheringState === 'complete') return ok();
      var t = setTimeout(ok, 2500);
      pc.addEventListener('icegatheringstatechange', function () { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
    });
  }
  function inbound(pc) {
    return pc.getStats().then(function (s) { var r = null; s.forEach(function (x) { if (x.type === 'inbound-rtp' && x.kind === 'audio') r = x; }); return r; });
  }

  /* ========== ALTRO DISPOSITIVO ========== */
  function base(code) {
    var pc = null, dc = null, cur = null, last = null, state = h('span', { class: 'chip wa', id: 'b-state' }, 'Cerco il telefono…'), bar = h('i'), info = h('p', { class: 'sm', id: 'b-info' }, 'Voce dal telefono');
    var ctx = new (window.AudioContext || window.webkitAudioContext)(), len = 1.5, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0), i;
    for (i = 0; i < ctx.sampleRate * 0.3; i++) d[i] = 0.45 * Math.sin(2 * Math.PI * 880 * i / ctx.sampleRate) * Math.min(1, i / 400, (ctx.sampleRate * 0.3 - i) / 400);
    var src = ctx.createBufferSource(), out = ctx.createMediaStreamDestination();
    src.buffer = buf; src.loop = true; src.connect(out); src.start(); ctx.resume();
    var meter = ctx.createAnalyser(), quiet = ctx.createGain(), wave = new Float32Array(32768), tap = null;
    meter.fftSize = 32768; quiet.gain.value = 0; meter.connect(quiet); quiet.connect(ctx.destination);
    function level() { var e = 0, k; meter.getFloatTimeDomainData(wave); for (k = 0; k < wave.length; k++) e += wave[k] * wave[k]; return Math.sqrt(e / wave.length); }
    if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {});
    function up() { return pc && pc.connectionState === 'connected'; }
    var send = signal(code, function (m) {
      if (m.t !== 'offer') return;
      if (pc) pc.close();
      var p = pc = new RTCPeerConnection(ICE); last = null;
      /* le statistiche danno livello zero se l'audio è muto: si misura il segnale, e l'elemento muto serve a Chrome per farlo scorrere */
      p.ontrack = function (e) {
        var ms = new MediaStream([e.track]); au.muted = true; au.srcObject = ms; au.play().catch(function () {});
        if (tap) tap.disconnect(); tap = ctx.createMediaStreamSource(ms); tap.connect(meter);
      };
      p.ondatachannel = function (e) { dc = e.channel; dc.onmessage = function (x) { got(JSON.parse(x.data)); }; };
      p.onconnectionstatechange = function () { if (p === pc) paint(); };
      p.setRemoteDescription({ type: 'offer', sdp: m.sdp }).then(function () { p.addTrack(out.stream.getAudioTracks()[0], out.stream); return p.createAnswer(); })
        .then(function (a) { return p.setLocalDescription(a); }).then(function () { return gathered(p); })
        .then(function () { send({ t: 'answer', id: m.id, sdp: p.localDescription.sdp }); }).catch(function (e) { info.textContent = 'Errore: ' + e.message; });
    }, function (ok, why) { if (!ok) { state.textContent = 'Collegamento non riuscito ' + why; } });
    setInterval(function () { if (!up()) send({ t: 'hello' }); }, 2000);
    function got(m) {
      if (m.t === 'step') cur = { id: m.id, hid: false, s: [] };
      else if (m.t === 'vis' && cur) cur.hid = m.hid;
      else if (m.t === 'end' && cur) dc.send(JSON.stringify({ t: 'sum', id: cur.id, s: cur.s }));
    }
    /* una misura al secondo: [app nascosta, voce, pacchetti] */
    setInterval(function () {
      if (!up()) { bar.style.width = '0'; if (cur) cur.s.push([cur.hid ? 1 : 0, 0, 0]); return; }
      inbound(pc).then(function (r) {
        var pk = r && last && r.id === last.id ? r.packetsReceived - last.pk : 0, lv = pk > 5 ? level() : 0;
        if (r) last = { id: r.id, pk: r.packetsReceived };
        if (cur) cur.s.push([cur.hid ? 1 : 0, lv > VOICE ? 1 : 0, pk > 5 ? 1 : 0]);
        bar.style.width = Math.min(100, lv * 500) + '%';
      });
    }, 1000);
    function paint() { var ok = up(); state.className = 'chip ' + (ok ? 'ok' : 'wa'); state.textContent = ok ? 'Telefono collegato' : 'Cerco il telefono…'; }
    show(h('h1', null, 'Altra moto'), h('div', { class: 'card' }, h('div', { class: 'st' }, state), info, h('div', { class: 'bar' }, bar)),
      h('p', { class: 'sm' }, 'Lascia questa pagina aperta e in primo piano fino alla fine. Manda dei bip al telefono e misura la voce che arriva. Qui non si sente nulla: è normale.'));
  }

  /* ========== TELEFONO IN MOTO ========== */
  function phone() {
    var S; try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    if (!S || !S.code) S = { code: String(Math.floor(100000 + Math.random() * 900000)), i: 0, res: [], dev: '' };
    function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
    save();
    var pc = null, dc = null, sender = null, mic = null, stream = null, offer = null, run = null, onSum = null, ever = false;
    var link = h('span', { class: 'chip wa', id: 'p-state' }, 'Aspetto l\'altro dispositivo…'), micChip = h('span', { class: 'chip', id: 'p-mic' }, 'Microfono chiuso');
    function up() { return pc && pc.connectionState === 'connected'; }
    function note(x) { if (run) run.ev.push(Math.round((Date.now() - run.t0) / 1000) + 's ' + x); }
    function tell(m) { if (dc && dc.readyState === 'open') { dc.send(JSON.stringify(m)); return true; } return false; }

    var send = signal(S.code, function (m) {
      if (m.t === 'hello' && !up() && (!offer || Date.now() - offer.at > 8000)) call();
      else if (m.t === 'answer' && offer && m.id === offer.id && pc.signalingState === 'have-local-offer') pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(function () {});
    }, function (ok, why) { if (!ok) link.textContent = 'Collegamento non riuscito ' + why; });
    function call() {
      if (pc) pc.close();
      var p = pc = new RTCPeerConnection(ICE); offer = { id: String(Date.now()), at: Date.now() };
      var id = offer.id;
      dc = p.createDataChannel('d');
      dc.onopen = function () { if (run) tell(run.asked ? { t: 'end' } : { t: 'vis', hid: document.hidden }); };
      dc.onmessage = function (e) { var m = JSON.parse(e.data); if (m.t === 'sum' && onSum) onSum(m); };
      sender = p.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      if (mic) sender.replaceTrack(mic);
      p.ontrack = function (e) { stream = new MediaStream([e.track]); au.srcObject = stream; play(); };
      p.onconnectionstatechange = function () {
        if (p !== pc) return;
        var ok = up(); link.className = 'chip ' + (ok ? 'ok' : 'wa'); link.textContent = ok ? 'Collegato' : 'Mi ricollego…';
        note('connessione ' + p.connectionState);
        if (run && run.pc !== p) { run.pc = p; run.rec++; run.a = null; }
        if (ok) { ever = true; var g = document.getElementById('p-go'); if (g) g.disabled = false; }
      };
      p.createOffer().then(function (o) { return p.setLocalDescription(o); }).then(function () { return gathered(p); }).then(function () { if (p === pc) send({ t: 'offer', id: id, sdp: p.localDescription.sdp }); });
    }
    function play() { var x = au.play(); if (x) x.catch(function (e) { note('audio non parte: ' + e.name); }); }
    au.addEventListener('pause', function () { note('ascolto fermato dal telefono'); });
    au.addEventListener('playing', function () { note('ascolto attivo'); });
    document.addEventListener('visibilitychange', function () {
      note(document.hidden ? 'pagina nascosta' : 'pagina di nuovo visibile'); tell({ t: 'vis', hid: document.hidden });
      if (run) { if (document.hidden) run.h0 = Date.now(); else if (run.h0) { run.hidden += Date.now() - run.h0; run.h0 = 0; } }
      if (!document.hidden && stream && au.paused) play();
    });

    function closeMic() { if (mic) { mic.onended = mic.onmute = mic.onunmute = null; mic.stop(); mic = null; } if (sender) sender.replaceTrack(null).catch(function () {}); micChip.className = 'chip'; micChip.textContent = 'Microfono chiuso'; }
    function openMic() {
      var t0 = Date.now();
      return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (s) {
        mic = s.getAudioTracks()[0]; S.dev = mic.label || S.dev; save();
        mic.onmute = function () { note('microfono bloccato'); micChip.className = 'chip er'; micChip.textContent = '🔇 Microfono bloccato'; };
        mic.onunmute = function () { note('microfono libero'); micOn(); };
        mic.onended = function () { note('microfono spento dal telefono'); micChip.className = 'chip er'; micChip.textContent = '🔇 Microfono spento'; };
        note('microfono aperto in ' + (Date.now() - t0) + ' ms'); micOn();
        return sender ? sender.replaceTrack(mic) : null;
      });
    }
    function micOn() { micChip.className = 'chip ok'; micChip.textContent = 'Microfono aperto'; }
    function head() { return h('div', { class: 'st' }, link, micChip); }

    function intro() {
      var url = location.origin + location.pathname + '?c=' + S.code;
      show(h('h1', null, 'Telefono in moto'), head(),
        h('div', { class: 'card' }, h('p', { class: 'sm' }, 'Codice da scrivere sull\'altro dispositivo'), h('div', { class: 'code', id: 'p-code' }, S.code)),
        navigator.share ? btn('Manda il link all\'altro dispositivo', 'sec', function () { navigator.share({ title: 'Prova audio', url: url }).catch(function () {}); }) : null,
        h('p', { class: 'sm' }, 'Collega il casco. Tutto si fa da fermo. Metti i due dispositivi sullo stesso Wi-Fi.'),
        btn(S.i ? 'Riprendi la prova' : 'Inizia la prova', 'pri', step, 'p-go'));
      document.getElementById('p-go').disabled = !up();
    }
    function step() {
      if (S.i >= STEPS.length) { done(); return; }
      var s = STEPS[S.i], err = h('p', { class: 'sm', role: 'alert' });
      closeMic();
      show(head(), h('div', { class: 'card' }, h('p', { class: 'sm' }, 'Prova ' + (S.i + 1) + ' di ' + STEPS.length), h('h2', null, s.title), h('ol', null, s.todo.map(function (x) { return h('li', null, x); }))), err,
        btn('Avvia', 'pri', function () {
          if (!up()) { err.textContent = 'L\'altro dispositivo non è collegato. Controlla che la sua pagina sia aperta.'; return; }
          play();
          (s.mic ? openMic() : Promise.resolve()).then(function () { live(s); }, function (e) { err.textContent = 'Il microfono non si apre (' + e.name + '). Controlla il permesso e riprova.'; });
        }, 'p-start'), btn('Salta questa prova', 'ghost', function () { S.res.push({ id: s.id, a: 'saltata' }); S.i++; save(); step(); }, 'p-skip'));
    }
    function live(s) {
      var tick = Date.now();
      run = { t0: tick, ev: [], pc: pc, rec: 0, hidden: 0, h0: 0, a: null, b: null };
      note('microfono ' + (mic ? 'aperto' : 'chiuso')); tell({ t: 'step', id: s.id });
      run.timer = setInterval(function () {
        var n = Date.now(); if (n - tick > 3500) note('pagina ferma per ' + Math.round((n - tick) / 1000) + 's'); tick = n; sample();
      }, 1000);
      sample();
      var o = s.open ? btn('Apri il microfono', 'sec', function () { o.disabled = true; openMic().catch(function (e) { note('microfono negato: ' + e.name); }); }, 'p-open') : null;
      show(head(), h('div', { class: 'card' }, h('h2', null, s.title), h('ol', null, s.todo.map(function (x) { return h('li', null, x); }))), o, btn('Ho finito', 'pri', function () { finish(s); }, 'p-done'));
    }
    function sample() {
      var r = run; if (!r || !up()) return Promise.resolve();
      return inbound(pc).then(function (x) { if (!x) return; var v = { at: Date.now(), dur: x.totalSamplesDuration || 0, con: (x.concealedSamples || 0) / 48000, pk: x.packetsReceived }; if (!r.a) r.a = v; r.b = v; });
    }
    function finish(s) {
      var r = run, tries = 0, poll;
      if (r.asked) return;
      r.asked = true; clearInterval(r.timer);
      sample().then(function () {
        var secs = Math.round((Date.now() - r.t0) / 1000), res = { id: s.id, secs: secs, hidden: Math.round(r.hidden / 1000), rec: r.rec, ev: r.ev };
        if (r.a && r.b && r.b.at > r.a.at) res.heard = Math.max(0, Math.min(100, Math.round((r.b.dur - r.a.dur - (r.b.con - r.a.con)) * 100000 / (r.b.at - r.a.at))));
        function close() { clearInterval(poll); onSum = null; run = null; closeMic(); ask(s, res); }
        onSum = function (m) {
          if (m.id !== s.id) return;
          var k = { v: [0, 0], n: [0, 0], p: [0, 0] }; m.s.forEach(function (x) { k.n[x[0]]++; k.v[x[0]] += x[1]; k.p[x[0]] += x[2]; });
          res.voice = k; close();
        };
        tell({ t: 'end' }); poll = setInterval(function () { if (++tries > 5) close(); else tell({ t: 'end' }); }, 1000);
      });
    }
    function ask(s, res) {
      show(h('div', { class: 'card' }, h('p', { class: 'sm' }, s.title), h('h2', null, s.ask)),
        s.ans.map(function (a, i) { return btn(a, i ? 'sec' : 'pri', function () { res.a = a; S.res.push(res); S.i++; save(); step(); }, 'p-a' + i); }).concat(btn('Rifai questa prova', 'ghost', step, 'p-redo')).reduce(function (d, b) { d.appendChild(b); return d; }, h('div')));
    }
    function report() {
      var L = ['PROVA AUDIO 1', 'Telefono: ' + navigator.userAgent, 'Aperta da icona: ' + (navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'sì' : 'no'), 'Microfono: ' + (S.dev || '?')];
      S.res.forEach(function (r) {
        L.push('', '• ' + r.id + ': ' + r.a); if (!r.ev) return;
        L.push('  durata ' + r.secs + 's, nascosta ' + r.hidden + 's, bip ricevuti ' + (r.heard == null ? '?' : r.heard + '%') + ', ricollegamenti ' + r.rec);
        L.push(r.voice ? '  voce arrivata: app davanti ' + r.voice.v[0] + '/' + r.voice.n[0] + 's (pacchetti ' + r.voice.p[0] + '), app nascosta ' + r.voice.v[1] + '/' + r.voice.n[1] + 's (pacchetti ' + r.voice.p[1] + ')' : '  voce arrivata: non misurata');
        if (r.ev.length) L.push('  ' + r.ev.join(' | '));
      });
      return L.join('\n');
    }
    function done() {
      closeMic();
      var txt = report(), msg = h('p', { class: 'sm', role: 'status' });
      show(h('h1', null, 'Prova finita'), h('p', { class: 'sm' }, 'Copia il risultato e incollalo nella chat con Claude.'),
        btn('Copia il risultato', 'pri', function () { navigator.clipboard.writeText(txt).then(function () { msg.textContent = 'Copiato.'; }, function () { msg.textContent = 'Non riesco a copiare: tieni premuto sul testo qui sotto e scegli Copia.'; }); }, 'p-copy'),
        msg, h('div', { class: 'card' }, h('pre', { id: 'p-rep' }, txt)),
        btn('Ricomincia da capo', 'ghost', function () { S.i = 0; S.res = []; save(); step(); }, 'p-again'));
    }
    window.addEventListener('pagehide', function () { note('pagina chiusa'); });
    if (S.i >= STEPS.length) done(); else intro();
  }

  /* ========== CHIAMATA A VOCE ==========
     Tutti uguali: chiunque la avvia, chiunque entra e parla. Ogni telefono è collegato direttamente a ogni altro. */
  var MAX = 6;
  function talk(code, name, invited) {
    var me = Math.random().toString(36).slice(2, 10), peers = {}, mic = null, busy = false, blocked = false, err = '', t0 = Date.now(), ever = false, players = [], i;
    /* Safari fa partire l'audio solo da un tocco: gli altoparlanti si sbloccano tutti qui, nel tocco d'ingresso, e poi si riusano */
    var ctx = new (window.AudioContext || window.webkitAudioContext)(), hush = ctx.createMediaStreamDestination().stream;
    for (i = 0; i < MAX - 1; i++) { players[i] = h('audio', { playsinline: '', class: 'pl' }); players[i].srcObject = hush; document.body.appendChild(players[i]); }
    function playAll() {
      players.forEach(function (x) { var r = x.play(); if (r) r.then(function () { x.ko = false; paint(); }, function (e) { if (e.name === 'NotAllowedError') { x.ko = true; paint(); } }); });
    }
    var link = h('span', { class: 'chip wa', id: 't-state' }), who = h('div', { class: 'who', id: 't-who', role: 'status' }), list = h('div', { class: 'list', id: 't-list' }), hear = btn('Tocca per sentire gli altri', 'pri', playAll, 't-hear'),
      big = h('button', { type: 'button', class: 'talk', id: 't-mic', onclick: toggle }), msg = h('p', { class: 'sm', role: 'alert', id: 't-msg' }), invite = h('div'), more = btn('Fai entrare altri', 'sec', function () { invited = !invited; paint(); }, 't-inv');
    function ids() { return Object.keys(peers).sort(); }
    function up(p) { return p.pc && p.pc.connectionState === 'connected'; }
    function tell(p) { ids().forEach(function (k) { var q = peers[k]; if ((!p || p === q) && q.dc && q.dc.readyState === 'open') q.dc.send(JSON.stringify({ mic: !!mic, blocked: blocked })); }); }
    var sig = '';
    function paint() {
      var on = ids().map(function (k) { return peers[k]; }).filter(up), speak = on.filter(function (p) { return p.mic; }), wait = ids().length > on.length;
      if (on.length) ever = true;
      link.className = 'chip ' + (on.length ? 'ok' : 'wa'); link.textContent = on.length ? 'In chiamata: ' + (on.length + 1) : 'Aspetto gli altri…';
      who.className = 'who' + (speak.length ? ' on' : ''); who.textContent = !on.length ? '' : speak.length ? '🔊 ' + speak.map(function (p) { return p.name; }).join(', ') : 'Nessuno sta parlando';
      var now = on.map(function (p) { return p.name + (p.blocked ? '|🔇 microfono bloccato' : p.mic ? '|sta parlando' : '|ascolta'); }).join('\n');
      if (now !== sig) { sig = now; list.textContent = ''; now.split('\n').filter(Boolean).forEach(function (x) { x = x.split('|'); list.appendChild(h('div', { class: 'row' }, h('div', { class: 'rt' }, h('b', null, x[0]), h('span', null, x[1])))); }); }
      list.hidden = !on.length; hear.hidden = !players.some(function (x) { return x.ko && x.srcObject !== hush; });
      big.disabled = !on.length && !mic || busy; big.className = 'talk' + (mic ? ' on' : ''); big.setAttribute('aria-pressed', mic ? 'true' : 'false');
      big.textContent = busy ? 'Apro il microfono…' : mic ? 'Stai parlando. Tocca per chiudere' : 'Tocca per parlare';
      msg.textContent = err || (blocked ? 'Microfono in pausa: il telefono lo sta usando per altro. Quando è libero, tocca per parlare.' : wait && Date.now() - t0 > 25000 ? 'Un telefono non riesce a collegarsi: mettete tutti sulla stessa rete, anche l\'hotspot di uno di voi.' : '');
      invite.hidden = ever && !invited; more.hidden = !ever;
    }
    function setMic(t) { return Promise.all(ids().map(function (k) { var x = peers[k].sender; return x ? x.replaceTrack(t).catch(function () {}) : null; })); }
    function closeMic(b) { if (mic) { mic.onmute = mic.onended = null; mic.stop(); mic = null; } setMic(null); blocked = !!b; tell(); paint(); }
    function toggle() {
      if (busy) return;
      playAll();
      if (mic) { closeMic(); return; }
      busy = true; err = ''; paint();
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (s) {
        var t = mic = s.getAudioTracks()[0]; blocked = false; busy = false;
        /* telefonata o altra app: il sistema blocca il microfono e l'intercom lo chiude da solo */
        t.onmute = function () { setTimeout(function () { if (mic === t && t.muted) closeMic(true); }, 700); };
        t.onended = function () { if (mic === t) closeMic(true); };
        tell(); paint();
        /* aprire il microfono può fermare l'ascolto su iPhone: si fa ripartire */
        return setMic(t).then(playAll);
      }).catch(function (e) {
        busy = false;
        if (e.name === 'NotAllowedError') err = 'Permesso del microfono negato: consentilo e riprova.'; else blocked = true;
        tell(); paint();
      });
    }
    function drop(k) { var p = peers[k]; if (p.pc) p.pc.close(); if (p.out) p.out.srcObject = hush; delete peers[k]; paint(); }
    function setup(k) {
      var p = peers[k], c;
      if (p.pc) p.pc.close();
      c = p.pc = new RTCPeerConnection(ICE); p.sender = null; p.mic = p.blocked = false; p.at = Date.now();
      c.ontrack = function (e) {
        if (!p.out) p.out = players.filter(function (x) { return x.srcObject === hush; })[0];
        if (p.out) { p.out.srcObject = new MediaStream([e.track]); playAll(); }
      };
      c.onconnectionstatechange = function () { if (c === p.pc) { if (!up(p)) p.mic = false; paint(); } };
      return c;
    }
    function channel(p, c) { p.dc = c; c.onopen = function () { tell(p); }; c.onmessage = function (e) { var m = JSON.parse(e.data); p.mic = m.mic; p.blocked = m.blocked; paint(); }; }
    function sendSdp(k, c, t, id) { return gathered(c).then(function () { if (peers[k] && peers[k].pc === c) send({ t: t, from: me, to: k, name: name, id: id, sdp: c.localDescription.sdp }); }); }
    function peer(m) {
      var p = peers[m.from];
      if (!p) { if (ids().length >= MAX - 1) return null; p = peers[m.from] = { at: 0 }; t0 = Date.now(); }
      p.name = String(m.name || 'Telefono').slice(0, 20); p.seen = Date.now(); return p;
    }
    var send = signal('voce-' + code, function (m) {
      if (!m.from || m.from === me || m.to && m.to !== me) return;
      if (m.t === 'bye') { if (peers[m.from]) drop(m.from); return; }
      var k = m.from, p = peer(m), c;
      if (!p) return;
      /* tra due telefoni chiama sempre quello con il codice più alto: così non si chiamano a vicenda */
      if (m.t === 'hello' && me > k && !up(p) && Date.now() - p.at > 8000) {
        c = setup(k); p.id = String(Date.now()); channel(p, c.createDataChannel('d'));
        p.sender = c.addTransceiver('audio', { direction: 'sendrecv' }).sender; if (mic) p.sender.replaceTrack(mic);
        c.createOffer().then(function (o) { return c.setLocalDescription(o); }).then(function () { return sendSdp(k, c, 'offer', p.id); });
      } else if (m.t === 'answer' && p.pc && m.id === p.id && p.pc.signalingState === 'have-local-offer') p.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(function () {});
      else if (m.t === 'offer') {
        c = setup(k); c.ondatachannel = function (e) { channel(p, e.channel); };
        c.setRemoteDescription({ type: 'offer', sdp: m.sdp }).then(function () {
          var x = c.getTransceivers()[0]; x.direction = 'sendrecv'; p.sender = x.sender; if (mic) p.sender.replaceTrack(mic);
          return c.createAnswer();
        }).then(function (a) { return c.setLocalDescription(a); }).then(function () { return sendSdp(k, c, 'answer', m.id); }).catch(function () {});
      }
    }, function (ok, why) { if (!ok) { err = 'Collegamento non riuscito ' + why; paint(); } else hello(); });
    function hello() { send({ t: 'hello', from: me, name: name }); }
    setInterval(function () {
      hello();
      ids().forEach(function (k) { var p = peers[k]; if (!up(p) && Date.now() - p.seen > 12000) drop(k); });
      paint();
    }, 2000);
    function awake() { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').catch(function () {}); }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { awake(); playAll(); } });
    window.addEventListener('pagehide', function () { send({ t: 'bye', from: me }); });
    awake(); playAll();
    var url = location.origin + location.pathname + '?t=' + code, qr = h('div', { class: 'qr', id: 't-qr', 'data-url': url }), q = window.qrcode(0, 'M');
    q.addData(url); q.make(); qr.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    invite.appendChild(h('div', { class: 'card' }, h('p', { class: 'sm' }, 'Gli altri inquadrano questo codice oppure scrivono le 6 cifre.'), qr, h('div', { class: 'code', id: 't-code' }, code)));
    if (navigator.share) invite.appendChild(btn('Manda il link', 'sec', function () { navigator.share({ title: 'Intercom', url: url }).catch(function () {}); }));
    paint();
    show(h('div', { class: 'st' }, link), who, hear, big, msg, list, invite, more,
      h('p', { class: 'sm' }, 'Se i telefoni sono vicini l\'audio fischia: usateli in stanze diverse o con le cuffie.'), btn('Esci', 'ghost', function () { location.href = location.pathname; }, 't-exit'));
  }

  /* ---------- scelta iniziale ---------- */
  function start() {
    var par = new URLSearchParams(location.search), digits = function (x) { return (x || '').replace(/\D/g, '').slice(0, 6); };
    if (!window.RTCPeerConnection || !navigator.mediaDevices) { show(h('h1', null, 'Prova audio'), h('p', null, 'Questo browser non permette la prova. Usa Safari su iPhone o Chrome su Android e PC.')); return; }
    if (par.has('c') || par.has('prove')) { tests(digits(par.get('c'))); return; }
    var c = digits(par.get('t')), old = ''; try { old = localStorage.getItem('rb.prova.nome') || ''; } catch (e) {}
    var nm = h('input', { class: 'nm', id: 't-name', maxlength: '20', autocomplete: 'given-name', 'aria-label': 'Il tuo nome', placeholder: 'Il tuo nome', value: old || null });
    var inp = h('input', { class: 'num', id: 't-in', inputmode: 'numeric', maxlength: '6', 'aria-label': 'Codice', placeholder: 'Codice', value: c || null }), err = h('p', { class: 'sm', role: 'alert' });
    function go(code) { var n = nm.value.trim(); if (!n) { err.textContent = 'Scrivi il tuo nome: gli altri vedranno chi parla.'; nm.focus(); return; } try { localStorage.setItem('rb.prova.nome', n); } catch (e) {} talk(code, n); }
    var join = btn('Entra', c ? 'pri' : 'sec', function () { var v = digits(inp.value); if (v.length !== 6) { err.textContent = 'Il codice ha 6 cifre.'; return; } go(v); }, 't-join');
    show(h('h1', null, 'Intercom, prova a voce'), nm, err,
      c ? null : btn('Avvia una chiamata', 'pri', function () { go(String(Math.floor(100000 + Math.random() * 900000))); }, 't-host'),
      h('div', { class: 'card' }, h('h2', null, c ? 'Entra nella chiamata' : 'Oppure entra in una già aperta'), inp, join),
      c ? null : btn('Prove misurate', 'ghost', function () { tests(''); }, 'go-tests'));
  }
  function tests(c) {
    var inp = h('input', { class: 'num', id: 'code', inputmode: 'numeric', maxlength: '6', 'aria-label': 'Codice', placeholder: 'Codice', value: c || null }), err = h('p', { class: 'sm', role: 'alert' });
    var join = btn('Collega', c ? 'pri' : 'sec', function () { var v = inp.value.replace(/\D/g, ''); if (v.length !== 6) { err.textContent = 'Il codice ha 6 cifre.'; return; } base(v); }, 'go-base');
    var other = h('div', { class: 'card' }, h('h2', null, 'Altro dispositivo'), h('p', { class: 'sm' }, 'PC, tablet o un secondo telefono: scrivi il codice che vedi sul telefono in moto.'), inp, err, join);
    show(h('h1', null, 'Prova audio Intercom'), c ? null : h('div', { class: 'card' }, h('h2', null, 'Telefono in moto'), h('p', { class: 'sm' }, 'Quello collegato al casco.'), btn('Usa questo telefono', 'pri', phone, 'go-phone')), other);
  }
  start();
})();
