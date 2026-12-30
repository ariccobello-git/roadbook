/* Roadbook · privacy (GDPR, 7.1.0): informativa al primo accesso, richiesta di cancellazione dei dati, nota di conservazione.
   La cancellazione non è automatica: la richiesta arriva al Direttivo come avviso e decide il Direttore. */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t;
  var KEEP_YEARS = 10;   /* backup annuali: obblighi contabili (art. 2220 c.c.), poi vanno eliminati */
  var open = null, waiting = [];

  /* il numero cambia con l'informativa: ogni telefono richiede al server se chi entra ha letto la versione nuova */
  function key() { return 'rb.gdpr2.' + (RB.S.me && RB.S.me.id); }
  function seen() { try { return localStorage.getItem(key()) === '1'; } catch (e) { return false; } }
  function mark() { try { localStorage.setItem(key(), '1'); } catch (e) {} }
  function done() { var w = waiting; waiting = []; w.forEach(function (f) { f(); }); }
  RB.privacyEmail = function () { var c = RB.S.d && RB.S.d.settings && RB.S.d.settings.chapter; return (c && c.privacy_email) || ''; };

  /* testo dell'informativa: breve, a punti, uguale al primo accesso e in Profilo → Privacy */
  RB.privacyText = function () {
    var mail = RB.privacyEmail();
    var pts = [t('gd_p_who', RB.chapterName()), t('gd_p_what'), t('gd_p_why'), t('gd_p_share'), t('gd_p_ic'), t('gd_p_push'), t('gd_p_keep'), t('gd_p_rights'),
      mail ? t('gd_p_mail', mail) : t('gd_p_dir')];
    return h('div', { class: 'gd-txt' }, h('p', null, t('gd_intro', RB.chapterName())),
      h('ul', { class: 'gd-pts' }, pts.map(function (p) { return h('li', null, p); })));
  };

  /* al primo accesso di ogni codice: l'informativa resta finché non si tocca «Ho capito».
     Se il server non risponde o non conosce ancora la funzione, l'app non si blocca. */
  RB.privacyCheck = function () {
    return new Promise(function (resolve) {
      if (!RB.S.code || !RB.S.me || seen()) { resolve(); return; }
      if (open) { waiting.push(resolve); return; }
      RB.rpc('rc_gdpr', { p_code: RB.S.code }).then(function (r) {
        if (r && r.ok && r.gdpr_ok === true) { mark(); resolve(); return; }
        if (!(r && r.ok && r.gdpr_ok === false) || !RB.S.code) { resolve(); return; }
        waiting.push(resolve); notice();
      });
    });
  };
  function notice() {
    var btn = h('button', { type: 'button', class: 'btn pri', id: 'gd-ok', onclick: function () {
      btn.disabled = true;
      RB.rpc('rc_gdpr', { p_code: RB.S.code, p_accept: true }).then(function (r) {
        btn.disabled = false;
        if (!(r && r.ok)) { RB.toast(RB.errMsg(r && r.error), 'err'); return; }
        mark(); RB.feel('ok'); var c = open; open = null; c.close(true); done();
      });
    } }, t('gd_ok'));
    var body = h('div', { id: 'gd-first' }, RB.privacyText(), btn);
    open = RB.sheet({ title: t('gd_title'), content: body, full: true, lock: true, keep: true, cls: 'gd-sheet',
      onclose: function () { if (open) { open = null; done(); } } });
  }
  RB.on('logout', function () { if (open) { var c = open; open = null; c.close(true); waiting = []; } });

  /* Profilo → Privacy e dati: informativa sempre consultabile; i soci possono chiedere la cancellazione */
  RB.privacySheet = function () {
    var body = h('div', { id: 'gd-sheet' }, RB.privacyText());
    if (RB.simpleView()) {
      body.appendChild(RB.secT(t('gd_rights_t')));
      body.appendChild(h('div', { class: 'list', id: 'gd-erase-list' }, RB.row({ lead: RB.icon('trash'), title: t('gd_erase'), sub: t('gd_erase_d'), id: 'gd-erase', onclick: eraseSheet })));
    }
    return RB.sheet({ title: t('gd_title'), content: body, full: true, leftLabel: t('close') });
  };
  function eraseSheet() {
    var body = h('div', { id: 'gd-erase-box' },
      h('p', null, t('gd_er_intro')),
      RB.secT(t('gd_er_del')), h('ul', { class: 'gd-pts' }, h('li', null, t('gd_er_d1')), h('li', null, t('gd_er_d2')), h('li', null, t('gd_er_d3'))),
      RB.secT(t('gd_er_keep')), h('ul', { class: 'gd-pts' }, h('li', null, t('gd_er_k1')), h('li', null, t('gd_er_k2'))),
      h('p', { class: 'sm' }, t('gd_er_how')));
    var ctl = RB.sheet({ title: t('gd_erase'), content: body, full: true, leftLabel: t('cancel'),
      right: { label: t('gd_er_send'), danger: true, fn: function () {
        RB.ask({ title: t('gd_er_q'), msg: t('gd_er_q_d'), ok: t('gd_er_send'), danger: true }).then(function (yes) {
          if (!yes) return;
          RB.act(ctl.right, function () { return RB.rpc('rc_gdpr_erase_request', { p_code: RB.S.code }); }).then(function (r) {
            if (!(r && r.ok)) return;
            ctl.close(true); RB.feel('ok');
            RB.toast(r.again ? t('gd_er_again') : t('gd_er_sent'));
          });
        });
      } } });
    return ctl;
  }

  /* Report del Chapter: promemoria della conservazione dei dati (solo chi vede i report) */
  RB.privacyNote = function () {
    return h('div', { class: 'card gd-note', id: 'gd-note' }, h('b', null, t('gd_ret_t')), h('p', { class: 'sm' }, t('gd_ret', KEEP_YEARS)));
  };
})();
