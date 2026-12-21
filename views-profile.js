/* Roadbook · quote associative, il mio report, report del Chapter (6.13.0) */
(function () {
  'use strict';
  var RB = window.RB, L = window.RBL, h = RB.h, t = RB.t;

  RB.dues = function () { return (RB.S.pay && RB.S.pay.dues) || []; };
  RB.duesCanEdit = function () { return RB.can('payments_manage'); };
  RB.duesCanSee = function () { return RB.can('payments_manage') || RB.can('reports_view'); };
  function thisYear() { return new Date().getFullYear(); }
  function dateTxt(d) { return new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString(RB.loc(), { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  function money(x) { return RB.fmt.money(x); }
  function paidChip(d) { return d && d.paid_at ? RB.chip(t('du_chip_paid'), 'ok') : RB.chip(t('du_to_pay'), 'wa'); }
  /* importo e pagamento nel sottotitolo: a destra solo il chip, così il nome resta su una riga a 320 px */
  function paidSub(d) { return money(d.amount) + (d.paid_at ? ' · ' + t('du_paid_on', dateTxt(d.paid_at)) + (d.method ? ' · ' + t('m_' + d.method) : '') : ''); }
  /* selettore dell'anno: «Tutti gli anni» facoltativo */
  function yearSelect(id, years, cur, all, on) {
    var opts = all ? [h('option', { value: '' }, t('ar_all_years'))] : [];
    years.forEach(function (y) { opts.push(h('option', { value: String(y), selected: String(cur) === String(y) ? true : null }, String(y))); });
    return RB.field(t('rp_year'), h('select', { id: id, onchange: function (e) { on(e.target.value ? +e.target.value : null); } }, opts));
  }
  function tile(n, lab, id) { return h('div', { class: 'xs', id: id || null }, h('b', { class: 'tn' }, String(n)), h('span', null, lab)); }

  /* ---------- la mia quota (scheda Quote e Profilo) ---------- */
  RB.myDueRow = function (year, go) {
    var d = L.dueFor(RB.dues(), RB.S.me.id, year);
    if (!d) return null;
    return RB.row({ lead: RB.icon('quote'), title: t('du_my', year), sub: paidSub(d), right: paidChip(d), id: 'du-mine',
      onclick: go ? function () { RB.ui.tab = 'quote'; RB.feel('tap'); window.scrollTo(0, 0); RB.render(); } : null, go: !!go });
  };
  /* blocco in cima alla scheda Quote: si vede se c'è una quota o se si gestiscono */
  RB.duesBlock = function (root) {
    var y = thisYear(), row = RB.myDueRow(y, false), see = RB.duesCanSee();
    if (!row && !see) return;
    root.appendChild(RB.secT(t('du_title')));
    var l = h('div', { class: 'list', id: 'du-block' });
    if (row) l.appendChild(row);
    if (see) l.appendChild(RB.row({ lead: RB.icon('soci'), title: t('du_manage'), sub: t('du_manage_d'), id: 'du-open', onclick: function () { RB.duesSheet(); } }));
    root.appendChild(l);
  };

  /* ---------- gestione quote (tesoriere; il resto del Direttivo solo in lettura) ---------- */
  RB.duesSheet = function (year0) {
    var year = year0 || thisYear(), filter = 'all', body = h('div', { id: 'du-sheet' }), edit = RB.duesCanEdit(), ctl;
    function years() {
      var set = {}; set[thisYear()] = 1; set[thisYear() + 1] = 1; set[thisYear() - 1] = 1;
      RB.dues().forEach(function (d) { set[+d.year] = 1; });
      return Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
    }
    function people() {
      var ds = RB.dues().filter(function (d) { return +d.year === year; }), by = {};
      ds.forEach(function (d) { by[d.member_id] = d; });
      var ms = RB.members().filter(function (m) { return m.active !== false || by[m.id]; }).slice().sort(RB.byName);
      return ms.map(function (m) { return { m: m, d: by[m.id] || null }; });
    }
    function draw() {
      RB.clear(body);
      body.appendChild(h('div', { class: 'list' }, yearSelect('du-year', years(), year, false, function (v) { year = v; draw(); })));
      var s = L.duesSummary(RB.dues(), year);
      body.appendChild(h('div', { class: 'xstats', id: 'du-sum', style: 'margin-top:12px' },
        tile(s.paidN, t('du_f_paid') + ' · ' + money(s.paidAmt), 'du-paid'), tile(s.unpaidN, t('du_to_pay') + ' · ' + money(s.unpaidAmt), 'du-unpaid')));
      if (edit) body.appendChild(h('button', { type: 'button', class: 'btn pri', id: 'du-setyear', style: 'margin-top:12px', onclick: function () { setYear(); } }, RB.icon('quote'), t('du_set_year', year)));
      var seg = RB.seg([{ v: 'all', label: t('du_f_all') }, { v: 'due', label: t('du_to_pay') }, { v: 'paid', label: t('du_f_paid') }], filter, function (v) { filter = v; draw(); });
      seg.id = 'du-filter'; seg.style.marginTop = '14px'; body.appendChild(seg);
      var list = h('div', { class: 'list', id: 'du-list', style: 'margin-top:12px' }), rows = people(), n = 0;
      rows.forEach(function (x) {
        if (!x.d && filter !== 'all') return;
        if (filter === 'due' && x.d.paid_at) return;
        if (filter === 'paid' && !x.d.paid_at) return;
        n++;
        list.appendChild(RB.row({ lead: RB.av(x.m, 'sm'), title: RB.fullName(x.m), sub: x.d ? paidSub(x.d) : t('du_none'),
          right: x.d ? paidChip(x.d) : null, cls: 'du-row', go: edit, onclick: edit ? function () { dueEdit(x.m, year, x.d, draw); } : null }));
      });
      if (!s.n && edit) list.appendChild(h('div', { class: 'empty', style: 'padding:18px' }, t('du_empty', year)));
      else if (!n) list.appendChild(h('div', { class: 'empty', style: 'padding:18px' }, t('no_results')));
      body.appendChild(list);
      if (s.n) body.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, RB.row({ lead: RB.icon('file'), title: t('du_export'), id: 'du-xls', go: false, onclick: function () { exportYear(); } })));
    }
    function exportYear() {
      var head = [t('last_name'), t('first_name'), t('du_amount'), t('du_col_status'), t('du_paid_date'), t('du_method')];
      var rows = people().filter(function (x) { return x.d; }).map(function (x) {
        return [x.m.last_name || '', x.m.first_name || '', +x.d.amount || 0, x.d.paid_at ? t('du_chip_paid') : t('du_to_pay'), x.d.paid_at ? dateTxt(x.d.paid_at) : '', x.d.method ? t('m_' + x.d.method) : ''];
      });
      return RB.xls.exportTable(t('du_manage') + ' ' + year, head, rows).then(function () { RB.toast(t('exported')); }, function () { RB.toast(t('e_xls'), 'err'); });
    }
    function setYear() {
      var last = RB.dues().filter(function (d) { return +d.year === year; })[0] || RB.dues().slice().sort(function (a, b) { return b.year - a.year; })[0];
      var inp = RB.input('du-y-amt', last ? String(+last.amount) : '', { type: 'number', mode: 'decimal', min: '0', step: '0.01' });
      var box = h('div', null, h('div', { class: 'list' }, RB.field(t('du_amount'), inp)), h('p', { class: 'sm' }, t('du_set_help')));
      var c = RB.sheet({ title: t('du_set_year', year), content: box, leftLabel: t('cancel'),
        right: { label: t('save'), fn: function () {
          var v = parseFloat(String(inp.value).replace(',', '.'));
          if (!(v > 0) || v > 10000) { RB.toast(t('e_dati_non_validi'), 'err'); return; }
          RB.act(c.right, function () { return RB.rpc('rc_dues_year', { p_code: RB.S.code, p_year: year, p_amount: v }); }).then(function (r) {
            if (r && r.ok) { RB.toast(t('du_year_done', r.added || 0, r.updated || 0)); c.close(true); reload(); }
          });
        } } });
    }
    function reload() { return RB.payLoad().then(function () { draw(); RB.paySoftRender(); }); }
    function dueEdit(m, y, d, after) {
      var paid = !!(d && d.paid_at), method = (d && d.method) || 'contanti';
      var last = RB.dues().filter(function (x) { return +x.year === y; })[0];
      var amt = RB.input('du-e-amt', d ? String(+d.amount) : last ? String(+last.amount) : '', { type: 'number', mode: 'decimal', min: '0', step: '0.01' });
      var dt = RB.input('du-e-date', (d && d.paid_at) || new Date().toISOString().slice(0, 10), { type: 'date' });
      var more = h('div', { id: 'du-e-more', style: paid ? '' : 'display:none' },
        h('div', { class: 'list', style: 'margin-top:12px' }, RB.field(t('du_paid_date'), dt),
          h('div', { class: 'field' }, h('span', null, t('du_method')), RB.seg([{ v: 'contanti', label: t('m_contanti') }, { v: 'bonifico', label: t('m_bonifico') }], method, function (v) { method = v; }))));
      var tg = RB.toggle(paid, function (v) { paid = v; more.style.display = v ? '' : 'none'; });
      tg.id = 'du-e-paid';
      var box = h('div', { id: 'du-edit' },
        h('div', { class: 'card', style: 'display:flex;align-items:center;gap:12px' }, RB.av(m, 'sm'), h('b', null, RB.fullName(m))),
        h('div', { class: 'list' }, RB.field(t('du_amount'), amt), h('div', { class: 'pass' }, h('span', null, t('du_chip_paid')), tg)), more,
        d ? h('div', { class: 'list', style: 'margin-top:22px' }, RB.row({ title: t('du_remove'), cls: 'act dng', id: 'du-e-del', go: false, onclick: function () {
          RB.ask({ title: t('du_remove_q', y), msg: RB.fullName(m), ok: t('du_remove_ok'), danger: true }).then(function (yes) {
            if (!yes) return;
            RB.rpc('rc_dues_delete', { p_code: RB.S.code, p_member: m.id, p_year: y }).then(function (r) { if (r && r.ok) { RB.toast(t('du_removed')); c.close(true); reload(); } else RB.toast(RB.errMsg(r && r.error), 'err'); });
          });
        } })) : null);
      var c = RB.sheet({ title: t('du_my', y), content: box, full: true, leftLabel: t('cancel'),
        right: { label: t('save'), fn: function () {
          var v = parseFloat(String(amt.value).replace(',', '.'));
          if (!(v >= 0) || v > 10000 || amt.value === '') { RB.toast(t('e_dati_non_validi'), 'err'); return; }
          if (paid && !dt.value) { RB.toast(t('e_data_mancante'), 'err'); return; }
          RB.act(c.right, function () { return RB.rpc('rc_dues_set', { p_code: RB.S.code, p_member: m.id, p_year: y, p_amount: v, p_paid: paid, p_paid_at: paid ? dt.value : null, p_method: paid ? method : null }); }, t('saved'))
            .then(function (r) { if (r && r.ok) { c.close(true); reload().then(after); } });
        } } });
    }
    ctl = RB.sheet({ title: t('du_manage'), content: body, full: true, leftLabel: t('close') });
    ctl.refresh = draw; draw();
    RB.payLoad().then(function (ok) { if (ok && document.body.contains(body)) draw(); });
    return ctl;
  };

  /* ---------- il mio report: presenze e spese, anno per anno ---------- */
  RB.myReport = function () {
    var me = RB.S.me, body = h('div', { id: 'x-stats' }), year = thisYear(), ctl;
    function draw() {
      var d = RB.S.d || {}, runs = d.runs || [], su = d.signups || [];
      var ys = L.reportYears(runs, su, RB.dues(), me.id); if (ys.indexOf(thisYear()) < 0) ys.unshift(thisYear());
      var s = L.memberReport(runs, su, RB.dues(), me.id, year, Date.now());
      RB.clear(body);
      body.appendChild(h('div', { class: 'list' }, yearSelect('rp-year', ys, year == null ? '' : year, true, function (v) { year = v; draw(); })));
      body.appendChild(RB.secT(t('x2_st_mine')));
      body.appendChild(h('div', { class: 'xstats' }, tile(s.attended, t('x2_st_runs')), tile(s.km.toLocaleString(RB.loc()), t('x2_st_km')), tile(s.rate + '%', t('x2_st_rate')), tile(s.nights, t('x2_st_nights'))));
      if (s.last) body.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('x2_st_last', s.last.title, RB.fmt.full(s.last.run_date))));
      if (!s.attended) body.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('x2_st_none')));
      body.appendChild(RB.secT(t('rp_spend')));
      body.appendChild(h('div', { class: 'list', id: 'rp-spend' },
        RB.row({ title: t('rp_sp_dues'), value: money(s.spend.dues), go: false }),
        RB.row({ title: t('rp_sp_rooms'), value: money(s.spend.rooms), go: false }),
        RB.row({ title: t('rp_sp_runs'), value: money(s.spend.runs), go: false }),
        RB.row({ title: t('rep_total'), value: money(s.spend.total), cls: 'rp-tot', id: 'rp-total', go: false })));
      body.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('rp_spend_note')));
    }
    ctl = RB.sheet({ title: t('rp_my'), content: body, full: true, leftLabel: t('close') });
    ctl.refresh = draw; draw();
    RB.payLoad().then(function (ok) { if (ok && document.body.contains(body)) draw(); });
    return ctl;
  };

  /* ---------- report del Chapter: composizione, presenze per Run, quote, andamento ---------- */
  RB.chapterReport = function () {
    var body = h('div', { id: 'x-stats' }), year = thisYear(), ctl, fees = RB.duesCanSee();
    function draw() {
      var d = RB.S.d || {}, runs = d.runs || [], su = d.signups || [], ms = RB.members();
      var ys = L.reportYears(runs, null, fees ? RB.dues() : [], null); if (ys.indexOf(thisYear()) < 0) ys.unshift(thisYear());
      var c = L.chapterReport(runs, su, ms, RB.dues(), year, Date.now());
      RB.clear(body);
      body.appendChild(h('div', { class: 'list' }, yearSelect('rc-year', ys, year, false, function (v) { year = v; draw(); })));
      body.appendChild(RB.secT(t('rp_comp')));
      body.appendChild(h('div', { class: 'xstats', id: 'rc-comp' }, tile(c.composition.active, t('rp_active')), tile(c.composition.effettivi, t('st_effettivi')), tile(c.composition.prospect, t('st_prospect')), tile(c.composition.joined, t('rp_joined'))));
      body.appendChild(RB.secT(t('rp_att')));
      var rl = h('div', { class: 'list', id: 'rc-runs' });
      c.runs.forEach(function (x) { rl.appendChild(RB.row({ title: x.run.title, sub: RB.fmt.full(x.run.run_date) + ' · ' + t('rp_att_row', x.signed, x.present), onclick: function () { RB.openRun(x.run.id); } })); });
      if (!c.runs.length) rl.appendChild(h('div', { class: 'empty', style: 'padding:18px' }, t('rp_no_runs')));
      body.appendChild(rl);
      if (fees) {
        body.appendChild(RB.secT(t('du_manage'), h('button', { type: 'button', class: 'btn ghost sm2', id: 'rc-dues-open', onclick: function () { RB.duesSheet(year); } }, t('dr_all'))));
        var s = c.dues;
        body.appendChild(h('div', { class: 'xstats', id: 'rc-dues' }, tile(s.paidN, t('du_f_paid') + ' · ' + money(s.paidAmt)), tile(s.unpaidN, t('du_to_pay') + ' · ' + money(s.unpaidAmt))));
        body.appendChild(RB.secT(t('rp_arrears')));
        var al = h('div', { class: 'list', id: 'rc-arrears' });
        c.arrears.forEach(function (a) { var m = RB.mem(a.member_id); if (m) al.appendChild(RB.row({ lead: RB.av(m, 'sm'), title: RB.fullName(m), sub: a.years.join(', '), value: money(a.amount), go: false })); });
        if (!al.children.length) al.appendChild(h('div', { class: 'empty', style: 'padding:18px' }, t('rp_no_arrears')));
        body.appendChild(al);
      }
      /* andamento: Run per mese e soci più presenti dell'anno */
      var st = L.statsChapter(runs.filter(function (r) { return L.yearOf(r.run_date) === year; }), su, ms, Date.now());
      var months = Object.keys(st.byMonth).sort();
      if (months.length) {
        var mx = Math.max.apply(null, months.map(function (k) { return st.byMonth[k]; })), bars = h('div', { class: 'xbars' });
        months.forEach(function (k) { bars.appendChild(h('div', { class: 'xbar' }, h('i', { style: 'height:' + Math.max(8, Math.round(st.byMonth[k] * 70 / mx)) + 'px' }), h('b', null, String(st.byMonth[k])), h('span', null, k.slice(5)))); });
        body.appendChild(h('div', { class: 'card', style: 'margin-top:14px' }, h('b', null, t('x2_st_months')), bars));
      }
      if (st.top.length) { var tl = h('div', { class: 'list' }); st.top.forEach(function (x, i) { tl.appendChild(RB.row({ lead: RB.av(x.m, 'sm'), title: (i + 1) + '. ' + RB.fullName(x.m), value: String(x.n), go: false })); }); body.appendChild(RB.secT(t('x2_st_top'))); body.appendChild(tl); }
      body.appendChild(RB.privacyNote());
    }
    ctl = RB.sheet({ title: t('rp_ch'), content: body, full: true, leftLabel: t('close') });
    ctl.refresh = draw; draw();
    if (fees) RB.payLoad().then(function (ok) { if (ok && document.body.contains(body)) draw(); });
    return ctl;
  };
})();
