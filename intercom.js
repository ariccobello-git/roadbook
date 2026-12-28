/* Roadbook · Intercom (8.1.0): si entra ascoltando; un tocco sul destinatario apre il microfono, un altro lo chiude.
   La voce passa da Cloudflare Realtime tramite la funzione «intercom» sul server, che controlla chi entra e chi può sentire cosa.
   Chi è in linea e chi parla arriva dal canale in tempo reale di Supabase (presenze). Niente viene registrato. */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t, L = window.RBL;
  var TO = Object.keys(L.IC_TO), PLAYERS = 24, STALE_MS = 25000, TICK_MS = 5000;
  var C = null;      /* collegamento in corso */
  var view = null;   /* schermata aperta: { el, sig, lock } */
  var band = null, players = [], ctx = null, hush = null;

  function toName(k) { return k === 'all' ? t('ic_to_all') : k === 'pres' ? t('ic_to_pres') : k === 'safety' ? t('ic_to_safety') : t('ic_to_hrc'); }
  function supported() { return !!(window.RTCPeerConnection && window.WebSocket && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext)); }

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

  function channel(c) {
    var topic = 'realtime:rb-ic-' + c.room, n = 1, ws, beat, again;
    function raw(ev, payload, tp) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic: tp || topic, event: ev, payload: payload, ref: String(++n), join_ref: '1' })); }
    function open() {
      var joined = false; ws = new WebSocket(RB.wsUrl);
      ws.onopen = function () {
        raw('phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: c.key, enabled: true }, private: false } });
        beat = setInterval(function () { raw('heartbeat', {}, 'phoenix'); }, 20000);
      };
      ws.onmessage = function (e) {
        var m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.topic !== topic || C !== c) return;
        if (m.event === 'phx_reply' && !joined) { if (m.payload && m.payload.status === 'ok') { joined = c.ws.ok = true; } else ws.close(); }
        else if (m.event === 'presence_state') {
          c.on = {}; Object.keys(m.payload || {}).forEach(function (k) { c.on[k] = m.payload[k].metas || []; });
          c.known = true; changed(c); tell(c);
        } else if (m.event === 'presence_diff') {
          var out = m.payload.leaves || {}, inn = m.payload.joins || {};
          Object.keys(out).forEach(function (k) {
            var gone = (out[k].metas || []).map(function (x) { return x.phx_ref; });
            c.on[k] = (c.on[k] || []).filter(function (x) { return gone.indexOf(x.phx_ref) < 0; });
            if (!c.on[k].length) delete c.on[k];
          });
          Object.keys(inn).forEach(function (k) { c.on[k] = (c.on[k] || []).concat(inn[k].metas || []); });
          changed(c);
        }
      };
      ws.onclose = function () { clearInterval(beat); c.ws.ok = false; if (C === c) again = setTimeout(open, 2000); };
    }
    c.ws = { ok: false, send: function (x) { raw('presence', { type: 'presence', event: 'track', payload: x }); }, close: function () { clearTimeout(again); clearInterval(beat); if (ws) { ws.onclose = null; ws.close(); } } };
    open();
  }
  /* agli altri: chi sono, dove si prende la mia voce, a chi parlo, se il microfono è bloccato */
  function tell(c) {
    if (!c.ws || !c.ws.ok || !c.known || c.state !== 'on') return;
    var me = RB.S.me;
    if (!c.on[c.key] && Object.keys(c.on).length >= L.IC_MAX) { leave(); RB.toast(t('ic_full', L.IC_MAX), 'err'); return; }
    var x = { m: me.id, n: RB.fullName(me), t: me.title, s: c.sid, to: c.mic ? c.to : '', b: c.blocked }, sig = JSON.stringify(x);
    if (c.on[c.key] && c.told === sig) return;
    c.told = sig; c.ws.send(x);
  }
  function changed(c) {
    var ps = peers();
    Object.keys(c.got).forEach(function (k) { var g = c.got[k]; if (!ps.some(function (p) { return p.s === g.sid; })) { mute(g.el); delete c.got[k]; } else if (talking(g)) speaker(g); });
    pull(c); paint();
  }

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

  function connect(c) {
    var pc, gen = ++c.gen;
    function live() { if (C !== c || c.gen !== gen) { if (pc) pc.close(); throw new Error('superato'); } }
    clearTimeout(c.again); drop(c);
    c.state = c.sid ? 'retry' : 'join'; paint();
    return RB.fn('intercom', { a: 'join', code: RB.S.code, run: c.run }).then(function (r) {
      live();
      if (!r.ok) { var e = new Error(r.error); e.code = r.error; throw e; }
      c.pass = r.pass; c.sid = r.sid;
      if (!c.ws) { c.room = r.room; channel(c); }
      pc = c.pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' });
      pc.ontrack = function (ev) { var g = c.byMid[ev.transceiver.mid]; if (g) { g.track = ev.track; speaker(g); } };
      pc.onconnectionstatechange = function () {
        if (c.pc !== pc) return;
        clearTimeout(c.lost);
        if (pc.connectionState === 'failed') retry(c); else if (pc.connectionState === 'disconnected') c.lost = setTimeout(function () { if (c.pc === pc) retry(c); }, 6000);
      };
      var quiet = hush.getAudioTracks()[0];
      TO.forEach(function (k) { c.out[k] = pc.addTransceiver(quiet.clone(), { direction: 'sendonly' }); });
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
    unlock(); c.err = '';
    if (c.mic) {
      var same = c.to === k, tr = c.mic, old = c.to;
      if (same) { RB.feel('tap'); shutMic(c); return; }
      c.to = k; if (c.out[old]) { c.out[old].sender.replaceTrack(hush.getAudioTracks()[0].clone()).catch(function () {}); c.out[k].sender.replaceTrack(tr).catch(function () {}); }
      RB.feel('ok'); tell(c); paint(); return;
    }
    if (c.state !== 'on') return;
    c.opening = k; paint();
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (s) {
      var tr = s.getAudioTracks()[0]; c.opening = '';
      if (C !== c) { tr.stop(); return null; }
      c.mic = tr; c.to = k; c.blocked = false;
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
  function join(run) {
    if (!supported()) { RB.toast(t('ic_unsupported'), 'err'); return false; }
    unlock();
    if (C && C.run === (run || null)) return true;
    if (C) leave(true);
    var c = C = { run: run || null, key: Math.random().toString(36).slice(2) + Date.now().toString(36), on: {}, got: {}, byMid: {}, bad: {}, out: {}, gen: 0, tries: 0, state: 'join', to: '', mic: null, blocked: false, opening: '', err: '' };
    c.timer = setInterval(function () { tick(c); }, TICK_MS);
    connect(c); return true;
  }
  function leave(keep) {
    var c = C; if (!c) return;
    C = null; clearInterval(c.timer); clearTimeout(c.again); c.gen++;
    if (c.mic) { c.mic.onmute = c.mic.onended = null; c.mic.stop(); }
    if (c.ws) c.ws.close();
    drop(c); if (!keep) { hide(); if (ctx) ctx.suspend().catch(function () {}); }
    paint();
  }
  function current() { var r = L.icRun(RB.S.me, RB.runs(), RB.signupsOf); return r ? r.id : null; }
  RB.icOpen = function () { if (join(C ? C.run : current())) show(); };
  RB.icHide = hide;
  RB.on('logout', function () { leave(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden || !C) return; if (ctx.state !== 'running') ctx.resume().catch(function () {}); playAll(); awake(); tick(C); });
  window.addEventListener('pagehide', function (e) { if (!e.persisted) leave(); });

  /* ---------- comandi: gli stessi nella schermata Intercom e nella Modalità Giro ---------- */
  function status() {
    var ps = peers(), talk = ps.filter(hears);
    if (C.state !== 'on') return h('div', { class: 'ic-who wa', role: 'status' }, h('span', null, C.state === 'join' ? t('ic_joining') : t('ic_retry')));
    if (talk.length) return h('div', { class: 'ic-who on', role: 'status' }, RB.icon('mic'), h('span', null, talk.map(nameOf).join(', ')));
    if (C.blocked) return h('div', { class: 'ic-who wa', role: 'status' }, h('span', null, '🔇 ' + t('ic_paused_s')));
    return h('div', { class: 'ic-who', role: 'status' }, h('span', null, ps.length ? t('ic_quiet') : t('ic_alone')));
  }
  function note() { return C.err || (C.blocked ? t('ic_paused') : ''); }
  RB.icPanel = function (run) {
    if (!C || (run && C.run !== run.id)) return [h('button', { type: 'button', class: 'join', id: 'ic-join', onclick: function () { RB.feel('tap'); join(run ? run.id : null); } }, RB.icon('mic'), t('ic_join'))];
    var out = [status()], n = note();
    if (players.some(function (x) { return x.ko; })) out.push(h('button', { type: 'button', class: 'join', id: 'ic-hear', onclick: unlock }, RB.icon('mic'), t('ic_hear')));
    [['all', 'soci'], ['pres', 'dir'], ['safety', 'shield'], ['hrc', 'moto']].forEach(function (x) {
      var k = x[0], on = !!C.mic && C.to === k, ok = reach(k), sub = on ? t('ic_stop') : C.opening === k ? t('ic_opening') : ok ? '' : t('ic_away');
      out.push(h('button', { type: 'button', class: on ? 'on' : '', 'data-ic': k, 'aria-pressed': on ? 'true' : 'false', disabled: on || (ok && C.state === 'on' && !C.opening) ? null : true, onclick: function () { speak(k); } },
        RB.icon(x[1]), h('span', null, toName(k), sub ? h('small', null, sub) : null)));
    });
    if (n) out.push(h('p', { role: 'alert' }, n));
    return out;
  };

  /* ---------- schermata ---------- */
  function people() {
    var ps = peers(), l = h('div', { class: 'list', id: 'ic-list' }), seen = {}, run = C.run && RB.run(C.run);
    ps.sort(function (a, b) { return !!b.to - !!a.to || nameOf(a).localeCompare(nameOf(b), 'it'); }).forEach(function (p) {
      seen[p.m] = 1; var m = RB.mem(p.m);
      l.appendChild(RB.row({ lead: m ? RB.av(m, 'sm') : RB.icon('user'), title: nameOf(p), go: false, cls: p.to ? 'talk' : '',
        sub: p.b ? t('ic_blocked') : !p.to ? t('ic_listens') : hears(p) ? t('ic_talks') : t('ic_talks_to', toName(p.to)) }));
    });
    /* nel Run si vede anche chi manca */
    if (run) L.icMembers(run, RB.signupsOf(run.id)).map(RB.mem).filter(function (m) { return m && !seen[m.id] && m.id !== RB.S.me.id; }).sort(RB.byName).forEach(function (m) { l.appendChild(RB.row({ lead: RB.av(m, 'sm'), title: RB.fullName(m), sub: t('ic_away'), go: false, cls: 'away' })); });
    return l;
  }
  function draw() {
    if (!view || !C) return;
    var run = C.run && RB.run(C.run), ps = peers(), l = people(), frag = [
      h('header', { class: 'rd-h' }, h('div', null, h('b', null, t('ic')), h('span', null, run ? run.title : RB.chapterName())),
        h('div', { class: 'rd-btns' }, h('button', { type: 'button', class: 'rd-exit', id: 'ic-min', onclick: function () { RB.feel('tap'); hide(); } }, RB.icon('down'), t('ic_min')),
          h('button', { type: 'button', class: 'rd-exit', id: 'ic-exit', onclick: function () { RB.feel('tap'); leave(); } }, RB.icon('x'), t('ic_exit')))),
      h('div', { class: 'ic-main' }, h('div', { class: 'rd-ic', role: 'group', 'aria-label': t('ic') }, RB.icPanel(run || null))),
      h('div', { class: 'ic-side' }, h('h2', { id: 'ic-n' }, t('ic_who', ps.length + (C.state === 'on' ? 1 : 0))), l.children.length ? l : null, h('p', { class: 'sm', style: 'padding:0 6px' }, t('ic_tip')))
    ], sig = frag.map(function (x) { return x.outerHTML; }).join('');
    if (sig === view.sig) return;
    view.sig = sig;
    var side = view.el.querySelector('.ic-side'), y = side ? side.scrollTop : 0, a = document.activeElement, id = a && view.el.contains(a) ? a.id || a.getAttribute('data-ic') : '';
    RB.clear(view.el); frag.forEach(function (x) { view.el.appendChild(x); });
    view.el.querySelector('.ic-side').scrollTop = y;
    var f = id && (document.getElementById(id) || view.el.querySelector('[data-ic="' + id + '"]')); if (f) f.focus({ preventScroll: true });
  }
  function show() {
    if (view) return;
    view = { el: h('section', { class: 'rdm icm', id: 'ic', tabindex: '-1', 'aria-label': t('ic') }), sig: '', lock: null };
    document.body.insertBefore(view.el, document.getElementById('sheets'));
    document.documentElement.classList.add('riding'); document.getElementById('app').inert = true;
    paint(); awake(); view.el.focus({ preventScroll: true });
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
    draw(); if (RB.rideDraw) RB.rideDraw();
  }
  RB.on('data', function () { if (C) paint(); });
})();
