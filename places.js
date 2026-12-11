/* Roadbook · scelta dei luoghi (ritrovo, tappe, destinazione): predefiniti, ricerca per tipo e zona o per nome, mappa come ultima possibilità */
(function () {
  'use strict';
  var RB = window.RB = window.RB || {}, h = RB.h, t = RB.t, L = window.RBL;
  var NOMINATIM = 'https://nominatim.openstreetmap.org';
  var PHOTON = 'https://photon.komoot.io';
  /* casa del Chapter: i risultati vicini a Roma vengono prima */
  var HOME = { lat: 41.9, lng: 12.5 };
  var kmMemo = {}; /* km su strada già calcolati, per indirizzo OSRM */
  var LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/';

  /* ---------- rete ---------- */
  function getJson(url, ms) {
    return new Promise(function (resolve, reject) {
      var ctl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ctl) ctl.abort(); reject(new Error('timeout')); }, ms || 25000);
      fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      }).then(function (j) { clearTimeout(to); resolve(j); }, function (e) { clearTimeout(to); reject(e); });
    });
  }
  function lang() { return (RB.pref && RB.pref.lang) || 'it'; }
  function nominatimSearch(q) {
    return getJson(NOMINATIM + '/search?format=jsonv2&addressdetails=1&limit=8&accept-language=' + lang() + '&q=' + encodeURIComponent(q), 15000).then(L.parseNominatim);
  }
  RB.geo = {
    /* ricerca unica per nome o indirizzo: Photon (vicinanza a Roma), con Nominatim come riserva */
    search: function (q, bias) {
      var b = bias && L.hasCoords(bias) ? bias : HOME;
      var lg = lang(), lp = (lg === 'en' || lg === 'fr' || lg === 'de') ? '&lang=' + lg : '';
      var url = PHOTON + '/api/?limit=8&lat=' + b.lat + '&lon=' + b.lng + '&location_bias_scale=0.6' + lp + '&q=' + encodeURIComponent(q);
      return getJson(url, 12000).then(L.parsePhoton).then(function (r) {
        return r && r.length ? r : nominatimSearch(q);
      }, function () { return nominatimSearch(q); });
    },
    /* centro e confini di una città o zona («dove»): prima i luoghi abitati, poi qualsiasi risultato, infine Nominatim */
    area: function (where) {
      var base = PHOTON + '/api/?limit=1&lat=' + HOME.lat + '&lon=' + HOME.lng + '&q=' + encodeURIComponent(where);
      function first(r) { return r && r.length ? r[0] : null; }
      return getJson(base + '&layer=city&layer=district&layer=locality&layer=county', 12000).then(L.parsePhoton).then(first, function () { return null; })
        .then(function (a) { return a || getJson(base, 12000).then(L.parsePhoton).then(first); })
        .then(function (a) { return a || Promise.reject(new Error('none')); })
        .catch(function () {
          return getJson(NOMINATIM + '/search?format=jsonv2&limit=1&accept-language=' + lang() + '&q=' + encodeURIComponent(where), 15000).then(L.parseNominatim).then(first);
        });
    },
    /* posti di un tipo (ristorante, albergo…) in una zona: Photon (zona e parola tipica) + Nominatim, uniti e controllati */
    near: function (kind, where) {
      return RB.geo.area(where).then(function (a) {
        if (!a) return { area: null, list: [] };
        var box = L.searchBox(a, a.ext), w = L.KIND_WORDS[kind], tags = L.KIND_TAGS[kind].map(function (x) { return '&osm_tag=' + encodeURIComponent(x); }).join('');
        var ph = PHOTON + '/api/?limit=25&lat=' + a.lat + '&lon=' + a.lng + '&bbox=' + box.join(',') + tags + '&q=';
        var vb = [box[0], box[3], box[2], box[1]].join(',');
        var fails = 0;
        function safe(pr) { return pr.then(null, function () { fails++; return []; }); }
        return Promise.all([
          safe(getJson(ph + encodeURIComponent(where), 12000).then(L.parsePhoton)),
          safe(getJson(ph + encodeURIComponent(w[1]), 12000).then(L.parsePhoton)),
          safe(getJson(NOMINATIM + '/search?format=jsonv2&addressdetails=1&limit=30&accept-language=' + lang() + '&viewbox=' + vb + '&q=' + encodeURIComponent(w[0] + ' in ' + where), 15000).then(L.parseNominatim))
        ]).then(function (lists) {
          if (fails === 3) throw new Error('offline');
          return { area: a, list: L.nearRank(lists, kind, a, box) };
        });
      });
    },
    reverse: function (lat, lng) {
      return getJson(NOMINATIM + '/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=' + lang() + '&lat=' + lat + '&lon=' + lng, 15000)
        .then(function (j) { return L.parseReverse(j, lat, lng); }, function () { return L.parseReverse(null, lat, lng); });
    },
    /* previsioni di un luogo (Open-Meteo); ultimo risultato conservato per l'uso senza segnale */
    forecast: function (lat, lng) {
      var u = L.omUrl(lat, lng), key = 'rb.wxp.' + lat.toFixed(2) + ',' + lng.toFixed(2);
      if (!u) return Promise.reject(new Error('coords'));
      return getJson(u, 15000).then(function (j) {
        var d = L.parseOm(j); if (!d) throw new Error('data');
        d.at = new Date().toISOString();
        try { localStorage.setItem(key, JSON.stringify(d)); } catch (e) {}
        return { data: d, cached: false };
      }).catch(function (e) {
        var c = null; try { c = JSON.parse(localStorage.getItem(key) || 'null'); } catch (x) {}
        if (c && c.hourly) return { data: c, cached: true };
        throw e;
      });
    },
    /* km totali del Run: su strada (OSRM) giorno per giorno, stima in linea d'aria per i giorni senza risposta.
       Risponde { km, road, byDay } (road = tutti i giorni su strada, byDay = km su strada per giorno); km null se mancano coordinate. Risultati in memoria per tratto */
    runKm: function (p) {
      var days = L.runDays(p), road = {}, jobs = [], d;
      for (d = 1; d <= days; d++) (function (day) {
        var u = L.osrmUrl(L.dayPlaces(p, days > 1 ? day : undefined));
        if (!u) return;
        if (kmMemo[u] != null) { road[day] = kmMemo[u]; return; }
        jobs.push(getJson(u, 15000).then(L.parseOsrm, function () { return null; }).then(function (k) { if (k != null) { kmMemo[u] = k; road[day] = k; } }));
      })(d);
      return Promise.all(jobs).then(function () { return { km: L.runKm(p, road), road: Object.keys(road).length === days, byDay: road }; });
    },
    /* aggiunge a meeting/tappe/destinazione i minuti di percorso dal navigatore (tm) e i km totali calcolati (km);
       in caso di errore lascia invariato */
    withTimes: function (p) {
      var days = L.runDays(p), jobs = [], road = {}, d;
      function clear(x) { if (x) delete x.tm; }
      clear(p.meeting); clear(p.dest); (p.stops || []).forEach(clear);
      for (d = 1; d <= days; d++) (function (day) {
        var pl = L.dayPlaces(p, days > 1 ? day : undefined), u = L.osrmUrl(pl);
        if (u) jobs.push(getJson(u, 6000).then(function (j) { L.applyTimes(pl, L.parseOsrmLegs(j), day); var k = L.parseOsrm(j); if (k != null) { road[day] = k; kmMemo[u] = k; } }, function () { if (kmMemo[u] != null) road[day] = kmMemo[u]; }));
      })(d);
      return Promise.all(jobs).then(function () { var k = L.runKm(p, road); if (k != null) p.km = String(k); return p; });
    }
  };

  var leafletP = null;
  RB.loadLeaflet = function () {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (leafletP) return leafletP;
    leafletP = new Promise(function (res, rej) {
      var base = RB.LEAFLET_BASE || LEAFLET;
      var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = base + 'leaflet.css'; document.head.appendChild(css);
      var s = document.createElement('script'); s.src = base + 'leaflet.js';
      s.onload = function () { res(window.L); }; s.onerror = function () { leafletP = null; rej(new Error('leaflet')); };
      document.head.appendChild(s);
    });
    return leafletP;
  };

  /* ---------- etichette ---------- */
  var KIND_ICON = { area: 'route', hotel: 'pin', ristorante: 'pin', hd: 'moto', bar: 'pin', agri: 'pin', altro: 'pin' };
  RB.kindLabel = function (k) { return t('pk_' + (L.PLACE_KINDS.indexOf(k) >= 0 ? k : 'altro')); };
  RB.placeLabel = function (p) { return p ? (p.name || p.addr || '') : ''; };
  function clean(p) {
    return { name: (p.name || '').trim(), addr: (p.addr || '').trim(), kind: p.kind || 'altro', lat: L.hasCoords(p) ? +p.lat : undefined, lng: L.hasCoords(p) ? +p.lng : undefined };
  }

  /* ---------- selettore ---------- */
  /* ---------- import da Google Maps: link condiviso (Condividi → Copia link) → anteprima → ritrovo, tappe, arrivo ---------- */
  RB.gmapsRead = function (txt) {
    var link = L.gmapsFind(txt);
    if (!link) return Promise.resolve({ ok: false, error: 'gm_nolink' });
    var full = L.gmapsIsShort(link) ? RB.fn('maps-expand', { url: link }).then(function (x) { return x && x.ok ? x.url : null; }) : Promise.resolve(link);
    return full.then(function (u) {
      var g = u ? L.parseGmaps(u) : null;
      return g ? { ok: true, link: link, route: g } : { ok: false, error: u ? 'gm_noroute' : 'gm_nolink' };
    });
  };
  /* o: {text, onApply(route, link)} */
  RB.gmapsImport = function (o) {
    var ta = h('textarea', { id: 'gm-in', rows: 3, maxlength: 3000, placeholder: 'https://maps.app.goo.gl/…', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
    ta.value = (o && o.text) || '';
    var out = h('div', { id: 'gm-out' }), got = null;
    function draw(res) {
      RB.clear(out); got = null;
      if (!res) return;
      if (!res.ok) { out.appendChild(h('div', { class: 'banner wa' }, t(res.error))); return; }
      got = res; var pts = res.route.points, l = h('div', { class: 'list' });
      pts.forEach(function (p, i) {
        var role = i === 0 && !res.route.fromMyLocation ? t('meeting') : i === pts.length - 1 ? t('destination') : t('stop_n', i + (res.route.fromMyLocation ? 1 : 0));
        l.appendChild(RB.row({ lead: RB.icon(i === 0 || i === pts.length - 1 ? 'pin' : 'route'), title: role, sub: RB.placeLabel(p) || (+p.lat).toFixed(5) + ', ' + (+p.lng).toFixed(5), go: false }));
      });
      out.appendChild(RB.secT(t('gm_found', pts.length)));
      out.appendChild(l);
      if (res.route.fromMyLocation) out.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('gm_mine')));
      if (res.route.avoid.length) out.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('gm_avoid', res.route.avoid.map(function (a) { return t('gm_av_' + a); }).join(', '))));
    }
    function read() {
      var v = ta.value.trim(); if (!v) return;
      RB.clear(out); out.appendChild(h('div', { class: 'pp-st' }, t('gm_reading')));
      RB.gmapsRead(v).then(draw, function () { draw({ ok: false, error: 'gm_nolink' }); });
    }
    var bar = h('div', { class: 'pp-sf', style: 'display:flex;gap:8px;margin-top:8px' });
    if (navigator.clipboard && navigator.clipboard.readText) bar.appendChild(h('button', { type: 'button', class: 'btn sec', id: 'gm-paste', onclick: function () {
      navigator.clipboard.readText().then(function (x) { ta.value = x || ''; read(); }, function () { RB.toast(t('gm_paste_no'), 'err'); });
    } }, RB.icon('copy'), t('gm_paste')));
    bar.appendChild(h('button', { type: 'button', class: 'btn pri', id: 'gm-read', onclick: read }, RB.icon('route'), t('gm_read')));
    var ctl = RB.sheet({ title: t('gm_title'), leftLabel: t('cancel'), content: h('div', null,
      h('p', { class: 'sm', style: 'padding:0 6px' }, t('gm_help')), h('div', { class: 'list' }, RB.field(t('gm_link'), ta)), bar, out),
      right: { label: t('gm_apply'), fn: function (c) { if (!got) { read(); return; } RB.feel('ok'); c.close(true); o.onApply(got.route, got.link); } } });
    if (ta.value) read();
    return ctl;
  };

  /* o: {title, kinds, withFungo (pulsanti rapidi Fungo dell'EUR e H-D Store Roma), value, onpick}
     ricerca in due parti: COSA (tipo, facoltativo) + DOVE (città o zona). Senza tipo si cerca per nome o indirizzo. La mappa è l'ultima possibilità. */
  RB.placePicker = function (o) {
    var kinds = o.kinds || L.PLACE_KINDS, sel = o.value ? clean(o.value) : null;
    /* tipo già scelto solo se è una categoria cercabile; altrimenti nessun tipo (ricerca per nome) */
    var kind = sel && kinds.indexOf(sel.kind) >= 0 && L.isCategory(sel.kind) ? sel.kind : null;
    var mode = 'search', lastQ = '', map = null, ctl;
    var box = h('div', { class: 'pp' }), top = h('div'), pane = h('div', { class: 'pp-pane' }), sum = h('div', { class: 'pp-sum' });

    function curKind() { return kind || 'altro'; }
    function select(p) { sel = clean(p); sel.kind = p.kind || curKind(); drawSum(); scrollToConfirm(); }
    function scrollToConfirm() { setTimeout(function () { var v = document.getElementById('pp-vrf'); if (v && v.scrollIntoView) v.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 30); }
    function markOn(btn) { Array.prototype.forEach.call(pane.querySelectorAll('.pp-r'), function (e) { e.classList.remove('on'); }); if (btn) btn.classList.add('on'); }
    /* COSA: un tocco sceglie il tipo, un secondo tocco lo toglie */
    function kindBar() {
      var bar = h('div', { class: 'kbar' });
      kinds.filter(L.isCategory).forEach(function (k) {
        bar.appendChild(h('button', { type: 'button', class: 'kchip' + (k === kind ? ' on' : ''), 'aria-pressed': k === kind ? 'true' : 'false', 'data-kind': k, onclick: function () {
          RB.feel('tap'); kind = kind === k ? null : k;
          Array.prototype.forEach.call(bar.querySelectorAll('.kchip'), function (e) { var on = e.getAttribute('data-kind') === kind; e.classList.toggle('on', on); e.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          if (mode === 'search') drawPane();
        } }, RB.icon(KIND_ICON[k]), RB.kindLabel(k)));
      });
      return bar;
    }
    function drawTop() {
      RB.clear(top);
      if (o.withFungo) {
        top.appendChild(h('div', { class: 'pp-def' },
          h('button', { type: 'button', class: 'btn sec', onclick: function () { RB.feel('ok'); finish(Object.assign({}, L.FUNGO)); } }, RB.icon('pin'), L.FUNGO.name),
          h('button', { type: 'button', class: 'btn sec', onclick: function () { RB.feel('ok'); finish(Object.assign({}, L.HD_STORE)); } }, RB.icon('moto'), L.HD_STORE.name)));
      }
      if (kinds.some(L.isCategory)) {
        top.appendChild(h('div', { class: 'pp-lbl' }, t('pp_what'))); top.appendChild(kindBar());
      }
    }
    function status(txt, cls) { return h('div', { class: 'pp-st ' + (cls || '') }, txt); }
    function kmTxt(km) { return t('pp_km', lang() === 'en' ? String(km) : String(km).replace('.', ',')); }
    /* riga di un risultato: valid=true mostra il segno ✓ (ha posizione: meteo, km e mappa funzioneranno) */
    function placeRow(p, valid) {
      var on = sel && sel.lat === p.lat && sel.lng === p.lng && sel.name === (p.name || '');
      return h('button', { type: 'button', class: 'row pp-r' + (on ? ' on' : ''), onclick: function () { RB.feel('tap'); select(p); markOn(this); } },
        h('span', { class: 'rt' }, h('b', null, p.name || p.addr || t('pk_area')), (p.name && p.addr) || p.info ? h('span', null, [p.name ? p.addr : '', p.info].filter(Boolean).join(' · ')) : null),
        valid ? h('span', { class: 'pp-ok', 'aria-label': t('pp_valid'), title: t('pp_valid') }, RB.icon('check')) : null);
    }
    /* ultima possibilità: la mappa */
    function toMap() {
      return h('button', { type: 'button', class: 'btn sec pp-tomap', id: 'pp-to-map', onclick: function () { RB.feel('tap'); mode = 'map'; drawPane(); } }, RB.icon('pin'), t('pp_to_map'));
    }

    /* --- Ricerca: COSA (tipo) + DOVE, oppure per nome/indirizzo; il tasto Cerca convalida la richiesta --- */
    function paneSearch() {
      var cat = L.isCategory(kind);
      var d = h('div'), inp = h('input', { id: 'pp-q', type: 'search', placeholder: cat ? t('pp_where') : t('pp_search_all'), 'aria-label': cat ? t('pp_where') : t('pp_search_all'), autocomplete: 'off', maxlength: 120, enterkeyhint: 'search' });
      inp.value = lastQ;
      var res = h('div', { class: 'list', style: 'margin-top:10px' });
      function run() {
        var q = inp.value.trim(); lastQ = q;
        if (q.length < 3) { RB.toast(t('pp_min'), 'err'); inp.focus(); return; }
        if (inp.blur) inp.blur();
        RB.clear(res); res.appendChild(status(t('pp_loading')));
        if (cat) {
          var k = kind;
          RB.geo.near(k, q).then(function (x) {
            if (!res.parentNode || k !== kind) return;
            RB.clear(res);
            if (!x.area) { res.appendChild(status(t('pp_area_none', q), 'er')); res.appendChild(textRow(q)); return; }
            res.appendChild(status(x.list.length ? t('pp_near_found', RB.kindLabel(k), x.area.name || q) : t('pp_near_none')));
            x.list.forEach(function (p) { p.kind = k; if (!p.name) p.name = RB.kindLabel(k); p.info = kmTxt(p.km); res.appendChild(placeRow(p, true)); });
            res.appendChild(textRow(q));
          }, function () {
            if (!res.parentNode) return;
            RB.clear(res); res.appendChild(status(t('pp_offline'), 'er')); res.appendChild(textRow(q));
          });
          return;
        }
        var bias = sel && L.hasCoords(sel) ? sel : null;
        RB.geo.search(q, bias).then(function (r) {
          if (!res.parentNode) return;
          RB.clear(res);
          r.forEach(function (p) { p.kind = curKind(); res.appendChild(placeRow(p, true)); });
          res.appendChild(status(r.length ? t('pp_found') : t('pp_none')));
          res.appendChild(textRow(q));
        }, function () {
          if (!res.parentNode) return;
          RB.clear(res); res.appendChild(status(t('pp_offline'), 'er')); res.appendChild(textRow(q));
        });
      }
      d.appendChild(h('div', { class: 'pp-lbl' }, cat ? t('pp_where_t') : t('pp_name_t')));
      d.appendChild(h('form', { class: 'pp-sf', onsubmit: function (e) { e.preventDefault(); run(); } },
        inp, h('button', { type: 'submit', class: 'btn pri sm2' }, RB.icon('search'), t('pp_search'))));
      d.appendChild(h('p', { class: 'sm', style: 'padding:6px' }, cat ? t('pp_where_help') : t('pp_name_help')));
      d.appendChild(res);
      d.appendChild(toMap());
      if (lastQ) run();
      return d;
    }
    /* ripiego: usa il testo scritto, senza posizione (niente meteo né km) */
    function textRow(q) {
      return h('button', { type: 'button', class: 'row pp-r', onclick: function () { RB.feel('tap'); select({ name: '', addr: q, kind: curKind() }); markOn(this); } },
        h('span', { class: 'rt' }, h('b', null, t('pp_use_text')), h('span', null, q)),
        h('span', { class: 'pp-wa', 'aria-label': t('pp_novalid'), title: t('pp_novalid') }, '⚠'));
    }

    /* --- Mappa --- */
    function paneMap() {
      var d = h('div', null, h('button', { type: 'button', class: 'btn sec pp-tomap', id: 'pp-to-search', style: 'margin:0 0 10px', onclick: function () { RB.feel('tap'); mode = 'search'; drawPane(); } }, RB.icon('search'), t('pp_back_search'))), mapEl = h('div', { class: 'pp-map' }), cross = h('div', { class: 'pp-x', 'aria-hidden': 'true' }), wrap = h('div', { class: 'pp-mw' }, mapEl, cross), msg = status(t('pp_map_help'));
      d.appendChild(wrap); d.appendChild(msg);
      d.appendChild(h('div', { class: 'pp-def', style: 'margin-top:10px' },
        h('button', { type: 'button', class: 'btn pri', id: 'pp-here', onclick: function () {
          if (!map) return; var c = map.getCenter(); msg.textContent = t('pp_loading');
          RB.geo.reverse(c.lat, c.lng).then(function (p) { p.kind = curKind(); select(p); msg.textContent = t('pp_map_set'); });
        } }, RB.icon('pin'), t('pp_use_point')),
        h('button', { type: 'button', class: 'btn sec', onclick: function () {
          if (!navigator.geolocation || !map) { msg.textContent = t('pp_no_gps'); return; }
          navigator.geolocation.getCurrentPosition(function (g) { map.setView([g.coords.latitude, g.coords.longitude], 15); }, function () { msg.textContent = t('pp_no_gps'); }, { timeout: 10000 });
        } }, RB.icon('route'), t('pp_my_pos'))));
      RB.loadLeaflet().then(function (Lf) {
        if (!mapEl.parentNode) return;
        var c = sel && L.hasCoords(sel) ? [sel.lat, sel.lng] : (RB.lastMap || [L.FUNGO.lat, L.FUNGO.lng]);
        map = Lf.map(mapEl, { zoomControl: true, attributionControl: true }).setView(c, sel && L.hasCoords(sel) ? 15 : (RB.lastMap ? 11 : 13));
        Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
        map.on('moveend', function () { var m = map.getCenter(); RB.lastMap = [m.lat, m.lng]; });
        window.rbMap = map;
        setTimeout(function () { if (map) map.invalidateSize(); }, 400);
      }, function () { msg.textContent = t('pp_offline'); msg.className = 'pp-st er'; });
      return d;
    }

    function drawPane() {
      if (map) { try { map.remove(); } catch (e) {} map = null; }
      RB.clear(pane);
      pane.appendChild(mode === 'map' ? paneMap() : paneSearch());
    }
    function drawSum() {
      RB.clear(sum);
      if (!sel) { sum.appendChild(h('p', { class: 'sm' }, t('pp_nothing'))); return; }
      var coords = L.hasCoords(sel);
      /* convalida visibile: posizione trovata (meteo/km/mappa ok) oppure solo testo */
      sum.appendChild(h('div', { class: 'pp-vrf ' + (coords ? 'ok' : 'wa'), id: 'pp-vrf' },
        h('b', null, (coords ? '✓ ' : '⚠ ') + (coords ? t('pp_valid') : t('pp_novalid'))),
        h('span', { class: 'pp-vrf-s' }, RB.placeLabel(sel) + (sel.name && sel.addr ? ' · ' + sel.addr : ''))));
      sum.appendChild(h('button', { type: 'button', class: 'btn pri', id: 'pp-ok-btn', onclick: function () { finish(sel); } }, RB.icon('check'), t('pp_confirm_place')));
      /* dettagli modificabili a mano */
      sum.appendChild(h('div', { class: 'list', style: 'margin-top:12px' },
        RB.field(t('pp_name'), h('input', { id: 'pp-name', type: 'text', value: sel.name, maxlength: 80, oninput: function (e) { sel.name = e.target.value; } })),
        RB.field(t('stop_addr'), h('input', { id: 'pp-addr', type: 'text', value: sel.addr, maxlength: 200, oninput: function (e) {
          sel.addr = e.target.value; sel.lat = sel.lng = undefined;
          var v = document.getElementById('pp-vrf'); if (v) { v.className = 'pp-vrf wa'; if (v.firstChild) v.firstChild.textContent = '⚠ ' + t('pp_novalid'); }
          var c = document.getElementById('pp-co'); if (c) c.textContent = t('pp_no_coords');
        } }))));
      sum.appendChild(h('div', { class: 'sm', id: 'pp-co', style: 'padding:4px 8px' }, coords ? sel.lat.toFixed(5) + ', ' + sel.lng.toFixed(5) : t('pp_no_coords')));
    }
    function finish(p) {
      p = clean(p);
      if (!p.name && !p.addr) { RB.toast(t('pp_nothing'), 'err'); return; }
      o.onpick(p); ctl.close(true);
    }
    box.appendChild(top); box.appendChild(pane); box.appendChild(h('div', { class: 'sec-t' }, h('span', null, t('pp_selected')))); box.appendChild(sum);
    ctl = RB.sheet({ title: o.title, content: box, full: true, leftLabel: t('cancel'), onclose: function () { if (map) { try { map.remove(); } catch (e) {} map = null; } },
      right: { label: t('pp_confirm'), fn: function () { if (sel) finish(sel); else RB.toast(t('pp_nothing'), 'err'); } } });
    drawTop(); drawPane(); drawSum();
    return ctl;
  };

  /* riga con il luogo scelto: toccando si apre il selettore */
  RB.placeRow = function (o) {
    var holder = h('div', { class: 'list' });
    function draw() {
      RB.clear(holder);
      var p = o.get();
      holder.appendChild(RB.row({
        lead: RB.icon(p ? KIND_ICON[p.kind] || 'pin' : 'plus'), title: o.label, sub: p ? RB.placeLabel(p) + (p.name && p.addr ? ' · ' + p.addr : '') : t('pp_choose'),
        value: p && !L.hasCoords(p) ? '⚠︎' : '',
        onclick: function () { RB.placePicker({ title: o.label, kinds: o.kinds, withFungo: o.withFungo, value: p, onpick: function (np) { o.set(np); draw(); if (o.changed) o.changed(); } }); }
      }));
    }
    draw();
    holder.redraw = draw;
    return holder;
  };
})();
