/* Roadbook · Shop del Chapter: catalogo, carrello, ordini dei soci e gestione (permesso shop_manage) */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t;
  var CATS = ['gadget', 'vestiario', 'accessori'], PRESET = ['S', 'M', 'L', 'XL', 'XXL'];
  RB.S.shop = { items: [], orders: [], methods: [], manager: false, at: 0 };
  var ui = { tab: 'cat', cat: 'all', mf: 'new' }, main = null;

  function money(x) { return RB.fmt.money(x); }
  function mgr() { return RB.can('shop_manage'); }
  RB.shopLoad = function () {
    if (!RB.S.code) return Promise.resolve(false);
    return RB.rpc('rc_shop_list', { p_code: RB.S.code }).then(function (r) {
      if (!r || !r.ok) return false;
      RB.S.shop = { items: r.items || [], orders: r.orders || [], methods: r.methods || [], manager: !!r.manager, at: Date.now() };
      return true;
    });
  };
  function item(id) { return RB.S.shop.items.filter(function (x) { return x.id === id; })[0] || null; }
  function stock(it) { return (it.variants || []).reduce(function (s, v) { return s + (+v.q || 0); }, 0); }
  function sized(it) { return (it.variants || []).some(function (v) { return v.v; }); }
  function vq(it, v) { var x = (it.variants || []).filter(function (y) { return (y.v || '') === (v || ''); })[0]; return x ? +x.q || 0 : 0; }
  function catName(c) { return c === 'gadget' ? t('shop_c_gadget') : c === 'vestiario' ? t('shop_c_vestiario') : t('shop_c_accessori'); }
  function stName(s) { return s === 'inviato' ? t('shop_s_inviato') : s === 'preso' ? t('shop_s_preso') : s === 'consegnato' ? t('shop_s_consegnato') : t('shop_s_annullato'); }
  function stChip(o) { return RB.chip(stName(o.status), o.status === 'annullato' ? '' : o.status === 'consegnato' ? 'ok' : o.status === 'preso' ? 'acc' : 'wa'); }
  function payChip(o) {
    if (o.status === 'annullato') return null;
    if (o.paid) return RB.chip(t('shop_paid'), 'ok');
    return o.rc_name ? RB.chip(t('shop_rc_check'), 'wa') : RB.chip(t('shop_unpaid'), '');
  }
  function orderNo(o) { return String(o.id).slice(-6).toUpperCase(); }
  function methodName(m) { return m === 'contanti' ? t('m_contanti') : t('m_bonifico'); }
  function linesText(o) { return (o.lines || []).map(function (l) { return l.qty + '× ' + l.name + (l.v ? ' (' + l.v + ')' : ''); }).join(', '); }
  function settings() { return (RB.S.d && RB.S.d.settings && RB.S.d.settings.shop) || {}; }
  function methods() { var m = RB.S.shop.methods && RB.S.shop.methods.length ? RB.S.shop.methods : (settings().methods || ['contanti', 'bonifico']); return m.filter(function (x) { return x === 'contanti' || x === 'bonifico'; }); }

  /* ---------- carrello: resta sul telefono finché non si invia l'ordine ---------- */
  function cartKey() { return 'rb.cart.' + (RB.S.me ? RB.S.me.id : ''); }
  function cart() { try { var c = JSON.parse(localStorage.getItem(cartKey()) || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; } }
  function setCart(c) { try { if (c.length) localStorage.setItem(cartKey(), JSON.stringify(c)); else localStorage.removeItem(cartKey()); } catch (e) {} }
  function cartLines() { return cart().map(function (l) { var it = item(l.item); return it ? { item: it, v: l.v || '', qty: l.qty } : null; }).filter(Boolean); }
  function cartCount() { return cartLines().reduce(function (s, l) { return s + l.qty; }, 0); }
  function cartTotal() { return Math.round(cartLines().reduce(function (s, l) { return s + l.qty * +l.item.price; }, 0) * 100) / 100; }
  function cartAdd(it, v, qty) {
    var c = cart(), x = c.filter(function (l) { return l.item === it.id && (l.v || '') === v; })[0], max = Math.min(20, vq(it, v));
    if (x) x.qty = Math.min(max, x.qty + qty); else c.push({ item: it.id, v: v, qty: Math.min(max, qty) });
    setCart(c);
  }
  function cartSet(itId, v, qty) {
    var c = cart().map(function (l) { if (l.item === itId && (l.v || '') === v) l.qty = qty; return l; }).filter(function (l) { return l.qty > 0; });
    setCart(c);
  }

  /* ---------- foto e distinte ---------- */
  /* foto ridotta a JPEG (lato lungo max px), restituisce il base64 senza intestazione */
  RB.jpeg = function (file, maxSide, maxLen) {
    return new Promise(function (res, rej) {
      if (!file || !/^image\//.test(file.type)) return rej('pay_e_type');
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, hh = img.naturalHeight, k = Math.min(1, maxSide / Math.max(w, hh)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hh * k));
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var q = 0.82, d = c.toDataURL('image/jpeg', q);
        while (d.length > maxLen && q > 0.35) { q -= 0.08; d = c.toDataURL('image/jpeg', q); }
        if (d.length > maxLen) rej('pay_e_size'); else res(d.split(',')[1] || '');
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej('pay_e_read'); };
      img.src = url;
    });
  };
  /* distinta: PDF così com'è, foto ridotta */
  RB.readDoc = function (file) {
    if (!file) return Promise.reject('x');
    if (/^image\//.test(file.type)) return RB.jpeg(file, 1600, 1400000);
    return new Promise(function (res, rej) {
      if (!/pdf/i.test(file.type) && !/\.pdf$/i.test(file.name)) return rej('pay_e_type');
      if (file.size > 1400000) return rej('pay_e_size');
      var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(',')[1] || ''); }; fr.onerror = function () { rej('pay_e_read'); }; fr.readAsDataURL(file);
    });
  };
  RB.docErr = function (c) { return c === 'pay_e_type' ? t('pay_e_type') : c === 'pay_e_size' ? t('pay_e_size') : t('pay_e_read'); };
  RB.DOC_ACCEPT = 'application/pdf,.pdf,image/*';
  /* mostra una distinta: le foto in una finestra, i PDF con il visore del telefono */
  RB.openDoc = function (name, b64) {
    var mime = /^\/9j\//.test(b64) ? 'image/jpeg' : /^iVBORw0KGgo/.test(b64) ? 'image/png' : 'application/pdf';
    if (mime !== 'application/pdf') {
      return RB.sheet({ title: name || t('pay_rc_view'), full: true, leftLabel: t('close'), content: h('div', { id: 'doc-view', style: 'text-align:center' }, h('img', { src: 'data:' + mime + ';base64,' + b64, alt: name || '', style: 'max-width:100%;border-radius:12px' })) });
    }
    var bin = atob(b64), u = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([u], { type: mime })), a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.download = name || 'distinta.pdf'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  };
  function pickDoc(cb) {
    var inp = h('input', { type: 'file', accept: RB.DOC_ACCEPT, style: 'display:none', onchange: function () { var f = inp.files && inp.files[0]; if (inp.parentNode) inp.parentNode.removeChild(inp); if (f) cb(f); } });
    document.body.appendChild(inp); inp.click();
  }

  /* ---------- finestra principale ---------- */
  function reload() { return RB.shopLoad().then(function () { if (main && !main.closed) draw(); RB.render(); }); }
  RB.shopOpen = function (tab) {
    if (tab) ui.tab = tab;
    if (ui.tab === 'manage' && !mgr()) ui.tab = 'cat';
    var box = h('div', { id: 'shop' });
    main = RB.sheet({ title: t('shop_title'), content: box, full: true, leftLabel: t('close'), onclose: function () { main = null; } });
    main.box = box;
    draw();
    RB.shopLoad().then(function (ok) { if (main && !main.closed) { if (!ok) RB.toast(t('e_network'), 'err'); draw(); } });
    return main;
  };
  function draw() {
    var box = main.box; RB.clear(box);
    var n = cartCount(), tabs = [{ v: 'cat', label: t('shop_tab_cat') }, { v: 'cart', label: n ? t('shop_tab_cart_n', n) : t('shop_tab_cart') }, { v: 'mine', label: t('shop_tab_mine') }];
    if (mgr()) tabs.push({ v: 'manage', label: t('shop_tab_manage') });
    var seg = RB.seg(tabs, ui.tab, function (v) { ui.tab = v; draw(); }, 'shop-seg'); seg.id = 'shop-seg';
    box.appendChild(seg);
    var body = h('div', { style: 'margin-top:14px' }); box.appendChild(body);
    if (ui.tab === 'cart') drawCart(body); else if (ui.tab === 'mine') drawMine(body); else if (ui.tab === 'manage') drawManage(body); else drawCatalog(body);
  }

  /* ---------- catalogo ---------- */
  function thumb(it, cls) {
    return h('div', { class: 'shop-ph' + (cls ? ' ' + cls : '') }, it.photo ? h('img', { src: 'data:image/jpeg;base64,' + it.photo, alt: '', loading: 'lazy' }) : RB.icon('store'));
  }
  function drawCatalog(body) {
    var items = RB.S.shop.items.filter(function (x) { return x.active; });
    var cats = CATS.filter(function (c) { return items.some(function (x) { return x.cat === c; }); });
    if (cats.length > 1) body.appendChild(RB.seg([{ v: 'all', label: t('shop_c_all') }].concat(cats.map(function (c) { return { v: c, label: catName(c) }; })), cats.indexOf(ui.cat) >= 0 ? ui.cat : 'all', function (v) { ui.cat = v; draw(); }, 'shop-cats'));
    var shown = items.filter(function (x) { return ui.cat === 'all' || cats.indexOf(ui.cat) < 0 || x.cat === ui.cat; });
    if (!shown.length) {
      body.appendChild(h('div', { class: 'list' }, RB.empty('store', RB.S.shop.at ? t('shop_empty') : t('loading'), RB.S.shop.at && mgr() ? t('shop_empty_mgr') : '')));
      if (mgr() && RB.S.shop.at) body.appendChild(h('button', { type: 'button', class: 'btn pri', id: 'shop-new-empty', onclick: function () { itemEditor(null); } }, RB.icon('plus'), t('shop_new_item')));
      return;
    }
    var grid = h('div', { class: 'shop-grid', id: 'shop-grid' });
    shown.forEach(function (it) {
      var out = stock(it) <= 0;
      grid.appendChild(h('button', { type: 'button', class: 'shop-card' + (out ? ' out' : ''), 'data-item': it.id, onclick: function () { itemSheet(it.id); } },
        thumb(it),
        h('span', { class: 'shop-nm' }, it.name),
        h('span', { class: 'shop-pr' }, money(it.price), out ? RB.chip(t('shop_out'), 'er') : null)));
    });
    body.appendChild(grid);
    var s = settings();
    if (s.note) body.appendChild(h('p', { class: 'sm', style: 'padding:12px 6px 0' }, s.note));
  }

  function stepper(val, max, onchange, id) {
    var n = h('b', { class: 'stp-n', id: id || null }, String(val));
    function set(v) { val = Math.max(1, Math.min(max, v)); n.textContent = String(val); minus.disabled = val <= 1; plus.disabled = val >= max; onchange(val); }
    var minus = h('button', { type: 'button', class: 'ib', 'aria-label': t('shop_less'), onclick: function () { RB.feel('tap'); set(val - 1); } }, '−');
    var plus = h('button', { type: 'button', class: 'ib', 'aria-label': t('shop_more'), onclick: function () { RB.feel('tap'); set(val + 1); } }, RB.icon('plus'));
    minus.disabled = val <= 1; plus.disabled = val >= max;
    return h('div', { class: 'stp' }, minus, n, plus);
  }

  function itemSheet(id) {
    var it = item(id); if (!it) return;
    var box = h('div', { id: 'shop-item' }), ctl, v = null, qty = 1;
    var avail = (it.variants || []).filter(function (x) { return +x.q > 0; });
    if (!sized(it)) v = ''; else if (avail.length === 1) v = avail[0].v;
    function build() {
      RB.clear(box);
      box.appendChild(thumb(it, 'big'));
      box.appendChild(h('div', { class: 'shop-head' }, h('div', null, h('h2', null, it.name), h('small', { class: 'sm' }, catName(it.cat))), h('b', { class: 'shop-big-pr' }, money(it.price))));
      if (it.descr) box.appendChild(h('p', { class: 'shop-descr' }, it.descr));
      if (stock(it) <= 0) { box.appendChild(h('div', { class: 'banner wa', id: 'shop-out' }, t('shop_out_long'))); }
      else {
        if (sized(it)) {
          box.appendChild(RB.secT(t('shop_size')));
          var sz = h('div', { class: 'shop-sizes', id: 'shop-sizes' });
          (it.variants || []).forEach(function (x) {
            var q = +x.q || 0;
            sz.appendChild(h('button', { type: 'button', class: 'shop-sz' + (x.v === v ? ' on' : ''), disabled: q <= 0, 'data-v': x.v, 'aria-pressed': x.v === v ? 'true' : 'false', onclick: function () { RB.feel('tap'); v = x.v; qty = 1; build(); } }, x.v));
          });
          box.appendChild(sz);
        }
        var max = v == null ? 1 : Math.min(20, vq(it, v));
        if (v != null && max > 0) {
          box.appendChild(RB.secT(t('shop_qty')));
          box.appendChild(h('div', { class: 'list' }, h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, t('shop_qty')), max <= 5 ? h('span', null, t('shop_left_n', max)) : null), stepper(qty, max, function (n) { qty = n; }, 'shop-qty'))));
        }
        var add = h('button', { type: 'button', class: 'btn pri', id: 'shop-add', style: 'margin-top:16px', onclick: function () {
          if (v == null) { RB.toast(t('shop_pick_size'), 'err'); RB.feel('err'); return; }
          cartAdd(it, v, qty); RB.feel('ok'); RB.toast(t('shop_added')); ctl.close(true); if (main && !main.closed) draw();
        } }, RB.icon('plus'), t('shop_add'));
        box.appendChild(add);
      }
      if (mgr()) box.appendChild(h('button', { type: 'button', class: 'btn sec', id: 'shop-edit', onclick: function () { ctl.close(true); itemEditor(it.id); } }, RB.icon('edit'), t('shop_edit_item')));
    }
    ctl = RB.sheet({ title: catName(it.cat), content: box, full: true, leftLabel: t('close') });
    build();
  }

  /* ---------- carrello e invio ---------- */
  function drawCart(body) {
    var lines = cartLines();
    if (!lines.length) {
      body.appendChild(h('div', { class: 'list' }, RB.empty('store', t('shop_cart_empty'), t('shop_cart_empty_d'))));
      body.appendChild(h('button', { type: 'button', class: 'btn sec', onclick: function () { ui.tab = 'cat'; draw(); } }, t('shop_browse')));
      return;
    }
    var l = h('div', { class: 'list', id: 'shop-cart' });
    lines.forEach(function (x) {
      var max = Math.min(20, vq(x.item, x.v)), q = Math.min(x.qty, max);
      l.appendChild(h('div', { class: 'row shop-line' }, thumb(x.item, 'sm'),
        h('span', { class: 'rt' }, h('b', null, x.item.name), h('span', null, (x.v ? t('shop_size') + ' ' + x.v + ' · ' : '') + money(x.item.price))),
        max > 0 ? stepper(q, max, function (n) { cartSet(x.item.id, x.v, n); draw(); }) : RB.chip(t('shop_out'), 'er'),
        h('button', { type: 'button', class: 'ib', 'aria-label': t('delete'), onclick: function () { cartSet(x.item.id, x.v, 0); RB.feel('tap'); draw(); } }, RB.icon('trash'))));
    });
    body.appendChild(l);
    body.appendChild(h('div', { class: 'shop-tot', id: 'shop-tot' }, h('span', null, t('shop_total')), h('b', null, money(cartTotal()))));
    var ms = methods(), method = ms.length === 1 ? ms[0] : null;
    body.appendChild(RB.secT(t('shop_pay_how')));
    var pl = h('div', { class: 'list' });
    if (ms.length > 1) pl.appendChild(h('div', { class: 'field' }, h('span', null, t('pay_method')), RB.seg(ms.map(function (m) { return { v: m, label: methodName(m) }; }), null, function (v) { method = v; }, 'shop-method')));
    else pl.appendChild(RB.row({ lead: RB.icon('quote'), title: methodName(method), sub: method === 'bonifico' ? t('shop_only_bonifico') : t('shop_only_contanti'), go: false, id: 'shop-method-fixed' }));
    pl.appendChild(RB.field(t('shop_note'), RB.input('shop-note', '', { max: 300, ph: t('shop_note_ph') })));
    body.appendChild(pl);
    var send = h('button', { type: 'button', class: 'btn pri', id: 'shop-send', style: 'margin-top:16px', onclick: function () {
      if (!method) { RB.toast(t('shop_pick_method'), 'err'); RB.feel('err'); return; }
      var ls = cartLines().filter(function (x) { return vq(x.item, x.v) > 0; });
      if (!ls.length) return;
      var note = RB.val('shop-note');
      RB.ask({ title: t('shop_send_q'), msg: t('shop_send_msg', money(cartTotal()), methodName(method)), ok: t('shop_send') }).then(function (ok) {
        if (!ok) return;
        RB.act(send, function () { return RB.rpc('rc_shop_order_send', { p_code: RB.S.code, p_lines: ls.map(function (x) { return { item: x.item.id, v: x.v, qty: Math.min(x.qty, vq(x.item, x.v)) }; }), p_method: method, p_note: note || null }); }).then(function (x) {
          if (x && x.ok) { setCart([]); RB.sound('ok'); RB.toast(t('shop_sent')); ui.tab = 'mine'; reload(); }
          else if (x && x.error === 'esaurito') reload();
        });
      });
    } }, RB.icon('check'), t('shop_send'));
    body.appendChild(send);
    body.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('shop_send_d')));
  }

  /* ---------- i miei ordini ---------- */
  function bankBox(o) {
    var pi = (RB.S.d.settings && RB.S.d.settings.payment_info) || {}, me = RB.mem(RB.S.me.id) || RB.S.me;
    if (!pi.iban) return h('div', { class: 'banner wa' }, t('pay_info_missing'));
    var cz = t('shop_causale', orderNo(o), RB.fullName(me)), l = h('div', { class: 'list' });
    function cp(label, shown, value, id) {
      l.appendChild(RB.row({ title: label, sub: shown, cls: id === 'iban' ? 'iban' : '', go: false, id: 'so-' + id,
        right: h('button', { type: 'button', class: 'btn ghost sm2', 'aria-label': t('copy') + ' ' + label, onclick: function (e) { e.stopPropagation(); RB.copy(value).then(function () { RB.feel('ok'); RB.toast(t('copied_x', label)); }); } }, RB.icon('copy')) }));
    }
    if (pi.holder) cp(t('holder'), pi.holder, pi.holder, 'holder');
    cp('IBAN', pi.iban, pi.iban.replace(/\s/g, ''), 'iban');
    cp(t('pay_amount'), money(o.total), (+o.total).toFixed(2).replace('.', ','), 'amount');
    cp(t('causale'), cz, cz, 'causale');
    return l;
  }
  function orderCard(o, forMgr, onopen) {
    var sub = [RB.fmt.full(o.created_at), methodName(o.method)];
    if (o.status === 'preso' && o.delivery_on) sub.push(t('shop_delivery_on', RB.fmt.full(o.delivery_on)));
    if (o.status !== 'annullato') sub.push(o.paid ? t('shop_paid') : o.rc_name ? t('shop_rc_check') : t('shop_unpaid'));
    return RB.row({ lead: forMgr ? RB.av(RB.mem(o.member_id) || { id: o.member_id, first_name: (o.name || '?').split(' ')[1] || '', last_name: o.name || '?' }, 'sm') : RB.icon('store'),
      title: (forMgr ? (o.name || '—') : t('shop_order_n', orderNo(o))) + ' · ' + money(o.total), sub: linesText(o) + ' · ' + sub.join(' · '),
      right: stChip(o), cls: 'shop-ord', id: 'so-' + o.id, onclick: onopen });
  }
  function drawMine(body) {
    var me = RB.S.me.id, mine = RB.S.shop.orders.filter(function (o) { return o.member_id === me; });
    if (!mine.length) { body.appendChild(h('div', { class: 'list' }, RB.empty('store', RB.S.shop.at ? t('shop_mine_empty') : t('loading'), ''))); return; }
    var l = h('div', { class: 'list', id: 'shop-mine' });
    mine.forEach(function (o) { l.appendChild(orderCard(o, false, function () { myOrder(o.id); })); });
    body.appendChild(l);
  }
  function orderOf(id) { return RB.S.shop.orders.filter(function (o) { return o.id === id; })[0] || null; }
  function linesList(o) {
    var l = h('div', { class: 'list' });
    (o.lines || []).forEach(function (x) { l.appendChild(RB.row({ title: x.name, sub: (x.v ? t('shop_size') + ' ' + x.v + ' · ' : '') + x.qty + ' × ' + money(x.price), value: money(x.qty * x.price), go: false })); });
    l.appendChild(RB.row({ title: t('shop_total'), value: money(o.total), go: false, cls: 'shop-sum' }));
    return l;
  }
  function statusList(o) {
    var l = h('div', { class: 'list', style: 'margin-top:12px' });
    l.appendChild(RB.row({ title: t('shop_status'), right: stChip(o), go: false }));
    if (o.delivery_on && o.status !== 'annullato') l.appendChild(RB.row({ title: t('shop_delivery'), value: RB.fmt.full(o.delivery_on), go: false, id: 'so-delivery' }));
    l.appendChild(RB.row({ title: t('pay_method'), value: methodName(o.method), go: false }));
    if (o.status !== 'annullato') l.appendChild(RB.row({ title: t('pay_status'), sub: o.paid && o.paid_at ? t('shop_paid_by', RB.fmt.full(o.paid_at), o.paid_by_name || '—') : null, right: payChip(o), go: false, id: 'so-paystate' }));
    if (o.note) l.appendChild(RB.row({ title: t('shop_note'), sub: o.note, go: false }));
    return l;
  }
  function myOrder(id) {
    var box = h('div', { id: 'shop-order' }), ctl;
    function build() {
      var o = orderOf(id); RB.clear(box); if (!o) { ctl.close(true); return; }
      box.appendChild(linesList(o));
      box.appendChild(statusList(o));
      if (o.status !== 'annullato' && !o.paid) {
        if (o.method === 'bonifico') {
          box.appendChild(RB.secT(t('m_bonifico')));
          box.appendChild(bankBox(o));
          box.appendChild(RB.secT(t('shop_rc')));
          var rl = h('div', { class: 'list' });
          if (o.rc_name) {
            rl.appendChild(RB.row({ lead: RB.icon('file'), title: t('pay_rc_have'), sub: o.rc_name, id: 'so-rc-open', onclick: function () { openRc(o.id); },
              right: h('button', { type: 'button', class: 'btn ghost sm2', 'aria-label': t('delete'), onclick: function (e) { e.stopPropagation(); RB.rpc('rc_shop_receipt_save', { p_code: RB.S.code, p_id: o.id, p_name: null, p_data: null }).then(function () { reload().then(build); }); } }, RB.icon('trash')) }));
          } else {
            rl.appendChild(RB.row({ lead: RB.icon('file'), title: t('pay_rc_add'), sub: t('shop_rc_add_d'), id: 'so-rc-add', go: false, onclick: function () {
              pickDoc(function (f) {
                RB.readDoc(f).then(function (b64) { return RB.rpc('rc_shop_receipt_save', { p_code: RB.S.code, p_id: o.id, p_name: f.name, p_data: b64 }); }).then(function (x) {
                  if (x && x.ok) { RB.toast(t('pay_rc_saved')); reload().then(build); } else if (x) RB.toast(RB.errMsg(x.error), 'err');
                }, function (c) { if (c !== 'x') RB.toast(RB.docErr(c), 'err'); });
              });
            } }));
          }
          box.appendChild(rl);
        } else {
          var s = settings();
          box.appendChild(h('div', { class: 'banner acc', style: 'margin-top:14px' }, t('shop_cash_hint') + (s.note ? ' ' + s.note : '')));
        }
      }
      if (o.status === 'inviato') {
        box.appendChild(h('button', { type: 'button', class: 'btn sec dng', id: 'so-cancel', style: 'margin-top:18px', onclick: function () {
          RB.ask({ title: t('shop_cancel_q'), msg: t('shop_cancel_msg'), ok: t('shop_cancel'), no: t('shop_keep'), danger: true }).then(function (ok) {
            if (ok) RB.rpc('rc_shop_order_cancel', { p_code: RB.S.code, p_id: o.id }).then(function (x) { if (x && x.ok) { RB.toast(t('shop_cancelled')); reload().then(build); } else RB.toast(RB.errMsg(x && x.error), 'err'); });
          });
        } }, t('shop_cancel')));
      }
    }
    var o0 = orderOf(id); if (!o0) return;
    ctl = RB.sheet({ title: t('shop_order_n', orderNo(o0)), content: box, full: true, leftLabel: t('close') });
    build();
  }
  function openRc(id) {
    RB.rpc('rc_shop_receipt_get', { p_code: RB.S.code, p_id: id }).then(function (r) { if (r && r.ok) RB.openDoc(r.name, r.data); else RB.toast(RB.errMsg(r && r.error), 'err'); });
  }

  /* ---------- gestione: ordini, catalogo, impostazioni ---------- */
  function drawManage(body) {
    var all = RB.S.shop.orders, f = ui.mf;
    var groups = {
      'new': all.filter(function (o) { return o.status === 'inviato'; }),
      prep: all.filter(function (o) { return o.status === 'preso'; }),
      pay: all.filter(function (o) { return o.status !== 'annullato' && !o.paid; }),
      all: all
    };
    var kp = h('div', { class: 'kpis', id: 'shop-kpis' });
    [[String(groups['new'].length), t('shop_k_new')], [String(groups.pay.length), t('shop_k_pay')]].forEach(function (k) { kp.appendChild(h('div', { class: 'kpi' }, h('b', null, k[0]), h('span', null, k[1]))); });
    body.appendChild(kp);
    body.appendChild(RB.seg([{ v: 'new', label: t('shop_f_new') }, { v: 'prep', label: t('shop_f_prep') }, { v: 'pay', label: t('shop_f_pay') }, { v: 'all', label: t('pay_f_all') }], f, function (v) { ui.mf = v; draw(); }, 'shop-mf'));
    var l = h('div', { class: 'list', id: 'shop-orders', style: 'margin-top:12px' }), rows = groups[f] || all;
    if (!rows.length) l.appendChild(h('div', { class: 'empty', style: 'padding:22px' }, t('shop_none')));
    rows.forEach(function (o) { l.appendChild(orderCard(o, true, function () { mgrOrder(o.id); })); });
    body.appendChild(l);
    body.appendChild(RB.secT(t('shop_catalog'), h('button', { type: 'button', class: 'btn ghost sm2', id: 'shop-new', onclick: function () { itemEditor(null); } }, RB.icon('plus'), t('shop_new_item'))));
    var cl = h('div', { class: 'list', id: 'shop-items' });
    if (!RB.S.shop.items.length) cl.appendChild(h('div', { class: 'empty', style: 'padding:22px' }, t('shop_empty')));
    RB.S.shop.items.forEach(function (it) {
      var s = stock(it);
      cl.appendChild(RB.row({ lead: thumb(it, 'sm'), title: it.name, sub: catName(it.cat) + ' · ' + money(it.price) + ' · ' + t('shop_stock_n', s), right: !it.active ? RB.chip(t('shop_hidden'), '') : s <= 0 ? RB.chip(t('shop_out'), 'er') : null, onclick: function () { itemEditor(it.id); } }));
    });
    body.appendChild(cl);
    body.appendChild(h('div', { class: 'list', style: 'margin-top:14px' }, RB.row({ lead: RB.icon('quote'), title: t('shop_settings'), sub: methods().map(methodName).join(' + '), id: 'shop-settings', onclick: settingsForm })));
  }

  function mgrOrder(id) {
    var box = h('div', { id: 'shop-morder' }), ctl;
    function act(btn, fn, okMsg) { return RB.act(btn, fn, okMsg).then(function (x) { if (x && x.ok) return reload().then(build); }); }
    function build() {
      var o = orderOf(id); RB.clear(box); if (!o) { ctl.close(true); return; }
      var m = RB.mem(o.member_id);
      if (m) box.appendChild(h('div', { class: 'list', style: 'margin-bottom:12px' }, RB.row({ lead: RB.av(m, 'sm'), title: RB.fullName(m), sub: m.phone || RB.titleName(m.title), go: false,
        right: m.phone && RB.waDigits(m.phone) ? h('a', { class: 'btn ghost sm2', href: 'https://wa.me/' + RB.waDigits(m.phone), target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp' }, RB.icon('chat')) : null })));
      box.appendChild(linesList(o));
      box.appendChild(statusList(o));
      if (o.status === 'annullato') return;
      /* presa in carico con data di consegna */
      if (o.status === 'inviato' || o.status === 'preso') {
        box.appendChild(RB.secT(o.status === 'inviato' ? t('shop_take') : t('shop_delivery')));
        var d = o.delivery_on ? String(o.delivery_on).slice(0, 10) : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
        box.appendChild(h('div', { class: 'list' }, RB.field(t('shop_delivery_date'), RB.input('so-date', d, { type: 'date' }))));
        var take = h('button', { type: 'button', class: 'btn pri', id: 'so-take', style: 'margin-top:12px', onclick: function () {
          var v = RB.val('so-date'); if (!v) { RB.toast(t('shop_pick_date'), 'err'); RB.feel('err'); return; }
          act(take, function () { return RB.rpc('rc_shop_order_take', { p_code: RB.S.code, p_id: o.id, p_date: v }); }, o.status === 'inviato' ? t('shop_taken') : t('saved'));
        } }, o.status === 'inviato' ? t('shop_take') : t('shop_date_update'));
        box.appendChild(take);
        box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('shop_take_d')));
      }
      /* pagamento */
      box.appendChild(RB.secT(t('pay_status')));
      var pl = h('div', { class: 'list' });
      if (o.rc_name) pl.appendChild(RB.row({ lead: RB.icon('file'), title: t('pay_rc_view'), sub: o.rc_name, id: 'so-rc-view', onclick: function () { openRc(o.id); } }));
      else if (o.method === 'bonifico' && !o.paid) pl.appendChild(RB.row({ lead: RB.icon('clock'), title: t('shop_rc_wait'), sub: t('shop_rc_wait_d'), go: false }));
      var sw = RB.toggle(!!o.paid, function (on) {
        RB.ask({ title: on ? t('shop_paid_q') : t('shop_unpaid_q'), msg: on ? t('shop_paid_msg', money(o.total), methodName(o.method)) : '', ok: on ? t('shop_paid_ok') : t('shop_unpaid_ok') }).then(function (y) {
          if (!y) { build(); return; }
          RB.rpc('rc_shop_order_paid', { p_code: RB.S.code, p_id: o.id, p_paid: on }).then(function (x) { if (x && x.ok) { RB.toast(on ? t('shop_paid_done') : t('saved')); reload().then(build); } else { RB.toast(RB.errMsg(x && x.error), 'err'); build(); } });
        });
      });
      sw.id = 'so-paid';
      pl.appendChild(h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, t('shop_paid_flag')), h('span', null, o.method === 'bonifico' ? t('shop_paid_flag_b') : t('shop_paid_flag_c'))), sw));
      box.appendChild(pl);
      if (o.status === 'inviato' || o.status === 'preso') {
        var dl = h('button', { type: 'button', class: 'btn sec', id: 'so-deliver', style: 'margin-top:18px', onclick: function () {
          RB.ask({ title: t('shop_deliver_q'), msg: o.paid ? '' : t('shop_deliver_unpaid'), ok: t('shop_deliver') }).then(function (y) { if (y) act(dl, function () { return RB.rpc('rc_shop_order_deliver', { p_code: RB.S.code, p_id: o.id }); }, t('shop_delivered')); });
        } }, RB.icon('check'), t('shop_deliver'));
        box.appendChild(dl);
        box.appendChild(h('button', { type: 'button', class: 'btn ghost dng', id: 'so-mcancel', onclick: function () {
          RB.ask({ title: t('shop_cancel_q'), msg: t('shop_cancel_mgr_msg'), ok: t('shop_cancel'), no: t('shop_keep'), danger: true }).then(function (y) { if (y) RB.rpc('rc_shop_order_cancel', { p_code: RB.S.code, p_id: o.id }).then(function (x) { if (x && x.ok) { RB.toast(t('shop_cancelled')); reload().then(build); } else RB.toast(RB.errMsg(x && x.error), 'err'); }); });
        } }, t('shop_cancel')));
      }
    }
    var o0 = orderOf(id); if (!o0) return;
    ctl = RB.sheet({ title: t('shop_order_n', orderNo(o0)), content: box, full: true, leftLabel: t('close') });
    build();
  }

  function settingsForm() {
    var s = settings(), ms = methods().slice(), box = h('div', { id: 'shop-set' }), ctl;
    var l = h('div', { class: 'list' });
    ['contanti', 'bonifico'].forEach(function (m) {
      var sw = RB.toggle(ms.indexOf(m) >= 0, function (on) { ms = ms.filter(function (x) { return x !== m; }); if (on) ms.push(m); });
      sw.id = 'ss-' + m;
      l.appendChild(h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, methodName(m))), sw));
    });
    box.appendChild(RB.secT(t('shop_methods')));
    box.appendChild(l);
    box.appendChild(h('p', { class: 'sm', style: 'padding:0 6px' }, t('shop_methods_d')));
    box.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, RB.field(t('shop_pickup'), h('textarea', { id: 'ss-note', maxlength: 300, placeholder: t('shop_pickup_ph'), '.value': s.note || '' }))));
    ctl = RB.sheet({ title: t('shop_settings'), content: box, full: true, leftLabel: t('cancel'), right: { label: t('save'), fn: function () {
      if (!ms.length) { RB.toast(t('shop_methods_none'), 'err'); RB.feel('err'); return; }
      RB.act(ctl.right, function () { return RB.write('rc_shop_settings_save', { p_value: { methods: ms, note: RB.val('ss-note') } }); }, t('saved')).then(function (x) { if (x && x.ok) { ctl.close(true); reload(); } });
    } } });
  }

  /* ---------- scheda articolo (chi gestisce lo shop) ---------- */
  function itemEditor(id) {
    var it = id ? item(id) : null;
    var st = { cat: it ? it.cat : 'gadget', photo: it ? it.photo || '' : '', active: it ? !!it.active : true, sizes: it ? sized(it) : false,
      vars: it && sized(it) ? it.variants.map(function (v) { return { v: v.v, q: String(v.q) }; }) : [], qty: it && !sized(it) ? String(vq(it, '')) : '' };
    var box = h('div', { id: 'shop-edit-box' }), ctl;
    var fName = RB.input('si-name', it ? it.name : '', { max: 80, ph: t('shop_name_ph') });
    var fPrice = RB.input('si-price', it ? it.price : '', { type: 'number', mode: 'decimal', step: '0.01', min: 0 });
    var fDescr = h('textarea', { id: 'si-descr', maxlength: 600, placeholder: t('shop_descr_ph'), '.value': it ? it.descr || '' : '' });
    var photoHold = h('div'), varHold = h('div');
    function drawPhoto() {
      RB.clear(photoHold);
      photoHold.appendChild(h('div', { class: 'shop-ph big ed', id: 'si-photo' }, st.photo ? h('img', { src: 'data:image/jpeg;base64,' + st.photo, alt: '' }) : RB.icon('cam')));
      photoHold.appendChild(h('div', { style: 'display:flex;gap:8px;margin-top:8px' },
        h('button', { type: 'button', class: 'btn sec', id: 'si-photo-pick', style: 'margin:0', onclick: function () {
          RB.pickImage(function (f) { RB.jpeg(f, 900, 380000).then(function (b) { st.photo = b; drawPhoto(); }, function (c) { RB.toast(RB.docErr(c), 'err'); }); });
        } }, RB.icon('cam'), st.photo ? t('shop_photo_change') : t('shop_photo_add')),
        st.photo ? h('button', { type: 'button', class: 'btn ghost', style: 'margin:0;width:auto', onclick: function () { st.photo = ''; drawPhoto(); } }, t('delete')) : null));
    }
    function readVars() { st.vars.forEach(function (v, i) { var a = document.getElementById('sv-v-' + i), b = document.getElementById('sv-q-' + i); if (a) v.v = a.value.trim(); if (b) v.q = b.value.trim(); }); var q = document.getElementById('si-qty'); if (q) st.qty = q.value.trim(); }
    function drawVars() {
      RB.clear(varHold);
      var l = h('div', { class: 'list' });
      var sw = RB.toggle(st.sizes, function (on) { readVars(); st.sizes = on; if (on && !st.vars.length) st.vars = PRESET.map(function (v) { return { v: v, q: '' }; }); drawVars(); });
      sw.id = 'si-sizes';
      l.appendChild(h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, t('shop_has_sizes')), h('span', null, t('shop_has_sizes_d'))), sw));
      if (!st.sizes) l.appendChild(RB.field(t('shop_avail'), RB.input('si-qty', st.qty, { type: 'number', mode: 'numeric', min: 0, ph: '0' })));
      varHold.appendChild(l);
      if (st.sizes) {
        var vl = h('div', { class: 'list', id: 'si-vars', style: 'margin-top:10px' });
        st.vars.forEach(function (v, i) {
          vl.appendChild(h('div', { class: 'row shop-var' },
            h('input', { id: 'sv-v-' + i, class: 'sv-v', '.value': v.v, maxlength: 20, placeholder: t('shop_size'), 'aria-label': t('shop_size') }),
            h('input', { id: 'sv-q-' + i, class: 'sv-q', type: 'number', inputmode: 'numeric', min: 0, '.value': v.q, placeholder: '0', 'aria-label': t('shop_avail') }),
            h('button', { type: 'button', class: 'ib', 'aria-label': t('delete'), onclick: function () { readVars(); st.vars.splice(i, 1); drawVars(); } }, RB.icon('trash'))));
        });
        varHold.appendChild(vl);
        varHold.appendChild(h('button', { type: 'button', class: 'btn ghost', id: 'si-var-add', onclick: function () { readVars(); if (st.vars.length < 20) st.vars.push({ v: '', q: '' }); drawVars(); } }, RB.icon('plus'), t('shop_add_size')));
      }
    }
    box.appendChild(RB.secT(t('shop_cat')));
    box.appendChild(RB.seg(CATS.map(function (c) { return { v: c, label: catName(c) }; }), st.cat, function (v) { st.cat = v; }, 'si-cat'));
    box.appendChild(h('div', { class: 'list', style: 'margin-top:12px' }, RB.field(t('shop_name'), fName), RB.field(t('shop_price') + ' (€)', fPrice), RB.field(t('shop_descr'), fDescr)));
    box.appendChild(RB.secT(t('shop_photo'))); box.appendChild(photoHold); drawPhoto();
    box.appendChild(RB.secT(t('shop_avail'))); box.appendChild(varHold); drawVars();
    var aw = RB.toggle(st.active, function (on) { st.active = on; }); aw.id = 'si-active';
    box.appendChild(h('div', { class: 'list', style: 'margin-top:14px' }, h('div', { class: 'row' }, h('span', { class: 'rt' }, h('b', null, t('shop_visible')), h('span', null, t('shop_visible_d'))), aw)));
    if (it) box.appendChild(h('button', { type: 'button', class: 'btn ghost dng', id: 'si-del', style: 'margin-top:16px', onclick: function () {
      RB.ask({ title: t('shop_del_q'), msg: t('shop_del_msg'), ok: t('delete'), danger: true }).then(function (y) {
        if (y) RB.rpc('rc_shop_item_delete', { p_code: RB.S.code, p_id: it.id }).then(function (x) { if (x && x.ok) { RB.toast(x.hidden ? t('shop_hidden_done') : t('deleted')); ctl.close(true); reload(); } else RB.toast(RB.errMsg(x && x.error), 'err'); });
      });
    } }, t('shop_del')));
    ctl = RB.sheet({ title: it ? t('shop_edit_item') : t('shop_new_item'), content: box, full: true, leftLabel: t('cancel'), right: { label: t('save'), fn: function () {
      readVars();
      var name = RB.val('si-name'), price = parseFloat(String(RB.val('si-price')).replace(',', '.'));
      if (!name) { RB.toast(t('shop_e_name'), 'err'); RB.feel('err'); return; }
      if (!(price >= 0) || price > 9999) { RB.toast(t('shop_e_price'), 'err'); RB.feel('err'); return; }
      var vars;
      if (st.sizes) {
        var seen = {}, bad = false;
        vars = st.vars.filter(function (v) { return v.v || v.q; }).map(function (v) { var q = parseInt(v.q || '0', 10); if (!v.v || seen[v.v] || !(q >= 0)) bad = true; seen[v.v] = 1; return { v: v.v, q: q }; });
        if (bad || !vars.length) { RB.toast(t('shop_e_sizes'), 'err'); RB.feel('err'); return; }
      } else {
        var q = parseInt(st.qty || '0', 10); if (!(q >= 0)) { RB.toast(t('shop_e_sizes'), 'err'); RB.feel('err'); return; }
        vars = [{ v: '', q: q }];
      }
      var p = { id: it ? it.id : null, cat: st.cat, name: name, price: price.toFixed(2), descr: RB.val('si-descr'), variants: vars, active: st.active, photo: st.photo || null };
      RB.act(ctl.right, function () { return RB.write('rc_shop_item_save', { p: p }); }, t('saved')).then(function (x) { if (x && x.ok) { ctl.close(true); reload(); } });
    } } });
  }

  /* ---------- Home e Altro ---------- */
  RB.shopInfo = function () { return (RB.S.d && RB.S.d.shop) || { open: 0, topay: 0, mine: 0 }; };
  RB.shopRow = function (id) {
    var s = RB.shopInfo(), n = cartCount();
    return RB.row({ lead: RB.icon('store'), title: t('shop_title'), id: id || 'shop-row',
      sub: s.mine ? t('shop_mine_open_n', s.mine) : n ? t('shop_in_cart_n', n) : t('shop_sub'),
      right: mgr() && s.open ? RB.chip(String(s.open), 'wa') : null, onclick: function () { RB.shopOpen(s.mine && !n ? 'mine' : 'cat'); } });
  };
})();
