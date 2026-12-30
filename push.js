/* Roadbook · notifiche push: promemoria dei Run per tutti, emergenze per chi le gestisce */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t;
  var VAPID = 'BBNPHpLbjwtvZnqOsHc-0zWfDRDXerku38I_tiQ_666qrh_3h98aZ892pqbsPTLFxVyz3ltw4Hr3EUnTvwGRcQY';
  function u8(b64) { var p = '='.repeat((4 - b64.length % 4) % 4), s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  RB.pushSupported = function () { return !!(navigator.serviceWorker && window.PushManager && window.Notification); };
  /* su iPhone e iPad le notifiche funzionano solo se l'app è aggiunta alla schermata Home */
  RB.pushNeedsInstall = function () { return RB.isIOS() && !RB.isStandalone(); };
  RB.pushState = function () {
    if (!RB.pushSupported()) return Promise.resolve(RB.pushNeedsInstall() ? 'install' : 'unsupported');
    if (Notification.permission === 'denied') return Promise.resolve('denied');
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) { return s && Notification.permission === 'granted' ? 'on' : 'off'; }, function () { return 'off'; });
  };
  /* scelta di ciascuno su questo telefono: 'off' le ha spente dal Profilo, 'ask' la richiesta è già stata mostrata */
  function choice(v) { var k = 'rb.push.' + (RB.S.me && RB.S.me.id); try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch (e) {} return v || 'ask'; }
  RB.pushRefused = function () { return choice() === 'off'; };
  /* registra di nuovo un telefono già attivo a nome di chi è entrato */
  function sync() {
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) { return s ? RB.rpc('rc_push_save', { p_code: RB.S.code, p_sub: s.toJSON() }) : { ok: false }; }).catch(function () { return { ok: false }; });
  }
  RB.pushEnable = function () {
    choice('ask');
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') return { ok: false, error: 'denied' };
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription().then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID) }); });
      }).then(function (s) { return RB.rpc('rc_push_save', { p_code: RB.S.code, p_sub: s.toJSON() }); });
    }).catch(function () { return { ok: false, error: 'generic' }; });
  };
  RB.pushDisable = function () {
    choice('off');
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) {
      if (!s) return { ok: true };
      var ep = s.endpoint; return s.unsubscribe().then(function () { return RB.rpc('rc_push_delete', { p_code: RB.S.code, p_endpoint: ep }); });
    }).catch(function () { return { ok: false, error: 'generic' }; });
  };
  /* dopo l'accesso le notifiche sono attive per tutti, salvo chi le spegne: il telefono pretende un «Consenti», chiesto una volta sola.
     Si risolve quando non c'è più niente da chiedere */
  RB.pushStart = function () {
    if (!RB.pushSupported() || Notification.permission === 'denied') return Promise.resolve();
    var code = RB.S.code;
    return navigator.serviceWorker.getRegistration().then(function (reg) { return reg ? RB.pushState() : ''; }).catch(function () { return ''; }).then(function (s) {
      if (!code || RB.S.code !== code) return;
      if (s === 'on') return RB.pushRefused() ? RB.pushDisable() : sync();
      if (s !== 'off' || RB.pushRefused()) return;
      if (Notification.permission === 'granted') return RB.pushEnable();
      if (!choice() && !RB.sheets.length) return ask();
    }).then(function () { if (RB.S.code === code && RB.icPushCheck) RB.icPushCheck(); });
  };
  var asking = null;
  RB.on('logout', function () { if (asking) asking.close(true); });
  function ask() {
    choice('ask');
    return new Promise(function (resolve) {
      var ok = h('button', { type: 'button', class: 'btn pri', id: 'pa-on', onclick: function () {
        ok.disabled = true;
        RB.pushEnable().then(function (r) { if (r && r.ok === false) RB.toast(r.error === 'denied' ? t('push_denied') : RB.errMsg(r.error), 'err'); else { RB.feel('ok'); RB.toast(t('push_added')); } if (asking) asking.close(true); });
      } }, t('push_on'));
      var pts = [t('pa_runs')]; if (RBL.rideOrg(RB.S.me)) pts.push(t('pa_ic')); if (RB.can('emergency_manage')) pts.push(t('pa_sos'));
      asking = RB.sheet({ title: t('push_sec'), leftLabel: t('later'), content: h('div', { id: 'pa' }, h('p', null, t('pa_intro')), h('ul', { class: 'gd-pts' }, pts.map(function (p) { return h('li', null, p); })), h('p', { class: 'sm' }, t('pa_how', RB.lastTabLabel())), ok),
        onclose: function () { asking = null; RB.icPushLater(); resolve(); } });
    });
  }
  /* notifica di prova a questo solo dispositivo: dimostra che arriva anche ad app chiusa */
  RB.pushTest = function () {
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) {
      return s ? RB.rpc('rc_push_test', { p_code: RB.S.code, p_endpoint: s.endpoint }) : { ok: false, error: 'not_found' };
    }).catch(function () { return { ok: false, error: 'generic' }; });
  };
  /* riga in Altro → Emergenze: attiva o disattiva */
  RB.pushRow = function () {
    var row = RB.row({ lead: RB.icon('alert'), title: t('push_title'), sub: t('push_checking'), go: false, cls: 'push-row' }), sub = row.querySelector('.rt span');
    var btn = h('button', { type: 'button', class: 'btn ghost sm2', id: 'push-btn', style: 'display:none' }, '');
    var tbtn = h('button', { type: 'button', class: 'btn ghost sm2', id: 'push-test', style: 'display:none' }, t('push_test'));
    tbtn.addEventListener('click', function () { RB.pushTest().then(function (r) { RB.toast(r && r.ok ? t('push_test_sent') : (r && r.error === 'not_found' ? t('push_test_none') : RB.errMsg(r && r.error)), r && r.ok ? '' : 'err'); }); });
    var ibtn = h('button', { type: 'button', class: 'btn ghost sm2', id: 'push-install', style: 'display:none', onclick: function () { RB.installGuide(); } }, t('ig_how'));
    row.appendChild(btn); row.appendChild(tbtn); row.appendChild(ibtn);
    function paint() {
      RB.pushState().then(function (s) {
        sub.textContent = s === 'on' ? (RB.can('emergency_manage') ? t('push_s_on_mgr') : t('push_s_on')) : t('push_s_' + s); btn.style.display = (s === 'on' || s === 'off') ? '' : 'none'; btn.textContent = s === 'on' ? t('push_off') : t('push_on'); btn.setAttribute('data-s', s); tbtn.style.display = s === 'on' ? '' : 'none'; ibtn.style.display = s === 'install' ? '' : 'none';
      });
    }
    btn.addEventListener('click', function () {
      var on = btn.getAttribute('data-s') === 'on'; btn.disabled = true;
      (on ? RB.pushDisable() : RB.pushEnable()).then(function (r) { btn.disabled = false; if (r && r.ok === false) RB.toast(r.error === 'denied' ? t('push_denied') : RB.errMsg(r.error), 'err'); else RB.toast(on ? t('push_removed') : t('push_added')); paint(); });
    });
    paint(); return row;
  };
})();
