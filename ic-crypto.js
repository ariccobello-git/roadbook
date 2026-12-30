/* Roadbook · cifratura della voce dell'Intercom, da telefono a telefono (8.6.0). Gira in un processo a parte.
   Ogni pezzetto di voce parte già cifrato (AES-256-GCM): Cloudflare lo smista ma non ha la chiave. Ciò che non si decifra si scarta, non si riproduce.
   Formato: primo byte Opus in chiaro ma autenticato | voce cifrata e sigillo | 12 byte di contatore | giorno della chiave */
(function () {
  'use strict';
  var IV = 12, TAG = 16;
  function load(list) {
    var keys = {};
    return Promise.all(list.map(function (k) {
      var raw = new Uint8Array(k[1].match(/../g).map(function (x) { return parseInt(x, 16); }));
      return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']).then(function (x) { keys[k[0]] = x; });
    })).then(function () { return keys; });
  }
  function join(parts) {
    var n = 0, out = new Uint8Array(parts.reduce(function (s, p) { return s + p.length; }, 0));
    parts.forEach(function (p) { out.set(p, n); n += p.length; }); return out.buffer;
  }
  /* il contatore non si ripete mai con la stessa chiave: 8 byte a caso per ogni traccia, poi un numero progressivo */
  function sealer(keys, kid) {
    var iv = crypto.getRandomValues(new Uint8Array(IV)), n = 0, num = new DataView(iv.buffer);
    return function (f, out) {
      var d = new Uint8Array(f.data), head = d.slice(0, 1); if (!d.length) return;
      num.setUint32(8, n++); var my = iv.slice();
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: my, additionalData: head }, keys[kid], d.subarray(1)).then(function (x) { f.data = join([head, new Uint8Array(x), my, new Uint8Array([kid])]); out.enqueue(f); });
    };
  }
  function opener(keys) {
    return function (f, out) {
      var d = new Uint8Array(f.data), end = d.length - 1 - IV, key = keys[d[d.length - 1]]; if (end < 1 + TAG || !key) return;
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(end, end + IV), additionalData: d.slice(0, 1) }, key, d.slice(1, end)).then(function (x) { f.data = join([d.slice(0, 1), new Uint8Array(x)]); out.enqueue(f); }, function () {});
    };
  }
  self.onrtctransform = function (e) {
    var x = e.transformer, o = x.options, ready = load(o.keys).then(function (k) { return o.op === 'enc' ? sealer(k, o.keys[0][0]) : opener(k); });
    x.readable.pipeThrough(new TransformStream({ transform: function (f, out) { return ready.then(function (run) { return run(f, out); }); } })).pipeTo(x.writable).catch(function () {});
  };
})();
