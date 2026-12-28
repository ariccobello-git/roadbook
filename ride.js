/* Roadbook · Modalità Giro (8.0.0): durante il Run una sola schermata, senza menu e senza scorrimento.
   Solo per l'Organizzazione. Si apre da sola alla partenza a chi partecipa; chi guida e l'Head Road Captain la possono aprire anche prima.
   La posizione serve solo a calcolare i km su questo telefono: da qui non viene inviata. */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t, L = window.RBL;
  var OFF = 'rb.rideoff', PROG = 'rb.ride', TICK_MS = 5000, POS_OLD_MS = 180000;
  var cur = null; /* schermata aperta: { id, day, el, sig, timer, lock } */
  var G = { watch: null, pos: null, at: 0 };

  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function offList() { var a = read(OFF); return Array.isArray(a) ? a : []; }

  /* giorno del giro: quello partito, oppure quello che si può far partire adesso; null se non è il momento */
  function dayOf(r) { return !r ? null : L.rideOn(r) ? r.started_day || 1 : L.nextStartDay(r); }
  function canOpen(r) {
    if (!dayOf(r)) return false;
    return L.rideGuide(RB.S.me, r) || (L.rideOn(r) && L.rideMember(RB.S.me, r, RB.signupsOf(r.id)));
  }
  function places(r, day) {
    /* percorso non condiviso: restano ritrovo e destinazione, che tutti vedono già */
    var x = RB.seeRoute(r) ? r : Object.assign({}, r, { stops: [], days: 1 });
    return L.dayPlaces(x, L.runDays(x) > 1 ? day : null);
  }
  function placeName(p) { return p.name || p.addr || ''; }
  function kmTxt(v) { return v == null ? '' : v < 10 ? (Math.round(v * 10) / 10).toLocaleString(RB.loc()) : String(Math.round(v)); }

  /* ---------- a che punto siamo ---------- */
  function progress(r, day, pl) {
    var key = r.id + ':' + day, p = read(PROG);
    if (!p || p.k !== key) p = { k: key, done: 0, since: 0 };
    var pos = G.pos && Date.now() - G.at < POS_OLD_MS ? G.pos : null;
    var done = L.rideOn(r) ? L.rideDone(pl, p.done, { halts: RB.halts(r.id).filter(function (x) { return (x.day || 1) === day; }), pos: pos, since: p.since }) : 0;
    if (done !== p.done) { p.done = done; save(PROG, p); }
    return { done: done, pos: pos };
  }

  /* ---------- posizione ---------- */
  function gpsStart() {
    if (G.watch !== null || !navigator.geolocation) return;
    G.watch = navigator.geolocation.watchPosition(function (p) { G.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; G.at = Date.now(); draw(); },
      function (e) { if (e && e.code === 1) { gpsStop(); RB.toast(t('live_denied'), 'err'); draw(); } }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  }
  function gpsStop() { if (G.watch !== null) navigator.geolocation.clearWatch(G.watch); G.watch = null; G.pos = null; }
  /* parte da sola solo se il permesso c'è già: la richiesta del telefono compare solo dopo un tocco */
  function gpsAuto() {
    if (!navigator.permissions || !navigator.permissions.query) return;
    navigator.permissions.query({ name: 'geolocation' }).then(function (s) { if (cur && s.state === 'granted') { gpsStart(); draw(); } }, function () {});
  }

  function awake() {
    if (!cur || cur.lock || !navigator.wakeLock) return;
    var c = cur;
    navigator.wakeLock.request('screen').then(function (l) {
      if (cur !== c) { l.release(); return; }
      c.lock = l; l.addEventListener('release', function () { c.lock = null; });
    }, function () {});
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && cur) { awake(); draw(); } });

  /* ---------- apertura e chiusura ---------- */
  function shut() {
    if (!cur) return;
    var c = cur; cur = null;
    clearInterval(c.timer); gpsStop();
    if (c.lock) c.lock.release();
    c.el.remove(); document.documentElement.classList.remove('riding');
    document.getElementById('app').inert = false;
  }
  RB.rideOpen = function (id) {
    var r = RB.run(id), day = dayOf(r);
    if (!day || !canOpen(r)) return false;
    if (cur && cur.id === id && cur.day === day) return true;
    shut();
    save(OFF, offList().filter(function (k) { return k !== id + ':' + day; }));
    var el = h('section', { class: 'rdm', id: 'ride', tabindex: '-1', 'aria-label': t('rd_title') });
    cur = { id: id, day: day, el: el, sig: '', timer: setInterval(draw, TICK_MS), lock: null };
    /* sotto ai fogli: SOS e avvisi si aprono sopra, e chi sta compilando un modulo non viene interrotto */
    document.body.insertBefore(el, document.getElementById('sheets'));
    document.documentElement.classList.add('riding');
    document.getElementById('app').inert = true;
    draw(); awake(); gpsAuto();
    if (!RB.sheets.length) el.focus({ preventScroll: true });
    return true;
  };
  RB.rideExit = function () {
    if (!cur) return;
    /* chi esce non se la ritrova davanti: per quel giorno la riapre solo dal pulsante */
    if (L.rideOn(RB.run(cur.id))) save(OFF, offList().concat(cur.id + ':' + cur.day).slice(-10));
    shut(); RB.render();
  };
  function check() {
    if (!RB.S.code || !RB.S.d) return;
    if (cur) {
      var r = RB.run(cur.id);
      if (dayOf(r) !== cur.day || !canOpen(r)) { shut(); RB.render(); } else { draw(); return; }
    }
    var off = offList(), go = RB.runs().filter(function (x) { return L.rideOn(x) && L.rideMember(RB.S.me, x, RB.signupsOf(x.id)) && off.indexOf(x.id + ':' + dayOf(x)) < 0; })
      .sort(function (a, b) { return new Date(b.started_at) - new Date(a.started_at); })[0];
    if (go) RB.rideOpen(go.id);
  }
  RB.on('data', check);
  RB.on('online', check); /* app riaperta senza rete: valgono i dati salvati */
  RB.on('logout', function () { shut(); try { localStorage.removeItem(OFF); localStorage.removeItem(PROG); } catch (e) {} });

  /* pulsante per aprirla o tornarci: in cima alle schede e nella scheda del Run */
  RB.rideBtn = function (r) {
    if (!canOpen(r)) return null;
    return h('button', { type: 'button', class: 'ride-open', 'data-run': r.id, onclick: function () {
      RB.feel('tap'); RB.sheets.slice().forEach(function (s) { s.close(true); }); RB.rideOpen(r.id);
    } }, RB.icon('route'), h('span', null, h('b', null, t('rd_open')), h('span', null, t('rd_open_d'))), RB.icon('chev'));
  };
  RB.rideBlock = function () {
    if (cur) return null;
    var a = RB.runs().filter(function (r) { return canOpen(r) && (L.rideOn(r) || L.startPhase(r) === 'banner'); }).map(RB.rideBtn);
    return a.length ? h('div', { id: 'ride-block' }, a) : null;
  };

  /* ---------- elenco completo: si apre toccando il cartello e serve anche a correggere la prossima tappa ---------- */
  function stopsSheet() {
    var r = RB.run(cur.id), day = cur.day, pl = places(r, day), done = progress(r, day, pl).done, l = h('div', { class: 'list', id: 'ride-all' }), ctl;
    pl.forEach(function (p, i) {
      l.appendChild(RB.row({ lead: RB.icon(i <= done ? 'check' : 'pin'), title: placeName(p), sub: [p.time, p.name && p.addr ? p.addr : ''].filter(Boolean).join(' · '), go: false,
        cls: i === done + 1 ? 'sel' : '', right: i === done + 1 ? RB.chip(t('rd_next'), 'acc') : i && i <= done ? RB.chip(t('rd_done')) : null,
        onclick: i ? function () { save(PROG, { k: r.id + ':' + day, done: i - 1, since: Date.now() }); RB.feel('ok'); ctl.close(true); draw(); } : null }));
    });
    ctl = RB.sheet({ title: t('rd_stops'), content: h('div', null, h('p', { class: 'sm' }, t('rd_stops_help')), l), full: true, leftLabel: t('close') });
  }
  function haltSheet(r) {
    var box = h('div'), ctl;
    function fill() { var hl = RB.openHalt(r.id); if (!hl) { ctl.close(true); return; } RB.clear(box); box.appendChild(RB.haltCard(RB.run(r.id), hl)); }
    ctl = RB.sheet({ title: t('halt_now'), content: box, leftLabel: t('close') });
    ctl.refresh = fill; fill();
  }

  /* ---------- schermata ---------- */
  /* avvisi che in questa schermata non devono sfuggire: emergenze, chi si è perso, sosta del gruppo */
  function alerts(r) {
    var out = [], mine = RB.lostMine(), g = RB.lostToGuide(r.id).filter(L.lostActive)[0], hl = RB.openHalt(r.id);
    function bar(cls, icon, body, fn) { out.push(h(fn ? 'button' : 'div', { type: fn ? 'button' : null, class: 'rd-al ' + cls, onclick: fn ? function () { RB.feel('tap'); fn(); } : null }, RB.icon(icon), body, fn ? RB.icon('chev') : null)); }
    if (RB.can('emergency_manage') && RB.sosCount) bar('er', 'alert', h('b', null, t('sos_open_n', RB.sosCount)), function () { try { localStorage.setItem('rb.sosseen', String(Date.now())); } catch (e) {} RB.sosList(); });
    if (mine) bar('lost', 'pin', h('b', null, t('lost_btn')), function () { RB.lostSheet(mine.id); });
    else if (g) bar('lost', 'pin', h('b', null, t('lost_card_g', RB.fullName(RB.mem(g.member_id)))), function () { RB.lostSheet(g.id); });
    if (hl) bar('halt', 'clock', hl.restart_at ? h('b', null, t('halt_cd') + ' ', h('span', { 'data-cd': hl.restart_at }, L.countdown(hl.restart_at) || t('halt_cd_go'))) : h('b', null, t('halt_now')),
      L.canStart(RB.S.me, r) ? function () { haltSheet(r); } : null);
    return out.slice(0, 2);
  }
  function sign(r, pl, pg) {
    var next = pg.done + 1, km = L.rideKm(pl, next, pg.pos), left = pl.slice(next), nav = L.navTool(r.nav_tool) === 'none' && !RB.can('runs_edit') ? null : L.rideNav(pl, next);
    var box = h('div', { class: 'rd-sign' });
    if (!left.length) {
      box.appendChild(h('div', { class: 'rd-stops' }, h('span', { class: 'rd-next' }, h('span', { class: 'rd-k' }, pl.length > 1 ? t('rd_arrived') : t('rd_no_route')), pl.length ? h('b', null, placeName(pl[pl.length - 1])) : null)));
      return box;
    }
    box.appendChild(h('button', { type: 'button', class: 'rd-stops', id: 'ride-stops', onclick: function () { RB.feel('tap'); stopsSheet(); } },
      h('span', { class: 'rd-next' }, h('span', { class: 'rd-k' }, (left.length > 1 ? t('rd_next') : t('rd_last')) + (left[0].time ? ', ' + left[0].time : '')),
        h('span', { class: 'rd-l' }, h('b', null, placeName(left[0])), km[0] == null ? null : h('span', { class: 'rd-km' }, kmTxt(km[0]), h('small', null, 'km')))),
      h('span', { class: 'rd-list' }, left.slice(1).map(function (p, i) { return h('span', { class: 'rd-l' }, h('span', null, placeName(p)), h('span', { class: 'rd-km' }, kmTxt(km[i + 1]))); })),
      h('span', { class: 'rd-more' }),
      km[0] == null ? null : h('span', { class: 'rd-note' }, pg.pos ? t('rd_km_here') : t('rd_km_prev'))));
    if (G.watch === null && navigator.geolocation && L.hasCoords(left[0])) box.appendChild(h('button', { type: 'button', class: 'rd-gps', id: 'ride-gps', onclick: function () { RB.feel('tap'); gpsStart(); draw(); } }, RB.icon('pin'), t('rd_gps')));
    if (nav) box.appendChild(h('a', { class: 'rd-nav', id: 'ride-nav', href: nav, target: '_blank', rel: 'noopener', onclick: function () { RB.feel('tap'); } }, RB.icon('route'), t('nav_open_google')));
    return box;
  }
  /* niente scorrimento: si mostrano le tappe che ci stanno, le altre diventano «e altre N tappe» */
  function fit() {
    var st = cur.el.querySelector('#ride-stops'), list = st && st.querySelector('.rd-list'), more = st && st.querySelector('.rd-more'), n = 0;
    if (!st) return;
    var full = function () { return st.scrollHeight > st.clientHeight + 1; }, note = st.querySelector('.rd-note');
    if (note && full()) note.remove();
    while (full() && list.lastChild) {
      list.removeChild(list.lastChild); n++;
      more.textContent = n === 1 ? t('rd_more_1') : t('rd_more', n);
    }
    /* schermi bassi con due avvisi aperti: nome e km della prossima tappa vengono prima del resto */
    [document.getElementById('ride-gps'), more].forEach(function (x) { if (x && full()) x.remove(); });
  }
  function draw(force) {
    if (!cur) return;
    var r = RB.run(cur.id);
    if (dayOf(r) !== cur.day) { check(); return; }
    var live = L.rideOn(r), pl = places(r, cur.day), pg = progress(r, cur.day, pl), multi = L.runDays(r) > 1;
    var frag = [
      h('header', { class: 'rd-h' }, h('div', null, h('b', null, r.title), h('span', null, (multi ? t('day_n', cur.day) + ', ' : '') + (live ? t('rd_left', RB.fmt.time(r.started_at)) : t('rd_leaves', RB.fmt.time(L.dayStart(r, cur.day)))))),
        h('button', { type: 'button', class: 'rd-exit', id: 'ride-exit', onclick: function () { RB.feel('tap'); RB.rideExit(); } }, RB.icon('x'), t('rd_exit'))),
      h('div', { class: 'rd-main' }, alerts(r), sign(r, pl, pg)),
      h('div', { class: 'rd-ctl' },
        /* l'intercom arriva con lo Sprint B: i pulsanti hanno già il loro posto ma restano spenti */
        h('div', { class: 'rd-ic', id: 'ride-ic', role: 'group', 'aria-label': t('rd_ic') }, h('p', null, t('rd_ic_soon')),
          [['all', 'soci', t('rd_ic_all')], ['pres', 'dir', t('rd_ic_pres')], ['safety', 'shield', t('rd_ic_safety')], ['hrc', 'moto', t('rd_ic_hrc')]].map(function (x) { return h('button', { type: 'button', disabled: true, 'data-ic': x[0] }, RB.icon(x[1]), x[2]); })),
        h('button', { type: 'button', class: 'rd-sos', id: 'ride-sos', 'aria-label': t('sos_btn'), onclick: function () { RB.feel('tap'); RB.sosOpen('in'); } }, RB.icon('alert'), 'SOS'))
    ];
    /* si ridisegna solo se cambia qualcosa: un tocco a metà non deve andare perso (il conto alla rovescia scorre da solo) */
    var sig = frag.map(function (x) { return x.outerHTML.replace(/(data-cd="[^"]*">)[^<]*/g, '$1'); }).join('');
    if (force !== true && sig === cur.sig) return;
    cur.sig = sig;
    var a = document.activeElement, fid = a && cur.el.contains(a) ? a.id : '';
    RB.clear(cur.el); frag.forEach(function (x) { cur.el.appendChild(x); });
    fit();
    if (fid && fid !== 'ride') { var f = document.getElementById(fid); if (f) f.focus({ preventScroll: true }); }
  }
  window.addEventListener('resize', function () { draw(true); });
})();
