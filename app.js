/* Roadbook · avvio, accesso, struttura a schede, sezione "Altro" */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t, app = document.getElementById('app');
  var TABS = [['home', 'home', 'tab_home'], ['run', 'run', 'tab_run'], ['meteo', 'sun', 'tab_meteo'], ['soci', 'soci', 'tab_membri'], ['quote', 'quote', 'tab_quote'], ['report', 'chart', 'tab_report'], ['altro', 'altro', '']];
  var lastSig = '', pending = false, installEvt = null, shellKey = '', animKey = '', animAt = 0;
  /* Soci e Direttivo servono solo a chi può vedere l'elenco dei soci */
  /* soci: 4 schede (Run, Meteo, Quote, Altro); Soci e Direttivo stanno in Altro → Il Chapter */
  function visibleTabs() { var simple = RB.simpleView(); return TABS.filter(function (x) { return x[0] === 'report' ? RB.can('reports_view') : ((x[0] !== 'soci' && x[0] !== 'dir') || (RB.can('members_view') && !simple)); }); }

  RB.visibleTabs = visibleTabs;
  /* l'ultima scheda: «Profilo» per i soci, «Gestione» per chi organizza (6.13.0) */
  RB.lastTabLabel = function () { return RB.simpleView() ? t('tab_profilo') : t('tab_gestione'); };
  function tabLabel(x) { return x[2] ? t(x[2]) : RB.lastTabLabel(); }

  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; if (RB.S.code) RB.render(); });

  RB.logoSrc = function () {
    var c = RB.S.d && RB.S.d.settings && RB.S.d.settings.chapter, l = c && c.logo;
    if (!l) { try { l = localStorage.getItem('rb.logo'); } catch (e) {} }
    return l && /^data:image\//.test(l) ? l : 'icon-180.png';
  };

  function activeInput(scope) {
    var a = document.activeElement;
    return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && (!scope || scope.contains(a)));
  }
  RB.refreshSheets = function () {
    RB.sheets.slice().forEach(function (s) { if (s.refresh && !activeInput(s.el)) { try { s.refresh(); } catch (e) { if (window.console) console.error(e); } } });
  };

  /* ---------- accesso ---------- */
  function loginScreen(msg, resume) {
    RB.stopSync(); RB.sosStopPoll(); RB.clear(app); RB.sheets.slice().forEach(function (s) { if (!(s.opts && s.opts.keep)) s.close(true); });
    var err = h('p', { class: 'err-t', role: 'alert' }, msg || '');
    var code = h('input', { id: 'code', class: 'code', type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: 12, placeholder: 'XXXX-XXXX', 'aria-label': t('access_code'),
      oninput: function () { var v = RB.normCode(code.value).slice(0, 8); code.value = v.length > 4 ? v.slice(0, 4) + '-' + v.slice(4) : v; }, onkeydown: function (e) { if (e.key === 'Enter') go(); } });
    var btn = h('button', { type: 'button', class: 'btn pri', onclick: go }, t('enter'));
    var resumeBtn = null;
    if (resume) resumeBtn = h('button', { type: 'button', class: 'btn ghost', id: 'resume', style: 'margin-top:10px', onclick: function () { if (RB.restore()) start(); } },
      t('continue_as') + ' ' + RB.fullName(resume));
    function go() {
      if (RB.normCode(code.value).length < 8) { err.textContent = t('e_auth'); RB.feel('err'); return; }
      btn.disabled = true; err.textContent = '';
      RB.login(code.value).then(function (r) {
        btn.disabled = false;
        if (r.ok) { start(); } else { err.textContent = r.error === 'auth' ? t('e_auth') : RB.errMsg(r.error); RB.feel('err'); }
      });
    }
    var langs = RB.seg([{ v: 'it', label: 'Italiano' }, { v: 'en', label: 'English' }], RB.pref.lang, function (v) { RB.pref.lang = v; RB.savePref(); RB.applyPref(); loginScreen('', resume); });
    app.appendChild(h('div', { class: 'login' },
      h('img', { class: 'logo' + (RB.logoSrc() === 'icon-180.png' ? '' : ' logo-img'), src: RB.logoSrc(), alt: '' }),
      h('h1', null, '9076 RoadBook'), h('p', { class: 'sub' }, t('login_sub')),
      h('div', { class: 'list' }, h('label', { class: 'field' }, h('span', null, t('access_code')), code)),
      err, btn, resumeBtn, h('p', { class: 'sm', style: 'text-align:center' }, t('login_help')),
      RB.isStandalone() ? null : h('button', { type: 'button', class: 'btn ghost', id: 'login-install', onclick: RB.installGuide }, RB.icon('plus'), t('ig_how_login')),
      h('button', { type: 'button', class: 'btn sos-btn sos-login', id: 'sos-public', onclick: function () { RB.feel('tap'); RB.sosOpen('public'); } }, RB.icon('alert'), t('sos_btn')), h('div', { class: 'lg' }, langs), h('p', { class: 'sm', style: 'text-align:center;opacity:.45;font-size:11px;margin-top:14px', id: 'rel' }, 'Release ' + RB.RELEASE)));
    /* niente focus se nel frattempo si è aperto un pannello (es. Emergenza): ruberebbe il testo digitato */
    setTimeout(function () { try { if (!RB.sheets.length && document.body.contains(code)) code.focus(); } catch (e) {} }, 300);
  }

  /* ogni accesso (anche dopo un logout o con un altro utente) parte dalla Home */
  function start() {
    RB.ui.tab = 'home'; window.scrollTo(0, 0);
    RB.render();
    RB.sync().then(function () { if (RB.S.code) { RB.startSync(); RB.sosStartPoll(); RB.sosFlush(); RB.privacyCheck().then(RB.pushStart).then(function () { if (RB.S.code && !RB.tourSeen()) setTimeout(RB.tour, 600); }); RB.payLoad().then(function (ok) { if (ok) RB.paySoftRender(); }); RB.openFromLink(); RB.openShared(); RB.liveResume(); } });
  }

  /* ---------- struttura ---------- */
  function shell() {
    RB.clear(app);
    var tabs = h('nav', { class: 'tabs', 'aria-label': '9076 RoadBook' }, h('div', { class: 'brand' }, h('img', { id: 'brand-logo', src: RB.logoSrc(), alt: '' }), '9076 RoadBook'));
    var vt = visibleTabs(); shellKey = vt.map(function (x) { return x[0]; }).join();
    vt.forEach(function (x) {
      tabs.appendChild(h('button', { type: 'button', class: 'tab', 'data-tab': x[0], onclick: function () {
        if (RB.ui.tab !== x[0]) { RB.ui.tab = x[0]; RB.feel('tap'); } window.scrollTo(0, 0); RB.render();
      } }, RB.icon(x[1]), h('span', null, tabLabel(x))));
    });
    tabs.appendChild(h('button', { type: 'button', class: 'side-out', id: 'side-out', onclick: askLogout }, RB.icon('out'), h('span', null, t('logout'))));
    app.appendChild(h('div', { class: 'shell' }, tabs, h('main', { class: 'view', id: 'view' }), h('div', { class: 'relfoot', id: 'relfoot', 'aria-hidden': 'true' }, 'v' + RB.RELEASE)));
  }

  RB.isStandalone = function () { return !!((window.navigator && navigator.standalone) || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)); };
  RB.isIOS = function () { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); };
  function installNow() { if (!installEvt) return false; installEvt.prompt(); installEvt = null; RB.render(); return true; }

  /* guida all'installazione: iPhone (Safari) e Android (Chrome), anche prima dell'accesso */
  RB.installGuide = function () {
    var os = RB.isIOS() ? 'ios' : 'android', body = h('div', { id: 'ig' }), steps = h('div', { class: 'ig-box' });
    function draw() {
      RB.clear(steps);
      var k = os === 'ios' ? [t('ig_ios_1'), t('ig_ios_2'), t('ig_ios_3'), t('ig_4')] : [t('ig_and_1'), t('ig_and_2'), t('ig_and_3'), t('ig_4')];
      steps.setAttribute('data-os', os);
      steps.appendChild(h('ol', { class: 'steps' }, k.map(function (x) { return h('li', null, x); })));
      if (os === 'android' && installEvt) steps.appendChild(h('button', { type: 'button', class: 'btn pri', id: 'ig-install', onclick: function () { if (installNow()) ctl.close(); } }, t('install')));
      steps.appendChild(h('p', { class: 'ig-tip' }, os === 'ios' ? t('ig_ios_tip') : t('ig_and_tip')));
    }
    body.appendChild(h('p', { class: 'sm' }, t('ig_intro')));
    body.appendChild(h('div', { class: 'ig-tabs' }, RB.seg([{ v: 'ios', label: 'iPhone' }, { v: 'android', label: 'Android' }], os, function (v) { os = v; draw(); })));
    body.appendChild(steps); draw();
    var ctl = RB.sheet({ title: t('ig_title'), content: body, leftLabel: t('close') });
    return ctl;
  };

  RB.installHint = function (root) {
    var dismissed = false; try { dismissed = localStorage.getItem('rb.hint') === '1'; } catch (e) {}
    if (RB.isStandalone() || dismissed) return;
    var card = h('div', { class: 'card', id: 'install-hint' }, h('h3', null, t('install_title')), h('p', { class: 'sm' }, t('install_other')),
      installEvt && !RB.isIOS() ? h('button', { type: 'button', class: 'btn pri', onclick: installNow }, t('install')) : h('button', { type: 'button', class: 'btn pri', id: 'hint-how', onclick: RB.installGuide }, t('ig_how')),
      h('button', { type: 'button', class: 'btn sec', onclick: function () { try { localStorage.setItem('rb.hint', '1'); } catch (e) {} RB.render(); } }, t('later')));
    root.appendChild(card);
  };

  function askLogout() {
    RB.ask({ title: t('logout'), msg: t('logout_msg'), ok: t('logout'), danger: true }).then(function (ok) { if (ok) RB.logout(''); });
  }

  RB.render = function () {
    if (!RB.S.code) { return; }
    var built = !document.getElementById('view') || shellKey !== visibleTabs().map(function (x) { return x[0]; }).join();
    if (built) shell();
    if (!visibleTabs().some(function (x) { return x[0] === RB.ui.tab; })) RB.ui.tab = 'home';
    var main = document.getElementById('view'), y = window.scrollY;
    document.querySelectorAll('.tab').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === RB.ui.tab); var s = b.querySelector('span'); var x = TABS.filter(function (q) { return q[0] === b.getAttribute('data-tab'); })[0]; if (s && x) s.textContent = tabLabel(x); });
    /* pallino rosso sulla Home: avvisi non ancora letti */
    var ht = document.querySelector('.tab[data-tab=home]'), un = RB.noticesUnread ? RB.noticesUnread() : 0, dot = ht && ht.querySelector('.dot');
    if (ht && un && !dot) ht.appendChild(h('i', { class: 'dot', id: 'home-dot' }, String(un))); else if (dot && un) dot.textContent = String(un); else if (dot) dot.remove();
    if (ht) ht.setAttribute('aria-label', t('tab_home') + (un ? ' · ' + t('nt_unread_n', un) : ''));
    var bl = document.getElementById('brand-logo'); if (bl) bl.src = RB.logoSrc();
    /* animazione d'ingresso solo entrando in una scheda (6.15.2): i ridisegni per dati nuovi la proseguono da dove è arrivata,
       senza farla ripartire (all'avvio la Home si ridisegnava 4-5 volte e le card lampeggiavano) */
    var ak = RB.ui.tab + (RB.S.d ? '' : '-');
    if (built || ak !== animKey) { animKey = ak; animAt = Date.now(); }
    main.style.setProperty('--ae', Math.min(Date.now() - animAt, 9999) + 'ms');
    RB.clear(main);
    if (!RB.S.d) { main.appendChild(h('div', { class: 'empty' }, RB.icon('clock'), h('b', null, t('loading')))); return; }
    if (RB.S.me) main.appendChild(h('div', { class: 'whobar' }, h('button', { type: 'button', class: 'who', id: 'who', 'aria-label': t('profile_in_use'), onclick: function () { if (RB.ui.tab !== 'altro') { RB.ui.tab = 'altro'; RB.feel('tap'); window.scrollTo(0, 0); RB.render(); } } },
      h('span', { class: 'who-dot' }, ((RB.S.me.first_name || '?')[0] + (RB.S.me.last_name || '')[0]).toUpperCase()), h('span', { class: 'who-n' }, RB.fullName(RB.S.me)), h('span', { class: 'who-p' }, RB.titleName(RB.S.me.title))),
      h('div', { class: 'who-r' }, RB.searchBtn(), h('button', { type: 'button', class: 'who-sos', id: 'sos-btn', 'aria-label': t('sos_btn'), title: t('sos_btn'), onclick: function () { RB.feel('tap'); RB.sosOpen('in'); } }, RB.icon('alert'), h('span', null, 'SOS')))));
    if (!RB.S.online) main.appendChild(h('div', { class: 'off-bar' }, t('offline')));
    var sb = RB.sosBanner(); if (sb) main.appendChild(sb);
    var stb = RB.startBlock(); if (stb) main.appendChild(stb);
    var rb = RB.rideBlock(); if (rb) main.appendChild(rb);
    var hb = RB.haltBlock(); if (hb) main.appendChild(hb);
    var lb = RB.lostBlock(); if (lb) main.appendChild(lb);
    try { RB.views[RB.ui.tab](main); } catch (e) { if (window.console) console.error(e); main.appendChild(h('div', { class: 'empty' }, h('b', null, t('e_generic')))); }
    window.scrollTo(0, y);
  };

  /* ---------- eventi dati ---------- */
  RB.on('data', function (r) {
    var sig = JSON.stringify([r.me, r.profiles, r.members, r.runs, r.signups, r.payments, r.settings, r.weather, r.reports, r.acks, r.halts, r.lost, RB.startDueKey()]);
    try { var c = r.settings && r.settings.chapter; if (c && c.logo) localStorage.setItem('rb.logo', c.logo); else localStorage.removeItem('rb.logo'); } catch (e) {}
    RB.startAlert();
    if (sig === lastSig) return;
    lastSig = sig;
    if (activeInput(document.getElementById('view'))) pending = true; else RB.render();
    RB.refreshSheets();
  });
  RB.on('photos', function () { if (!activeInput(document.getElementById('view'))) RB.render(); RB.refreshSheets(); });
  RB.on('online', function () { RB.render(); });
  RB.on('logout', function (why) { lastSig = ''; loginScreen(why === 'expired' ? t('e_session') : ''); });
  document.addEventListener('focusout', function () { if (pending) { pending = false; setTimeout(RB.render, 150); } });

  /* ---------- sezione Altro ---------- */
  /* Soci e Direttivo in una sola scheda «Membri» (6.8.0; 6.0.0: la Home è l'ottava voce, le schede restano 7 e larghe abbastanza per il pollice) */
  var socList = RB.views.soci;
  RB.views.soci = function (root) {
    var sub = RB.ui.socTab === 'dir' ? 'dir' : 'soci';
    (sub === 'dir' ? RB.views.dir : socList)(root);
    var seg = RB.seg([{ v: 'soci', label: t('tab_soci') }, { v: 'dir', label: t('tab_dir') }], sub, function (v) { RB.ui.socTab = v; window.scrollTo(0, 0); RB.render(); });
    seg.id = 'soc-seg';
    var top = root.querySelector('.top'); if (top) top.after(seg); else root.insertBefore(seg, root.firstChild);
  };

  RB.views.altro = function (root) {
    var me = RB.S.me, m = RB.mem(me.id) || me, staff = RB.isStaff(), anyTool = staff || RB.can('members_edit') || RB.can('settings_edit') || RB.can('profiles_manage');
    root.appendChild(RB.title(RB.lastTabLabel()));

    var av = RB.av(RB.mem(me.id), 'lg');
    root.appendChild(h('div', { class: 'card', style: 'display:flex;align-items:center;gap:14px' },
      h('button', { type: 'button', 'aria-label': t('change_photo'), onclick: function () { if (RB.mem(me.id)) RB.photoMenu(RB.mem(me.id)); } }, av),
      h('div', { style: 'min-width:0;flex:1' }, h('b', { style: 'font-size:19px' }, RB.fullName(m)), h('div', { class: 'chips', style: 'margin-top:4px' }, RB.chip(RB.titleName(me.title), 'acc'), RB.simpleView() ? null : RB.chip(anyTool ? t('area_staff') : t('area_member'), ''))),
      RB.simpleView() ? null : h('button', { type: 'button', class: 'card-out', id: 'card-out', 'aria-label': t('logout'), title: t('logout'), onclick: askLogout }, RB.icon('out'), h('span', null, t('logout')))));

    var shown = false, codeRow = RB.row({ lead: RB.icon('user'), title: t('my_code'), sub: '••••-••••', go: false });
    var csub = codeRow.querySelector('.rt span');
    codeRow.appendChild(h('button', { type: 'button', class: 'btn ghost sm2', onclick: function () {
      shown = !shown; var c = RB.S.code; csub.textContent = shown ? c.slice(0, 4) + '-' + c.slice(4) : '••••-••••'; csub.className = shown ? 'iban' : ''; this.textContent = shown ? t('hide') : t('show');
    } }, t('show')));
    var meList = h('div', { class: 'list', id: 'me-list' }, codeRow);
    root.appendChild(meList);
    if (RB.simpleView()) { simpleAltro(root, meList, codeRow); return; }
    RB.extrasSection(root);
    root.appendChild(RB.secT(t('push_sec')));
    root.appendChild(h('div', { class: 'list', id: 'push-list' }, RB.pushRow()));
    root.appendChild(RB.secT(t('sos_title')));
    root.appendChild(h('div', { class: 'list', id: 'emg-list' }, emgRow()));
    if (RB.can('emergency_manage')) root.appendChild(h('div', { class: 'list', id: 'sos-manage', style: 'margin-top:10px' }, RB.row({ lead: h('span', { class: 'sos-ic' }, RB.icon('alert')), title: t('sos_manage'), sub: RB.sosCount ? t('sos_open_n', RB.sosCount) : t('sos_manage_sub'), onclick: function () { RB.sosList(); } })));
    root.appendChild(RB.secT(t('dealer')));
    root.appendChild(h('div', { class: 'list', id: 'dealer-list' }, RB.row({ lead: RB.icon('store'), title: RB.dealerName(), sub: t('dealer_sub'), onclick: function () { RB.dealerSheet(); } }),
      RB.row({ lead: RB.icon('globe'), title: t('site_open', RB.chapterName()), sub: RB.chapterSite().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), id: 'site-row', href: RB.chapterSite() })));

    if (anyTool) {
      root.appendChild(RB.secT(t('area_staff')));
      var sl = h('div', { class: 'list' });
      if (RB.can('runs_edit')) sl.appendChild(RB.row({ lead: RB.icon('plus'), title: t('new_run'), onclick: function () { RB.newRun(); } }));
      var nx = RB.runs().filter(function (r) { return r.status === 'programmato' && new Date(r.run_date) > Date.now() - 6 * 3600 * 1000; }).sort(function (a, b) { return new Date(a.run_date) - new Date(b.run_date); })[0];
      if (nx && RB.can('formation_edit')) sl.appendChild(RB.row({ lead: RB.icon('moto'), title: t('formation'), sub: nx.title, onclick: function () { RB.formationEditor(nx.id); } }));
      if (nx && RB.can('signups_manage')) sl.appendChild(RB.row({ lead: RB.icon('check'), title: t('checkin'), sub: nx.title, onclick: function () { RB.openRun(nx.id); } }));
      if (RB.can('signups_manage')) { var nrq = RB.pendingReqs().length; sl.appendChild(RB.row({ lead: RB.icon('soci'), title: t('req_title'), sub: nrq ? t('req_n', nrq) : t('req_none'), id: 'req-open', onclick: function () { RB.reqSheet(); } })); }
      if (RB.can('members_edit')) {
        sl.appendChild(RB.row({ lead: RB.icon('soci'), title: t('add_member'), onclick: function () { RB.memberForm(null); } }));
        sl.appendChild(RB.row({ lead: RB.icon('file'), title: t('import_xls'), onclick: function () { RB.importSheet(); } }));
        sl.appendChild(RB.row({ lead: RB.icon('file'), title: t('export_xls'), go: false, onclick: function () { RB.xls.exportMembers().catch(function () { RB.toast(t('e_xls'), 'err'); }); } }));
        sl.appendChild(RB.row({ lead: RB.icon('file'), title: t('export_codes'), go: false, onclick: function () { RB.xls.exportCodes().catch(function () { RB.toast(t('e_xls'), 'err'); }); } }));
      }
      if (RB.can('profiles_manage')) sl.appendChild(RB.row({ lead: RB.icon('dir'), title: t('profiles'), sub: t('profiles_sub'), onclick: function () { RB.profilesSheet(); } }));
      if (me.title === 'admin') sl.appendChild(RB.row({ lead: h('span', { class: 'sos-ic' }, RB.icon('alert')), title: t('rz_title'), sub: t('rz_sub'), id: 'reset-open', onclick: function () { RB.resetSheet(); } }));
      if (RB.can('settings_edit')) {
        sl.appendChild(RB.row({ lead: RB.icon('quote'), title: t('how_to_pay'), onclick: function () { RB.payInfoForm(); } }));
        sl.appendChild(RB.row({ lead: RB.icon('edit'), title: t('chapter_settings'), onclick: function () { chapterForm(); } }));
        sl.appendChild(RB.row({ lead: RB.icon('moto'), title: t('fmt_title'), sub: t('fmt_sub'), id: 'fmt-open', onclick: function () { RB.formationTplSheet(); } }));
        sl.appendChild(RB.row({ lead: RB.icon('clock'), title: t('wx_every'), sub: t('wx_every_n', RB.wxInterval()), onclick: function () { wxIntervalForm(); } }));
      }
      sl.appendChild(RB.row({ lead: RB.icon('share'), title: t('share_app'), go: false, onclick: function () {
        var txt = t('share_app_text', RB.chapterName(), RB.appUrl());
        if (navigator.share) navigator.share({ text: txt }).catch(function () {}); else RB.copy(txt).then(function () { RB.toast(t('copied')); });
      } }));
      root.appendChild(sl);
    }

    /* impostazioni */
    root.appendChild(RB.secT(t('settings')));
    prefBlock(root, RB.render);
    root.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, privacyRow()));
    root.appendChild(h('div', { class: 'list', style: 'margin-top:22px' }, RB.row({ title: t('logout'), cls: 'act dng', go: false, onclick: askLogout })));
    root.appendChild(h('p', { class: 'sm', style: 'text-align:center;margin-top:18px' }, '9076 RoadBook · ' + RB.chapterName()));
  };

  function emgRow() {
    var row = RB.row({ lead: h('span', { class: 'sos-ic' }, RB.icon('alert')), title: t('sos_title'), sub: RB.emgStatusText(), id: 'emg-row', onclick: function () { RB.emergencyForm(); } });
    if (RB.emg.state === null) RB.emgLoad().then(function (r) { var sb = row.querySelector('.rt span'); if (r && sb) sb.textContent = RB.emgStatusText(); });
    return row;
  }

  /* Altro per i soci: solo ciò che serve, raggruppato per uso; il resto sta in fogli dedicati */
  function simpleAltro(root, meList, codeRow) {
    meList.insertBefore(RB.row({ lead: RB.icon('qr'), title: t('x2_card'), sub: t('x2_card_d'), id: 'sa-card', onclick: function () { RB.cardSheet(); } }), codeRow);
    var due = RB.myDueRow(new Date().getFullYear(), true); if (due) meList.insertBefore(due, codeRow);
    root.appendChild(h('div', { class: 'list', id: 'push-list', style: 'margin-top:14px' }, RB.pushRow(), emgRow()));
    root.appendChild(h('div', { class: 'list', id: 'sa-more', style: 'margin-top:14px' },
      RB.can('members_view') ? RB.row({ lead: RB.icon('soci'), title: t('sa_chapter'), sub: t('sa_chapter_d'), id: 'sa-chapter', onclick: chapterSheet }) : null,
      RB.row({ lead: RB.icon('store'), title: RB.dealerName(), sub: t('dealer_sub'), id: 'sa-dealer', onclick: function () { RB.dealerSheet(); } }),
      RB.row({ lead: RB.icon('chart'), title: t('rp_my'), sub: t('rp_my_d'), id: 'sa-report', onclick: function () { RB.myReport(); } }),
      RB.row({ lead: RB.icon('quote'), title: t('help_title'), sub: t('help_sub'), id: 'x-help-row', onclick: function () { RB.helpSheet(); } })));
    root.appendChild(h('div', { class: 'list', style: 'margin-top:14px' },
      RB.row({ lead: RB.icon('edit'), title: t('sa_prefs'), sub: { it: 'Italiano', en: 'English' }[RB.pref.lang] + ' · ' + t('th_' + RB.pref.theme), id: 'sa-prefs', onclick: prefSheet }), privacyRow()));
    root.appendChild(h('div', { class: 'list', style: 'margin-top:22px' }, RB.row({ title: t('logout'), cls: 'act dng', go: false, onclick: askLogout })));
    root.appendChild(h('p', { class: 'sm', style: 'text-align:center;margin-top:18px' }, '9076 RoadBook · ' + RB.chapterName()));
  }
  function privacyRow() { return RB.row({ lead: RB.icon('shield'), title: t('gd_title'), sub: RB.simpleView() ? t('gd_row_soc') : t('gd_row'), id: 'gd-row', onclick: function () { RB.privacySheet(); } }); }
  RB.prefSheet = prefSheet;
  RB.chapterSheet = chapterSheet;
  function prefSheet() {
    var body = h('div', { id: 'prefs' }), ctl;
    function draw() { RB.clear(body); prefBlock(body, function () { draw(); RB.render(); }); }
    draw();
    ctl = RB.sheet({ title: t('sa_prefs'), content: body, leftLabel: t('close') });
    return ctl;
  }
  /* Il Chapter: direttivo e soci in un solo foglio, con le stesse schede dello staff */
  function chapterSheet() {
    var body = h('div', { id: 'chapter' }), box = h('div'), cur = 'dir', ctl;
    function draw() {
      RB.clear(box);
      (cur === 'dir' ? RB.views.dir : socList)(box);
      var top = box.querySelector('.top'); if (top) top.remove();
    }
    body.appendChild(h('img', { src: 'roma-chapter-logo.png', alt: RB.chapterName(), class: 'ch-logo', id: 'ch-logo' }));
    body.appendChild(RB.siteLink('ch-site', true));
    body.appendChild(RB.dealerLink('ch-dealer'));
    body.appendChild(RB.seg([{ v: 'dir', label: t('tab_dir') }, { v: 'soci', label: t('tab_soci') }], cur, function (v) { cur = v; draw(); }));
    body.appendChild(h('div', { style: 'height:12px' }));
    body.appendChild(box); draw();
    ctl = RB.sheet({ title: t('sa_chapter'), content: body, full: true, leftLabel: t('close') });
    ctl.refresh = draw;
    return ctl;
  }

  /* lingua, 8 colori, aspetto e suoni: in Altro per lo staff, in un foglio per i soci */
  function prefBlock(root, again) {
    root.appendChild(h('div', { class: 'list' }, h('div', { class: 'field' }, h('span', null, t('language')),
      RB.seg([{ v: 'it', label: 'Italiano' }, { v: 'en', label: 'English' }], RB.pref.lang, function (v) { RB.pref.lang = v; RB.savePref(); RB.applyPref(); again(); }))));
    var sw = h('div', { class: 'sw8 nine' });
    RB.THEMES.forEach(function (th) {
      var col = { arancio: 'hsl(26 100% 46%)', rosso: 'hsl(3 80% 50%)', rosa: 'hsl(335 78% 54%)', viola: 'hsl(278 58% 52%)', indaco: 'hsl(240 68% 58%)', blu: 'hsl(211 100% 46%)', verde: 'hsl(142 62% 34%)', grafite: 'hsl(220 9% 36%)' }[th];
      sw.appendChild(h('button', { type: 'button', 'data-t': th, class: RB.pref.theme === th ? 'on' : '', 'aria-label': t('th_' + th), title: t('th_' + th), style: col ? 'background:' + col : null,
        onclick: function () { RB.pref.theme = th; RB.savePref(); RB.applyPref(); RB.feel('ok'); again(); } }));
    });
    root.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, h('div', { class: 'field' }, h('span', null, t('color') + ' · ' + t('th_' + RB.pref.theme))), sw));
    root.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, h('div', { class: 'field' }, h('span', null, t('appearance')),
      RB.seg([{ v: 'auto', label: t('ap_auto') }, { v: 'light', label: t('ap_light') }, { v: 'dark', label: t('ap_dark') }], RB.pref.ap, function (v) { RB.pref.ap = v; RB.savePref(); RB.applyPref(); })),
      h('div', { class: 'pass' }, h('span', null, t('sounds')), RB.toggle(RB.pref.sound, function (on) { RB.pref.sound = on; RB.savePref(); if (on) RB.sound('ok'); }))));
  }

  function chapterForm() {
    var c = (RB.S.d.settings && RB.S.d.settings.chapter) || {}, logo = c.logo || '';
    var prev = h('img', { class: 'logo logo-img', src: logo || 'icon-180.png', alt: '', style: 'width:84px;height:84px;border-radius:20px;margin:6px auto 12px;display:block;box-shadow:var(--sh)' });
    var box = h('div', null, prev,
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { type: 'button', class: 'btn ghost', style: 'margin-top:0', onclick: function () {
          RB.pickImage(function (file) {
            RB.resizeImage(file, 192, 0.85).then(function (d) { return d.length > 60000 ? RB.resizeImage(file, 128, 0.7) : d; }).then(function (d) {
              if (d.length > 60000) { RB.toast(t('e_foto_non_valida'), 'err'); return; } logo = d; prev.src = d;
            }, function () { RB.toast(t('e_foto_non_valida'), 'err'); });
          });
        } }, RB.icon('cam'), t('upload_logo')),
        h('button', { type: 'button', class: 'btn sec', style: 'margin-top:0', onclick: function () { logo = ''; prev.src = 'icon-180.png'; } }, t('remove_logo'))),
      h('p', { class: 'sm' }, t('logo_help')),
      h('div', { class: 'list', style: 'margin-top:8px' }, RB.field(t('chapter_name'), RB.input('ch-name', c.name || 'Roma Chapter', { max: 60 })), RB.field(t('site_field'), RB.input('ch-site', c.site || RB.SITE_DEFAULT, { type: 'url', max: 200, ph: 'https://' })),
        RB.field(t('gd_mail_field'), RB.input('ch-privacy', c.privacy_email || '', { type: 'email', max: 120, ph: 'nome@esempio.it' }))),
      h('p', { class: 'sm' }, t('gd_mail_help')));
    var ctl = RB.sheet({ title: t('chapter_settings'), content: box, full: true, leftLabel: t('cancel'),
      right: { label: t('save'), fn: function () {
        var name = RB.val('ch-name'); if (!name) { RB.toast(t('e_dati_mancanti'), 'err'); return; }
        var site = RB.val('ch-site'); if (site && !RB.safeUrl(site)) { RB.toast(t('e_link_non_valido'), 'err'); return; }
        var pm = RB.val('ch-privacy'); if (pm && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pm)) { RB.toast(t('gd_mail_bad'), 'err'); return; }
        var v = { name: name }; if (logo) v.logo = logo; if (site) v.site = site; if (pm) v.privacy_email = pm;
        RB.act(ctl.right, function () { return RB.write('rc_settings_save', { p_key: 'chapter', p_value: v }); }, t('saved')).then(function (x) { if (x && x.ok) ctl.close(true); });
      } } });
  }

  RB.wxInterval = function () {
    var w = RB.S.d && RB.S.d.settings && RB.S.d.settings.weather;
    return w && +w.interval === 30 ? 30 : 60;
  };
  function wxIntervalForm() {
    var v = RB.wxInterval();
    var box = h('div', null, RB.seg([{ v: 30, label: t('min_n', 30) }, { v: 60, label: t('min_n', 60) }], v, function (x) { v = x; }), h('p', { class: 'sm', style: 'padding:8px 6px' }, t('wx_every_help')));
    var ctl = RB.sheet({ title: t('wx_every'), content: box, leftLabel: t('cancel'),
      right: { label: t('save'), fn: function () {
        RB.act(ctl.right, function () { return RB.write('rc_settings_save', { p_key: 'weather', p_value: { interval: v } }); }, t('saved')).then(function (x) { if (x && x.ok) { ctl.close(true); RB.sync(); } });
      } } });
  }

  /* ---------- ritorno dallo sfondo (iOS può scartare la memoria grafica: schermo bianco) ----------
     dopo una pausa lunga la schermata si ricostruisce; se il disegno non riparte, l'app si ricarica
     (codice, dati e GPS del Run sono salvati e riprendono da soli) */
  var hiddenAt = 0, AWAY_MS = 180000;
  /* dopo 3 minuti fuori dall'app si riparte dalla Home (6.13.1): si chiudono i fogli senza campi da compilare,
     chi sta scrivendo in un modulo resta lì (le bozze si salvano comunque da sole) */
  function goHome() {
    RB.sheets.slice().forEach(function (s) { if (!(s.opts && s.opts.keep) && !s.el.querySelector('input:not([type=search]),textarea,select')) s.close(true); });
    if (!RB.sheets.length) { RB.ui.tab = 'home'; window.scrollTo(0, 0); }
  }
  function reloadKeep() { try { if (RB.S.code) sessionStorage.setItem('rb.resume', '1'); } catch (e) {} location.reload(); }
  function resumed() {
    document.documentElement.classList.remove('bg');
    var away = hiddenAt ? Date.now() - hiddenAt : 0; hiddenAt = 0;
    if (!app.firstChild) { reloadKeep(); return; }
    if (away >= AWAY_MS && RB.S.code && !activeInput(document.getElementById('view'))) { goHome(); shellKey = ''; RB.render(); }
    else { app.style.display = 'none'; void app.offsetHeight; app.style.display = ''; }
    var drawn = false;
    requestAnimationFrame(function () { drawn = true; });
    setTimeout(function () { if (!drawn && !document.hidden) reloadKeep(); }, 2500);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (!hiddenAt) hiddenAt = Date.now(); document.documentElement.classList.add('bg'); } else resumed();
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted && !document.hidden) resumed(); });

  /* ---------- avvio ---------- */
  RB.applyPref();
  if ('serviceWorker' in navigator && /^https:|^http:\/\/localhost/.test(location.href)) { window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); }); }
  var qs = new URLSearchParams(location.search), inv = qs.get('c');
  /* percorso condiviso da Google Maps verso Roadbook (menu Condividi su Android): si apre dopo l'accesso */
  var shared = [qs.get('su'), qs.get('sx'), qs.get('st')].filter(Boolean).join(' ');
  if (shared) { try { if (RBL.gmapsFind(shared)) sessionStorage.setItem('rb.share', shared.slice(0, 3000)); history.replaceState(null, '', location.pathname); } catch (e) {} }
  if (inv) {
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    RB.login(inv).then(function (r) { if (r.ok) start(); else loginScreen(t('e_auth')); });
  } else {
    /* la schermata di accesso è sempre la pagina iniziale; con una sessione salvata si può riprenderla con un tocco */
    /* ricaricata da sola al ritorno dallo sfondo: riprende subito, senza passare dall'accesso */
    var back = null; try { back = sessionStorage.getItem('rb.resume'); sessionStorage.removeItem('rb.resume'); } catch (e) {}
    if (back && RB.restore()) { start(); return; }
    var saved = null;
    try { if (localStorage.getItem('rb.code')) { var cd = JSON.parse(localStorage.getItem('rb.cache') || 'null'); saved = (cd && cd.ok && cd.me) ? cd.me : { first_name: '', last_name: '' }; } } catch (e) {}
    loginScreen('', saved);
  }
})();
