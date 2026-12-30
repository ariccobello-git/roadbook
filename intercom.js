/* Roadbook · Intercom (8.6.0): solo per l'Organizzazione, a chiamata. Un tocco sul destinatario apre il microfono e, se non è collegato,
   lo chiama; «Scegli» e i preferiti aprono una stanza privata tra le persone scelte. Con l'app aperta compare «Rispondi», ad app chiusa arriva la notifica. Un altro tocco chiude il microfono.
   La voce passa da Cloudflare Realtime tramite la funzione «intercom» sul server, che controlla chi entra e chi può sentire cosa.
   Chi è in linea e chi parla arriva dal canale in tempo reale di Supabase (presenze). La voce è cifrata da telefono a telefono (ic-crypto.js): Cloudflare non può ascoltarla. Niente viene registrato. */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t, L = window.RBL;
  var TO = Object.keys(L.IC_TO), PLAYERS = 24, STALE_MS = 25000, TICK_MS = 5000, FAVS = 'rb.icfavs', LATER = 'rb.icpush';
  var C = null;      /* collegamento in corso */
  var W = null;      /* attesa di chiamate: solo il canale delle presenze, senza audio */
  var B = null;      /* campanello: sempre aperto, porta le chiamate a destinatari scelti anche a chi è già in linea altrove */
  var favs = [], swap = false;   /* preferiti, e se la Modalità Giro li mostra al posto dei gruppi */
  var no = {}, ringing = null, pushSt = '', noti = null;   /* chiamate già viste, avviso aperto, notifiche su questo telefono, chi le ha attive (null: non si sa) */
  var view = null;   /* schermata aperta: { el, sig, lock } */
  var band = null, players = [], ctx = null, hush = null, vault = null;

  function toName(k) { return C && C.grp ? grpName() : k === 'all' ? t('ic_to_all') : k === 'dir' ? t('ic_to_dir') : k === 'safety' ? t('ic_to_safety') : t('ic_to_hrc'); }
  function supported() { return !!(window.RTCPeerConnection && window.RTCRtpScriptTransform && window.WebSocket && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext)); }

  /* ---------- altoparlanti ----------
     Safari fa partire l'audio solo da un tocco: si sbloccano tutti nel tocco d'ingresso e poi si riusano.
     Chi non ha una voce resta senza sorgente: ogni sorgente apre un'uscita audio, e i telefoni ne reggono poche */
  function unlock() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      var out = ctx.createMediaStreamDestination(), src = ctx.createOscillator(), g = ctx.createGain();
      g.gain.value = 0; src.connect(g); g.connect(out); src.start(); hush = out.stream;
      for (var i = 0; i < PLAYERS; i++) { players[i] = h('audio', { playsinline: '', class: 'ic-pl' }); document.body.appendChild(players[i]); }
    }
    if (ctx.state !== 'running') ctx.resume().catch(function () {});
    players.forEach(function (x) { if (idle(x)) { x.srcObject = hush; x.play().catch(function () {}); x.pause(); x.srcObject = null; } });
    /* nel tocco il permesso c'è: l'avviso sparisce subito, perché Safari conferma play() solo quando arriva la voce */
    players.forEach(function (x) { x.ko = false; });
    playAll(); paint();
  }
  function idle(x) { return !x.srcObject; }
  function play(x) { x.play().then(function () { if (x.ko) { x.ko = false; paint(); } }, function (e) { if (e.name === 'NotAllowedError' && !idle(x) && !x.ko) { x.ko = true; paint(); } }); }
  function playAll() { players.forEach(function (x) { if (!idle(x)) play(x); }); }
  function mute(x) { if (x) { x.pause(); x.srcObject = null; x.ko = false; } }
  /* un altoparlante per traccia; se non bastano, chi parla prende quello di chi tace */
  function speaker(g) {
    if (g.el || !g.track) return;
    var free = players.filter(idle)[0];
    if (!free) Object.keys(C.got).some(function (k) { var o = C.got[k]; if (o === g || !o.el || talking(o)) return false; free = o.el; o.el = null; return true; });
    if (!free) return;
    g.el = free; free.srcObject = new MediaStream([g.track]); play(free);
  }
  function talking(g) { return peers().some(function (p) { return p.s === g.sid && p.to === g.to; }); }

  /* ---------- chi è in linea ---------- */
  function peers() { return C ? Object.keys(C.on).filter(function (k) { return k !== C.key; }).map(function (k) { return C.on[k][C.on[k].length - 1]; }).filter(Boolean) : []; }
  function nameOf(p) { var m = RB.mem(p.m); return m ? RB.fullName(m) : p.n || '—'; }
  function hears(p) { return !!p.to && L.icHears(RB.S.me.title).indexOf(p.to) >= 0; }
  function reach(k) { return peers().some(function (p) { return L.IC_TO[k] === null || p.t === L.IC_TO[k]; }); }

  function alive(c) { return c === C || c === W || c === B; }
  function channel(c) {
    var topic = 'realtime:rb-ic-' + c.room, n = 1, ws, beat, again, at = 0;
    function raw(ev, payload, tp) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic: tp || topic, event: ev, payload: payload, ref: String(++n), join_ref: '1' })); }
    function open() {
      var joined = false; at = Date.now(); ws = new WebSocket(RB.wsUrl);
      ws.onopen = function () {
        raw('phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: c.key, enabled: true }, private: false } });
        beat = setInterval(function () { if (Date.now() - at > 50000) reset(); else raw('heartbeat', {}, 'phoenix'); }, 20000);
      };
      ws.onmessage = function (e) {
        var m; at = Date.now(); try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.topic !== topic || !alive(c)) return;
        if (m.event === 'phx_reply' && !joined) { if (m.payload && m.payload.status === 'ok') { joined = c.ws.ok = true; c.told = ''; } else ws.close(); }
        else if (m.event === 'presence_state') {
          c.on = {}; Object.keys(m.payload || {}).forEach(function (k) { c.on[k] = m.payload[k].metas || []; });
          c.known = true; if (c !== C) { bell(); ring(); return; } changed(c); tell(c);
        } else if (m.event === 'presence_diff') {
          var out = m.payload.leaves || {}, inn = m.payload.joins || {};
          Object.keys(out).forEach(function (k) {
            var gone = (out[k].metas || []).map(function (x) { return x.phx_ref; });
            c.on[k] = (c.on[k] || []).filter(function (x) { return gone.indexOf(x.phx_ref) < 0; });
            if (!c.on[k].length) delete c.on[k];
          });
          Object.keys(inn).forEach(function (k) { c.on[k] = (c.on[k] || []).concat(inn[k].metas || []); });
          if (c === C) changed(c); else ring();
        }
      };
      ws.onclose = function () { clearInterval(beat); c.ws.ok = false; if (alive(c)) again = setTimeout(open, 2000); };
    }
    function shut() { clearTimeout(again); clearInterval(beat); c.ws.ok = false; if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); } }
    function reset() { shut(); if (alive(c)) open(); }
    c.ws = { ok: false, send: function (x) { raw('presence', { type: 'presence', event: 'track', payload: x }); }, close: shut,
      /* al ritorno sull'app il canale può sembrare aperto ma essere caduto: se non risponde si riapre */
      check: function () { var t0 = Date.now(); if (!ws || ws.readyState > 1) { reset(); return; } raw('heartbeat', {}, 'phoenix'); setTimeout(function () { if (alive(c) && at < t0) reset(); }, 4000); } };
    open();
  }
  /* agli altri: chi sono, dove si prende la mia voce, a chi parlo, se il microfono è bloccato */
  function tell(c) {
    if (!c.ws || !c.ws.ok || !c.known || c.state !== 'on') return;
    var me = RB.S.me;
    if (!c.on[c.key] && Object.keys(c.on).length >= L.IC_MAX) { leave(); RB.toast(t('ic_full', L.IC_MAX), 'err'); return; }
    var x = { m: me.id, n: RB.fullName(me), t: me.title, s: c.sid, to: c.mic ? c.to : '', b: c.blocked, c: c.call }, sig = JSON.stringify(x);
    if (c.on[c.key] && c.told === sig) return;
    c.told = sig; c.ws.send(x);
  }
  /* campanello: chi è in una chiamata a destinatari scelti la annuncia ai soli chiamati, che si riconoscono da un segno noto solo a loro */
  function bell() {
    if (!B || !B.ws || !B.ws.ok || !B.known || !RB.S.me) return;
    var g = C && C.grp, x = { m: RB.S.me.id, n: RB.fullName(RB.S.me), c: g && g.g && C.call ? { by: C.call.by, at: C.call.at, g: g.g, o: g.o, r: g.rings } : null }, sig = JSON.stringify(x);
    if (sig === B.told || (!x.c && !B.told)) return;
    B.told = sig; B.ws.send(x);
  }
  function changed(c) {
    var ps = peers();
    /* la chiamata resta aperta finché c'è qualcuno, anche se chi l'ha avviata esce */
    if (!c.call) { var on = ps.filter(function (p) { return p.c; })[0]; if (on) { c.call = on.c; tell(c); } }
    if (ps.length) c.met = true;
    if (ps.length !== c.count) { c.count = ps.length; c.usedAt = Date.now(); }
    Object.keys(c.got).forEach(function (k) { var g = c.got[k]; if (!ps.some(function (p) { return p.s === g.sid; })) { mute(g.el); delete c.got[k]; } else if (talking(g)) speaker(g); });
    pull(c); paint();
  }

  /* ---------- chiamate ---------- */
  function callId(x) { return x.by + ':' + x.at; }
  function call(c, k) {
    if (c.call && (reach(k) || Date.now() - c.rang < 30000)) return;
    c.rang = Date.now(); c.call = { k: k, by: RB.S.me.id, at: c.rang };
    var x = { p_code: RB.S.code, p_to: c.grp ? 'sel' : k, p_run: c.run }; if (c.grp) x.p_ids = c.grp.ids;
    RB.rpc('rc_ic_call', x);
  }
  /* in attesa di chiamate: vale per la stanza in cui entrerei, quella del Run in corso o quella dell'Organizzazione */
  function watch() {
    if (!RB.S.code || !L.rideOrg(RB.S.me) || !supported()) { unwatch(); shutBell(); return; }
    if (C) return;
    var run = current();
    if (W && W.run === run && !(W.failed && Date.now() - W.failed > 60000)) { ring(); return; }
    unwatch();
    var w = W = { run: run, key: '', on: {} }, code = RB.S.code;
    RB.fn('intercom', { a: 'watch', e: 1, code: code, run: run }).then(function (r) {
      if (r.ok && !B && RB.S.code === code) { B = { room: r.bell, tag: r.tag, key: newKey(), on: {} }; channel(B); loadFavs(); loadNoti(); pushCheck(); }
      if (W !== w) return;
      if (!r.ok) { w.failed = Date.now(); return; }
      w.room = r.room; channel(w);
    });
  }
  function unwatch() { var w = W; W = null; if (w && w.ws) w.ws.close(); unring(); }
  function shutBell() { var b = B; B = null; if (b && b.ws) b.ws.close(); }
  function newKey() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
  function unring() { if (ringing) { clearInterval(ringing.timer); ringing.el.remove(); ringing = null; } }
  function ring() {
    button();
    var mine = L.icHears(RB.S.me.title), x = null;
    function look(c, forMe) { if (c) Object.keys(c.on).forEach(function (k) { c.on[k].forEach(function (p) { if (p.c && p.c.by !== RB.S.me.id && forMe(p.c) && !no[callId(p.c)] && (!x || p.c.at > x.c.at)) x = p; }); }); }
    look(W, function (c) { return mine.indexOf(c.k) >= 0; });
    look(B, function (c) { return (c.r || []).indexOf(B.tag) >= 0 && !(C && C.grp && (C.grp.o === c.o || (C.call && callId(C.call) === callId(c)))); });
    if (!x) { unring(); return; }
    var id = callId(x.c), run = x.c.g ? null : W.run; if (ringing && ringing.id === id) return;
    unring();
    var m = RB.mem(x.c.by), r = run && RB.run(run), n = 0;
    var el = h('section', { class: 'ic-ring', id: 'ic-ring', role: 'alertdialog', 'aria-label': t('ic') }, h('div', { class: 'ic-ring-t' }, RB.icon('mic'), h('div', null, h('b', null, t('ic_ring', m ? RB.fullName(m) : x.n || '—')), h('span', null, x.c.g ? t('ic_ring_sel') : r ? r.title : RB.chapterName()))),
      h('div', { class: 'ic-ring-b' }, h('button', { type: 'button', id: 'ic-no', onclick: function () { RB.feel('tap'); no[id] = 1; ring(); } }, t('ic_not_now')),
        h('button', { type: 'button', class: 'yes', id: 'ic-yes', onclick: function () { if (join(run, x.c.g ? { g: x.c.g, call: { k: 'all', by: x.c.by, at: x.c.at } } : null) && !document.getElementById('ride')) show(); } }, t('ic_answer'))));
    function sound() { RB.sound('ring'); RB.haptic([400, 200, 400]); if (++n >= 8 && ringing) clearInterval(ringing.timer); }
    ringing = { id: id, el: el, timer: setInterval(sound, 4000) };
    document.body.insertBefore(el, document.getElementById('toasts')); sound();
  }
  /* notifica toccata: la chiamata può essere già stata chiusa */
  RB.icFromLink = function () {
    if (C) { RB.icOpen(); return; }
    no = {}; watch();
    var n = 0, iv = setInterval(function () { if (C || ringing || ++n > 40) clearInterval(iv); else if (W && W.known && B && B.known) { clearInterval(iv); RB.toast(t('ic_over')); } }, 200);
  };

  /* ---------- voce ---------- */
  function gathered(pc) {
    return new Promise(function (ok) {
      if (pc.iceGatheringState === 'complete') { ok(); return; }
      var tm = setTimeout(ok, 1500);
      pc.addEventListener('icegatheringstatechange', function () { if (pc.iceGatheringState === 'complete') { clearTimeout(tm); ok(); } });
    });
  }
  function api(c, a, x) { return RB.fn('intercom', Object.assign({ a: a, pass: c.pass }, x)).then(function (r) { if (!r.ok) { var e = new Error(r.error || 'server'); e.code = r.error; throw e; } return r; }); }
  /* nel silenzio si manda quasi nulla: risparmia i dati del telefono */
  function dtx(sdp) { return sdp.replace(/a=fmtp:(\d+) ([^\r\n]*useinbandfec=1[^\r\n]*)/g, function (m, n, p) { return /usedtx/.test(p) ? m : 'a=fmtp:' + n + ' ' + p + ';usedtx=1'; }); }

  /* senza chiavi non si parte: la voce non deve mai uscire in chiaro */
  function cipher(c, op) {
    if (!vault) vault = new Worker('ic-crypto.js');
    return new RTCRtpScriptTransform(vault, { op: op, keys: c.keys });
  }

  function connect(c) {
    var pc, gen = ++c.gen;
    function live() { if (C !== c || c.gen !== gen) { if (pc) pc.close(); throw new Error('superato'); } }
    clearTimeout(c.again); drop(c);
    c.state = c.sid ? 'retry' : 'join'; paint();
    return RB.fn('intercom', { a: 'join', e: 1, code: RB.S.code, run: c.run, g: c.grp ? c.grp.g : '', with: c.grp && !c.grp.g ? c.grp.ids : null }).then(function (r) {
      live();
      if (!r.ok) { var e = new Error(r.error); e.code = r.error; throw e; }
      c.pass = r.pass; c.sid = r.sid; c.keys = r.keys;
      if (c.grp) { c.grp.g = r.g; c.grp.o = r.o; c.grp.rings = r.rings; c.grp.ids = r.with.filter(function (x) { return x !== RB.S.me.id; }); }
      if (!c.ws) { c.room = r.room; channel(c); }
      pc = c.pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' });
      pc.ontrack = function (ev) { var g = c.byMid[ev.transceiver.mid]; if (g) { ev.receiver.transform = cipher(c, 'dec'); g.track = ev.track; speaker(g); } };
      pc.onconnectionstatechange = function () {
        if (c.pc !== pc) return;
        clearTimeout(c.lost);
        if (pc.connectionState === 'failed') retry(c); else if (pc.connectionState === 'disconnected') c.lost = setTimeout(function () { if (c.pc === pc) retry(c); }, 6000);
      };
      var quiet = hush.getAudioTracks()[0];
      TO.forEach(function (k) { c.out[k] = pc.addTransceiver(quiet.clone(), { direction: 'sendonly' }); c.out[k].sender.transform = cipher(c, 'enc'); });
      if (c.mic) c.out[c.to].sender.replaceTrack(c.mic);
      return pc.createOffer();
    }).then(function (o) { return pc.setLocalDescription(o); }).then(function () { return gathered(pc); }).then(function () {
      live();
      return api(c, 'pub', { sdp: pc.localDescription.sdp, tracks: TO.map(function (k) { return { to: k, mid: c.out[k].mid }; }) });
    }).then(function (r) { live(); return pc.setRemoteDescription({ type: 'answer', sdp: dtx(r.sdp) }); }).then(function () {
      return new Promise(function (ok, ko) {
        var n = 0, iv = setInterval(function () {
          if (pc.connectionState === 'connected') { clearInterval(iv); ok(); } else if (c.pc !== pc || ++n > 60) { clearInterval(iv); ko(new Error('ice')); }
        }, 200);
      });
    }).then(function () {
      live(); c.state = 'on'; c.tries = 0; c.sent = -1; c.sentAt = Date.now();
      /* destinatari scelti: si chiama e si apre il microfono senza un altro tocco */
      if (c.auto) { c.auto = false; call(c, 'all'); speak('all'); }
      tell(c); pull(c); paint();
    }).catch(function (e) {
      if (C !== c || c.gen !== gen) return;
      if (e.code === 'auth' || e.code === 'forbidden') { leave(); RB.toast(RB.errMsg(e.code), 'err'); return; }
      retry(c);
    });
  }
  function drop(c) {
    clearTimeout(c.lost);
    Object.keys(c.got).forEach(function (k) { mute(c.got[k].el); });
    c.got = {}; c.byMid = {}; c.out = {}; c.busy = false; c.told = '';
    if (c.pc) { var p = c.pc; c.pc = null; p.close(); }
  }
  function retry(c) {
    if (C !== c || c.wait) return;
    c.gen++; c.state = 'retry'; drop(c); paint();
    c.wait = true; c.again = setTimeout(function () { c.wait = false; if (C === c) connect(c); }, Math.min(20000, 1000 * Math.pow(2, c.tries++)));
  }
  /* si prendono le voci che posso sentire: a tutti, più quelle dirette alla mia carica. Una richiesta alla volta */
  function pull(c) {
    if (c.state !== 'on' || c.busy) return;
    var mine = L.icHears(RB.S.me.title), want = [], pc = c.pc, now = Date.now();
    peers().forEach(function (p) { if (p.s) mine.forEach(function (k) { var id = p.s + ':' + k; if (!c.got[id] && !(c.bad[id] > now)) want.push({ sid: p.s, to: k }); }); });
    if (!want.length) return;
    c.busy = true;
    want.forEach(function (w) { c.got[w.sid + ':' + w.to] = { sid: w.sid, to: w.to, el: null, track: null }; });
    api(c, 'pull', { tracks: want }).then(function (r) {
      if (c.pc !== pc) return null;
      r.tracks.forEach(function (x) {
        var id = x.sid + ':' + x.to;
        if (x.ko) { delete c.got[id]; c.bad[id] = Date.now() + 4000; } else if (c.got[id]) c.byMid[x.mid] = c.got[id];
      });
      if (!r.sdp) return null;
      return pc.setRemoteDescription({ type: 'offer', sdp: r.sdp }).then(function () { return pc.createAnswer(); }).then(function (a) { return pc.setLocalDescription(a); })
        .then(function () { return api(c, 'answer', { sdp: pc.localDescription.sdp }); });
    }).then(function () { if (c.pc !== pc) return; c.busy = false; changed(c); }, function () { if (c.pc === pc) retry(c); });
  }
  /* ogni 5 secondi: voci non riuscite da riprendere, e controllo che la mia traccia sia viva.
     Cloudflare elimina dopo 30 secondi una traccia che non manda nulla, come succede a telefono bloccato */
  function tick(c) {
    if (C !== c) return;
    if (ctx.state !== 'running') ctx.resume().catch(function () {});
    /* fuori dal Run si chiude da solo quando nessuno parla: niente consumi inutili */
    var ps = peers();
    if ((c.mic && ps.length) || ps.some(function (p) { return p.to; })) c.usedAt = Date.now();
    else if (!c.run && Date.now() - c.usedAt > (c.met ? L.IC_IDLE_MS : L.IC_WAIT_MS)) { finish(); RB.toast(c.met ? t('ic_idle') : t('ic_nobody')); return; }
    if (c.state !== 'on') return;
    /* uscita audio caduta, per esempio cambiando auricolare: si riaggancia */
    Object.keys(c.got).forEach(function (k) { var x = c.got[k].el; if (x && x.error) { x.srcObject = new MediaStream([c.got[k].track]); play(x); } });
    var pc = c.pc;
    pc.getStats().then(function (s) {
      if (c.pc !== pc || c.state !== 'on') return;
      var n = 0; s.forEach(function (x) { if (x.type === 'outbound-rtp') n += x.packetsSent || 0; });
      if (n !== c.sent && Date.now() - c.sentAt < STALE_MS) { c.sent = n; c.sentAt = Date.now(); pull(c); }
      else if (Date.now() - c.sentAt >= STALE_MS) { c.tries = 0; retry(c); }
    });
  }

  /* ---------- microfono ---------- */
  function shutMic(c, blocked) {
    var tr = c.mic; c.mic = null; c.blocked = !!blocked;
    if (tr) { tr.onmute = tr.onended = null; tr.stop(); if (c.out[c.to]) c.out[c.to].sender.replaceTrack(hush.getAudioTracks()[0].clone()).catch(function () {}); }
    c.to = ''; tell(c); paint();
  }
  function speak(k) {
    var c = C;
    if (!c || c.opening) return;
    unlock(); c.err = ''; if (c.to !== k) loadNoti();
    if (c.mic) {
      var same = c.to === k, tr = c.mic, old = c.to;
      if (same) { RB.feel('tap'); shutMic(c); return; }
      c.to = k; call(c, k); if (c.out[old]) { c.out[old].sender.replaceTrack(hush.getAudioTracks()[0].clone()).catch(function () {}); c.out[k].sender.replaceTrack(tr).catch(function () {}); }
      RB.feel('ok'); tell(c); paint(); return;
    }
    if (c.state !== 'on') return;
    c.opening = k; paint();
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (s) {
      var tr = s.getAudioTracks()[0]; c.opening = '';
      if (C !== c) { tr.stop(); return null; }
      c.mic = tr; c.to = k; c.blocked = false; call(c, k);
      /* telefonata o altra app: il telefono blocca il microfono e l'Intercom lo chiude da solo */
      tr.onmute = function () { setTimeout(function () { if (c.mic === tr && tr.muted) shutMic(c, true); }, 700); };
      tr.onended = function () { if (c.mic === tr) shutMic(c, true); };
      RB.feel('ok'); tell(c); paint();
      return c.out[k] ? c.out[k].sender.replaceTrack(tr) : null;
    }).then(function () { playAll(); /* aprire il microfono può fermare l'ascolto su iPhone */ }).catch(function (e) {
      c.opening = ''; if (C !== c) return;
      if (e && e.name === 'NotAllowedError') c.err = t('ic_denied'); else c.blocked = true;
      tell(c); paint();
    });
  }

  /* ---------- entrare e uscire ---------- */
  /* g: chiamata a destinatari scelti, { ids, name } per avviarla o { g, call } per rispondere */
  function join(run, g) {
    if (!supported()) { RB.toast(t('ic_unsupported'), 'err'); return false; }
    unlock();
    var key = g ? (g.ids || []).slice().sort().join() || g.g : '', back = C ? C.grp ? C.back : C.run : null;
    if (C && (g ? C.grp && C.grp.key === key : !C.grp && C.run === (run || null))) return true;
    if (C) leave(true);
    unwatch();
    var c = C = { run: run || null, grp: g ? { key: key, ids: g.ids || [], g: g.g || '', rings: [], name: g.name || '' } : null, back: back, auto: !!(g && g.ids), key: newKey(), on: {}, got: {}, byMid: {}, bad: {}, out: {}, gen: 0, tries: 0, state: 'join', to: '', mic: null, blocked: false, opening: '', err: '', call: g && g.call || null, rang: 0, count: 0, usedAt: Date.now() };
    c.timer = setInterval(function () { tick(c); }, TICK_MS);
    connect(c); ring(); return true;
  }
  /* finita una chiamata a destinatari scelti si torna nell'Intercom del Run, se si era lì */
  function finish() { var b = C && C.grp && C.back; if (b && b === current()) join(b); else leave(); }
  function leave(keep) {
    var c = C; if (!c) return;
    if (c.call) no[callId(c.call)] = 1;
    C = null; clearInterval(c.timer); clearTimeout(c.again); c.gen++;
    if (c.mic) { c.mic.onmute = c.mic.onended = null; c.mic.stop(); }
    if (c.ws) c.ws.close();
    drop(c); if (!keep) { hide(); if (ctx) ctx.suspend().catch(function () {}); }
    paint(); if (!keep) watch();
  }
  function current() { var r = L.icRun(RB.S.me, RB.runs(), RB.signupsOf); return r ? r.id : null; }
  RB.icOpen = function () { if (L.rideOrg(RB.S.me) && join(C ? C.run : current())) show(); };
  RB.icHide = hide;
  /* pulsante in Home: acceso per l'Organizzazione, con chi è in linea; spento per i soci, che toccandolo sanno perché */
  function online() { return C ? peers().length + 1 : W ? Object.keys(W.on).length : 0; }
  RB.icButton = function () {
    var org = L.rideOrg(RB.S.me), n = org ? online() : 0;
    return h('button', { type: 'button', class: 'btn h-qr h-ic' + (org ? n ? ' live' : '' : ' off'), id: 'h-ic', onclick: function () { RB.feel('tap'); if (org) RB.icOpen(); else RB.toast(t('ic_org_only')); } },
      RB.icon('mic'), h('span', null, t('ic'), n ? h('small', null, t('ic_who', n)) : null));
  };
  function button() { var b = document.getElementById('h-ic'), x; if (b && (x = RB.icButton()).outerHTML !== b.outerHTML) b.replaceWith(x); }
  RB.on('logout', function () { leave(); unwatch(); shutBell(); no = {}; favs = []; swap = false; noti = null; pushSt = ''; });
  document.addEventListener('visibilitychange', function () { if (document.hidden) return; [C, W, B].forEach(function (c) { if (c && c.ws) c.ws.check(); }); if (B) pushCheck(); if (!C) return; if (ctx.state !== 'running') ctx.resume().catch(function () {}); playAll(); awake(); tick(C); });
  window.addEventListener('pagehide', function (e) { if (!e.persisted) leave(); });

  /* ---------- comandi: gli stessi nella schermata Intercom e nella Modalità Giro ---------- */
  function status() {
    var ps = peers(), talk = ps.filter(hears);
    if (C.state !== 'on') return h('div', { class: 'ic-who wa', role: 'status' }, h('span', null, C.state === 'join' ? t('ic_joining') : t('ic_retry')));
    if (talk.length) return h('div', { class: 'ic-who on', role: 'status' }, RB.icon('mic'), h('span', null, talk.map(nameOf).join(', ')));
    if (C.mic && !reach(C.to)) return h('div', { class: 'ic-who call', role: 'status' }, h('span', null, t('ic_calling', toName(C.to))));
    if (C.blocked) return h('div', { class: 'ic-who wa', role: 'status' }, h('span', null, '🔇 ' + t('ic_paused_s')));
    return h('div', { class: 'ic-who', role: 'status' }, h('span', null, ps.length ? t('ic_quiet') : !C.grp ? t('ic_alone') : C.met ? t('ic_gone') : t('ic_waiting')));
  }
  function note() { var d; return C.err || (C.blocked ? t('ic_paused') : C.mic && !reach(C.to) && (d = deaf(C.to)).length ? t('ic_deaf', d.length > 2 ? t('ic_deaf_n', d.length) : names(d)) : ''); }
  /* ---------- notifiche: senza, ad app chiusa la chiamata non arriva ---------- */
  function noPush(id) { return !!noti && noti.indexOf(id) < 0; }
  function due() { var r = C.run && RB.run(C.run); return C.grp ? C.grp.ids : r ? L.icMembers(r, RB.signupsOf(r.id)) : []; }
  /* chi, tra i chiamati non in linea, non ha le notifiche su nessun telefono */
  function deaf(k) {
    var on = peers().map(function (p) { return p.m; }), ids = C.grp || C.run ? due() : null, title = L.IC_TO[k];
    return pickable().filter(function (m) { return noPush(m.id) && on.indexOf(m.id) < 0 && (!ids || ids.indexOf(m.id) >= 0) && (!title || m.title === title); }).map(function (m) { return m.id; });
  }
  function loadNoti() { var code = RB.S.code; return RB.rpc('rc_ic_noti', { p_code: code }).then(function (r) { if (r.ok && r.ids && RB.S.code === code) { noti = r.ids; paint(); } }); }
  function pushCheck() { RB.pushState().then(function (s) { if (!L.rideOrg(RB.S.me)) return; pushSt = s; draw(); pushCard(); }); }
  RB.icPushCheck = function () { if (L.rideOrg(RB.S.me)) { loadNoti(); pushCheck(); } };
  RB.icPushLater = function () { try { localStorage.setItem(LATER, String(Date.now())); } catch (e) {} pushCard(); };
  function pushOn() {
    if (pushSt === 'install') { RB.installGuide(); return; }
    RB.pushEnable().then(function (r) { if (r && r.ok === false) RB.toast(r.error === 'denied' ? t('push_denied') : RB.errMsg(r.error), 'err'); else { RB.toast(t('ic_push_ok')); loadNoti(); } pushCheck(); });
  }
  /* riquadro in Home finché le notifiche sono spente; «Più tardi» lo nasconde per una settimana */
  RB.icPushCard = function () {
    var at = 0; try { at = +localStorage.getItem(LATER) || 0; } catch (e) {}
    var show = L.rideOrg(RB.S.me) && !RB.pushRefused() && ['off', 'install', 'denied'].indexOf(pushSt) >= 0 && Date.now() - at > 7 * 86400000;
    return h('div', { id: 'h-push' }, show ? h('div', { class: 'card' }, h('h3', null, t('ic_push_t')), h('p', { class: 'sm' }, pushSt === 'install' ? t('ic_push_i') : pushSt === 'denied' ? t('ic_push_no') : t('ic_push_d')),
      h('div', { class: 'h-two' }, h('button', { type: 'button', class: 'btn sec', id: 'h-push-later', onclick: function () { RB.feel('tap'); RB.icPushLater(); } }, t('later')),
        pushSt === 'denied' ? null : h('button', { type: 'button', class: 'btn pri', id: 'h-push-on', onclick: function () { RB.feel('tap'); pushOn(); } }, pushSt === 'install' ? t('ig_how') : t('push_on')))) : null);
  };
  function pushCard() { var o = document.getElementById('h-push'), x; if (o && (x = RB.icPushCard()).outerHTML !== o.outerHTML) o.replaceWith(x); }
  RB.icPanel = function (run, ride) {
    if (!C || (run && !C.grp && C.run !== run.id)) return [h('button', { type: 'button', class: 'join', id: 'ic-join', onclick: function () { RB.feel('tap'); join(run ? run.id : null); } }, RB.icon('mic'), t('ic_join'))];
    var out = [status()], n = note();
    if (players.some(function (x) { return x.ko; })) out.push(h('button', { type: 'button', class: 'join', id: 'ic-hear', onclick: unlock }, RB.icon('mic'), t('ic_hear')));
    if (ride && !C.grp && favs.length) {
      out[0].classList.add('half');
      out.splice(1, 0, h('button', { type: 'button', id: 'ic-swap', 'aria-pressed': swap ? 'true' : 'false', onclick: function () { RB.feel('tap'); swap = !swap; paint(); } }, swap ? t('ic_groups') : t('ic_favs'), RB.icon('chev')));
      if (swap) { if (n) out.push(h('p', { role: 'alert' }, n)); return out.concat(favs.map(favButton)); }
    }
    (C.grp ? [['all', 'mic']] : [['all', 'soci'], ['dir', 'user'], ['safety', 'shield'], ['hrc', 'moto']]).forEach(function (x) {
      var k = x[0], on = !!C.mic && C.to === k, ok = reach(k), sub = on ? t('ic_stop') : C.opening === k ? t('ic_opening') : ok || C.grp ? '' : t('ic_call');
      out.push(h('button', { type: 'button', class: (on ? 'on' : '') + (C.grp && !ride ? ' wide' : ''), 'data-ic': k, 'aria-pressed': on ? 'true' : 'false', disabled: on || (C.state === 'on' && !C.opening) ? null : true, onclick: function () { speak(k); } },
        RB.icon(x[1]), h('span', null, C.grp ? t('ic_talk') : toName(k), sub ? h('small', null, sub) : null)));
    });
    if (C.grp && ride) out.push(h('button', { type: 'button', id: 'ic-back', onclick: function () { RB.feel('tap'); finish(); } }, RB.icon('x'), h('span', null, t('ic_end'))));
    if (n) out.push(h('p', { role: 'alert' }, n));
    return out;
  };

  /* ---------- destinatari scelti e preferiti ---------- */
  function names(ids) { return ids.map(RB.mem).filter(Boolean).sort(RB.byName).map(RB.fullName).join(', '); }
  function grpName() { return C.grp.name || names(C.grp.ids) || t('ic'); }
  function pickable() { return RB.members().filter(function (m) { return L.rideOrg(m) && m.id !== RB.S.me.id; }); }
  /* chi ha lasciato l'Organizzazione resta nel preferito ma non si chiama */
  function valid(ids) { return pickable().map(function (m) { return m.id; }).filter(function (id) { return ids.indexOf(id) >= 0; }); }
  function callSel(ids, name) {
    ids = valid(ids); if (!ids.length) { RB.toast(t('ic_pick_none'), 'err'); return; }
    if (ids.length >= L.IC_MAX) { RB.toast(t('ic_full', L.IC_MAX), 'err'); return; }
    RB.feel('ok'); if (join(null, { ids: ids, name: name || '' }) && !document.getElementById('ride')) show();
  }
  function favButton(f, i) { return h('button', { type: 'button', 'data-fav': String(i), 'data-ids': f.ids.join(' '), onclick: function () { callSel(f.ids, f.name); } }, RB.icon('star'), h('span', null, f.name)); }
  function setFavs(a) { favs = a; try { localStorage.setItem(FAVS, JSON.stringify(a)); } catch (e) {} paint(); }
  function loadFavs() {
    try { favs = JSON.parse(localStorage.getItem(FAVS) || '[]') || []; } catch (e) { favs = []; }
    var code = RB.S.code; RB.rpc('rc_ic_favs', { p_code: code }).then(function (r) { if (r.ok && RB.S.code === code) setFavs(r.favs); });
  }
  function pick() {
    var sel = [], edit = -1, q = '', list = h('div', { class: 'list', id: 'ic-people' }), top = h('div'), foot = h('div', { class: 'ic-fform' }), all = pickable().sort(RB.byRank());
    var name = RB.input('ic-fname', '', { ph: t('ic_fav_ph'), max: 18 }); name.setAttribute('aria-label', t('ic_fav_name'));
    var search = h('input', { type: 'search', id: 'ic-s', placeholder: t('aud_search'), autocomplete: 'off', oninput: function () { q = search.value.trim().toLowerCase(); people(); } });
    function people() {
      RB.clear(list);
      all.filter(function (m) { return !q || RB.fullName(m).toLowerCase().indexOf(q) >= 0; }).forEach(function (m) {
        var on = sel.indexOf(m.id) >= 0;
        list.appendChild(RB.row({ cls: 'aud-row', lead: RB.av(m, ''), title: RB.fullName(m), sub: RB.titleName(m.title) + (noPush(m.id) ? ' · ' + t('ic_noti_off') : ''), go: false, right: h('span', { class: 'aud-chk' + (on ? ' on' : ''), role: 'checkbox', 'aria-checked': on ? 'true' : 'false' }),
          onclick: function () { RB.feel('tap'); if (on) sel.splice(sel.indexOf(m.id), 1); else sel.push(m.id); people(); } }));
      });
      if (!list.children.length) list.appendChild(h('div', { class: 'empty' }, t('search_empty')));
      ctl.right.textContent = sel.length ? t('ic_pick_go', sel.length) : t('ic_pick_go0');
    }
    function load(i) { edit = i; sel = i < 0 ? [] : valid(favs[i].ids); name.value = i < 0 ? '' : favs[i].name; draw(); }
    function store(next, msg) { return function (e) { RB.act(e.currentTarget, function () { return RB.rpc('rc_ic_favs', { p_code: RB.S.code, p_favs: next() }).then(function (r) { if (r.ok) { setFavs(r.favs); load(-1); } return r; }); }, msg); }; }
    function draw() {
      RB.clear(top); RB.clear(foot);
      if (favs.length) {
        top.appendChild(h('h2', null, t('ic_favs')));
        top.appendChild(h('div', { class: 'list', id: 'ic-favlist' }, favs.map(function (f, i) { return RB.row({ cls: i === edit ? 'sel' : '', lead: RB.icon('star'), title: f.name, sub: names(f.ids), go: false, onclick: function () { RB.feel('tap'); load(i === edit ? -1 : i); } }); })));
      }
      top.appendChild(h('h2', null, t('ic_people')));
      if (edit < 0 && favs.length >= L.IC_FAVS) foot.appendChild(h('p', { class: 'sm' }, t('ic_fav_max', L.IC_FAVS)));
      else {
        foot.appendChild(name);
        foot.appendChild(h('button', { type: 'button', class: 'btn sec', id: 'ic-fsave', onclick: function (e) {
          var f = { name: name.value.trim(), ids: sel.slice() };
          if (!f.name || !f.ids.length) { RB.toast(t('ic_fav_need'), 'err'); return; }
          store(function () { var a = favs.slice(); if (edit < 0) a.push(f); else a[edit] = f; return a; }, t('ic_fav_ok'))(e);
        } }, t('save')));
        if (edit >= 0) foot.appendChild(h('button', { type: 'button', class: 'btn sec dng', id: 'ic-fdel', 'aria-label': t('delete'), onclick: store(function () { return favs.filter(function (f, i) { return i !== edit; }); }, t('ic_fav_del')) }, RB.icon('trash')));
      }
      people();
    }
    var ctl = RB.sheet({ title: t('ic_pick'), full: true, leftLabel: t('close'), content: h('div', { class: 'ic-pick' }, top, h('div', { class: 'search aud-search' }, RB.icon('search'), search), list, foot),
      right: { label: t('ic_pick_go0'), fn: function (c) { if (!sel.length) { RB.toast(t('ic_pick_none'), 'err'); return; } c.close(true); callSel(sel, edit >= 0 && valid(favs[edit].ids).sort().join() === sel.slice().sort().join() ? favs[edit].name : ''); } } });
    draw();
  }

  /* ---------- schermata ---------- */
  function people() {
    var ps = peers(), l = h('div', { class: 'list', id: 'ic-list' }), seen = {};
    ps.sort(function (a, b) { return !!b.to - !!a.to || nameOf(a).localeCompare(nameOf(b), 'it'); }).forEach(function (p) {
      seen[p.m] = 1; var m = RB.mem(p.m);
      l.appendChild(RB.row({ lead: m ? RB.av(m, 'sm') : RB.icon('user'), title: nameOf(p), go: false, cls: p.to ? 'talk' : '',
        sub: p.b ? t('ic_blocked') : !p.to ? t('ic_listens') : hears(p) ? t('ic_talks') : t('ic_talks_to', toName(p.to)) }));
    });
    /* nel Run e tra i destinatari scelti si vede anche chi manca */
    due().map(RB.mem).filter(function (m) { return L.rideOrg(m) && !seen[m.id] && m.id !== RB.S.me.id; }).sort(RB.byName).forEach(function (m) { l.appendChild(RB.row({ lead: RB.av(m, 'sm'), title: RB.fullName(m), sub: t('ic_away') + (noPush(m.id) ? ' · ' + t('ic_noti_off') : ''), go: false, cls: 'away' })); });
    return l;
  }
  function draw() {
    if (!view || !C) return;
    var run = C.run && RB.run(C.run), ps = peers(), l = people(), frag = [
      h('header', { class: 'rd-h' }, h('div', null, h('b', null, t('ic')), h('span', null, C.grp ? grpName() : run ? run.title : RB.chapterName())),
        h('div', { class: 'rd-btns' }, h('button', { type: 'button', class: 'rd-exit', id: 'ic-min', onclick: function () { RB.feel('tap'); hide(); } }, RB.icon('down'), t('ic_min')),
          h('button', { type: 'button', class: 'rd-exit', id: 'ic-exit', onclick: function () { RB.feel('tap'); finish(); } }, RB.icon('x'), C.grp ? t('ic_end') : t('ic_exit')))),
      RB.deep(h('div', { class: 'ic-main' }, RB.deep(h('div', { class: 'rd-ic', role: 'group', 'aria-label': t('ic') }, RB.icPanel(run || null))))),
      RB.deep(h('div', { class: 'ic-side' }, C.grp ? null : h('div', { class: 'ic-favs' }, favs.map(favButton), h('button', { type: 'button', id: 'ic-pick', onclick: function () { RB.feel('tap'); pick(); } }, RB.icon('plus'), h('span', null, t('ic_pick')))),
        h('h2', { id: 'ic-n' }, t('ic_who', ps.length + (C.state === 'on' ? 1 : 0))), l.children.length ? l : null,
        pushSt === 'off' || pushSt === 'install' ? h('button', { type: 'button', class: 'btn sec', id: 'ic-push', onclick: pushOn }, t('ic_push')) : null,
        h('p', { class: 'sm', style: 'padding:0 6px' }, t('ic_tip'))))
    ];
    var a = document.activeElement, id = a && view.el.contains(a) ? a.id || a.getAttribute('data-ic') : '';
    RB.patch(view.el, frag);
    var f = id && !view.el.contains(document.activeElement) && (document.getElementById(id) || view.el.querySelector('[data-ic="' + id + '"]')); if (f) f.focus({ preventScroll: true });
  }
  function show() {
    if (view) return;
    view = { el: h('section', { class: 'rdm icm', id: 'ic', tabindex: '-1', 'aria-label': t('ic') }), lock: null };
    document.body.insertBefore(view.el, document.getElementById('sheets'));
    document.documentElement.classList.add('riding'); document.getElementById('app').inert = true;
    paint(); awake(); pushCheck(); loadNoti(); view.el.focus({ preventScroll: true });
  }
  function hide() {
    if (!view) return;
    var v = view; view = null; if (v.lock) v.lock.release();
    v.el.remove(); document.documentElement.classList.remove('riding'); document.getElementById('app').inert = false;
    paint();
  }
  function awake() {
    var v = view; if (!v || v.lock || !navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then(function (l) { if (view !== v) { l.release(); return; } v.lock = l; l.addEventListener('release', function () { v.lock = null; }); }, function () {});
  }
  /* fascia sempre visibile nell'app: chi sta parlando, e un tocco riapre l'Intercom */
  function paint() {
    var talk = C ? peers().filter(hears) : [];
    document.documentElement.classList.toggle('icing', !!C);
    if (!C || view) { if (band) { band.remove(); band = null; } } else {
      if (!band) { band = h('button', { type: 'button', id: 'ic-band', onclick: function () { RB.feel('tap'); RB.icOpen(); } }); document.body.insertBefore(band, document.getElementById('sheets')); }
      var txt = C.state !== 'on' ? (C.state === 'join' ? t('ic_joining') : t('ic_retry')) : talk.length ? talk.map(nameOf).join(', ') : C.mic ? t('ic_me', toName(C.to)) : C.blocked ? '🔇 ' + t('ic_paused_s') : t('ic_band', peers().length + 1);
      band.className = 'ic-band' + (talk.length ? ' on' : C.mic ? ' me' : '');
      if (band.textContent !== txt) { RB.clear(band); band.appendChild(RB.icon('mic')); band.appendChild(h('span', null, txt)); band.appendChild(RB.icon('up')); }
    }
    bell(); button(); draw(); if (RB.rideDraw) RB.rideDraw();
  }
  RB.on('data', function () { if (C && !L.rideOrg(RB.S.me)) { leave(); shutBell(); } if (C) paint(); else watch(); });
})();
