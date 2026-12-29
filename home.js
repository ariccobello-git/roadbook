/* Roadbook · Home (6.0.0): le cose importanti in una schermata, avvisi letti/non letti, bozze salvate sul dispositivo */
(function () {
  'use strict';
  var RB = window.RB, RBL = window.RBL, h = RB.h, t = RB.t;

  /* ---------- sito del Chapter: si cambia in Altro → Impostazioni Chapter ---------- */
  RB.SITE_DEFAULT = 'https://www.romachapter.com/';
  RB.chapterSite = function () { var c = RB.S.d && RB.S.d.settings && RB.S.d.settings.chapter; return RB.safeUrl(c && c.site) || RB.SITE_DEFAULT; };
  RB.siteLink = function (id, big) {
    return h('a', { class: 'btn ' + (big ? 'pri' : 'sec') + ' site-btn', id: id, href: RB.chapterSite(), target: '_blank', rel: 'noopener' }, RB.icon('globe'), h('span', null, t('site_open', RB.chapterName())), h('span', { 'aria-hidden': 'true' }, '→'));
  };
  RB.DEALER_URL = 'https://www.harley-davidson-store-roma.it/';
  RB.dealerLink = function (id) {
    return h('a', { class: 'btn sec site-btn', id: id, href: RB.DEALER_URL, target: '_blank', rel: 'noopener' }, RB.icon('moto'), h('span', null, t('dealer_open')), h('span', { 'aria-hidden': 'true' }, '→'));
  };

  /* ---------- bozze: tutto ciò che si compila resta sul dispositivo finché non si pubblica o si scarta ---------- */
  var MAXD = 10;
  function dkey() { return 'rb.drafts.' + ((RB.S.me && RB.S.me.id) || '-'); }
  function dread() { try { var a = JSON.parse(localStorage.getItem(dkey()) || '[]'); return Array.isArray(a) ? a.filter(function (d) { return d && d.id && d.kind && d.data; }) : []; } catch (e) { return []; } }
  function dwrite(a) { try { if (a.length) localStorage.setItem(dkey(), JSON.stringify(a)); else localStorage.removeItem(dkey()); } catch (e) {} }
  RB.drafts = {
    /* chi ha perso il permesso di gestire Run e avvisi non vede più le sue bozze */
    list: function () { return RB.can('runs_edit') || RB.can('notices_manage') ? dread().sort(function (a, b) { return b.at - a.at; }) : []; },
    get: function (id) { return dread().filter(function (d) { return d.id === id; })[0] || null; },
    put: function (d) { var a = dread().filter(function (x) { return x.id !== d.id; }); a.unshift(d); dwrite(a.slice(0, MAXD)); },
    drop: function (id) { dwrite(dread().filter(function (x) { return x.id !== id; })); }
  };
  RB.draftKindLabel = function (d) { return d.kind === 'notice' ? t('dr_k_notice') : d.kind === 'wizard' ? t('dr_k_wizard') : d.data && d.data.id ? t('dr_k_edit') : t('dr_k_run'); };
  RB.draftResume = function (d) {
    RB.feel('tap');
    if (d.kind === 'wizard') return RB.runWizard({ draft: d });
    if (d.kind === 'notice') return RB.noticeEdit(null, d);
    var seed = d.data;
    if (seed.id && !RB.run(seed.id)) seed = Object.assign({}, seed, { id: null, status: 'bozza' });
    return RB.runForm(seed.id, { seed: seed, draft: d });
  };
  RB.draftDiscard = function (d) {
    return RB.ask({ title: t('dr_discard_q'), msg: d.title || t('dr_untitled'), ok: t('dr_discard'), danger: true }).then(function (y) {
      if (y) { RB.drafts.drop(d.id); RB.toast(t('dr_discarded')); RB.refresh(); RB.refreshSheets(); }
      return y;
    });
  };
  function draftWhen(d) { return t('dr_saved_at', RB.fmt.dayShort(d.at) + ' · ' + RB.fmt.time(d.at)); }
  RB.draftRow = function (d) {
    return RB.row({ lead: RB.icon('edit'), title: d.title || t('dr_untitled'), sub: RB.draftKindLabel(d) + ' · ' + draftWhen(d), cls: 'dr-row', onclick: function () { RB.draftResume(d); },
      right: h('span', { class: 'dr-acts' }, RB.chip(t('dr_chip'), 'wa'), h('button', { type: 'button', class: 'btn ghost sm2 dr-del', 'aria-label': t('dr_discard'), onclick: function (e) { e.stopPropagation(); RB.draftDiscard(d); } }, RB.icon('trash'))) });
  };
  RB.draftsSheet = function () {
    var box = h('div', { id: 'dr-sheet' }), ctl;
    function draw() {
      RB.clear(box);
      var a = RB.drafts.list();
      if (!a.length) { box.appendChild(RB.empty('check', t('dr_none'), '')); return; }
      var l = h('div', { class: 'list' }); a.forEach(function (d) { l.appendChild(RB.draftRow(d)); }); box.appendChild(l);
      box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('dr_help')));
    }
    ctl = RB.sheet({ title: t('dr_title'), content: box, full: true, leftLabel: t('close') });
    ctl.refresh = draw; draw();
    return ctl;
  };
  /* banner all'apertura: l'ultima bozza con Riprendi / Scarta */
  RB.draftBanner = function () {
    var a = RB.drafts.list();
    if (!a.length) return null;
    var d = a[0];
    return h('div', { class: 'dr-banner', id: 'dr-banner', role: 'status' },
      h('div', { class: 'dr-b-t' }, RB.icon('edit'), h('span', null, h('b', null, a.length > 1 ? t('dr_pending_n', a.length) : t('dr_pending')), h('span', null, (d.title || t('dr_untitled')) + ' · ' + draftWhen(d)))),
      h('div', { class: 'dr-b-a' },
        h('button', { type: 'button', class: 'btn pri sm2', id: 'dr-resume', onclick: function () { RB.draftResume(d); } }, t('dr_resume')),
        a.length > 1 ? h('button', { type: 'button', class: 'btn sec sm2', id: 'dr-all', onclick: function () { RB.draftsSheet(); } }, t('dr_all')) : h('button', { type: 'button', class: 'btn sec sm2', id: 'dr-discard', onclick: function () { RB.draftDiscard(d); } }, t('dr_discard'))));
  };

  /* salvataggio automatico di un foglio: o.read() restituisce { title, data } oppure null se non c'è nulla da tenere.
     Senza bozza di partenza, finché il contenuto è quello iniziale non si salva niente (aprire e chiudere non lascia bozze). */
  RB.autosave = function (ctl, o) {
    var d0 = o.draft || null, id = d0 ? d0.id : 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), off = false, last = '', base = null, kept = !!d0, timer;
    function snap() { var s = null; try { s = o.read(); } catch (e) { s = null; } return s; }
    function save() {
      if (off) return;
      var s = snap(), sig = s ? JSON.stringify(s) : '';
      if (sig === last) return;
      last = sig;
      if (!s || (!kept && sig === base)) { if (kept || RB.drafts.get(id)) RB.drafts.drop(id); kept = false; return; }
      kept = true;
      RB.drafts.put({ id: id, kind: o.kind, title: String(s.title || '').slice(0, 80), data: s.data, at: Date.now() });
    }
    function later() { setTimeout(save, 0); }
    function hide() { if (document.hidden) save(); }
    function stop() { off = true; clearInterval(timer); ctl.el.removeEventListener('input', later); ctl.el.removeEventListener('change', later); ctl.el.removeEventListener('click', later); document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', save); }
    /* contenuto iniziale letto subito: rimandarlo perderebbe la bozza di chi scrive appena il foglio si apre */
    var s0 = snap(); base = s0 ? JSON.stringify(s0) : ''; last = d0 ? '' : base;
    timer = setInterval(save, 1500);
    ctl.el.addEventListener('input', later); ctl.el.addEventListener('change', later); ctl.el.addEventListener('click', later);
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', save);
    var close = ctl.close;
    ctl.close = function (silent) {
      if (!off) { save(); stop(); if (RB.drafts.get(id)) RB.toast(t('dr_kept')); }
      close(silent); RB.refresh();
    };
    return {
      id: id,
      /* pubblicato o salvato sul server: la bozza locale non serve più */
      done: function () { stop(); RB.drafts.drop(id); },
      /* scartata dall'utente */
      discard: function () { stop(); RB.drafts.drop(id); }
    };
  };

  /* ---------- avvisi: letti e non letti ---------- */
  function rkey() { return 'rb.nread.' + ((RB.S.me && RB.S.me.id) || '-'); }
  function localRead() { try { return JSON.parse(localStorage.getItem(rkey()) || '{}') || {}; } catch (e) { return {}; } }
  RB.noticeIsRead = function (n) { return !!(n.read_at || localRead()[n.id]); };
  RB.noticesUnread = function () { return (RB.notices.items || []).filter(function (n) { return !RB.noticeIsRead(n); }).length; };
  /* colore per destinatario (6.14.0): arancio = al Direttivo, verde = a tutti gli altri; l'etichetta lo dice anche a parole */
  RB.noticeAud = function (n) { return n.board ? t('aud_dir') : n.audience === 'org' ? t('f_org') : n.audience === 'soci' ? t('aud_soci') : n.audience === 'custom' ? t('nt_aud_custom') : t('aud_all'); };
  RB.noticeExpired = function (n) { return !!(n.expires_at && new Date(n.expires_at) <= new Date()); };
  RB.noticeOpen = function (n) {
    var first = !RB.noticeIsRead(n), at = n.read_at || new Date().toISOString();
    /* solo per il Direttivo: chi legge sa che la lettura è registrata e vista da chi l'ha mandato */
    var rc = n.board ? h('p', { class: 'nt-rc', id: 'nt-rc' }, RB.icon('check'), h('span', null, t('nt_read_on', RB.fmt.dayShort(at), RB.fmt.time(at)) + ' · ' + t('nt_read_seen'))) : null;
    var box = h('div', { class: 'nt-read' + (n.board ? ' nt-b' : ' nt-a'), id: 'nt-read' },
      h('div', { class: 'chips nt-chips' }, h('span', { class: 'nt-aud' }, RB.noticeAud(n)), n.pinned ? RB.chip(t('nt_pinned'), 'acc') : null, RB.noticeExpired(n) ? RB.chip(t('nt_expired')) : null),
      n.body ? h('p', null, n.body) : null,
      h('p', { class: 'sm' }, RB.fmt.full(n.created_at) + (n.expires_at && !RB.noticeExpired(n) ? ' · ' + t('x2_n_until', RB.fmt.dayShort(n.expires_at)) : '')), rc);
    RB.sheet({ title: n.title, content: box, leftLabel: t('close') });
    if (!first) return;
    /* segnato subito sul dispositivo; il server registra chi l'ha letto e quando */
    var lr = localRead(); lr[n.id] = Date.now(); try { localStorage.setItem(rkey(), JSON.stringify(lr)); } catch (e) {}
    RB.rpc('rc_notice_read', { p_code: RB.S.code, p_id: n.id }).then(function (x) { if (x && x.ok) n.read_at = x.read_at; });
    RB.refresh();
  };
  function noticeRow(n) {
    var unread = !RB.noticeIsRead(n), exp = RB.noticeExpired(n);
    return h('button', { type: 'button', class: 'notice ' + (n.board ? 'nt-b' : 'nt-a') + (n.pinned ? ' pin' : '') + (unread ? ' unread' : '') + (exp ? ' exp' : ''), 'data-id': n.id, onclick: function () { RB.feel('tap'); RB.noticeOpen(n); } },
      unread ? h('i', { class: 'nt-dot', 'aria-label': t('nt_unread') }) : null,
      h('b', null, (n.pinned ? '📌 ' : '') + n.title), n.body ? h('p', null, n.body) : null,
      h('small', { class: 'nt-meta' }, h('span', { class: 'nt-aud' }, RB.noticeAud(n)), h('span', null, RB.fmt.dayShort(n.created_at)), exp ? h('span', null, t('nt_expired')) : null));
  }
  /* archivio: tutti gli avvisi ricevuti, anche scaduti, dal più recente; 30 per volta e ricerca sul server */
  RB.noticesArchive = function () {
    var items = [], more = false, q = '', seq = 0, busy = false, tmr = null;
    var list = h('div', { id: 'nt-all' }), foot = h('div', { class: 'nt-foot' });
    var search = h('input', { type: 'search', id: 'nt-q', placeholder: t('nt_search'), autocomplete: 'off', enterkeyhint: 'search', oninput: function () { clearTimeout(tmr); tmr = setTimeout(function () { q = search.value.trim(); load(false); }, 300); } });
    var box = h('div', { id: 'nt-arch' }, h('div', { class: 'search nt-search' }, RB.icon('search'), search), list, foot);
    function draw() {
      RB.clear(list); RB.clear(foot);
      if (!items.length) list.appendChild(busy ? RB.empty('clock', t('loading'), '') : RB.empty(q ? 'search' : 'check', q ? t('nt_no_match') : t('x2_n_none'), ''));
      items.forEach(function (n) { list.appendChild(noticeRow(n)); });
      if (more) foot.appendChild(h('button', { type: 'button', class: 'btn ghost', id: 'nt-more', disabled: busy ? '' : null, onclick: function () { load(true); } }, busy ? t('loading') : t('nt_more')));
    }
    function load(next) {
      var my = ++seq, before = next && items.length ? items[items.length - 1].created_at : null;
      busy = true; if (!next) { items = []; more = false; } draw();
      return RB.rpc('rc_notice_archive', { p_code: RB.S.code, p_before: before, p_q: q || null }).then(function (r) {
        if (my !== seq) return;
        busy = false;
        if (!r || !r.ok) {
          /* senza rete: almeno gli avvisi in corso già scaricati */
          if (!next && !q) items = (RB.notices.items || []).slice();
          draw(); RB.toast(RB.errMsg(r && r.error), 'err'); return;
        }
        items = (next ? items : []).concat(r.items || []); more = !!r.more; draw();
      });
    }
    var ctl = RB.sheet({ title: t('nt_archive'), content: box, full: true, leftLabel: t('close') });
    ctl.refresh = draw; load(false);
    return ctl;
  };
  /* chi ha letto un avviso e quando: per chi gestisce gli avvisi */
  RB.noticeReads = function (n) {
    var box = h('div', { id: 'nt-reads' }, RB.empty('clock', t('loading'), '')), ctl = RB.sheet({ title: t('nt_reads_t'), content: box, full: true, leftLabel: t('close') });
    RB.rpc('rc_notice_reads', { p_code: RB.S.code, p_id: n.id }).then(function (x) {
      RB.clear(box);
      if (!x || !x.ok) { box.appendChild(RB.empty('alert', RB.errMsg(x && x.error), '')); return; }
      var yes = x.items.filter(function (r) { return r.read_at; }), no = x.items.filter(function (r) { return !r.read_at; });
      box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, n.title));
      box.appendChild(h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('b', null, String(yes.length)), h('span', null, t('nt_read_k'))), h('div', { class: 'kpi' }, h('b', null, String(no.length)), h('span', null, t('nt_unread_k')))));
      [[yes, t('nt_read_k')], [no, t('nt_unread_k')]].forEach(function (g) {
        if (!g[0].length) return;
        box.appendChild(RB.secT(g[1]));
        var l = h('div', { class: 'list' });
        g[0].forEach(function (r) { var m = RB.mem(r.member_id); l.appendChild(RB.row({ lead: m ? RB.av(m, 'sm') : null, title: m ? RB.fullName(m) : '—', value: r.read_at ? RB.fmt.dayShort(r.read_at) + ' · ' + RB.fmt.time(r.read_at) : '', go: false })); });
        box.appendChild(l);
      });
    });
    return ctl;
  };

  /* ---------- Home ---------- */
  function upcoming() {
    return RB.runs().filter(function (r) { return r.status === 'programmato' && !RBL.isPast(r); }).sort(function (a, b) { return new Date(a.run_date) - new Date(b.run_date); });
  }
  function card(id, title, right, body) {
    return h('section', { class: 'hcard', id: id }, h('div', { class: 'hc-h' }, h('h2', null, title), right || null), body);
  }
  function myBox() {
    var me = RB.S.me, year = new Date().getFullYear(), l = h('div', { class: 'list' }), left = 0, late = false;
    RB.runs().forEach(function (r) {
      if (r.status === 'annullato' || r.status === 'bozza' || !RBL.hasFee(r)) return;
      var sg = RB.signupsOf(r.id).filter(function (x) { return x.member_id === me.id && x.status === 'si'; })[0];
      if (!sg || !RB.payState) return;
      var st = RB.payState(r, sg); if (st.state !== 'paid') { left += st.left; if (st.late) late = true; }
    });
    left = Math.round(left * 100) / 100;
    l.appendChild(RB.row({ lead: RB.icon('quote'), title: t('h_fees'), id: 'h-fees', value: left ? RB.fmt.money(left) : null, sub: left ? t('h_fees_left') : t('h_fees_ok'),
      right: late ? RB.chip(t('pay_late'), 'er') : null, onclick: function () { go('quote'); } }));
    var done = RB.runs().filter(function (r) { return r.status !== 'annullato' && r.status !== 'bozza' && RBL.isPast(r) && new Date(r.run_date).getFullYear() === year && RB.signupsOf(r.id).some(function (s) { return s.member_id === me.id && s.status === 'si'; }); }).length;
    l.appendChild(RB.row({ lead: RB.icon('moto'), title: t('h_runs_year', year), value: String(done), go: false, id: 'h-done' }));
    var wait = ((RB.S.d && RB.S.d.signups) || []).filter(function (s) { return s.member_id === me.id && s.pending && RB.run(s.run_id); });
    wait.forEach(function (s) { var r = RB.run(s.run_id); l.appendChild(RB.row({ lead: RB.icon('clock'), title: r.title, sub: s.pending === 'join' ? t('req_wait_join') : t('req_wait_cancel'), onclick: function () { RB.openRun(r.id); } })); });
    return card('h-me', t('h_me'), null, l);
  }
  function todoBox() {
    var l = h('div', { class: 'list' }), n = 0;
    if (RB.can('signups_manage')) { var q = RB.pendingReqs().length; if (q) { n++; l.appendChild(RB.row({ lead: RB.icon('soci'), title: t('req_n', q), id: 'h-req', onclick: function () { RB.reqSheet(); } })); } }
    if (RB.can('payments_manage') && RB.payTodo) {
      var p = RB.payTodo();
      if (p.claims) { n++; l.appendChild(RB.row({ lead: RB.icon('quote'), title: t('h_claims', p.claims), id: 'h-claims', onclick: function () { go('quote'); } })); }
      if (p.late) { n++; l.appendChild(RB.row({ lead: RB.icon('alert'), title: t('h_late', p.late), id: 'h-late', onclick: function () { go('quote'); } })); }
    }
    if (RB.can('runs_edit')) RB.runs().filter(function (r) { return r.status === 'bozza' && !RBL.isPast(r); }).forEach(function (r) {
      n++; l.appendChild(RB.row({ lead: RB.icon('file'), title: r.title || t('dr_untitled'), sub: t('h_unpublished'), right: RB.chip(t('st_bozza'), 'wa'), onclick: function () { RB.openRun(r.id); } }));
    });
    return n ? card('h-todo', t('h_todo'), RB.chip(String(n), 'wa'), l) : null;
  }
  function noticesBox() {
    var a = RB.notices.items || [];
    var un = RB.noticesUnread(), box = h('div', { id: 'notices' });
    if (!a.length) box.appendChild(h('p', { class: 'sm nt-none' }, t('nt_none_now')));
    a.slice(0, 3).forEach(function (n) { box.appendChild(noticeRow(n)); });
    /* l'archivio si apre sempre da qui, anche quando non ci sono avvisi in corso */
    var all = h('button', { type: 'button', class: 'btn ghost sm2', id: 'h-nt-all', onclick: function () { RB.feel('tap'); RB.noticesArchive(); } }, t('nt_see_all'));
    return card('h-notices', t('x2_notices'), h('span', { class: 'nt-hr' }, un ? RB.chip(t('nt_unread_n', un), 'er') : null, all), box);
  }
  function recentBox() {
    var a = RB.runs().filter(function (r) { return RBL.isPast(r) && r.status !== 'annullato' && r.status !== 'bozza'; }).sort(function (x, y) { return new Date(y.run_date) - new Date(x.run_date); }).slice(0, 3);
    if (!a.length) return null;
    var l = h('div', { class: 'list' });
    a.forEach(function (r) { var c = RB.counts(RB.signupsOf(r.id)); l.appendChild(RB.row({ lead: RB.icon('run'), title: r.title, sub: RB.fmt.full(r.run_date) + (c.total ? ' · ' + c.total + ' ' + t('persons') : ''), onclick: function () { RB.openRun(r.id); } })); });
    return card('h-recent', t('h_recent'), h('button', { type: 'button', class: 'btn ghost sm2', id: 'h-archive', onclick: function () { RB.ui.runTab = 'past'; go('run'); } }, t('archive')), l);
  }
  function go(tab) { RB.ui.tab = tab; RB.feel('tap'); window.scrollTo(0, 0); RB.render(); }

  RB.views.home = function (root) {
    var me = RB.S.me;
    RB.noticesLoad();
    root.appendChild(RB.title(t('h_hi', me.first_name || ''), RB.chapterName(), RB.can('runs_edit') ? RB.iconBtn('plus', t('new_run'), function () { RB.newRun(); }, true) : null));
    /* tessera con il QR a un tocco, sopra la piega: al ritrovo si mostra senza cercarla */
    root.appendChild(h('div', { class: 'h-two' },
      h('button', { type: 'button', class: 'btn sec h-qr', id: 'h-qr', onclick: function () { RB.feel('tap'); RB.cardSheet(); } }, RB.icon('qr'), h('span', null, t('h_my_qr'))),
      h('button', { type: 'button', class: 'btn sec h-qr', id: 'h-ic', onclick: function () { RB.feel('tap'); RB.icOpen(); } }, RB.icon('mic'), h('span', null, t('ic')))));
    var db = RB.draftBanner(); if (db) root.appendChild(db);
    var nx = upcoming()[0];
    /* meteo pericoloso e revisioni da approvare: gli stessi avvisi in cima ai Run */
    var al = h('div', { class: 'alerts all', id: 'h-alerts' }); RB.wxBanners(al, upcoming()); RB.reviewBanners(al); if (al.children.length) root.appendChild(al);
    if (nx && RB.nextHero) root.appendChild(RB.nextHero(nx));
    else root.appendChild(h('div', { class: 'list', id: 'h-nonext' }, RB.empty('run', t('no_runs'), RB.can('runs_edit') ? t('no_runs_staff') : t('no_runs_member'))));
    [noticesBox(), todoBox(), myBox(), recentBox()].forEach(function (x) { if (x) root.appendChild(x); });
    root.appendChild(card('h-site', t('site_t'), null, h('div', null, h('img', { src: 'roma-chapter-logo.png', alt: RB.chapterName(), class: 'ch-logo', id: 'h-logo' }), h('p', { class: 'sm', style: 'margin:0 0 10px' }, t('site_d')), RB.siteLink('h-site-btn', false), RB.dealerLink('h-dealer-btn'))));
    if (RB.installHint) RB.installHint(root);
  };
})();
