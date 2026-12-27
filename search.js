/* Ricerca globale: lente fissa nella barra in alto, cerca sezioni, Run, soci e domande frequenti nei dati già sul telefono */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t;
  var MAX = 5, providers = [];

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
  /* ogni parola cercata deve comparire nel testo (in qualunque ordine) */
  function hit(words, hay) { hay = norm(hay); for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) < 0) return false; return true; }
  RB.searchNorm = norm;
  RB.searchHit = hit;

  /* altre sezioni (es. Shopping) aggiungono i loro risultati: fn(words) → { title, items: [{ title, sub, icon, go }] } */
  RB.searchAdd = function (fn) { if (typeof fn === 'function' && providers.indexOf(fn) < 0) providers.push(fn); };

  function tab(k) { return function () { if (RB.ui.tab !== k) { RB.ui.tab = k; RB.feel('tap'); } window.scrollTo(0, 0); RB.render(); }; }

  function sections() {
    var out = (RB.visibleTabs ? RB.visibleTabs() : []).map(function (x) { return { title: t(x[2]), icon: x[1], go: tab(x[0]) }; });
    function add(ok, title, icon, go, sub) { if (ok) out.push({ title: title, sub: sub, icon: icon, go: go }); }
    var simple = RB.simpleView && RB.simpleView();
    add(true, t('x2_card'), 'qr', function () { RB.cardSheet(); }, t('x2_card_d'));
    add(true, t('rp_my'), 'chart', function () { RB.myReport(); }, t('rp_my_d'));
    add(!simple && RB.can('members_view'), t('rp_ch'), 'chart', function () { RB.chapterReport(); }, t('rp_ch_d'));
    add(RB.duesCanSee(), t('du_manage'), 'quote', function () { RB.duesSheet(); }, t('du_manage_d'));
    add(true, t('h_my_qr'), 'qr', function () { RB.cardSheet(); }, t('x2_card_d'));
    add(simple && RB.can('members_view'), t('sa_chapter'), 'soci', function () { RB.chapterSheet(); }, t('sa_chapter_d'));
    add(true, t('help_title'), 'help', function () { RB.helpSheet(); }, t('help_sub'));
    add(true, RB.dealerName(), 'store', function () { RB.dealerSheet(); }, t('dealer_sub'));
    add(true, t('push_sec'), 'chat', tab('altro'));
    add(true, t('sos_title'), 'alert', function () { RB.emergencyForm(); });
    add(true, t('sa_prefs'), 'edit', function () { RB.prefSheet(); });
    add(RB.can('runs_edit'), t('new_run'), 'plus', function () { RB.newRun(); });
    add(RB.can('notices_manage'), t('x2_notices'), 'quote', function () { RB.noticesManage(); }, t('x2_notices_d'));
    add(RB.can('signups_manage'), t('req_title'), 'soci', function () { RB.reqSheet(); });
    add(RB.can('members_edit'), t('add_member'), 'soci', function () { RB.memberForm(null); });
    add(RB.can('profiles_manage'), t('profiles'), 'dir', function () { RB.profilesSheet(); }, t('profiles_sub'));
    return out;
  }

  function runText(r) {
    var p = [r.title, r.meeting_point, r.description], d = new Date(r.run_date);
    [r.meeting, r.dest].concat(r.stops || []).forEach(function (s) { if (s) p.push(s.name, s.addr); });
    if (!isNaN(d)) p.push(RB.fmt.full(d), RB.fmt.dayShort(d), RB.fmt.day(d), d.getDate() + '/' + (d.getMonth() + 1), d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear());
    return p.filter(Boolean).join(' ');
  }
  /* prima i prossimi (dal più vicino), poi i passati (dal più recente) */
  function runs(words) {
    var now = Date.now() - 6 * 3600 * 1000;
    var a = RB.runs().filter(function (r) { return hit(words, runText(r)); });
    var next = a.filter(function (r) { return new Date(r.run_date) >= now; }).sort(function (x, y) { return new Date(x.run_date) - new Date(y.run_date); });
    var past = a.filter(function (r) { return new Date(r.run_date) < now; }).sort(function (x, y) { return new Date(y.run_date) - new Date(x.run_date); });
    return next.concat(past).map(function (r) {
      var st = r.status === 'bozza' ? t('st_bozza') : r.status === 'annullato' ? t('st_annullato') : '';
      return { title: r.title || t('dr_untitled'), sub: RB.fmt.dayShort(r.run_date) + (r.meeting_point ? ' · ' + r.meeting_point : '') + (st ? ' · ' + st : ''), icon: 'run', go: function () { RB.openRun(r.id); } };
    });
  }

  function members(words) {
    if (!RB.can('members_view')) return [];
    return RB.members().filter(function (m) { return m.active !== false && hit(words, [m.first_name, m.last_name, RB.titleName(m.title)].join(' ')); })
      .sort(function (a, b) { return RB.fullName(a).localeCompare(RB.fullName(b)); })
      .map(function (m) { return { title: RB.fullName(m), sub: RB.titleName(m.title), lead: RB.av(m, ''), go: function () { RB.memberDetail(m.id); } }; });
  }

  function faq(words) {
    var F = RB.helpFaq, L = RB.pref.lang === 'en' ? 1 : 0, out = [];
    if (!F) return out;
    (RB.helpGroups ? RB.helpGroups() : [['soci']]).forEach(function (g) {
      (F[g[0]] || []).forEach(function (x) { if (hit(words, x[0][L] + ' ' + x[1][L])) out.push({ title: x[0][L], icon: 'help', go: function () { RB.helpSheet(x[0][L]); } }); });
    });
    return out;
  }

  RB.searchSheet = function () {
    var q = '', open = {}, list = h('div', { id: 'gs-list', 'aria-live': 'polite' }), ctl;
    var input = h('input', { type: 'search', id: 'gs-q', placeholder: t('gs_ph'), 'aria-label': t('gs_ph'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search',
      oninput: function () { q = input.value; open = {}; draw(); },
      onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); var b = list.querySelector('.gs-r'); if (b) b.click(); } } });
    function pick(it) { return function () { RB.feel('tap'); ctl.close(true); it.go(); }; }
    function group(key, title, items) {
      if (!items.length) return;
      list.appendChild(RB.secT(title));
      var box = h('div', { class: 'list', 'data-gs': key }), all = open[key] || items.length <= MAX + 1;
      (all ? items : items.slice(0, MAX)).forEach(function (it) {
        var r = RB.row({ lead: it.lead || RB.icon(it.icon || 'search'), title: it.title, sub: it.sub, onclick: pick(it) }); r.classList.add('gs-r'); box.appendChild(r);
      });
      if (!all) box.appendChild(RB.row({ title: t('gs_more', items.length - MAX), cls: 'act', go: false, onclick: function () { open[key] = true; draw(); } }));
      list.appendChild(box);
    }
    function draw() {
      RB.clear(list);
      var words = norm(q).split(' ').filter(Boolean);
      if (norm(q).length < 2) { list.appendChild(RB.empty('search', t('gs_hint'), t('gs_hint_d'))); return; }
      var n = list.childNodes.length;
      group('sez', t('gs_sections'), sections().filter(function (s) { return hit(words, s.title + ' ' + (s.sub || '')); }));
      group('run', t('tab_run'), runs(words));
      group('soci', t('tab_membri'), members(words));
      group('faq', t('gs_faq'), faq(words));
      providers.forEach(function (fn, i) { try { var g = fn(words); if (g && g.items) group('p' + i, g.title, g.items); } catch (e) { if (window.console) console.error(e); } });
      if (list.childNodes.length === n) list.appendChild(RB.empty('search', t('gs_none'), t('gs_none_d')));
    }
    var body = h('div', { id: 'gs' }, h('div', { class: 'help-search gs-bar' }, input), list);
    draw();
    ctl = RB.sheet({ title: t('gs_title'), content: body, full: true, leftLabel: t('close') });
    try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
    return ctl;
  };

  RB.searchBtn = function () {
    return h('button', { type: 'button', class: 'who-find', id: 'gs-btn', 'aria-label': t('gs_title'), title: t('gs_title'), onclick: function () { RB.feel('tap'); RB.searchSheet(); } }, RB.icon('search'));
  };
})();
