/* Roadbook · Run: elenco, dettaglio, modulo, formazione, foto */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t;

  function isPast(r) { return RBL.isPast(r); }
  function mySignup(runId) {
    var me = RB.S.me, a = RB.signupsOf(runId), i;
    for (i = 0; i < a.length; i++) if (a[i].member_id === me.id) return a[i];
    return null;
  }
  var DIFF = { facile: 'diff_facile', media: 'diff_media', impegnativa: 'diff_impegnativa' };

  /* risposta del socio: «Ci sono» e cancellarsi chiedono sempre conferma; dopo la scadenza (o a posti esauriti)
     diventano richieste che il direttivo approva. Il passeggero si cambia senza conferma. */
  RB.respond = function (runId, status, pass, quiet) {
    var r = RB.run(runId), mine = mySignup(runId), was = mine && mine.status === 'si', sm = RB.can('signups_manage');
    var joining = status === 'si' && !was, leaving = was && (status === 'no' || status === 'rimuovi');
    var closed = !sm && r && RBL.signupClosed(r), full = !sm && r && joining && RBL.isFull(r, RB.signupsOf(runId), RB.S.me.id, pass);
    var ask = quiet || (!joining && !leaving) ? Promise.resolve(true)
      : joining ? RB.ask({ title: t((closed || full) ? 'join_req_q' : 'join_q', r ? r.title : ''), msg: closed ? t('join_req_late') : full ? t('join_req_full') : t('join_msg'), ok: t((closed || full) ? 'req_send' : 'join_ok'), no: t('cancel') })
      : RB.ask({ title: t(closed ? 'leave_req_q' : 'leave_q', r ? r.title : ''), msg: closed ? t('leave_req_msg') : t('leave_msg'), ok: t(closed ? 'req_send' : 'leave_ok'), no: t('cancel'), danger: !closed });
    return ask.then(function (ok) {
      if (!ok) { RB.refresh(); RB.refreshSheets(); return { ok: false, cancelled: true }; }
      RB.feel('tap');
      return RB.write('rc_signup', { p_run: runId, p_status: status, p_passengers: pass, p_member: null }).then(function (x) {
        if (!x.ok) { RB.toast(RB.errMsg(x.error), 'err'); RB.refresh(); RB.refreshSheets(); }
        else { RB.sound('ok'); if (x.pending) RB.toast(t('req_sent')); else if (joining) RB.toast(t('join_done')); }
        return x;
      });
    });
  };
  /* ritira la mia richiesta in attesa */
  RB.withdrawReq = function (runId) {
    return RB.ask({ title: t('req_withdraw_q'), ok: t('req_withdraw'), no: t('cancel') }).then(function (ok) {
      if (!ok) return;
      RB.write('rc_signup', { p_run: runId, p_status: 'ritira', p_passengers: 0, p_member: null }).then(function (x) { if (x.ok) RB.sound('ok'); else RB.toast(RB.errMsg(x.error), 'err'); });
    });
  };

  function respSeg(r, onchange) {
    var mine = mySignup(r.id);
    if (mine && mine.pending) {
      return h('div', { class: 'req-wait', 'data-pending': mine.pending, onclick: function (e) { e.stopPropagation(); } }, RB.icon('clock'),
        h('span', null, t(mine.pending === 'join' ? 'req_wait_join' : 'req_wait_cancel')),
        h('button', { type: 'button', class: 'lnk', onclick: function () { RB.withdrawReq(r.id); } }, t('req_withdraw')));
    }
    return RB.seg([{ v: 'si', label: RBL.signupClosed(r) && !(mine && mine.status === 'si') && !RB.can('signups_manage') ? t('join_req_b') : t('yes_go') }, { v: 'no', label: t('no_go') }], mine && mine.status !== 'forse' ? mine.status : '', function (v) {
      var m = mySignup(r.id); RB.respond(r.id, v, m ? m.passengers : 0); if (onchange) onchange();
    }, 'ac');
  }

  /* ---------- richieste da approvare (direttivo) ---------- */
  RB.pendingReqs = function (runId) {
    if (!RB.can('signups_manage')) return [];
    return ((RB.S.d && RB.S.d.signups) || []).filter(function (s) { return s.pending && (!runId || s.run_id === runId) && RB.run(s.run_id); })
      .sort(function (a, b) { return String(a.requested_at || '').localeCompare(String(b.requested_at || '')); });
  };
  RB.reqDecide = function (s, ok) {
    var m = RB.mem(s.member_id), r = RB.run(s.run_id);
    var go = ok ? Promise.resolve(true) : RB.ask({ title: t('req_reject_q'), msg: RB.fullName(m) + ' · ' + (r ? r.title : ''), ok: t('req_reject'), no: t('cancel'), danger: true });
    return go.then(function (yes) {
      if (!yes) return;
      RB.write('rc_signup_decide', { p_run: s.run_id, p_member: s.member_id, p_ok: ok }).then(function (x) { if (x.ok) { RB.sound('ok'); RB.toast(t(ok ? 'req_approved' : 'req_rejected')); } else RB.toast(RB.errMsg(x.error), 'err'); });
    });
  };
  function reqRow(s, withRun) {
    var m = RB.mem(s.member_id), r = RB.run(s.run_id), c = RB.counts(RB.signupsOf(s.run_id));
    var sub = t(s.pending === 'join' ? 'req_join' : 'req_cancel') + (withRun && r ? ' · ' + r.title : '') + (r && r.max_participants ? ' · ' + t('req_places', c.total, r.max_participants) : '');
    return h('div', { class: 'row req-row', 'data-member': s.member_id, 'data-run': s.run_id }, m ? RB.av(m, 'sm') : RB.icon('user'),
      h('span', { class: 'rt' }, h('b', null, RB.fullName(m) + (s.passengers ? ' +1' : '')), h('span', null, sub)),
      h('button', { type: 'button', class: 'req-b no', 'aria-label': t('req_reject'), onclick: function () { RB.feel('tap'); RB.reqDecide(s, false); } }, RB.icon('x')),
      h('button', { type: 'button', class: 'req-b ok', 'aria-label': t('req_approve'), onclick: function () { RB.feel('tap'); RB.reqDecide(s, true); } }, RB.icon('check')));
  }
  RB.reqList = function (runId, withRun) {
    var l = h('div', { class: 'list req-list' });
    RB.pendingReqs(runId).forEach(function (s) { l.appendChild(reqRow(s, withRun)); });
    return l;
  };
  RB.reqSheet = function () {
    var box = h('div', { id: 'req-sheet' }), ctl;
    function draw() { RB.clear(box); var n = RB.pendingReqs().length; box.appendChild(n ? RB.reqList(null, true) : RB.empty('check', t('req_none'), '')); box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('req_help'))); }
    ctl = RB.sheet({ title: t('req_title'), content: box, full: true, leftLabel: t('close') });
    ctl.refresh = draw; draw();
    return ctl;
  };
  RB.reqBanners = function (root) {
    var n = RB.pendingReqs().length;
    if (n) root.appendChild(h('div', { class: 'banner wa', role: 'button', tabindex: '0', id: 'req-alert', style: 'cursor:pointer', onclick: function () { RB.reqSheet(); } }, t('req_n', n)));
  };

  /* ---------- elenco ---------- */
  function runCard(r, i) {
    var c = RB.counts(RB.signupsOf(r.id)), dt = new Date(r.run_date), past = isPast(r), off = r.status === 'annullato';
    var chips = h('div', { class: 'chips' });
    if (off) chips.appendChild(RB.chip(t('st_annullato'), 'er'));
    else if (r.status === 'bozza') chips.appendChild(RB.chip(t('st_bozza'), 'wa'));
    else if (r.status === 'concluso') chips.appendChild(RB.chip(t('st_concluso'), ''));
    else if (r.started_at && RB.openHalt(r.id)) chips.appendChild(RB.chip(t('halt_chip'), 'wa'));
    else if (r.started_at) chips.appendChild(RB.chip(t('st_in_corso'), 'ok'));
    /* una sola riga di etichette, in ordine di importanza: quelle che non ci stanno si nascondono intere (vedi .run .chips) */
    var wc = past ? null : RB.wxChip(r); if (wc) chips.appendChild(wc);
    chips.appendChild(RB.chip(c.total + ' ' + t('persons') + (r.max_participants ? ' / ' + r.max_participants : ''), c.total ? 'ok' : '', 'soci'));
    if (r.km) chips.appendChild(RB.chip(r.km + ' km', '', 'route'));
    chips.appendChild(RB.chip(t(DIFF[r.difficulty] || 'diff_media'), 'acc'));
    if (r.formation_published) chips.appendChild(RB.chip(t('formation'), '', 'moto'));
    var me = null;
    if (!off && !past && r.status === 'programmato') me = h('div', { class: 'me', onclick: function (e) { e.stopPropagation(); } }, respSeg(r));
    var card = h('div', { class: 'run' + (off ? ' off' : '') + (i === 0 && !off && !past ? ' hero' : ''), role: 'button', tabindex: '0', style: 'animation-delay:' + Math.min(i, 8) * 40 + 'ms',
      onclick: function () { RB.feel('tap'); RB.openRun(r.id); }, onkeydown: function (e) { if (e.key === 'Enter') RB.openRun(r.id); } },
      h('div', { class: 'dbox' }, h('b', null, dt.getDate()), h('span', null, RB.fmt.month(dt))),
      h('div', { class: 'bd' }, h('h3', null, r.title), h('div', { class: 'wh' }, RB.fmt.time(dt) + (r.meeting_point ? ' · ' + r.meeting_point : '')), chips, me));
    if (!RB.can('runs_edit')) return card;
    /* chi gestisce i Run: scorri a sinistra per Modifica / Elimina, come in Mail su iPhone */
    return RB.swipe(card, [
      { label: t('edit'), icon: 'edit', cls: 'rsw-edit', fn: function () { RB.runForm(r.id); } },
      { label: t('delete'), icon: 'trash', cls: 'rsw-del', fn: function () { RB.runDelete(r); } }
    ]);
  }

  /* elimina un Run dopo la conferma (pulsante rosso): iscrizioni, pagamenti e foto collegati vengono cancellati */
  RB.runDelete = function (r, done) {
    return RB.ask({ title: t('delete_run') + '?', msg: '«' + r.title + '» · ' + t('delete_run_msg'), ok: t('delete'), no: t('cancel'), danger: true }).then(function (ok) {
      if (!ok) return false;
      return RB.write('rc_run_delete', { p_id: r.id }).then(function (x) {
        if (x.ok) { RB.toast(t('deleted')); RB.sound('ok'); if (done) done(); } else RB.toast(RB.errMsg(x.error), 'err');
        return !!x.ok;
      });
    });
  };

  /* ---------- partenza del Run ---------- */
  /* pulsantone per chi può far partire: conferma, poi il Run è "in corso" e arriva l'avviso a tutti */
  function dayTag(r, d) { return RBL.runDays(r) > 1 ? t('day_n', d) + ' · ' : ''; }
  RB.runStart = function (r, btn) {
    var d = RBL.nextStartDay(r) || 1;
    return RB.ask({ title: t('start_q', dayTag(r, d) + r.title), msg: t('start_q_msg') + ' ' + t('start_q_gps'), ok: t('start_ok'), no: t('cancel') }).then(function (ok) {
      if (!ok) return false;
      if (btn) btn.disabled = true;
      return RB.write('rc_run_start', { p_id: r.id }).then(function (x) {
        if (btn) btn.disabled = false;
        if (x.ok) {
          RB.toast(t('start_done', r.title)); RB.sound('ok'); RB.haptic([20, 60, 20]);
          /* chi fa partire guida il gruppo: il suo telefono rileva le soste (posizione condivisa con gli organizzatori) */
          var fresh = RB.run(r.id) || r;
          if (RB.liveStart && !RB.liveOn(r.id) && RB.liveWindow(fresh)) RB.liveStart(fresh);
          RB.rideOpen(r.id);
        } else RB.toast(RB.errMsg(x.error), 'err');
        return !!x.ok;
      });
    });
  };
  function startBtn(r) {
    var d = RBL.nextStartDay(r) || 1, multi = RBL.runDays(r) > 1;
    var b = h('button', { type: 'button', class: 'start-btn', 'data-run': r.id, 'data-day': d, onclick: function () { RB.feel('tap'); RB.runStart(r, b); } },
      h('span', { class: 'start-ic' }, RB.icon('moto')), h('span', { class: 'start-tx' }, h('small', null, multi ? t('start_now_day', d) : t('start_now')), h('b', null, r.title),
        h('span', null, RB.fmt.time(RBL.dayStart(r, d)) + (d === 1 && r.meeting_point ? ' · ' + r.meeting_point : ''))));
    return b;
  }
  function startDue() { var me = RB.S.me, now = Date.now(); return RB.runs().filter(function (r) { return RBL.canStart(me, r) && RBL.startPhase(r, now) === 'banner'; }); }
  /* cambia quando un pulsante di partenza deve comparire o sparire (anche solo per l'ora che passa) */
  RB.startDueKey = function () { return startDue().map(function (r) { return r.id + ':' + RBL.nextStartDay(r); }).join(','); };
  RB.startBlock = function () {
    var due = startDue();
    if (!due.length) return null;
    return h('div', { class: 'start-block', id: 'start-block' }, due.map(startBtn));
  };
  /* avviso "si parte" a schermo intero: resta finché il socio non tocca "Ho visto" */
  var localAck = {};
  RB.startAlert = function () {
    var old = document.getElementById('start-alert');
    var me = RB.S.me, d = RB.S.d;
    var r = me && d ? RBL.startAlertRun(RB.runs(), me, (d.acks || []).concat(Object.keys(localAck)), Date.now()) : null;
    if (!r) { if (old) old.remove(); return; }
    var key = RBL.ackKey(r);
    if (old && old.getAttribute('data-key') === key) return;
    if (old) old.remove();
    var by = RB.mem(r.started_by), boss = RBL.canStart(me, r), ack = h('button', { type: 'button', class: 'btn pri sa-ok', id: 'start-ack', onclick: function () {
      localAck[key] = 1; RB.feel('tap'); RB.sound('ok'); el.classList.remove('in');
      /* partenza automatica: chi guida il gruppo accende qui la posizione che rileva le soste */
      if (boss && RB.liveStart && !RB.liveOn(r.id) && RB.liveWindow(r)) RB.liveStart(r);
      setTimeout(function () { el.remove(); RB.startAlert(); }, 280);
      RB.write('rc_run_ack', { p_id: r.id }).then(function (x) { if (!x.ok) { delete localAck[key]; RB.toast(RB.errMsg(x.error), 'err'); RB.startAlert(); } });
    } }, RB.icon('check'), t('start_seen'));
    var el = h('div', { class: 'start-alert', id: 'start-alert', 'data-run': r.id, 'data-key': key, role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'sa-t' },
      h('div', { class: 'sa-card' }, h('span', { class: 'sa-ic' }, RB.icon('moto')), h('small', null, (RBL.runDays(r) > 1 ? t('day_n', r.started_day || 1) + ' · ' : '') + t('start_alert_k')), h('h2', { id: 'sa-t' }, r.title),
        h('p', null, t('start_alert_at', RB.fmt.time(r.started_at)) + (by ? ' · ' + RB.fullName(by) : '')), boss ? h('p', { class: 'sa-gps' }, t('start_q_gps')) : null, ack));
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('in'); ack.focus(); });
    RB.sound('open'); RB.haptic([200, 100, 200]);
  };
  RB.on('logout', function () { localAck = {}; var o = document.getElementById('start-alert'); if (o) o.remove(); });

  /* ---------- soste del gruppo e «Si riparte» ---------- */
  RB.halts = function (runId) { return ((RB.S.d && RB.S.d.halts) || []).filter(function (x) { return x.run_id === runId; }); };
  RB.openHalt = function (runId) { return RB.halts(runId).filter(function (x) { return !x.ended_at; })[0] || null; };
  function inProgress(r) { return r.status === 'programmato' && !!r.started_at && !isPast(r); }
  /* min: minuti da adesso; at: istante scelto con «Alle ore…» */
  RB.haltCall = function (r, min, at) {
    var p = RB.live && RB.live.lastPos;
    return RB.write('rc_run_halt', { p_id: r.id, p_action: 'call', p_lat: p ? p.lat : null, p_lng: p ? p.lng : null, p_min: at ? null : min, p_at: at ? new Date(at).toISOString() : null }).then(function (x) {
      if (x.ok) { RB.toast(at ? t('halt_called_at', RB.fmt.time(at)) : min ? t('halt_called', min) : t('halt_called_now')); RB.sound('ok'); if (!min && !at && RB.haltSync) RB.haltSync(r.id, false); } else RB.toast(RB.errMsg(x.error), 'err');
      return x;
    });
  };
  RB.haltStart = function (r) {
    var p = RB.live && RB.live.lastPos;
    return RB.write('rc_run_halt', { p_id: r.id, p_action: 'stop', p_lat: p ? p.lat : null, p_lng: p ? p.lng : null, p_min: null }).then(function (x) {
      if (x.ok) { RB.sound('ok'); if (RB.haltSync) RB.haltSync(r.id, true); } else RB.toast(RB.errMsg(x.error), 'err');
    });
  };
  /* «Alle ore…»: orario scelto da chi guida la sosta, entro 3 ore */
  function haltAtSheet(r) {
    var inp = h('input', { type: 'time', id: 'halt-at-in', '.value': RB.localInput(new Date(Date.now() + 20 * 60000).toISOString()).slice(11, 16) }), ctl;
    var box = h('div', { class: 'ask' }, h('div', { class: 'list' }, RB.field(t('halt_at_q'), inp)),
      h('button', { type: 'button', class: 'btn pri', id: 'halt-at-ok', onclick: function () {
        var at = RBL.restartAt(inp.value);
        if (!at) { RB.toast(t('halt_at_bad'), 'err'); return; }
        ctl.close(true); RB.lostConfirmRestart(r).then(function (ok) { if (ok) RB.haltCall(r, null, at); });
      } }, t('ok')));
    ctl = RB.sheet({ title: t('halt_go'), content: box, cls: 'menu' });
    return ctl;
  }
  function haltCard(r, hl) {
    var boss = RBL.canStart(RB.S.me, r), tx = t('halt_since', RB.fmt.time(hl.started_at)) + (hl.restart_at ? ' · ' + t('halt_restart_at', RB.fmt.time(hl.restart_at)) : '');
    var card = h('div', { class: 'halt-card', id: 'halt-' + r.id, 'data-run': r.id },
      h('div', { class: 'halt-h' }, h('span', { class: 'halt-ic' }, RB.icon('clock')), h('span', null, h('small', null, t('halt_now')), h('b', null, r.title), h('span', null, tx))));
    if (hl.restart_at) card.appendChild(h('div', { class: 'halt-cd', role: 'timer', 'aria-live': 'off' }, h('span', null, t('halt_cd')), h('b', { 'data-cd': hl.restart_at }, RBL.countdown(hl.restart_at) || t('halt_cd_go'))));
    function go(m) { return function () { RB.feel('tap'); RB.lostConfirmRestart(r).then(function (ok) { if (ok) RB.haltCall(r, m); }); }; }
    if (boss) card.appendChild(h('div', { class: 'halt-acts' }, h('span', null, t('halt_go')),
      h('button', { type: 'button', class: 'halt-b now', 'data-min': 0, onclick: go(0) }, t('halt_now_b')),
      RBL.RESTART_MIN.map(function (m) { return h('button', { type: 'button', class: 'halt-b', 'data-min': m, 'aria-label': t('halt_in', m), onclick: go(m) }, t('halt_min', m)); }),
      h('button', { type: 'button', class: 'halt-b', id: 'halt-at-' + r.id, onclick: function () { RB.feel('tap'); haltAtSheet(r); } }, t('halt_at_b'))));
    return card;
  }
  RB.haltCard = haltCard;
  /* il conto alla rovescia scorre senza ridisegnare la pagina */
  setInterval(function () {
    var els = document.querySelectorAll('[data-cd]');
    for (var i = 0; i < els.length; i++) { var v = RBL.countdown(els[i].getAttribute('data-cd')) || t('halt_cd_go'); if (els[i].textContent !== v) els[i].textContent = v; }
  }, 1000);
  RB.haltBlock = function () {
    var cards = RB.runs().filter(inProgress).map(function (r) { var hl = RB.openHalt(r.id); return hl ? haltCard(r, hl) : null; }).filter(Boolean);
    return cards.length ? h('div', { class: 'halt-block', id: 'halt-block' }, cards) : null;
  };
  /* dopo una ripartenza rilevata dal GPS: avviso con «Annulla» per qualche secondo, invece di chiedere conferma */
  RB.haltUndoBar = function (r) {
    var old = document.getElementById('halt-undo'); if (old) old.remove();
    var el = h('div', { class: 'undo-bar', id: 'halt-undo', role: 'status' }, h('span', null, t('halt_resumed', RB.fmt.time(Date.now()))),
      h('button', { type: 'button', id: 'halt-undo-b', onclick: function () {
        el.remove(); RB.feel('tap');
        RB.write('rc_run_halt', { p_id: r.id, p_action: 'undo', p_lat: null, p_lng: null, p_min: null }).then(function (x) { if (x.ok) { if (RB.haltSync) RB.haltSync(r.id, true); } else RB.toast(RB.errMsg(x.error), 'err'); });
      } }, t('undo')));
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('in'); });
    setTimeout(function () { if (el.parentNode) { el.classList.remove('in'); setTimeout(function () { el.remove(); }, 300); } }, 9000);
  };
  /* diario delle soste nella scheda del Run */
  function haltSection(f, r) {
    var list = RB.halts(r.id), boss = RBL.canStart(RB.S.me, r), multi = RBL.runDays(r) > 1;
    if (!list.length && !(boss && inProgress(r))) return;
    f.appendChild(RB.secT(t('halts')));
    var l = h('div', { class: 'list', id: 'halt-list' });
    list.forEach(function (x) {
      var end = x.ended_at ? new Date(x.ended_at) : null, mins = end ? Math.max(1, Math.round((end - new Date(x.started_at)) / 60000)) : null;
      var sub = RB.fmt.time(x.started_at) + (end ? ' – ' + RB.fmt.time(end) + ' · ' + t('halt_min', mins) : ' · ' + t('halt_open'));
      l.appendChild(RB.row({ lead: RB.icon('clock'), title: (multi ? t('day_n', x.day) + ' · ' : '') + t('halt_n', list.indexOf(x) + 1), sub: sub, go: x.lat != null,
        href: x.lat != null ? RB.mapsUrl(x.lat + ',' + x.lng) : null }));
    });
    if (boss && inProgress(r) && !RB.openHalt(r.id)) l.appendChild(RB.row({ lead: RB.icon('plus'), title: t('halt_manual'), sub: t('halt_manual_d'), id: 'halt-manual', go: false, onclick: function () { RB.haltStart(r); } }));
    f.appendChild(l);
    if (boss && inProgress(r)) f.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('halt_help')));
  }

  /* archivio: Run passati con ricerca, anno e stato; si possono riaprire e richiamare come nuovo Run */
  function archiveFilters(root, past) {
    var A = RB.ui.arch = RB.ui.arch || { q: '', year: '', status: '' }, years = RBL.yearsOf(past);
    var q = h('input', { type: 'search', id: 'ar-q', placeholder: t('ar_search'), autocomplete: 'off', '.value': A.q, oninput: function (e) { A.q = e.target.value; drawList(); } });
    var yr = h('select', { id: 'ar-year', onchange: function (e) { A.year = e.target.value; drawList(); } }, h('option', { value: '' }, t('ar_all_years')), years.map(function (y) { return h('option', { value: String(y), selected: A.year === String(y) ? true : null }, String(y)); }));
    var st = h('select', { id: 'ar-status', onchange: function (e) { A.status = e.target.value; drawList(); } }, h('option', { value: '' }, t('ar_all_status')),
      ['concluso', 'annullato', 'programmato'].concat(RB.can('runs_edit') ? ['bozza'] : []).map(function (k) { return h('option', { value: k, selected: A.status === k ? true : null }, t('st_' + k)); }));
    root.appendChild(h('div', { class: 'list', style: 'padding:8px;display:flex;gap:8px;flex-wrap:wrap' }, h('div', { class: 'search', style: 'flex:1 1 100%;margin:0' }, q), yr, st));
    var box = h('div'), cnt = h('div', { class: 'sm', style: 'padding:4px 8px' });
    root.appendChild(cnt); root.appendChild(box);
    function drawList() {
      RB.clear(box);
      var ql = A.q.trim().toLowerCase(), rows = past.filter(function (r) {
        return (!A.year || String(new Date(r.run_date).getFullYear()) === A.year) && (!A.status || r.status === A.status) &&
          (!ql || [r.title, r.meeting_point, r.destination, r.description].join(' ').toLowerCase().indexOf(ql) >= 0);
      });
      cnt.textContent = t('ar_count', rows.length);
      if (!rows.length) box.appendChild(RB.empty('run', t('no_past'), ''));
      rows.forEach(function (r, i) { box.appendChild(runCard(r, i)); });
    }
    drawList();
  }

  RB.views.run = function (root) {
    var runs = RB.runs().slice(), next, past;
    next = runs.filter(function (r) { return !isPast(r); }).sort(function (a, b) { return new Date(a.run_date) - new Date(b.run_date); });
    past = runs.filter(isPast).sort(function (a, b) { return new Date(b.run_date) - new Date(a.run_date); });
    root.appendChild(RB.title(t('tab_run'), RB.chapterName(), RB.can('runs_edit') ? RB.iconBtn('plus', t('new_run'), function () { RB.newRun(); }, true) : null));
    root.appendChild(RB.seg([{ v: 'next', label: t('upcoming') + (next.length ? ' (' + next.length + ')' : '') }, { v: 'past', label: t('archive') + (past.length ? ' (' + past.length + ')' : '') }], RB.ui.runTab, function (v) { RB.ui.runTab = v; RB.refresh(); }));
    if (RB.ui.runTab === 'past') { archiveFilters(root, past); return; }
    /* avvisi compatti: una riga sola con il primo avviso e "+N"; gli altri a richiesta */
    var al = h('div', { class: 'alerts' + (RB.ui.alertsAll ? ' all' : '') });
    RB.wxBanners(al, next);
    RB.reviewBanners(al);
    RB.reqBanners(al);
    var na = al.children.length;
    if (na > 1) al.appendChild(h('button', { type: 'button', class: 'al-more', id: 'al-more', 'aria-label': RB.ui.alertsAll ? t('al_less') : t('al_more', na - 1), onclick: function () { RB.ui.alertsAll = !RB.ui.alertsAll; RB.feel('tap'); RB.refresh(); } },
      RB.ui.alertsAll ? t('al_less') : '+' + (na - 1)));
    if (na) root.appendChild(al);
    var drs = RB.drafts.list();
    if (drs.length) { root.appendChild(RB.secT(t('dr_title'))); var dl = h('div', { class: 'list', id: 'dr-list', style: 'margin-bottom:14px' }); drs.forEach(function (d) { dl.appendChild(RB.draftRow(d)); }); root.appendChild(dl); }
    if (!next.length) root.appendChild(RB.empty('run', t('no_runs'), RB.can('runs_edit') ? t('no_runs_staff') : t('no_runs_member')));
    /* vista Socio: il prossimo giro in grande, gli altri sotto in piccolo */
    var hero = RB.simpleView() ? next.filter(function (r) { return r.status === 'programmato'; })[0] : null;
    if (hero) root.appendChild(nextHero(hero));
    next.filter(function (r) { return r !== hero; }).forEach(function (r, i) { root.appendChild(runCard(r, hero ? i + 1 : i)); });
  };

  /* card del prossimo Run per i soci: quando, dove, meteo e la risposta con un tocco.
     Durante il giro diventa la schermata essenziale: Emergenza, Mi sono perso, programma */
  function daysTo(dt) { var a = new Date(), b = new Date(dt); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); return Math.round((b - a) / 86400000); }
  function nextHero(r) {
    var dt = new Date(r.run_date), mine = mySignup(r.id), going = mine && mine.status === 'si';
    var live = !!(r.started_at && RB.liveWindow(r) && going), today = RB.liveWindow(r) && !r.started_at;
    var n = daysTo(dt), when = n <= 0 ? t('nx_today') : n === 1 ? t('nx_tomorrow') : t('nx_in_days', n);
    var mp = r.meeting && RBL.hasCoords(r.meeting) ? r.meeting : null, nav = mp ? RBL.lostNavUrl(mp) : null;
    var stop = function (e) { e.stopPropagation(); };
    var card = h('div', { class: 'nx' + (live ? ' live' : ''), id: 'nx', 'data-run': r.id, role: 'button', tabindex: '0', 'aria-label': r.title,
      onclick: function () { RB.feel('tap'); RB.openRun(r.id); }, onkeydown: function (e) { if (e.key === 'Enter') RB.openRun(r.id); } });
    card.appendChild(h('div', { class: 'nx-when' }, live ? h('span', { class: 'nx-dot' }) : null, live ? t('nx_live') : when + ' · ' + RB.fmt.day(dt)));
    card.appendChild(h('h2', { class: 'nx-t' }, r.title));
    var where = (r.meeting && r.meeting.name) || r.meeting_point || '';
    card.appendChild(h('div', { class: 'nx-meta' }, h('span', null, RB.icon('clock'), RB.fmt.time(dt)), where ? h('span', null, RB.icon('pin'), where) : null));
    var chips = h('div', { class: 'chips nx-chips' }), wc = RB.wxChip(r);
    if (wc) chips.appendChild(wc);
    if (r.km) chips.appendChild(RB.chip(r.km + ' km', '', 'route'));
    var cnt = RB.counts(RB.signupsOf(r.id)).total; if (cnt && !live) chips.appendChild(RB.chip(cnt + ' ' + t('persons') + (r.max_participants ? ' / ' + r.max_participants : ''), '', 'soci'));
    if (going && live) chips.appendChild(RB.chip(t('nx_going'), 'ok', 'check'));
    if (chips.children.length) card.appendChild(chips);
    if (live) {
      /* in moto non si cercano menu: tre tasti grandi, raggiungibili col pollice */
      card.appendChild(h('div', { class: 'nx-acts', onclick: stop },
        h('button', { type: 'button', class: 'nx-act sos', id: 'nx-sos', onclick: function () { RB.feel('tap'); RB.sosOpen('in'); } }, RB.icon('alert'), h('span', null, t('sos_btn'))),
        RB.lostRun && (RB.lostRun() || {}).id === r.id ? h('button', { type: 'button', class: 'nx-act lost', id: 'nx-lost', onclick: function () { RB.feel('tap'); RB.lostAsk(r); } }, RB.icon('pin'), h('span', null, t('lost_btn'))) : null,
        h('button', { type: 'button', class: 'nx-act', id: 'nx-open', onclick: function () { RB.feel('tap'); RB.openRun(r.id); } }, RB.icon('route'), h('span', null, t('nx_program')))));
      return card;
    }
    if (today && going && nav) card.appendChild(h('a', { class: 'btn pri big nx-nav', id: 'nx-nav', href: nav, target: '_blank', rel: 'noopener', onclick: stop }, RB.icon('route'), t('nx_nav_meet')));
    if (r.status === 'programmato') card.appendChild(h('div', { class: 'nx-me', onclick: stop }, respSeg(r)));
    return card;
  }

  RB.nextHero = nextHero;

  /* ---------- dettaglio ---------- */
  RB.openRun = function (id) {
    var state = { photos: null };
    var ctl = RB.sheet({ title: '', full: true, right: RB.can('runs_edit') ? { label: t('edit'), fn: function () { RB.feel('tap'); RB.runForm(id); } } : null });
    function build() {
      var r = RB.run(id);
      if (!r) { ctl.close(true); return; }
      var st = ctl.body.scrollTop;
      ctl.setTitle(r.title);
      ctl.set(buildRun(r, ctl, state));
      ctl.body.scrollTop = st;
    }
    ctl.refresh = build;
    build();
    RB.rpc('rc_run_photos', { p_code: RB.S.code, p_run: id }).then(function (x) { if (x.ok) { state.photos = x.photos; build(); } });
    return ctl;
  };

  function shareRun(r) {
    var dt = new Date(r.run_date);
    var txt = r.title + '\n' + RB.fmt.day(dt) + ' · ' + RB.fmt.time(dt) + (r.meeting_point ? '\n' + r.meeting_point : '') + '\n' + RB.appUrl();
    if (navigator.share) { navigator.share({ title: r.title, text: txt }).catch(function () {}); return; }
    RB.copy(txt).then(function (ok) { RB.toast(ok ? t('copied') : t('e_generic'), ok ? '' : 'err'); });
  }

  /* percorso e tappe: solo organizzatori (route_view) o Run con percorso condiviso con tutti */
  function seeRoute(r) { return RB.can('route_view') || !!r.route_public; }
  RB.seeRoute = seeRoute;
  function navSection(r, f) {
    if (!seeRoute(r)) return;
    var edit = RB.can('runs_edit'), tool = RBL.navTool(r.nav_tool), days = RBL.runDays(r), d, any = false;
    if (!edit && tool === 'none') return;
    var l = h('div', { class: 'list' });
    for (d = 1; d <= days; d++) {
      var pts = RBL.navPoints(r, days > 1 ? d : undefined);
      if (pts.length < 1) continue;
      any = true;
      var km = RBL.dayKm(r, days > 1 ? d : undefined), pre = days > 1 ? t('day_n', d) + ' · ' : '', legs = RBL.googleNav(pts);
      legs.forEach(function (u, i) {
        l.appendChild(RB.row({ lead: RB.icon('route'), title: pre + t('nav_open_google') + (legs.length > 1 ? ' · ' + t('nav_leg', i + 1, legs.length) : ''),
          sub: (legs.length > 1 ? t('nav_legs_help') : t('nav_points_n', pts.length)) + (km && i === 0 ? ' · ~' + km + ' km' : ''), href: u }));
      });
    }
    if (!any) return;
    f.appendChild(RB.secT(t('nav_title')));
    f.appendChild(l);
    if (edit && tool === 'none') f.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('nav_staff_note')));
  }
  function stopLine(s) {
    var label = s.name || s.addr || '';
    return h('li', null, h('i'), h('div', null, s.time ? h('b', null, s.time + ' ') : null, label,
      s.kind && s.kind !== 'altro' ? h('span', { class: 'sm', style: 'margin-left:6px' }, RB.kindLabel(s.kind)) : null,
      s.name && s.addr ? h('a', { class: 'sm', href: RB.mapsUrl(RBL.hasCoords(s) ? s.lat + ',' + s.lng : s.addr), target: '_blank', rel: 'noopener', style: 'display:block;margin:0' }, s.addr) : null));
  }
  function routeSection(r, f) {
    if (!seeRoute(r)) return;
    var days = RBL.runDays(r), d, any = false, card = h('div', { class: 'card', style: 'margin-top:0' });
    for (d = 1; d <= days; d++) {
      var pl = RBL.dayPlaces(r, days > 1 ? d : undefined), km = RBL.dayKm(r, days > 1 ? d : undefined);
      if (!pl.length || (pl.length === 1 && days === 1 && !(r.stops || []).length)) continue;
      any = true;
      if (days > 1) card.appendChild(h('div', { class: 'sec-t', style: 'margin:6px 0' }, h('span', null, t('day_n', d) + (km ? ' · ~' + km + ' km' : '')), RBL.kmWarn(km) ? RB.chip(t('km_over'), 'wa') : null));
      else if (RBL.kmWarn(km) && RB.can('runs_edit')) card.appendChild(h('div', { class: 'banner wa' }, t('km_warn_short', km)));
      var tl = h('ul', { class: 'tl' });
      pl.forEach(function (s) { tl.appendChild(stopLine(s)); });
      card.appendChild(tl);
    }
    if (!any) return;
    f.appendChild(RB.secT(t('stops')));
    f.appendChild(card);
  }

  function buildRun(r, ctl, state) {
    var f = h('div', null), dt = new Date(r.run_date), past = isPast(r), me = RB.S.me, cRun = RB.can('runs_edit'), cFm = RB.can('formation_edit'), cSign = RB.can('signups_manage'), cDraft = RB.can('formation_draft_view');
    var signups = RB.signupsOf(r.id), c = RB.counts(signups), mine = mySignup(r.id);
    if (r.status === 'annullato') f.appendChild(h('div', { class: 'banner er' }, t('run_cancelled')));
    if (r.status === 'bozza') f.appendChild(draftBanner(r));
    if (r.status === 'concluso') f.appendChild(h('div', { class: 'banner acc' }, t('run_done')));
    if (r.started_at && r.status === 'programmato') { var sb = RB.mem(r.started_by); f.appendChild(h('div', { class: 'banner ok', id: 'run-started' }, t('start_alert_at', RB.fmt.time(r.started_at)) + (sb ? ' · ' + RB.fullName(sb) : ''))); }
    if (RBL.canStart(me, r) && RBL.startPhase(r)) f.appendChild(startBtn(r));
    var rideB = RB.rideBtn(r); if (rideB) f.appendChild(rideB);
    var oh = inProgress(r) && RB.openHalt(r.id); if (oh) f.appendChild(haltCard(r, oh));

    var info = h('div', { class: 'list' });
    info.appendChild(RB.row({ lead: RB.icon('clock'), title: RB.fmt.day(dt), sub: RB.fmt.time(dt), go: false }));
    for (var dd = 2; dd <= RBL.runDays(r); dd++) info.appendChild(RB.row({ title: t('day_start_n', dd), value: RB.fmt.dayShort(RBL.dayStart(r, dd)) + ' · ' + RB.fmt.time(RBL.dayStart(r, dd)), go: false, cls: 'day-start' }));
    var mq = RBL.placeQuery(r.meeting, r.meeting_point);
    if (r.meeting_point) info.appendChild(RB.row({ lead: RB.icon('pin'), title: t('meeting'), sub: r.meeting_point, href: RB.mapsUrl(mq) }));
    if (r.destination) info.appendChild(RB.row({ lead: RB.icon('route'), title: t('destination'), sub: r.destination, href: RB.mapsUrl(r.destination) }));
    if (r.km) info.appendChild(RB.row({ title: t('distance'), value: r.km + ' km', go: false }));
    info.appendChild(RB.row({ title: t('difficulty'), value: t(DIFF[r.difficulty] || 'diff_media'), go: false }));
    if (r.max_participants) info.appendChild(RB.row({ title: t('max_places'), value: String(r.max_participants), go: false }));
    if (r.signup_until) info.appendChild(RB.row({ title: t('signup_until'), value: RB.fmt.dayShort(r.signup_until) + ' · ' + RB.fmt.time(r.signup_until), go: false }));
    if (RBL.hasFee(r)) {
      var rms = RBL.rooms(r), si = mine && mine.status === 'si';
      info.appendChild(RB.row({ title: t('run_fee'), sub: RB.feeSummary(r), go: false }));
      info.appendChild(RB.row({ title: t('pay_plan'), sub: RB.planText(r), go: false }));
      if (si && RBL.dueOf(r, mine)) RB.feeRows(r, mine).forEach(function (x) { info.appendChild(x); });
    }
    var ru = seeRoute(r) ? RB.safeUrl(r.route_url) : null;
    if (ru) info.appendChild(RB.row({ lead: RB.icon('route'), title: t('route_link'), href: ru }));
    f.appendChild(info);
    if (mq) f.appendChild(h('div', { class: 'list mapbox' }, h('iframe', { src: RBL.mapEmbedUrl(r.meeting, r.meeting_point, (RB.pref && RB.pref.lang) || 'it'), title: t('meeting_map'), loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade', allowfullscreen: '' }),
      RB.row({ lead: RB.icon('pin'), title: t('meeting_open'), href: RB.mapsUrl(mq) })));
    if (r.description) f.appendChild(h('div', { class: 'card', style: 'white-space:pre-wrap' }, r.description));

    RB.weatherSection(r, f, ctl);
    routeSection(r, f);
    navSection(r, f);
    RB.runExtras(f, r, cSign);

    /* la mia risposta */
    if (r.status === 'programmato' && !past) {
      f.appendChild(RB.secT(t('my_answer')));
      f.appendChild(h('div', { class: 'card', style: 'margin-top:0' }, respSeg(r)));
      var dl = RBL.signupDeadline(r), dls = RB.fmt.dayShort(dl) + ' ' + RB.fmt.time(dl);
      f.appendChild(h('p', { class: 'sm', style: 'padding:0 6px', id: 'signup-until' }, RBL.signupClosed(r) ? t('signup_closed_on', dls) : r.signup_until ? t('signup_until_on', dls) : t('signup_until_meet', dls)));
      if (mine && mine.status === 'si') {
        var pl = h('div', { class: 'list', style: 'margin-top:10px' }, h('div', { class: 'pass' }, h('span', null, t('passenger')),
          RB.toggle(mine.passengers > 0, function (on) { RB.respond(r.id, 'si', on ? 1 : 0, true); })));
        f.appendChild(pl);
      }
    }

    RB.reviewCard(f, r);

    /* formazione */
    var fm = r.formation || [];
    if (fm.length || cFm) {
      f.appendChild(RB.secT(t('formation'), cFm ? h('button', { type: 'button', class: 'btn ghost sm2', onclick: function () { RB.formationEditor(r.id); } }, fm.length ? t('edit') : t('create')) : null));
      if (fm.length) {
        RB.ui.fmRun = r.id;
        if ((cFm || cDraft) && !r.formation_published) f.appendChild(h('div', { class: 'banner wa' }, t('fm_hidden')));
        f.appendChild(h('div', { class: 'list' }, RB.formationView(fm)));
      } else f.appendChild(h('div', { class: 'sm', style: 'padding:0 6px' }, t('fm_none')));
    }

    /* partecipanti */
    f.appendChild(RB.secT(t('participants') + ' · ' + c.total, cSign ? h('span', null, c.checked + '/' + c.si + ' ' + t('present')) : null));
    var order = { si: 0, no: 1 }, relTracked = RB.members().some(function (x) { return !!x.release_year; });
    var sorted = signups.filter(function (s) { return s.status === 'si' || s.status === 'no'; }).sort(function (a, b) { return order[a.status] - order[b.status] || RB.fullName(RB.mem(a.member_id)).localeCompare(RB.fullName(RB.mem(b.member_id))); });
    var pl2 = h('div', { class: 'list' });
    sorted.forEach(function (s) {
      var m = RB.mem(s.member_id); if (!m) return;
      var right = [];
      if (s.passengers) right.push(RB.chip('+1', 'acc'));
      var srm = RBL.roomOf(r, s.room), canRoom = cSign && s.status === 'si' && (RBL.rooms(r).length || RBL.extras(r).length), nx = Object.keys(s.extras || {}).reduce(function (a, k) { return a + (RBL.extras(r).some(function (x) { return x.id === k; }) ? Math.floor(+s.extras[k] || 0) : 0); }, 0);
      if (nx && !canRoom) right.push(RB.chip('+' + nx + ' ' + t('extra_short'), 'acc'));
      if (srm || canRoom) {
        var rc = RB.chip((srm ? srm.name : t('room_assign')) + (nx ? ' +' + nx : ''), srm || nx ? 'acc' : 'wa');
        if (canRoom) { rc.setAttribute('role', 'button'); rc.style.cursor = 'pointer'; rc.addEventListener('click', function (e) { e.stopPropagation(); RB.roomPicker(r, m, s); }); }
        right.push(rc);
      }
      if (s.status === 'si' && RB.can('personal_view')) { var dc = RBL.memberDocs(m, r.run_date, relTracked); if (dc.hog === 'expired') right.push(RB.chip(t('doc_hog_expired'), 'er')); if (dc.release === 'missing') right.push(RB.chip(t('doc_release_missing'), 'wa')); }
      if (s.status === 'no') right.push(RB.chip(t('no_go'), 'er'));
      if (cSign && s.status === 'si') right.push(RB.toggle(!!s.checked_in, function (on) {
        s.checked_in = on;
        RB.write('rc_checkin', { p_run: r.id, p_member: m.id, p_value: on }).then(function (x) { if (!x.ok) { RB.toast(RB.errMsg(x.error), 'err'); RB.sync(); } });
      }));
      var row = RB.row({ lead: RB.av(m, 'sm'), title: RB.fullName(m), sub: RB.titleName(m.title), go: false, right: h('span', { class: 'chips', style: 'margin:0;align-items:center' }, right) });
      pl2.appendChild(RB.linkMember(row, m));
    });
    if (!sorted.length) pl2.appendChild(h('div', { class: 'empty', style: 'padding:22px' }, t('no_participants')));
    f.appendChild(pl2);
    if (cSign && r.status === 'programmato') {
      f.appendChild(h('button', { type: 'button', class: 'btn ghost', onclick: function () {
        RB.pickMember({ title: t('add_participant'), list: function () { return RB.members().filter(function (m) { return m.active && !RB.signupsOf(r.id).some(function (s) { return s.member_id === m.id && s.status === 'si'; }); }); },
          onPick: function (m) { RB.write('rc_signup', { p_run: r.id, p_status: 'si', p_passengers: 0, p_member: m.id }).then(function (x) { if (!x.ok) RB.toast(RB.errMsg(x.error), 'err'); else RB.sound('ok'); }); } });
      } }, RB.icon('plus'), t('add_participant')));
    }

    /* foto */
    haltSection(f, r);
    if (RB.pendingReqs(r.id).length) { f.appendChild(RB.secT(t('req_title'))); f.appendChild(RB.reqList(r.id, false)); }
    f.appendChild(RB.secT(t('photos'), h('button', { type: 'button', class: 'btn ghost sm2', onclick: function () { addPhoto(r.id, state, ctl); } }, RB.icon('cam'), t('add'))));
    if (state.photos && state.photos.length) {
      var g = h('div', { class: 'list ph' });
      state.photos.forEach(function (p) { g.appendChild(h('button', { type: 'button', onclick: function () { viewPhoto(p, r.id, state, ctl); } }, h('img', { src: p.data, alt: p.caption || '', loading: 'lazy' }))); });
      f.appendChild(g);
    } else f.appendChild(h('div', { class: 'sm', style: 'padding:0 6px' }, state.photos ? t('no_photos') : '…'));

    /* azioni */
    var acts = h('div', { class: 'list', style: 'margin-top:22px' });
    if (r.status !== 'bozza') acts.appendChild(RB.row({ lead: RB.icon('share'), title: t('share'), onclick: function () { shareRun(r); } }));
    if (cRun) {
      acts.appendChild(RB.row({ lead: RB.icon('edit'), title: t('edit_run'), onclick: function () { RB.runForm(r.id); } }));
      acts.appendChild(RB.row({ lead: RB.icon('copy'), title: t('ar_reuse'), sub: t('ar_reuse_sub'), onclick: function () { RB.runForm(r.id, { clone: true }); } }));
      if (r.status === 'programmato') acts.appendChild(RB.row({ title: t('mark_done'), go: false, onclick: function () { setStatus(r, 'concluso'); } }));
      if (r.status === 'bozza') { /* una bozza si pubblica o si elimina */ }
      else if (r.status !== 'annullato') acts.appendChild(RB.row({ title: t('cancel_run'), go: false, cls: 'dng', onclick: function () { RB.ask({ title: t('cancel_run'), msg: t('cancel_run_msg'), ok: t('cancel_run'), danger: true }).then(function (ok) { if (ok) setStatus(r, 'annullato'); }); } }));
      else acts.appendChild(RB.row({ title: t('reopen_run'), go: false, onclick: function () { setStatus(r, 'programmato'); } }));
      acts.appendChild(RB.row({ lead: RB.icon('trash'), title: t('delete_run'), go: false, cls: 'dng', onclick: function () { RB.runDelete(r, function () { ctl.close(true); }); } }));
    }
    f.appendChild(acts);
    return f;
  }

  /* Run in bozza: chi lo vede, cosa manca e il tasto Pubblica */
  function draftBanner(r) {
    var miss = RBL.runMissing(r), adv = RBL.runAdvice(r);
    var b = h('div', { class: 'banner wa', id: 'run-draft' }, h('b', null, t('st_bozza')), ' · ', t('draft_banner'));
    if (miss.length) b.appendChild(h('div', { class: 'sm', style: 'margin-top:6px' }, t('need_list', miss.map(function (k) { return t('need_' + k); }).join(', '))));
    if (adv.length) b.appendChild(h('div', { class: 'sm', style: 'margin-top:4px' }, t('advice_list', adv.map(function (k) { return t('need_' + k); }).join(', '))));
    if (RB.can('runs_edit')) b.appendChild(h('button', { type: 'button', class: 'btn pri sm2', id: 'run-publish', style: 'margin-top:10px;display:block', onclick: function () { publishRun(r); } }, t('publish')));
    return b;
  }
  function publishRun(r) {
    if (RBL.runMissing(r).length) { RB.toast(t('pub_missing'), 'err'); RB.runForm(r.id); return; }
    RB.ask({ title: t('publish_ask_t'), msg: t('publish_ask'), ok: t('publish') }).then(function (ok) {
      if (!ok) return;
      RB.write('rc_run_save', { p: runPayload(r, { status: 'programmato' }) }).then(function (x) {
        if (!x.ok) { RB.toast(RB.errMsg(x.error), 'err'); return; }
        RB.sound('ok'); RB.toast(t('published'));
        RB.waAskRun(r.id, r.title, r.run_date);
      });
    });
  }
  /* Run appena pubblicato: un tocco per avvisare il gruppo WhatsApp del Chapter */
  RB.waAskRun = function (id, title, date) {
    RB.ask({ title: t('wa_ask_t'), msg: t('wa_ask_run'), ok: t('wa_send') }).then(function (y) {
      if (y) RB.waSend(t('inv_text', title, RB.fmt.full(String(date).slice(0, 10)), RB.runLink({ id: id })));
    });
  };
  function setStatus(r, status) {
    RB.write('rc_run_save', { p: runPayload(r, { status: status }) }).then(function (x) { if (x.ok) RB.sound('ok'); else RB.toast(RB.errMsg(x.error), 'err'); });
  }
  function runPayload(r, over) {
    var o = { id: r.id, title: r.title, run_date: r.run_date, meeting_point: r.meeting_point || '', destination: r.destination || '', description: r.description || '', km: r.km == null ? '' : String(r.km),
      difficulty: r.difficulty, route_url: r.route_url || '', stops: r.stops || [], meeting: r.meeting || null, dest: r.dest || null, days: RBL.runDays(r), route_public: !!r.route_public, nav_tool: RBL.navTool(r.nav_tool), status: r.status, fee: r.fee == null ? '' : String(r.fee), causale: r.causale || '', rooms: r.rooms || [], extras: r.extras || [], installments: r.installments || [], max_participants: r.max_participants == null ? '' : String(r.max_participants), starter_id: r.starter_id || '', day_starts: r.day_starts || {}, signup_until: r.signup_until || '' }, k;
    for (k in over) o[k] = over[k];
    return o;
  }

  /* ---------- foto ---------- */
  function addPhoto(runId, state, ctl) {
    RB.pickImage(function (file) {
      RB.resizeImage(file, 1280, 0.72).then(function (data) {
        if (data.length > 390000) return RB.resizeImage(file, 1024, 0.55);
        return data;
      }).then(function (data) {
        if (data.length > 390000) { RB.toast(t('e_foto_non_valida'), 'err'); return; }
        RB.toast(t('uploading'));
        RB.write('rc_run_photo_add', { p_run: runId, p_data: data, p_caption: null }).then(function (x) {
          if (!x.ok) { RB.toast(RB.errMsg(x.error), 'err'); return; }
          RB.rpc('rc_run_photos', { p_code: RB.S.code, p_run: runId }).then(function (y) { if (y.ok) { state.photos = y.photos; if (ctl.refresh) ctl.refresh(); } });
        });
      }, function () { RB.toast(t('e_foto_non_valida'), 'err'); });
    });
  }
  function viewPhoto(p, runId, state, parent) {
    var canDel = RB.can('photos_moderate') || p.member_id === RB.S.me.id;
    var box = h('div', null, h('img', { class: 'bigph', src: p.data, alt: p.caption || '' }),
      p.member_id && RB.mem(p.member_id) ? h('p', { class: 'sm', style: 'text-align:center' }, RB.fullName(RB.mem(p.member_id)) + ' · ' + RB.fmt.full(p.created_at)) : null,
      canDel ? h('button', { type: 'button', class: 'btn dng', onclick: function () {
        RB.ask({ title: t('delete'), msg: t('delete_photo_msg'), ok: t('delete'), danger: true }).then(function (ok) {
          if (!ok) return;
          RB.write('rc_run_photo_delete', { p_id: p.id }).then(function (x) {
            if (!x.ok) { RB.toast(RB.errMsg(x.error), 'err'); return; }
            state.photos = state.photos.filter(function (q) { return q.id !== p.id; });
            for (var i = RB.sheets.length - 1; i >= 0; i--) if (RB.sheets[i].el.classList.contains('photo-view')) RB.sheets[i].close(true);
            if (parent.refresh) parent.refresh();
          });
        });
      } }, RB.icon('trash'), t('delete')) : null);
    RB.sheet({ title: t('photos'), content: box, cls: 'photo-view' });
  }

  /* ---------- modulo run ---------- */
  function nextSunday9() {
    var d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); d.setHours(9, 0, 0, 0); return d.toISOString();
  }
  /* link di Google Maps arrivato dal menu Condividi: nuovo Run con il percorso già letto */
  RB.openShared = function () {
    var txt = null; try { txt = sessionStorage.getItem('rb.share'); sessionStorage.removeItem('rb.share'); } catch (e) {}
    if (!txt) return;
    if (!RB.can('runs_edit')) { RB.toast(t('gm_noperm'), 'err'); return; }
    RB.runForm(null); if (RB.runFormGmaps) RB.runFormGmaps(txt);
  };
  /* nuovo Run: da zero oppure copiando l'ultimo (come "duplica evento" delle app di eventi) */
  RB.newRun = function () {
    var last = RB.runs().filter(function (r) { return r.status !== 'annullato' && isPast(r); }).sort(function (a, b) { return new Date(b.run_date) - new Date(a.run_date); })[0];
    RB.menu(t('new_run'), [
      { label: t('nr_wizard'), sub: t('nr_wizard_d'), fn: function () { RB.runWizard(); } },
      { label: t('nr_scratch'), sub: t('nr_scratch_d'), fn: function () { RB.runForm(null); } },
      last ? { label: t('nr_copy', last.title), fn: function () { RB.runForm(last.id, { clone: true }); } } : null]);
  };
  /* ---------- procedura guidata: crea un Run una domanda alla volta, poi riepilogo e conferma (5.6.0) ---------- */
  function stopOut2(s) {
    var o = { time: s.time || '', name: String(s.name || '').trim(), addr: String(s.addr || '').trim(), kind: s.kind || 'altro', day: s.day || 1 };
    if (RBL.hasCoords(s)) { o.lat = s.lat; o.lng = s.lng; }
    if (s.end) o.end = true;
    return o;
  }
  RB.runWizard = function (o) {
    var draft = o && o.draft, auto;
    var last = RB.runs().filter(function (r) { return r.status !== 'annullato'; }).sort(function (a, b) { return new Date(b.run_date) - new Date(a.run_date); })[0];
    var startISO = nextSunday9();
    if (last) { var lh = new Date(last.run_date), d = new Date(startISO); d.setHours(lh.getHours(), lh.getMinutes(), 0, 0); startISO = d.toISOString(); }
    var wz = { title: '', dt: RB.localInput(startISO), days: 1, meeting: null, stops: [], ends: {}, dest: null, km: '', kmRoad: false, fee: '', max: '', until: '', difficulty: 'media', notes: '', url: '', pub: false, nav: 'google', starter: null, dayStarts: {}, pay: { causale: '', rooms: [], extras: [], inst: [] } };
    var STEPS = 5, step = 0, ctl;
    /* ripresa di una bozza salvata sul dispositivo */
    if (draft && draft.data && draft.data.wz) {
      wz = Object.assign(wz, draft.data.wz); wz.pay = Object.assign({ causale: '', rooms: [], extras: [], inst: [] }, wz.pay);
      /* bozze salvate prima della 6.8.0 (7 passi): ritrovo, soste e arrivo ora sono il solo passo «Percorso» */
      var st0 = +draft.data.step || 0; if (!draft.data.v) st0 = [0, 1, 2, 2, 2, 3, 4][st0] || 0;
      step = Math.max(0, Math.min(STEPS - 1, st0));
    }
    function hasData() { return !!(String(wz.title).trim() || wz.meeting || wz.dest || wz.stops.length || wz.notes || wz.url || wz.starter || wz.pay.rooms.length || wz.pay.extras.length || wz.pay.inst.length); }
    /* legge i campi di testo del passo corrente senza validare, per non perderli tornando indietro o annullando */
    function syncInputs() {
      if (document.getElementById('wz-title') != null) wz.title = RB.val('wz-title');
      if (document.getElementById('wz-dt')) { var v = RB.val('wz-dt'); if (v) wz.dt = v; }
      if (document.getElementById('wz-fee') != null) { wz.fee = RB.val('wz-fee'); wz.max = RB.val('wz-max'); wz.until = RB.val('wz-until'); wz.notes = RB.val('wz-desc'); wz.url = RB.val('wz-url'); }
    }

    /* ogni passo: titolo, nodo del contenuto e, per avanzare, una funzione che salva i dati e dice se sono validi */
    function stepTitle() {
      return RB.field(t('f_title'), RB.input('wz-title', wz.title, { ph: t('f_title_ph'), max: 80 }));
    }
    function commitTitle() { wz.title = RB.val('wz-title'); if (!wz.title) { RB.toast(t('wz_need_title'), 'err'); return false; } return true; }

    function stepDate() {
      var box = h('div', null,
        h('div', { class: 'list' }, RB.field(t('f_datetime'), RB.input('wz-dt', wz.dt, { type: 'datetime-local' }))),
        h('div', { class: 'list', style: 'margin-top:12px' }, h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, t('days_count')), h('span', null, t('wz_days_help'))),
          h('button', { type: 'button', class: 'ib', 'aria-label': '-', onclick: function () { if (wz.days > 1) { wz.days--; render(); } } }, '−'),
          h('b', { id: 'wz-days', style: 'min-width:24px;text-align:center' }, String(wz.days)),
          h('button', { type: 'button', class: 'ib', 'aria-label': '+', onclick: function () { if (wz.days < 30) { wz.days++; render(); } } }, '+'))));
      return box;
    }
    function commitDate() { var v = RB.val('wz-dt'); if (!v) { RB.toast(t('wz_need_date'), 'err'); return false; } wz.dt = v; wz.stops.forEach(function (s) { if (s.day > wz.days) s.day = wz.days; }); return true; }

    /* percorso: un blocco per giorno, dal ritrovo (o dal pernottamento) all'arrivo; il pernottamento è l'arrivo di ogni giorno tranne l'ultimo */
    var rlMode = {};
    function keepScroll() { var y = ctl.body.scrollTop; render(); ctl.body.scrollTop = y; }
    function stepRoute() {
      var box = h('div', null, h('p', { class: 'sm', style: 'padding:0 10px 10px' }, t('rl_help'))), d;
      for (d = 1; d <= wz.days; d++) (function (day) {
        var last = day === wz.days;
        var start = day === 1
          ? { label: t('meeting'), kinds: ['area', 'bar', 'hd', 'altro'], withFungo: true, get: function () { return wz.meeting; }, set: function (p) { wz.meeting = p; }, time: (wz.dt || '').slice(11, 16) }
          : { label: t('day_start'), get: function () { return wz.ends[day - 1] || null; }, time: wz.dayStarts[String(day)] || '' };
        var end = last
          ? { label: t('destination'), kinds: RBL.PLACE_KINDS, get: function () { return wz.dest; }, set: function (p) { wz.dest = p; } }
          : { label: t('day_end', day), kinds: ['hotel', 'agri', 'ristorante', 'altro', 'area', 'hd', 'bar'], get: function () { return wz.ends[day] || null; },
            set: function (p) { wz.ends[day] = { name: p.name, addr: p.addr, kind: p.kind, lat: p.lat, lng: p.lng, day: day, end: true, time: '' }; } };
        if (day > 1) box.appendChild(h('div', { style: 'height:8px' }));
        box.appendChild(RB.routeLine({ day: day, days: wz.days, title: wz.days > 1 ? t('day_n', day) : t('stops'), mode: rlMode[day] = rlMode[day] || {}, all: function () { return wz.stops; }, start: start, end: end, changed: keepScroll }));
      })(d);
      return box;
    }

    function payBits() {
      var bits = [];
      if (wz.pay.rooms.length) bits.push(wz.pay.rooms.length + ' ' + t('rooms_n'));
      if (wz.pay.extras.length) bits.push(wz.pay.extras.length + ' ' + t('extras_n'));
      bits.push(wz.pay.inst.length ? wz.pay.inst.length + ' ' + t('rates_n') : t('plan_single'));
      return bits.join(' · ');
    }
    function stepDetails() {
      var box = h('div', null, h('p', { class: 'sm', style: 'padding:0 10px 10px' }, t('wz_details_help')));
      /* costi e iscrizioni */
      box.appendChild(h('div', { class: 'list' },
        RB.field(t('run_fee') + ' (€)', RB.input('wz-fee', wz.fee, { type: 'number', mode: 'decimal', step: '0.01', min: 0, ph: t('run_fee_ph') })),
        RB.field(t('max_places'), RB.input('wz-max', wz.max, { type: 'number', mode: 'numeric', min: 1, ph: t('no_limit') })),
        RB.field(t('signup_until'), RB.input('wz-until', wz.until, { type: 'datetime-local' }))));
      box.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, RB.row({ title: t('pay_setup'), sub: payBits(), id: 'wz-pay', onclick: function () { syncInputs(); RB.payEditor(wz.pay, function () { render(); }); } })));
      /* difficoltà */
      box.appendChild(RB.secT(t('difficulty')));
      box.appendChild(RB.seg([{ v: 'facile', label: t('diff_facile') }, { v: 'media', label: t('diff_media') }, { v: 'impegnativa', label: t('diff_impegnativa') }], wz.difficulty, function (v) { wz.difficulty = v; }));
      /* incaricato della partenza */
      box.appendChild(RB.secT(t('starter')));
      var sm = wz.starter ? RB.mem(wz.starter) : null;
      box.appendChild(h('div', { class: 'list' }, RB.row({ lead: RB.icon('moto'), title: t('starter'), sub: sm ? RB.fullName(sm) : t('starter_none'), id: 'wz-starter',
        onclick: function () { syncInputs(); RB.pickMember({ title: t('starter'), list: function () { return RB.members().filter(function (m) { return m.active; }); }, mark: function (m) { return m.id === wz.starter; }, onPick: function (m) { wz.starter = m.id; render(); } }); } })));
      box.appendChild(h('p', { class: 'sm', style: 'padding:0 14px 4px' }, t('starter_help'), sm ? h('button', { type: 'button', class: 'lnk', onclick: function () { wz.starter = null; RB.feel('tap'); render(); } }, t('starter_clear')) : null));
      /* percorso: km calcolati dalle tappe, visibile ai soci, navigatore, link */
      box.appendChild(RB.secT(t('route_title')));
      refreshKm();
      box.appendChild(h('div', { class: 'list' }, kmRow()));
      box.appendChild(h('div', { class: 'list', style: 'margin-top:10px' }, h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, t('route_public')), h('span', null, t('route_public_help'))), RB.toggle(wz.pub, function (v) { wz.pub = v; }))));
      box.appendChild(RB.secT(t('nav_tool')));
      box.appendChild(RB.seg([{ v: 'google', label: t('nav_google') }, { v: 'none', label: t('nav_none') }], wz.nav, function (v) { wz.nav = v; }));
      box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('nav_help')));
      box.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, RB.field(t('route_link'), RB.input('wz-url', wz.url, { type: 'url', ph: 'https://' }))));
      /* orari di partenza dei giorni successivi */
      if (wz.days > 1) {
        box.appendChild(RB.secT(t('wz_daystarts')));
        var ds = h('div', { class: 'list' }), d;
        for (d = 2; d <= wz.days; d++) (function (day) {
          ds.appendChild(RB.field(t('day_start_n', day), h('input', { type: 'time', 'data-day': day, '.value': wz.dayStarts[String(day)] || '', placeholder: (wz.dt || '').slice(11, 16),
            oninput: function (e) { if (e.target.value) wz.dayStarts[String(day)] = e.target.value; else delete wz.dayStarts[String(day)]; } })));
        })(d);
        box.appendChild(ds);
      }
      /* note */
      box.appendChild(h('div', { class: 'list', style: 'margin-top:14px' }, RB.field(t('f_notes'), h('textarea', { id: 'wz-desc', maxlength: 1500, '.value': wz.notes }))));
      return box;
    }
    function commitDetails() {
      wz.fee = RB.val('wz-fee'); wz.max = RB.val('wz-max'); wz.until = RB.val('wz-until'); wz.notes = RB.val('wz-desc'); wz.url = RB.val('wz-url');
      if (wz.until && new Date(wz.until) > new Date(wz.dt)) { RB.toast(t('e_until_after'), 'err'); return false; }
      if (wz.url && !RB.safeUrl(wz.url)) { RB.toast(t('e_link_non_valido'), 'err'); return false; }
      return true;
    }

    function sumRow(label, value, toStep, miss) {
      return RB.row({ title: label, sub: value || t('wz_empty'), cls: miss ? 'need' : '', onclick: function () { step = toStep; render(); } });
    }
    /* km totali: somma dei tratti partenza -> tappe -> pernottamenti -> arrivo; non si scrivono a mano */
    function wzRun() {
      var ends = [];
      Object.keys(wz.ends).forEach(function (k) { var e = wz.ends[k]; if (e && +k < wz.days && (e.name || e.addr)) ends.push(e); });
      return { meeting: wz.meeting, dest: wz.dest, days: wz.days, stops: wz.stops.filter(function (s) { return String(s.name || '').trim() || String(s.addr || '').trim(); }).concat(ends) };
    }
    function kmRow() {
      var ok = wz.km !== '';
      return RB.row({ title: t('km_total'), sub: ok ? t('km_auto_help') : t('km_unknown'), value: ok ? (wz.kmRoad ? '' : '~') + wz.km + ' km' : '—', id: 'wz-km', cls: 'kmauto' });
    }
    var kmSeq = 0;
    function refreshKm() {
      var k = RBL.runKm(wzRun()), my = ++kmSeq;
      wz.km = k == null ? '' : String(k); wz.kmRoad = false;
      RB.geo.runKm(wzRun()).then(function (x) {
        if (my !== kmSeq) return;
        wz.km = x.km == null ? '' : String(x.km); wz.kmRoad = x.road && x.km != null;
        var el = document.getElementById('wz-km'); if (el) el.replaceWith(kmRow());
      });
    }
    function stepSummary() {
      var box = h('div', null), miss = RBL.runMissing({ title: wz.title, run_date: wz.dt, meeting: wz.meeting });
      box.appendChild(h('p', { class: 'sm', style: 'padding:0 10px 10px' }, t('wz_sum_help')));
      var when = wz.dt ? RB.fmt.full(wz.dt) + ' · ' + RB.fmt.time(new Date(wz.dt)) + (wz.days > 1 ? ' · ' + t('wz_days_n', wz.days) : '') : '';
      var L1 = h('div', { class: 'list' });
      L1.appendChild(sumRow(t('f_title'), wz.title, 0, miss.indexOf('title') >= 0));
      L1.appendChild(sumRow(t('f_datetime'), when, 1, miss.indexOf('date') >= 0));
      L1.appendChild(sumRow(t('meeting'), wz.meeting ? RB.placeLabel(wz.meeting) : '', 2, miss.indexOf('meeting') >= 0));
      L1.appendChild(sumRow(t('stops'), wz.stops.filter(function (s) { return s.name || s.addr; }).map(function (s) { return (s.time ? s.time + ' ' : '') + (s.name || s.addr); }).join(' · '), 2, false));
      L1.appendChild(sumRow(t('destination'), wz.dest ? RB.placeLabel(wz.dest) : '', 2, false));
      refreshKm();
      L1.appendChild(kmRow());
      box.appendChild(L1);
      var bits = [];
      if (wz.fee) bits.push(RB.fmt.money(wz.fee));
      if (wz.pay.rooms.length) bits.push(wz.pay.rooms.length + ' ' + t('rooms_n'));
      if (wz.pay.extras.length) bits.push(wz.pay.extras.length + ' ' + t('extras_n'));
      if (wz.pay.inst.length) bits.push(wz.pay.inst.length + ' ' + t('rates_n'));
      if (wz.max) bits.push(wz.max + ' ' + t('max_places').toLowerCase());
      if (wz.until) bits.push(t('signup_until') + ': ' + RB.fmt.full(wz.until));
      bits.push(t('diff_' + wz.difficulty));
      var sm = wz.starter ? RB.mem(wz.starter) : null;
      if (sm) bits.push(t('starter') + ': ' + RB.fullName(sm));
      var L2 = h('div', { class: 'list', style: 'margin-top:12px' });
      L2.appendChild(sumRow(t('wz_details'), bits.join(' · '), 3, false));
      /* dove si dorme (più giorni) */
      if (wz.days > 1) {
        var slept = Object.keys(wz.ends).map(function (k) { var e = wz.ends[k]; return e && (e.name || e.addr) ? (e.name || e.addr) : null; }).filter(Boolean);
        if (slept.length) L2.appendChild(sumRow(t('wz_sleep'), slept.join(' · '), 2, false));
      }
      if (wz.notes) L2.appendChild(RB.row({ title: t('f_notes'), sub: wz.notes, go: false }));
      box.appendChild(L2);
      if (miss.length) box.appendChild(h('div', { class: 'banner wa', style: 'margin-top:12px' }, t('need_t') + ' ' + miss.map(function (k) { return t('need_' + k); }).join(', ')));
      else if (!wz.dest) box.appendChild(h('div', { class: 'banner wa', style: 'margin-top:12px' }, t('advice_list', t('need_dest'))));
      /* tre scelte */
      var btns = h('div', { style: 'margin-top:18px' },
        h('button', { type: 'button', class: 'btn pri', id: 'wz-publish', onclick: function () { doPublish(this); } }, t('publish')),
        h('button', { type: 'button', class: 'btn sec', id: 'wz-draft', style: 'margin-top:10px', onclick: function () { doSave('bozza', this); } }, t('save_draft')),
        h('button', { type: 'button', class: 'btn', id: 'wz-cancel', style: 'margin-top:10px;color:var(--er)', onclick: cancelAll }, t('wz_cancel_all')));
      box.appendChild(btns);
      return box;
    }

    var DEFS = [
      { t: 'wz_s_title', node: stepTitle, commit: commitTitle },
      { t: 'wz_s_date', node: stepDate, commit: commitDate },
      { t: 'wz_s_route', node: stepRoute },
      { t: 'wz_s_details', node: stepDetails, commit: commitDetails },
      { t: 'wz_s_summary', node: stepSummary }
    ];

    function payload(status) {
      /* soste ordinarie + "dove si dorme" alla fine di ogni giorno (pernottamento) */
      var ends = [];
      Object.keys(wz.ends).forEach(function (k) { var e = wz.ends[k]; if (e && (String(e.name || '').trim() || String(e.addr || '').trim())) ends.push(e); });
      var keep = wz.stops.filter(function (s) { return String(s.name || '').trim() || String(s.addr || '').trim(); }), out = [], d;
      /* ordine scelto a mano: per ogni giorno le tappe, poi il pernottamento */
      for (d = 1; d <= wz.days; d++) {
        keep.forEach(function (s) { if ((s.day || 1) === d) out.push(stopOut2(s)); });
        ends.forEach(function (e) { if (e.day === d && d < wz.days) out.push(stopOut2(e)); });
      }
      var dayStarts = {}; Object.keys(wz.dayStarts).forEach(function (k) { if (+k >= 2 && +k <= wz.days && wz.dayStarts[k]) dayStarts[k] = wz.dayStarts[k]; });
      return { id: null, title: wz.title, run_date: new Date(wz.dt).toISOString(), meeting_point: '', destination: '', meeting: wz.meeting, dest: wz.dest, days: wz.days, route_public: !!wz.pub,
        description: wz.notes, km: wz.km || '', difficulty: wz.difficulty, route_url: wz.url || '', nav_tool: wz.nav || 'google', status: status, max_participants: wz.max, fee: String(wz.fee || '').replace(',', '.'), causale: wz.pay.causale || '',
        rooms: wz.pay.rooms.map(function (x) { return { id: x.id, name: String(x.name).trim(), price: String(x.price).replace(',', '.') }; }),
        extras: wz.pay.extras.map(function (x) { return { id: x.id, name: String(x.name).trim(), price: String(x.price).replace(',', '.') }; }),
        installments: wz.pay.inst.map(function (x) { return { due_on: x.due_on, pct: String(x.pct).replace(',', '.') }; }),
        starter_id: wz.starter || '', signup_until: wz.until ? new Date(wz.until).toISOString() : '', day_starts: dayStarts,
        stops: out };
    }
    function doSave(status, btn) {
      RB.act(btn, function () { return RB.geo.withTimes(payload(status)).then(function (q) { return RB.write('rc_run_save', { p: q }); }); }, status === 'bozza' ? t('draft_saved') : t('published')).then(function (x) {
        if (!x || !x.ok) return;
        auto.done(); ctl.close(true);
        if (status === 'programmato' && x.id) RB.waAskRun(x.id, wz.title, payload('programmato').run_date);
      });
    }
    function doPublish(btn) {
      var miss = RBL.runMissing({ title: wz.title, run_date: wz.dt, meeting: wz.meeting });
      if (miss.length) { RB.toast(t('pub_missing_l', miss.map(function (k) { return t('need_' + k); }).join(', ')), 'err'); step = { title: 0, date: 1, meeting: 2 }[miss[0]]; render(); return; }
      doSave('programmato', btn);
    }
    function cancelAll() {
      RB.ask({ title: t('wz_cancel_all'), msg: t('wz_cancel_msg'), ok: t('wz_cancel_all'), no: t('wz_keep'), danger: true }).then(function (y) { if (y) { auto.discard(); ctl.close(); } });
    }

    function render() {
      var def = DEFS[step];
      RB.clear(ctl.body);
      var prog = h('div', { class: 'wiz-prog' }, h('div', { class: 'wiz-bar' }, h('i', { style: 'width:' + Math.round((step + 1) / STEPS * 100) + '%' })), h('span', null, t('wz_step', step + 1, STEPS)));
      ctl.setTitle(t(def.t));
      var content = def.node();
      var nav = h('div', { class: 'wiz-nav' });
      nav.appendChild(h('button', { type: 'button', class: 'btn sec', id: 'wz-back', onclick: function () { syncInputs(); if (step > 0) { step--; render(); } else cancelOrClose(); } }, step > 0 ? t('wz_back') : t('cancel')));
      if (step < STEPS - 1) nav.appendChild(h('button', { type: 'button', class: 'btn pri', id: 'wz-next', onclick: function () { if (!def.commit || def.commit()) { step++; render(); } } }, t('wz_next')));
      ctl.body.appendChild(prog); ctl.body.appendChild(content); ctl.body.appendChild(nav);
      ctl.body.scrollTop = 0;
    }
    function cancelOrClose() { syncInputs(); if (!hasData()) ctl.close(); else cancelAll(); }

    ctl = RB.sheet({ title: '', full: true, leftLabel: t('cancel'), cls: 'wiz' });
    /* il tasto Annulla in alto chiede conferma se c'è già qualcosa */
    var lb = ctl.el.querySelector('.sb.l'); if (lb) lb.onclick = function () { cancelOrClose(); };
    render();
    /* ogni risposta resta sul dispositivo: si riprende dalla Home o dalla sezione Bozze */
    auto = RB.autosave(ctl, { kind: 'wizard', draft: draft, read: function () { syncInputs(); return hasData() ? { title: String(wz.title).trim() || t('nr_wizard'), data: { wz: wz, step: step, v: 2 } } : null; } });
    return ctl;
  };

  /* l'organizzazione assegna sistemazione ed extra di ogni partecipante */
  RB.roomPicker = function (r, m, s) {
    var ctl, box = h('div');
    function mineS() { return RB.signupsOf(r.id).filter(function (x) { return x.member_id === m.id; })[0] || s; }
    function save(room, extras) {
      var q = { p_run: r.id, p_status: mineS().status, p_passengers: mineS().passengers || 0, p_member: m.id };
      if (room !== undefined) q.p_room = room; if (extras !== undefined) q.p_extras = extras;
      return RB.write('rc_signup', q).then(function (x) { if (!x.ok) RB.toast(RB.errMsg(x.error), 'err'); else RB.sound('tap'); });
    }
    function build() {
      var cs = mineS(); RB.clear(box);
      if (RBL.rooms(r).length) {
        box.appendChild(RB.secT(t('rooms_title')));
        var l = h('div', { class: 'list' });
        RBL.rooms(r).forEach(function (x) { l.appendChild(RB.row({ title: x.name, value: RB.fmt.money(x.price), go: false, right: cs.room === x.id ? RB.icon('check') : null, onclick: function () { cs.room = x.id; save(x.id).then(build); build(); } })); });
        l.appendChild(RB.row({ title: t('room_none'), sub: RBL.runFee(r) ? t('base_fee') + ' ' + RB.fmt.money(RBL.runFee(r)) : '', go: false, right: !cs.room ? RB.icon('check') : null, onclick: function () { cs.room = null; save('').then(build); build(); } }));
        box.appendChild(l);
      }
      if (RBL.extras(r).length) {
        box.appendChild(RB.secT(t('extras_title')));
        var xl = h('div', { class: 'list' }), q = Object.assign({}, cs.extras || {});
        RBL.extras(r).forEach(function (x) {
          var n = Math.floor(+q[x.id] || 0);
          function set(v) { v = Math.max(0, Math.min(20, v)); var o = Object.assign({}, q); if (v) o[x.id] = v; else delete o[x.id]; cs.extras = o; save(undefined, o).then(build); build(); }
          xl.appendChild(h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, x.name), h('span', null, RB.fmt.money(x.price))),
            h('button', { type: 'button', class: 'ib', 'aria-label': '-', onclick: function () { set(n - 1); } }, '−'),
            h('b', { class: 'xq', style: 'min-width:24px;text-align:center' }, String(n)),
            h('button', { type: 'button', class: 'ib', 'aria-label': '+', onclick: function () { set(n + 1); } }, '+')));
        });
        box.appendChild(xl);
      }
      box.appendChild(h('p', { class: 'sm', style: 'text-align:center' }, t('due_total', RB.fmt.money(RBL.dueOf(r, cs)))));
    }
    ctl = RB.sheet({ title: RB.fullName(m), content: box, full: true });
    ctl.refresh = build; build();
  };

  /* riassunto prezzi: quota base, sistemazioni, extra */
  RB.feeSummary = function (r) {
    var bits = [];
    if (RBL.runFee(r)) bits.push((RBL.rooms(r).length ? t('base_fee') + ' ' : '') + RB.fmt.money(RBL.runFee(r)));
    RBL.rooms(r).forEach(function (x) { bits.push(x.name + ' ' + RB.fmt.money(x.price)); });
    if (RBL.extras(r).length) bits.push(RBL.extras(r).map(function (x) { return x.name + ' ' + RB.fmt.money(x.price); }).join(', '));
    return bits.join(' · ') || t('no_fee');
  };
  /* importo di una persona, rate con scadenza e causale del bonifico (con copia) */
  RB.feeRows = function (r, sg) {
    var pi = (RB.S.d.settings && RB.S.d.settings.payment_info) || {}, me = RB.mem(sg.member_id) || RB.S.me, sc = RBL.schedule(r, sg), rm = RBL.roomOf(r, sg.room), rows = [];
    var parts = [];
    if (rm) parts.push(rm.name + ' ' + RB.fmt.money(rm.price));
    else if (RBL.runFee(r)) parts.push(t('base_fee') + ' ' + RB.fmt.money(RBL.runFee(r)));
    if (sg.passengers) parts.push('+1 ' + t('passenger'));
    RBL.extras(r).forEach(function (x) { var q = Math.floor(+((sg.extras || {})[x.id]) || 0); if (q > 0) parts.push(x.name + ' x' + q); });
    rows.push(RB.row({ title: t('my_quota'), sub: parts.join(' · '), value: RB.fmt.money(sc.due), go: false }));
    var tpl = r.causale || pi.causale || '', many = sc.rows.length > 1, bank = (pi.methods || []).indexOf('bonifico') >= 0;
    if (many && tpl && !/\{rata\}/.test(tpl)) tpl += ' {rata}';
    sc.rows.forEach(function (x, i) {
      var cz = RBL.causale(tpl, { run: r.title, cognome: me.last_name, nome: me.first_name, rata: many ? t('rate_k', i + 1, sc.rows.length) : '' });
      rows.push(RB.row({ title: (many ? t('rate_k', i + 1, sc.rows.length) + ' · ' : '') + RB.fmt.money(x.amount), sub: (x.due_on ? t('by_date', RB.fmt.full(x.due_on)) : t('plan_single')) + (bank && cz ? ' · ' + t('causale') + ': ' + cz : ''), go: false,
        right: bank && cz ? h('button', { type: 'button', class: 'btn ghost sm2', 'aria-label': t('copy'), onclick: function () { RB.copy(cz).then(function () { RB.toast(t('copied')); }); } }, RB.icon('copy')) : null }));
    });
    return rows;
  };

  /* sistemazioni (prezzi per persona) e piano di pagamento: tutto deciso dall'organizzazione */
  RB.planText = function (r) {
    var ins = (r.installments || []);
    if (!ins.length) return t('plan_single');
    var today = new Date().toISOString().slice(0, 10);
    return ins.map(function (x) { var d = String(x.due_on).slice(0, 10); return t('plan_row', +x.pct, RB.fmt.full(d)) + (d < today ? ' (' + t('rate_expired') + ')' : ''); }).join(' · ');
  };
  var PRESETS = ['rp_1', 'rp_2', 'rp_3', 'rp_4'];
  function newRoomId() { return 'r' + Math.random().toString(36).slice(2, 8); }
  RB.payEditor = function (ST, done) {
    var causale = ST.causale || '', rooms = ST.rooms.map(function (x) { return Object.assign({}, x); }), extras = ST.extras.map(function (x) { return Object.assign({}, x); }), inst = ST.inst.map(function (x) { return Object.assign({}, x); }), box = h('div'), ctl;
    function sum() { return Math.round(inst.reduce(function (a, x) { return a + (parseFloat(String(x.pct).replace(',', '.')) || 0); }, 0) * 100) / 100; }
    function even() {
      var n = inst.length, base = Math.floor(10000 / n) / 100, i, acc = 0;
      for (i = 0; i < n; i++) { var v = i === n - 1 ? Math.round((100 - acc) * 100) / 100 : base; acc += v; inst[i].pct = String(v); }
    }
    function build() {
      RB.clear(box);
      box.appendChild(RB.secT(t('rooms_title')));
      box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('rooms_help')));
      var l = h('div', { class: 'list' });
      rooms.forEach(function (x, i) {
        l.appendChild(h('div', { class: 'row pe-room' },
          h('input', { class: 'pe-name', type: 'text', maxlength: 30, value: x.name, 'aria-label': t('room_name'), placeholder: t('room_name'), oninput: function (e) { x.name = e.target.value; } }),
          h('input', { class: 'pe-price', type: 'number', inputmode: 'decimal', step: '0.01', min: 0, value: x.price, 'aria-label': t('room_price'), placeholder: '€', oninput: function (e) { x.price = e.target.value; } }),
          h('button', { type: 'button', class: 'ib', 'aria-label': t('delete'), onclick: function () { rooms.splice(i, 1); build(); } }, RB.icon('trash'))));
      });
      if (rooms.length) box.appendChild(l);
      var chips = h('div', { class: 'chips', style: 'margin:8px 0' });
      if (rooms.length < 8) {
        PRESETS.forEach(function (k) { if (!rooms.some(function (x) { return x.name === t(k); })) chips.appendChild(h('button', { type: 'button', class: 'kchip pe-preset', onclick: function () { rooms.push({ id: newRoomId(), name: t(k), price: '' }); build(); } }, '+ ' + t(k))); });
        chips.appendChild(h('button', { type: 'button', class: 'kchip pe-other', onclick: function () { rooms.push({ id: newRoomId(), name: '', price: '' }); build(); } }, '+ ' + t('room_other')));
      }
      box.appendChild(chips);

      box.appendChild(RB.secT(t('extras_title')));
      box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('extras_help')));
      var el = h('div', { class: 'list' });
      extras.forEach(function (x, i) {
        el.appendChild(h('div', { class: 'row pe-extra' },
          h('input', { class: 'pe-ename', type: 'text', maxlength: 30, value: x.name, 'aria-label': t('room_name'), placeholder: t('room_name'), oninput: function (e) { x.name = e.target.value; } }),
          h('input', { class: 'pe-eprice', type: 'number', inputmode: 'decimal', step: '0.01', min: 0, value: x.price, 'aria-label': t('room_price'), placeholder: '€', oninput: function (e) { x.price = e.target.value; } }),
          h('button', { type: 'button', class: 'ib', 'aria-label': t('delete'), onclick: function () { extras.splice(i, 1); build(); } }, RB.icon('trash'))));
      });
      if (extras.length) box.appendChild(el);
      var echips = h('div', { class: 'chips', style: 'margin:8px 0' });
      if (extras.length < 8) {
        ['xp_1', 'xp_2', 'xp_3'].forEach(function (k) { if (!extras.some(function (x) { return x.name === t(k); })) echips.appendChild(h('button', { type: 'button', class: 'kchip pe-xpreset', onclick: function () { extras.push({ id: newRoomId(), name: t(k), price: '' }); build(); } }, '+ ' + t(k))); });
        echips.appendChild(h('button', { type: 'button', class: 'kchip pe-xother', onclick: function () { extras.push({ id: newRoomId(), name: '', price: '' }); build(); } }, '+ ' + t('room_other')));
      }
      box.appendChild(echips);

      box.appendChild(RB.secT(t('pay_plan')));
      box.appendChild(RB.seg([{ v: 'one', label: t('pay_one') }, { v: 'rates', label: t('pay_rates') }], inst.length ? 'rates' : 'one', function (v) {
        if (v === 'one') inst = []; else if (!inst.length) { inst = [{ due_on: '', pct: '50' }, { due_on: '', pct: '50' }]; }
        build();
      }));
      if (inst.length) {
        var rl = h('div', { class: 'list', style: 'margin-top:12px' });
        inst.forEach(function (x, i) {
          rl.appendChild(h('div', { class: 'row pe-rate' },
            h('input', { class: 'pe-date', type: 'date', value: x.due_on, 'aria-label': t('rate_date'), oninput: function (e) { x.due_on = e.target.value; } }),
            h('input', { class: 'pe-pct', type: 'number', inputmode: 'decimal', step: '0.01', min: 0, max: 100, value: x.pct, 'aria-label': '%', oninput: function (e) { x.pct = e.target.value; tot.textContent = t('rates_sum', sum()); tot.className = 'sm' + (Math.abs(sum() - 100) > 0.01 ? ' err-t' : ''); } }),
            h('span', null, '%'),
            inst.length > 2 ? h('button', { type: 'button', class: 'ib', 'aria-label': t('delete'), onclick: function () { inst.splice(i, 1); build(); } }, RB.icon('trash')) : null));
        });
        box.appendChild(rl);
        var tot = h('div', { class: 'sm' + (Math.abs(sum() - 100) > 0.01 ? ' err-t' : ''), style: 'padding:6px 8px' }, t('rates_sum', sum()));
        box.appendChild(tot);
        var row = h('div', { class: 'chips' });
        if (inst.length < 6) row.appendChild(h('button', { type: 'button', class: 'kchip pe-addrate', onclick: function () { inst.push({ due_on: '', pct: '' }); even(); build(); } }, '+ ' + t('add_rate')));
        row.appendChild(h('button', { type: 'button', class: 'kchip pe-even', onclick: function () { even(); build(); } }, t('rate_even')));
        box.appendChild(row);
      }
      box.appendChild(RB.secT(t('run_causale')));
      var cin = RB.input('pe-causale', causale, { max: 120, ph: t('run_causale_ph') }); cin.addEventListener('input', function () { causale = cin.value; });
      box.appendChild(h('div', { class: 'list' }, RB.field(t('causale'), cin)));
      box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('causale_help')));
    }
    ctl = RB.sheet({ title: t('pay_setup'), content: box, full: true, leftLabel: t('cancel'),
      right: { label: t('done'), fn: function () {
        var seen = {};
        for (var i = 0; i < rooms.length; i++) {
          var pr = parseFloat(String(rooms[i].price).replace(',', '.'));
          if (!rooms[i].name.trim() || !isFinite(pr) || pr < 0 || pr > 9999 || seen[rooms[i].name.trim().toLowerCase()]) { RB.toast(t('e_rooms'), 'err'); return; }
          seen[rooms[i].name.trim().toLowerCase()] = 1;
        }
        var seenX = {};
        for (var j = 0; j < extras.length; j++) {
          var xp = parseFloat(String(extras[j].price).replace(',', '.')), nm = extras[j].name.trim().toLowerCase();
          if (!nm || !isFinite(xp) || xp < 0 || xp > 9999 || seenX[nm]) { RB.toast(t('e_rooms'), 'err'); return; }
          seenX[nm] = 1;
        }
        if (inst.length && (Math.abs(sum() - 100) > 0.01 || inst.some(function (x) { return !x.due_on || !(parseFloat(String(x.pct).replace(',', '.')) > 0); }))) { RB.toast(t('e_rates'), 'err'); return; }
        ST.rooms = rooms; ST.extras = extras; ST.inst = inst; ST.causale = causale.trim(); ctl.close(true); if (done) done();
      } } });
    ctl.refresh = null; build();
  };

  RB.runForm = function (id, opts) {
    var seed = opts && opts.seed, auto;
    var r = seed ? seed : id ? RB.run(id) : null;
    if (r && !seed && opts && opts.clone) r = Object.assign({}, r, { id: null, status: 'programmato', run_date: nextSunday9(), km: r.km, formation: [], formation_published: false, title: r.title });
    var ST = { causale: r ? r.causale || '' : '', rooms: r ? RBL.rooms(r).map(function (x) { return { id: x.id, name: x.name, price: String(x.price) }; }) : [], extras: r ? RBL.extras(r).map(function (x) { return { id: x.id, name: x.name, price: String(x.price) }; }) : [], inst: r && !(opts && opts.clone) ? (r.installments || []).map(function (x) { return { due_on: String(x.due_on).slice(0, 10), pct: String(x.pct) }; }) : [], days: r ? RBL.runDays(r) : 1, day: 1, dismissed: {}, dismissedOver: {}, kmBase: r && r.km != null ? String(r.km) : '', pub: !!(r && r.route_public), starter: r ? r.starter_id || null : null, dayStarts: Object.assign({}, r && r.day_starts), rl: {} };
    var meeting = r ? (r.meeting || (r.meeting_point ? { name: '', addr: r.meeting_point, kind: 'altro' } : null)) : null;
    var dest = r ? (r.dest || (r.destination ? { name: '', addr: r.destination, kind: 'altro' } : null)) : null;
    var stops = r && r.stops ? r.stops.map(function (s) { return { time: s.time || '', name: s.name || '', addr: s.addr || '', kind: s.kind || 'altro', lat: s.lat, lng: s.lng, day: parseInt(s.day, 10) || 1, end: !!s.end }; }) : [];
    var diff = r ? r.difficulty : 'media', status = r ? r.status : 'programmato', nav = RBL.navTool(r && r.nav_tool);
    /* Run nuovo o in bozza: si salva in bozza (solo direttivo) e si pubblica con il tasto in fondo */
    var draftMode = !r || !r.id || r.status === 'bozza', wasPublic = !!(r && r.id && r.status !== 'bozza');
    ST.check = !!(r && r.id && r.status === 'bozza'); ST.dateNeed = false; ST.verify = [];
    var box = h('div', null), panel = h('div'), tabs = h('div'), durBox = h('div'), kmInfo = h('div'), routed = {};

    function snapshot() { return { meeting: meeting, dest: dest, days: ST.days, stops: stops.map(function (s) { return s; }) }; }
    function dayKmOf(d) { return routed[d] != null ? routed[d] : RBL.dayKm(snapshot(), ST.days > 1 ? d : undefined); }
    /* km totali calcolati dalle tappe (su strada se possibile); senza coordinate resta il valore già salvato o incollato */
    function syncKm() {
      var k = RBL.runKm(snapshot(), routed);
      if (kmInput) kmInput.value = k != null ? k : ST.kmBase;
    }
    var kmSeq = 0, kmTimer = null;
    function autoRoad() {
      var my = ++kmSeq;
      clearTimeout(kmTimer);
      kmTimer = setTimeout(function () {
        RB.geo.runKm(snapshot()).then(function (x) {
          if (my !== kmSeq) return;
          var warn = RBL.kmWarn(dayKmOf(ST.day));
          routed = x.byDay; syncKm(); drawKm();
          if (warn !== RBL.kmWarn(dayKmOf(ST.day))) drawPanel();
        });
      }, 500);
    }
    function endStop(d) { var i; for (i = 0; i < stops.length; i++) if (stops[i].end && stops[i].day === d) return stops[i]; return null; }
    function setEnd(d, p) {
      var e = endStop(d);
      if (!p) { if (e) stops.splice(stops.indexOf(e), 1); return; }
      if (e) { e.name = p.name; e.addr = p.addr; e.kind = p.kind; e.lat = p.lat; e.lng = p.lng; }
      else stops.push({ time: '', name: p.name, addr: p.addr, kind: p.kind, lat: p.lat, lng: p.lng, day: d, end: true });
    }
    function setDays(n) {
      n = Math.max(1, Math.min(30, n));
      if (n < ST.days) {
        stops = stops.filter(function (s) { return s.day <= n && !(s.end && s.day >= n); });
      }
      ST.days = n; if (ST.day > n) ST.day = n; routed = {};
      drawAll();
    }
    function addDayAfterEnd() {
      /* il vecchio arrivo finale diventa l'arrivo della giornata, la nuova destinazione va scelta */
      var d = ST.days;
      if (d >= 14) return;
      if (dest) setEnd(d, dest);
      dest = null; ST.days = d + 1; ST.day = d + 1; routed = {};
      drawAll();
    }
    function endOfDayCheck(d) {
      /* a fine tappa: ricordare che forse conviene pensare al giorno dopo; sopra i 500 km lo dice chiaramente */
      var km = dayKmOf(d), over = RBL.kmWarn(km);
      if (d !== ST.days || ST.days >= 30 || (over ? ST.dismissedOver[d] : ST.dismissed[d])) return;
      RB.ask({ title: t('end_day_title', d), msg: over ? t('km_warn', d, km) + ' ' + t('end_day_q') : (km ? t('end_day_km', km) + ' ' : '') + t('end_day_q'), ok: t('end_day_yes'), no: t('end_day_no') }).then(function (yes) {
        ST.dismissed[d] = true; if (over) ST.dismissedOver[d] = true;
        if (yes) addDayAfterEnd(); else drawPanel();
      });
    }
    function changedAll() { routed = {}; drawPanel(); drawKm(); syncKm(); drawNeed(); autoRoad(); }

    /* ---------- campi da completare e programma incollato ---------- */
    var needBox = h('div', { id: 'rf-need' });
    function missing() {
      var m = RBL.runMissing({ title: RB.val('rf-title'), run_date: RB.val('rf-dt'), meeting: meeting });
      if (ST.dateNeed && m.indexOf('date') < 0) m.splice(1, 0, 'date');
      return m;
    }
    function drawNeed() {
      RB.clear(needBox);
      ['rf-title', 'rf-dt'].forEach(function (id, k) { var el = box.querySelector('#' + id); if (el && el.parentNode) el.parentNode.classList.toggle('need', ST.check && missing().indexOf(k ? 'date' : 'title') >= 0); });
      if (!ST.check) return;
      var miss = missing(), adv = dest ? [] : ['dest'];
      if (!miss.length && !adv.length && !ST.verify.length) return;
      var b = h('div', { class: 'banner wa', style: 'margin-bottom:12px' });
      if (miss.length) b.appendChild(h('div', null, h('b', null, t('need_t')), ' ', miss.map(function (k) { return t('need_' + k); }).join(', ')));
      if (adv.length) b.appendChild(h('div', { class: 'sm' }, t('advice_list', adv.map(function (k) { return t('need_' + k); }).join(', '))));
      if (ST.verify.length) b.appendChild(h('div', { class: 'sm', style: 'margin-top:4px' }, h('b', null, t('verify_t')), ' ', ST.verify.join(' · ')));
      needBox.appendChild(b);
    }
    function formHasData() { return !!(RB.val('rf-title') || meeting || dest || stops.length); }
    function openPaste() {
      var ta = h('textarea', { id: 'pg-text', rows: 10, maxlength: 8000, placeholder: t('pg_ph'), style: 'min-height:180px' });
      var file = h('input', { type: 'file', id: 'pg-file', accept: '.xlsx,.xls,.ods,.csv,.docx,.txt', style: 'display:none', onchange: function (e) {
        var f = e.target.files && e.target.files[0]; e.target.value = '';
        if (!f) return;
        RB.xls.programText(f).then(function (txt) { ta.value = String(txt || '').slice(0, 8000); RB.toast(t('pg_file_ok')); },
          function (err) { RB.toast(err && err.message === 'doc-old' ? t('pg_file_doc') : t('pg_file_err'), 'err'); });
      } });
      var box2 = h('div', null,
        h('p', { class: 'sm', style: 'padding:0 6px 8px' }, t('pg_help')),
        h('div', { class: 'list' }, h('label', { class: 'field' }, ta)),
        h('button', { type: 'button', class: 'btn sec', id: 'pg-pick', style: 'margin-top:10px', onclick: function () { file.click(); } }, RB.icon('file'), t('pg_file')),
        h('p', { class: 'sm', style: 'padding:4px 6px 0' }, t('pg_file_help')), file,
        h('button', { type: 'button', class: 'btn pri', id: 'pg-go', style: 'margin-top:14px', onclick: function () {
          var txt = ta.value.trim();
          if (!txt) { RB.toast(t('pg_empty'), 'err'); return; }
          var P = RBL.parseProgram(txt);
          if (!P.found.length) { RB.toast(t('pg_none'), 'err'); return; }
          (formHasData() ? RB.ask({ title: t('pg_title'), msg: t('pg_replace'), ok: t('pg_go') }) : Promise.resolve(true)).then(function (y) {
            if (!y) return;
            pc.close(true); applyProgram(P);
          });
        } }, t('pg_go')));
      var pc = RB.sheet({ title: t('pg_title'), content: box2, full: true, leftLabel: t('cancel') });
    }
    function setVal(id, v) { var el = document.getElementById(id); if (el && v !== '' && v != null) el.value = v; }
    /* luogo scritto nel programma -> luogo sulla mappa (ricerca OpenStreetMap, una richiesta al secondo); se non si trova resta il nome */
    function findPlace(q, kind) {
      var known = /harley|h-?d\s*store|pontina\s*583/i.test(q) ? RBL.HD_STORE : /\bfungo\b/i.test(q) ? RBL.FUNGO : null;
      if (known) return Promise.resolve(Object.assign({}, known));
      var name = q.split(',')[0].trim();
      return RB.geo.search(q).then(function (list) { return list[0] || null; }, function () { return null; }).then(function (g) {
        ST.verify.push(g ? name : name + ' (' + t('pg_not_found') + ')');
        return g ? { name: name, addr: g.addr || g.name || '', kind: kind || 'altro', lat: g.lat, lng: g.lng } : { name: q, addr: '', kind: kind || 'altro' };
      }).then(function (p) { return new Promise(function (res) { setTimeout(function () { res(p); }, 1100); }); });
    }
    function applyProgram(P) {
      ST.check = true; ST.verify = [];
      setVal('rf-title', P.title);
      if (P.date) { setVal('rf-dt', P.date + 'T' + (P.time || '09:00')); ST.dateNeed = false; if (!P.time) ST.verify.push(t('pg_v_time')); }
      else ST.dateNeed = true;
      if (P.km) ST.kmBase = String(P.km);
      setVal('rf-fee', P.fee); setVal('rf-max', P.max); setVal('rf-until', P.until);
      if (P.url && !RB.val('rf-url')) setVal('rf-url', P.url);
      if (P.notes) { var de = document.getElementById('rf-desc'); if (de) de.value = (de.value.trim() ? de.value.trim() + '\n\n' : '') + P.notes; if (de) de.value = de.value.slice(0, 1500); }
      if (P.difficulty) { diff = P.difficulty; Array.prototype.forEach.call(diffSeg.children, function (c) { c.classList.toggle('on', c.getAttribute('data-v') === diff); }); }
      if (P.until || P.max || P.url || P.notes || P.difficulty) { moreOpen = true; showMore(); }
      ST.days = Math.max(1, Math.min(30, P.days || 1)); ST.day = 1; routed = {};
      meeting = null; dest = null; stops = [];
      drawAll();
      var places = (P.meeting ? 1 : 0) + (P.dest ? 1 : 0) + P.stops.length;
      if (places) RB.toast(t('pg_places'));
      var chain = Promise.resolve();
      if (P.meeting) chain = chain.then(function () { return findPlace(P.meeting.q, P.meeting.kind).then(function (p) { meeting = p; }); });
      P.stops.forEach(function (x) { chain = chain.then(function () { return findPlace(x.q, x.kind).then(function (p) { stops.push(Object.assign(p, { time: x.time || '', day: Math.min(x.day || 1, ST.days), end: !!x.end })); }); }); });
      if (P.dest) chain = chain.then(function () { return findPlace(P.dest.q, P.dest.kind).then(function (p) { dest = p; }); });
      chain.then(function () {
        if (box.isConnected) { drawAll(); drawNeed(); RB.toast(t('pg_done', P.found.length)); }
      });
      drawNeed();
    }

    /* percorso condiviso da Google Maps per il giorno d: partenza (solo giorno 1), tappe, arrivo del giorno */
    function applyGmaps(route, link, d) {
      var x = RBL.gmapsToRun(route, 40 - stops.filter(function (s) { return s.day !== d || s.end; }).length);
      if (!x) return;
      stops = stops.filter(function (s) { return s.day !== d || s.end; });
      if (d === 1 && x.meeting) meeting = x.meeting;
      else if (d > 1 && x.meeting) x.stops.unshift(x.meeting);
      x.stops.forEach(function (p) { stops.push({ time: '', name: p.name, addr: p.addr, kind: p.kind || 'altro', lat: p.lat, lng: p.lng, day: d, end: false }); });
      if (d === ST.days) dest = x.dest; else setEnd(d, x.dest);
      var u = document.getElementById('rf-url'); if (u && !u.value.trim()) u.value = link;
      changedAll();
      RB.toast(t('gm_done', route.points.length) + (x.dropped ? ' · ' + t('gm_dropped', x.dropped) : ''));
    }
    RB.runFormGmaps = function (text) { RB.gmapsImport({ text: text, onApply: function (rt, link) { applyGmaps(rt, link, ST.day); } }); };
    function drawPanel() {
      RB.clear(panel);
      var d = ST.day, multi = ST.days > 1, last = d === ST.days;
      /* il percorso del giorno come una linea: ritrovo (o partenza dal pernottamento), tappe, arrivo del giorno o destinazione */
      var start = !multi || d === 1
        ? { label: t('meeting'), kinds: ['area', 'bar', 'altro'], withFungo: true, get: function () { return meeting; }, set: function (p) { meeting = p; }, need: ST.check && !meeting, time: d === 1 ? (fields.querySelector('#rf-dt').value || '').slice(11, 16) : '' }
        : { label: t('day_start'), get: function () { return endStop(d - 1) || meeting; }, time: ST.dayStarts[String(d)] || '' };
      var end = last
        ? { label: t('destination'), kinds: RBL.PLACE_KINDS, get: function () { return dest; }, set: function (p) { dest = p; }, need: ST.check && !dest, changed: function () { changedAll(); endOfDayCheck(d); } }
        : { label: t('day_end', d), kinds: ['hotel', 'agri', 'ristorante', 'altro', 'area', 'hd', 'bar'], get: function () { return endStop(d); }, set: function (p) { setEnd(d, p); } };
      panel.appendChild(RB.routeLine({ day: d, days: ST.days, title: multi ? t('day_n', d) : t('stops'), mode: ST.rl, all: function () { return stops; }, start: start, end: end, changed: changedAll }));
      var km = dayKmOf(d);
      if (RBL.kmWarn(km)) {
        var wb = h('div', { class: 'banner wa' }, t('km_warn', d, km));
        if (last && ST.days < 30) wb.appendChild(h('button', { type: 'button', class: 'btn sec sm2', style: 'margin-top:8px;display:block', onclick: addDayAfterEnd }, RB.icon('plus'), t('end_day_yes')));
        panel.appendChild(wb);
      }
      /* altri modi di riempire il giorno: percorso di Google Maps o file GPX */
      panel.appendChild(RB.secT(t('rl_other')));
      panel.appendChild(h('div', { class: 'list' },
        RB.row({ lead: RB.icon('route'), title: t('gm_title'), sub: t('gm_sub'), id: 'rf-gmaps',
          onclick: function () { RB.gmapsImport({ onApply: function (rt, link) {
            var has = (d === 1 && meeting) || dest || stops.some(function (s) { return s.day === d; });
            if (!has) { applyGmaps(rt, link, d); return; }
            RB.ask({ title: t('gm_title'), msg: t('gm_replace'), ok: t('gm_apply'), no: t('cancel') }).then(function (y) { if (y) applyGmaps(rt, link, d); });
          } }); } }),
        RB.row({ lead: RB.icon('file'), title: t('rl_gpx'), sub: t('rl_gpx_sub'), id: 'rf-gpx', onclick: function () { RB.gpxPick(function (g) { g.stops.forEach(function (p) { if (stops.length < 40) stops.push({ time: '', name: p.name, addr: '', kind: 'altro', lat: p.lat, lng: p.lng, day: d, end: false }); }); if (g.km) ST.kmBase = String(g.km); changedAll(); RB.toast(t('x2_gpx_ok', g.stops.length)); }); } })));
    }
    function drawKm() {
      RB.clear(kmInfo);
      var d, parts = [];
      for (d = 1; d <= ST.days; d++) { var k = dayKmOf(d); if (k != null) parts.push((ST.days > 1 ? t('day_n', d) + ': ' : '') + (routed[d] != null ? '' : '~') + k + ' km'); }
      kmInfo.appendChild(h('div', { class: 'sm', id: 'rf-kminfo', style: 'padding:6px 8px' }, RBL.runKm(snapshot(), routed) != null ? (ST.days > 1 ? parts.join(' · ') + ' · ' : '') + t('km_auto_help') : t('km_unknown')));
    }
    function drawTabs() {
      RB.clear(tabs); RB.clear(durBox);
      durBox.appendChild(h('div', { class: 'list' }, h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, t('days_count'))),
        h('button', { type: 'button', class: 'ib', id: 'rf-dm', 'aria-label': '-', onclick: function () { setDays(ST.days - 1); } }, '−'),
        h('b', { id: 'rf-days', style: 'min-width:24px;text-align:center' }, String(ST.days)),
        h('button', { type: 'button', class: 'ib', id: 'rf-dp', 'aria-label': '+', onclick: function () { setDays(ST.days + 1); } }, '+'))));
      /* dal secondo giorno: orario di partenza della mattina (se vuoto, stessa ora del primo giorno) */
      if (ST.days > 1 && ST.day > 1) {
        var dsv = ST.dayStarts[String(ST.day)] || '';
        durBox.appendChild(h('div', { class: 'list', style: 'margin-top:8px' }, RB.field(t('day_start_n', ST.day),
          h('input', { type: 'time', id: 'rf-ds', '.value': dsv, placeholder: (RB.val('rf-dt') || '').slice(11, 16), oninput: function (e) { if (e.target.value) ST.dayStarts[String(ST.day)] = e.target.value; else delete ST.dayStarts[String(ST.day)]; drawPanel(); } }))));
      }
      if (ST.days > 1) {
        var bar = h('div', { class: 'kbar' }), d;
        for (d = 1; d <= ST.days; d++) (function (n) {
          bar.appendChild(h('button', { type: 'button', class: 'kchip' + (n === ST.day ? ' on' : ''), 'data-day': n, onclick: function () { ST.day = n; ST.rl = {}; drawTabs(); drawPanel(); } }, t('day_n', n)));
        })(d);
        tabs.appendChild(bar);
      }
    }
    function drawAll() { drawTabs(); drawPanel(); drawKm(); syncKm(); autoRoad(); }

    var kmInput = RB.input('rf-km', ST.kmBase, { type: 'number' });
    kmInput.readOnly = true; kmInput.tabIndex = -1;
    var payHold = h('div');
    function drawPay() {
      RB.clear(payHold);
      var bits = [];
      if (ST.rooms.length) bits.push(ST.rooms.length + ' ' + t('rooms_n'));
      if (ST.extras.length) bits.push(ST.extras.length + ' ' + t('extras_n'));
      bits.push(ST.inst.length ? ST.inst.length + ' ' + t('rates_n') : t('plan_single'));
      payHold.appendChild(RB.row({ title: t('pay_setup'), sub: bits.join(' · '), id: 'rf-pay', onclick: function () { RB.payEditor(ST, drawPay); } }));
    }
    var fields = h('div', { class: 'list' },
      RB.field(t('f_title'), RB.input('rf-title', r ? r.title : '', { ph: t('f_title_ph'), max: 80 })),
      RB.field(t('f_datetime'), RB.input('rf-dt', r ? (r.run_date ? RB.localInput(r.run_date) : '') : RB.localInput(nextSunday9()), { type: 'datetime-local' })),
      RB.field(t('km_total_auto'), kmInput),
      RB.field(t('run_fee') + ' (€)', RB.input('rf-fee', r && r.fee != null ? r.fee : '', { type: 'number', mode: 'decimal', step: '0.01', min: 0, ph: t('run_fee_ph') })),
      payHold);
    drawPay();
    /* incaricato della partenza: oltre a Direttore e Vice, un socio scelto può far partire il Run */
    var starterHold = h('div');
    function drawStarter() {
      RB.clear(starterHold);
      var sm = ST.starter ? RB.mem(ST.starter) : null;
      starterHold.appendChild(RB.row({ lead: RB.icon('moto'), title: t('starter'), sub: sm ? RB.fullName(sm) : t('starter_none'), id: 'rf-starter',
        onclick: function () { RB.pickMember({ title: t('starter'), list: function () { return RB.members().filter(function (m) { return m.active; }); }, mark: function (m) { return m.id === ST.starter; }, onPick: function (m) { ST.starter = m.id; drawStarter(); } }); } }));
      starterHold.appendChild(h('p', { class: 'sm', style: 'padding:0 14px 10px' }, t('starter_help'), sm ? h('button', { type: 'button', class: 'lnk', id: 'rf-starter-x', onclick: function () { ST.starter = null; RB.feel('tap'); drawStarter(); } }, t('starter_clear')) : null));
    }
    drawStarter();
    var more = h('div', { class: 'more' }), moreOpen = !!(r && r.id) || !!(opts && opts.clone);
    more.appendChild(h('div', { class: 'list' },
      starterHold,
      RB.field(t('signup_until'), RB.input('rf-until', r && r.signup_until && !(opts && opts.clone) ? RB.localInput(r.signup_until) : '', { type: 'datetime-local' })),
      RB.field(t('max_places'), RB.input('rf-max', r && r.max_participants != null ? r.max_participants : '', { type: 'number', mode: 'numeric', min: 1, ph: t('no_limit') })),
      RB.field(t('route_link'), RB.input('rf-url', r ? r.route_url : '', { type: 'url', ph: 'https://' }))));
    if (draftMode) box.appendChild(h('div', { class: 'list', style: 'margin-bottom:12px' }, RB.row({ lead: RB.icon('file'), title: t('pg_title'), sub: t('pg_sub'), id: 'rf-paste', onclick: openPaste })));
    box.appendChild(needBox);
    box.appendChild(fields);
    box.appendChild(h('p', { class: 'sm', style: 'padding:6px 8px' }, t('route_org_only')));
    box.appendChild(RB.secT(t('route_title')));
    box.appendChild(durBox); box.appendChild(tabs); box.appendChild(panel); box.appendChild(kmInfo);
    box.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, t('route_public')), h('span', null, t('route_public_help'))), RB.toggle(ST.pub, function (v) { ST.pub = v; }))));
    more.appendChild(RB.secT(t('difficulty')));
    var diffSeg = RB.seg([{ v: 'facile', label: t('diff_facile') }, { v: 'media', label: t('diff_media') }, { v: 'impegnativa', label: t('diff_impegnativa') }], diff, function (v) { diff = v; });
    more.appendChild(diffSeg);
    if (wasPublic) { more.appendChild(RB.secT(t('status'))); more.appendChild(RB.seg([{ v: 'programmato', label: t('st_programmato') }, { v: 'annullato', label: t('st_annullato') }, { v: 'concluso', label: t('st_concluso') }], status, function (v) { status = v; })); }
    more.appendChild(RB.secT(t('nav_tool')));
    more.appendChild(RB.seg([{ v: 'google', label: t('nav_google') }, { v: 'none', label: t('nav_none') }], nav, function (v) { nav = v; }));
    more.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('nav_help')));
    more.appendChild(h('div', { class: 'list', style: 'margin-top:14px' }, RB.field(t('f_notes'), h('textarea', { id: 'rf-desc', maxlength: 1500, '.value': r ? r.description || '' : '' }))));
    var moreBtn = h('button', { type: 'button', class: 'btn sec', id: 'rf-more', style: 'margin-top:14px', onclick: function () { moreOpen = !moreOpen; showMore(); } });
    function showMore() { more.style.display = moreOpen ? '' : 'none'; moreBtn.textContent = moreOpen ? t('less_options') : t('more_options'); moreBtn.setAttribute('aria-expanded', moreOpen ? 'true' : 'false'); }
    box.appendChild(moreBtn); box.appendChild(more); showMore();
    if (draftMode) {
      box.appendChild(h('button', { type: 'button', class: 'btn pri', id: 'rf-publish', style: 'margin-top:18px', onclick: function () {
        var miss = missing();
        if (miss.length) { ST.check = true; drawPanel(); drawNeed(); RB.toast(t('pub_missing_l', miss.map(function (k) { return t('need_' + k); }).join(', ')), 'err'); needBox.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
        save('programmato', this);
      } }, t('publish')));
      box.appendChild(h('p', { class: 'sm', style: 'padding:6px 8px' }, t('draft_help')));
    }
    drawAll();
    ['rf-title', 'rf-dt'].forEach(function (id) { var el = fields.querySelector('#' + id); if (el) el.addEventListener('input', function () { if (id === 'rf-dt') { ST.dateNeed = false; if (ST.day === 1) drawPanel(); } drawNeed(); }); });
    drawNeed();
    /* tutti i dati del modulo, senza controlli: servono al salvataggio e alla bozza sul dispositivo */
    function collect(st) {
        var title = RB.val('rf-title'), dtv = RB.val('rf-dt'), url = RB.val('rf-url'), until = RB.val('rf-until'), out = [], d;
        for (d = 1; d <= ST.days; d++) {
          stops.filter(function (s) { return s.day === d && !s.end && (s.name.trim() || s.addr.trim()); }).forEach(function (s) { out.push(stopOut(s)); });
          var e = endStop(d); if (d < ST.days && e && (e.name || e.addr)) out.push(stopOut(e));
        }
        return { id: r ? r.id : null, title: title, run_date: dtv ? new Date(dtv).toISOString() : '', meeting_point: '', destination: '', meeting: meeting, dest: dest, days: ST.days, route_public: ST.pub,
          description: RB.val('rf-desc'), km: RB.val('rf-km'), difficulty: diff, route_url: url, nav_tool: nav, status: st, max_participants: RB.val('rf-max'), fee: RB.val('rf-fee').replace(',', '.'), causale: ST.causale, rooms: ST.rooms.map(function (x) { return { id: x.id, name: x.name.trim(), price: String(x.price).replace(',', '.') }; }), extras: ST.extras.map(function (x) { return { id: x.id, name: x.name.trim(), price: String(x.price).replace(',', '.') }; }), installments: ST.inst.map(function (x) { return { due_on: x.due_on, pct: String(x.pct).replace(',', '.') }; }), starter_id: ST.starter || '', signup_until: until ? new Date(until).toISOString() : '', day_starts: (function () { var o = {}, k; for (k in ST.dayStarts) if (+k >= 2 && +k <= ST.days && ST.dayStarts[k]) o[k] = ST.dayStarts[k]; return o; })(), stops: out };
    }
    function save(st, btn) {
        var title = RB.val('rf-title'), dtv = RB.val('rf-dt');
        if (!title || !dtv) { RB.toast(t('e_dati_mancanti'), 'err'); return; }
        var url = RB.val('rf-url'), until = RB.val('rf-until');
        if (until && new Date(until) > new Date(dtv)) { RB.toast(t('e_until_after'), 'err'); return; }
        if (url && !RB.safeUrl(url)) { RB.toast(t('e_link_non_valido'), 'err'); return; }
        var p = collect(st);
        RB.act(btn || ctl.right, function () { return RB.geo.withTimes(p).then(function (q) { return RB.write('rc_run_save', { p: q }); }); }, st === 'bozza' ? t('draft_saved') : draftMode ? t('published') : t('saved')).then(function (x) {
          if (!x || !x.ok) return;
          auto.done(); ctl.close(true);
          /* Run appena pubblicato: un tocco per avvisare il gruppo WhatsApp del Chapter */
          if (draftMode && st === 'programmato' && (x.id || p.id)) RB.waAskRun(x.id || p.id, title, p.run_date);
        });
    }
    var ctl = RB.sheet({ title: r && r.id ? t('edit_run') : t('new_run'), content: box, full: true, leftLabel: t('cancel'),
      right: { label: draftMode ? t('save_draft') : t('save'), fn: function () { save(draftMode ? 'bozza' : status); } } });
    /* tutto ciò che si scrive resta sul dispositivo finché non si salva: chiudere o perdere la rete non cancella nulla */
    auto = RB.autosave(ctl, { kind: 'form', draft: opts && opts.draft, read: function () { var p = collect(status); return { title: p.title || (p.id ? t('edit_run') : t('new_run')), data: p }; } });
    return ctl;
  };
  function stopOut(s) {
    var o = { time: s.time, name: s.name.trim(), addr: s.addr.trim(), kind: s.kind || 'altro', day: s.day };
    if (RBL.hasCoords(s)) { o.lat = s.lat; o.lng = s.lng; }
    if (s.end) o.end = true;
    return o;
  }

  /* ---------- formazione ---------- */
  var KIND = { road_captain: 'k_rc', affianco: 'k_side', safety: 'k_safety', scopa: 'k_scopa', socio: 'k_socio' };
  RB.formationView = function (fm) {
    var g = h('div', { class: 'fm' });
    fm.forEach(function (s, i) {
      var m = s.member_id ? RB.mem(s.member_id) : null, pass = m ? (RB.signupsOf(RB.ui.fmRun || '').filter(function (x) { return x.member_id === m.id; })[0] || {}).passengers : 0;
      g.appendChild(h('div', { class: 'sl ' + s.kind + (m ? '' : ' empty0') }, h('span', { class: 'n' }, i + 1),
        h('span', { class: 'nm' }, h('small', null, t(KIND[s.kind])), m ? h('b', { class: 'fmn', style: 'font-weight:inherit;cursor:pointer', role: 'button', tabindex: '0', onclick: function (e) { e.stopPropagation(); RB.feel('tap'); RB.memberCard(m); } }, RB.fullName(m) + (pass ? ' +1' : '')) : t('to_assign'))));
    });
    return g;
  };

  RB.formationEditor = function (runId) {
    var r = RB.run(runId); if (!r) return;
    var slots = (r.formation || []).map(function (s) { return { kind: s.kind, member_id: s.member_id || null }; }), publish = !!r.formation_published;
    var box = h('div', { class: 'fe' }), prev = h('div'), listBox = h('div', { class: 'list' });
    RB.ui.fmRun = runId;
    function used() { var o = {}; slots.forEach(function (s) { if (s.member_id) o[s.member_id] = 1; }); return o; }
    function draw() {
      RB.clear(listBox); RB.clear(prev);
      if (!slots.length) listBox.appendChild(h('div', { class: 'empty', style: 'padding:24px' }, t('fm_empty')));
      slots.forEach(function (s, i) {
        var m = s.member_id ? RB.mem(s.member_id) : null;
        var mv = h('span', { class: 'mv' },
          h('button', { type: 'button', 'aria-label': t('move_up'), disabled: i === 0, onclick: function (e) { e.stopPropagation(); swap(i, i - 1); } }, RB.icon('up')),
          h('button', { type: 'button', 'aria-label': t('move_down'), disabled: i === slots.length - 1, onclick: function (e) { e.stopPropagation(); swap(i, i + 1); } }, RB.icon('down')));
        listBox.appendChild(RB.row({ lead: h('span', { class: 'pos' }, i + 1), title: m ? RB.fullName(m) : t('to_assign'), sub: null, go: false,
          right: h('span', { style: 'display:flex;gap:8px;align-items:center' }, h('span', { class: 'tag ' + s.kind }, t(KIND[s.kind])), mv),
          onclick: function () { slotMenu(i); } }));
      });
      if (slots.length) prev.appendChild(RB.secT(t('preview'))), prev.appendChild(h('div', { class: 'list' }, RB.formationView(slots)));
    }
    function swap(a, b) { var x = slots[a]; slots[a] = slots[b]; slots[b] = x; RB.feel('tap'); draw(); }
    function assign(i) {
      RB.pickMember({ title: t('assign_person'), list: function () { var u = used(); return RB.members().filter(function (m) { return m.active && (!u[m.id] || slots[i].member_id === m.id); }); },
        onPick: function (m) { slots[i].member_id = m.id; draw(); } });
    }
    function slotMenu(i) {
      RB.menu(t('position') + ' ' + (i + 1), [
        { label: t('assign_person'), fn: function () { assign(i); } },
        slots[i].member_id ? { label: t('unassign'), fn: function () { slots[i].member_id = null; draw(); } } : null,
        { label: t('k_rc'), fn: function () { slots[i].kind = 'road_captain'; draw(); } },
        { label: t('k_side'), fn: function () { slots[i].kind = 'affianco'; draw(); } },
        { label: t('k_safety'), fn: function () { slots[i].kind = 'safety'; draw(); } },
        { label: t('k_socio'), fn: function () { slots[i].kind = 'socio'; draw(); } },
        { label: t('k_scopa'), fn: function () { slots[i].kind = 'scopa'; draw(); } },
        { label: t('remove'), danger: true, fn: function () { slots.splice(i, 1); draw(); } }]);
    }
    function addMenu() {
      RB.menu(t('add'), [
        { label: t('add_from_participants'), fn: function () {
          RB.pickMember({ title: t('participants'), multi: true,
            list: function () { var u = used(); return RB.signupsOf(runId).filter(function (s) { return s.status === 'si' && !u[s.member_id]; }).map(function (s) { return RB.mem(s.member_id); }).filter(Boolean); },
            onPick: function (m) { slots.splice(Math.max(0, slots.length - (slots.length && slots[slots.length - 1].kind === 'scopa' ? 1 : 0)), 0, { kind: m.title === 'road_captain' || m.title === 'head_road_captain' ? 'road_captain' : m.title === 'safety' ? 'safety' : 'socio', member_id: m.id }); draw(); } });
        } },
        { label: t('add_anyone'), fn: function () {
          RB.pickMember({ title: t('tab_soci'), multi: true, list: function () { var u = used(); return RB.members().filter(function (m) { return m.active && !u[m.id]; }); },
            onPick: function (m) { slots.push({ kind: 'socio', member_id: m.id }); draw(); } });
        } },
        { label: t('add_safety'), fn: function () { slots.splice(Math.max(0, slots.length - 1), 0, { kind: 'safety', member_id: null }); draw(); } },
        { label: t('add_scopa'), fn: function () { slots.push({ kind: 'scopa', member_id: null }); draw(); } }]);
    }
    function auto() {
      var run = function () {
        var people = RB.signupsOf(runId).filter(function (s) { return s.status === 'si'; }).map(function (s, k) { var m = RB.mem(s.member_id); return m ? { id: m.id, title: m.title, joined_on: m.joined_on, order: k } : null; }).filter(Boolean);
        slots = RBL.autoFormation(people, RB.S.d.settings && RB.S.d.settings.formation); draw(); RB.sound('ok');
      };
      if (slots.length) RB.ask({ title: t('auto_fm'), msg: t('auto_fm_msg'), ok: t('auto_fm') }).then(function (ok) { if (ok) run(); }); else run();
    }
    box.appendChild(h('div', { class: 'sm' }, t('fm_help')));
    box.appendChild(h('div', { style: 'display:flex;gap:8px' },
      h('button', { type: 'button', class: 'btn ghost', style: 'margin-top:6px', onclick: auto }, t('auto_fm')),
      h('button', { type: 'button', class: 'btn ghost', style: 'margin-top:6px', onclick: addMenu }, RB.icon('plus'), t('add'))));
    box.appendChild(RB.secT(t('positions')));
    box.appendChild(listBox);
    box.appendChild(h('div', { class: 'list', style: 'margin-top:14px' }, h('div', { class: 'pass' }, h('span', null, t('fm_publish')), RB.toggle(publish, function (on) { publish = on; }))));
    box.appendChild(prev);
    draw();
    var ctl = RB.sheet({ title: t('formation'), content: box, full: true, leftLabel: t('cancel'),
      right: { label: t('save'), fn: function () {
        RB.act(ctl.right, function () { return RB.write('rc_formation_save', { p_run: runId, p_formation: slots, p_publish: publish }); }, t('saved')).then(function (x) { if (x && x.ok) ctl.close(true); });
      } } });
    return ctl;
  };

  /* formazione tipo del Chapter: i posti fissi con cui nasce ogni Run nuovo */
  RB.FMT_MAX_SAFETY = 4;
  RB.formationTplSheet = function () {
    var cur = (RB.S.d.settings && RB.S.d.settings.formation) || {}, tp = { rc: cur.rc || null, side: cur.side || null, scopa: cur.scopa || null, safety: (cur.safety || []).slice() };
    var list = h('div', { class: 'list', id: 'fmt-list' }), ctl;
    function used() { var o = {}; [tp.rc, tp.side, tp.scopa].concat(tp.safety).forEach(function (id) { if (id) o[id] = 1; }); return o; }
    function pick(title, keep, set) {
      RB.pickMember({ title: title, list: function () { var u = used(); return RB.members().filter(function (m) { return m.active && (!u[m.id] || m.id === keep); }); }, onPick: function (m) { set(m.id); draw(); } });
    }
    function slot(kind, key, i) {
      var id = key === 'safety' ? tp.safety[i] : tp[key], m = id ? RB.mem(id) : null;
      return RB.row({ lead: m ? RB.av(m, 'sm') : RB.icon('user'), title: t(KIND[kind]), sub: m ? RB.fullName(m) : t('fmt_none'), go: false, id: 'fmt-' + key + (key === 'safety' ? '-' + i : ''),
        onclick: function () {
          var set = function (v) { if (key === 'safety') tp.safety[i] = v; else tp[key] = v; };
          if (!id) { pick(t(KIND[kind]), null, set); return; }
          RB.menu(t(KIND[kind]), [{ label: t('assign_person'), fn: function () { pick(t(KIND[kind]), id, set); } },
            { label: t('unassign'), danger: true, fn: function () { if (key === 'safety') tp.safety.splice(i, 1); else tp[key] = null; draw(); } }]);
        } });
    }
    function draw() {
      RB.clear(list);
      list.appendChild(slot('road_captain', 'rc'));
      list.appendChild(slot('affianco', 'side'));
      tp.safety.forEach(function (_, i) { list.appendChild(slot('safety', 'safety', i)); });
      if (tp.safety.length < RB.FMT_MAX_SAFETY) list.appendChild(RB.row({ lead: RB.icon('plus'), title: t('add_safety'), go: false, id: 'fmt-add-safety',
        onclick: function () { pick(t('k_safety'), null, function (v) { tp.safety.push(v); }); } }));
      list.appendChild(slot('scopa', 'scopa'));
    }
    draw();
    var box = h('div', null, h('p', { class: 'sm' }, t('fmt_help')), list);
    ctl = RB.sheet({ title: t('fmt_title'), content: box, full: true, leftLabel: t('cancel'),
      right: { label: t('save'), fn: function () {
        var v = {}; ['rc', 'side', 'scopa'].forEach(function (k) { if (tp[k]) v[k] = tp[k]; }); if (tp.safety.length) v.safety = tp.safety;
        RB.act(ctl.right, function () { return RB.write('rc_settings_save', { p_key: 'formation', p_value: v }); }, t('saved')).then(function (x) { if (x && x.ok) ctl.close(true); });
      } } });
    return ctl;
  };
})();
