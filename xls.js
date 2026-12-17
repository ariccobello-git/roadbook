/* Roadbook · Excel: lettura, modello e esportazioni (libreria SheetJS caricata solo quando serve) */
(function () {
  'use strict';
  var RB = window.RB = window.RB || {};
  var SRC = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  var loading = null;

  function lib() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = SRC; s.onload = function () { res(window.XLSX); };
      s.onerror = function () { loading = null; rej(new Error('xlsx-load')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  /* file scelto dall'utente -> matrice di celle */
  function read(file) {
    return lib().then(function (X) {
      return new Promise(function (res, rej) {
        var fr = new FileReader();
        fr.onerror = function () { rej(new Error('read')); };
        fr.onload = function () {
          try {
            var wb = X.read(fr.result, { type: 'array' });
            var ws = wb.Sheets[wb.SheetNames[0]];
            res(X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }));
          } catch (e) { rej(e); }
        };
        fr.readAsArrayBuffer(file);
      });
    });
  }

  function save(X, wb, name) { X.writeFile(wb, name); }

  function template() {
    return lib().then(function (X) {
      var wb = X.utils.book_new();
      var head = ['Cognome', 'Nome', 'Telefono', 'Email', 'Data di nascita', 'N. Tessera', 'Moto', 'Ruolo', 'Stato', 'Data iscrizione', 'Effettivo dal', 'Scadenza HOG', 'Liberatoria', 'Note'];
      var ws = X.utils.aoa_to_sheet([head]);
      ws['!cols'] = head.map(function (h) { return { wch: Math.max(14, h.length + 2) }; });
      X.utils.book_append_sheet(wb, ws, 'Soci');
      var roles = RB.profiles().filter(function (p) { return RB.covers(p.key); });
      var info = [[RB.t('xls_help_title')], [RB.t('xls_help_1')], [RB.t('xls_help_2')], [RB.t('xls_help_3')], [RB.t('xls_help_4')], [RB.t('xls_help_5')]];
      var w2 = X.utils.aoa_to_sheet(info); w2['!cols'] = [{ wch: 100 }];
      X.utils.book_append_sheet(wb, w2, RB.t('xls_help_sheet'));
      var rr = [[RB.t('role'), RB.t('xls_roles_perms')]].concat(roles.map(function (p) {
        return [RB.titleName(p.key), p.perms.map(function (k) { return RB.t('perm_' + k); }).join(', ')];
      }));
      var w3 = X.utils.aoa_to_sheet(rr); w3['!cols'] = [{ wch: 26 }, { wch: 110 }];
      X.utils.book_append_sheet(wb, w3, RB.t('xls_roles_sheet'));
      save(X, wb, 'roadbook-modello-soci.xlsx');
    });
  }

  function exportMembers() {
    return lib().then(function (X) {
      var rows = [['Cognome', 'Nome', 'Telefono', 'Email', 'Data di nascita', 'N. Tessera', 'Moto', 'Ruolo', 'Stato', 'Data iscrizione', 'Effettivo dal', 'Scadenza HOG', 'Liberatoria', 'Attivo', 'Note']];
      RB.members().forEach(function (m) {
        rows.push([m.last_name, m.first_name, m.phone || '', m.email || '', m.birth_date || '', m.tessera || '', m.bike || '', RB.titleName(m.title), m.status === 'prospect' ? 'Prospect' : 'Effettivo', m.joined_on || '', m.effective_on || '', m.hog_until || '', m.release_year || '', m.active ? 'Si' : 'No', m.notes || '']);
      });
      var wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet(rows);
      ws['!cols'] = [14, 16, 16, 26, 14, 12, 18, 18, 11, 14, 14, 14, 11, 8, 30].map(function (w) { return { wch: w }; });
      X.utils.book_append_sheet(wb, ws, 'Soci');
      save(X, wb, 'roadbook-soci.xlsx');
    });
  }


  /* tutti i fogli di un file -> { Nome: righe } */
  function readBook(file) {
    return lib().then(function (X) {
      return new Promise(function (res, rej) {
        var fr = new FileReader();
        fr.onerror = function () { rej(new Error('read')); };
        fr.onload = function () {
          try {
            var wb = X.read(fr.result, { type: 'array' }), out = {};
            wb.SheetNames.forEach(function (n) { out[n] = X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }); });
            res({ names: wb.SheetNames, sheets: out });
          } catch (e) { rej(e); }
        };
        fr.readAsArrayBuffer(file);
      });
    });
  }
  /* modello per importare Run (e, se vuoi, lo storico delle presenze) */
  function runTemplate() {
    return lib().then(function (X) {
      var wb = X.utils.book_new(), head = ['Titolo', 'Data', 'Ora', 'Giorni', 'Ritrovo', 'Destinazione', 'Km', 'Difficoltà', 'Quota', 'Descrizione', 'Stato'];
      var ws = X.utils.aoa_to_sheet([head, ['Giro dei Castelli', '15/03/2026', '09:00', 1, 'Ostia, Piazzale del Lido', 'Frascati', 120, 'media', 10, 'Pranzo al sacco', '']]);
      ws['!cols'] = head.map(function (h0) { return { wch: Math.max(14, h0.length + 4) }; }); X.utils.book_append_sheet(wb, ws, 'Run');
      var att = X.utils.aoa_to_sheet([['Titolo Run', 'Cognome', 'Nome', 'Presente'], ['Giro dei Castelli', 'Rossi', 'Mario', 'si']]); att['!cols'] = [28, 18, 16, 10].map(function (w) { return { wch: w }; });
      X.utils.book_append_sheet(wb, att, 'Presenze');
      var info = X.utils.aoa_to_sheet([[RB.t('x2_help_1')], [RB.t('x2_help_2')], [RB.t('x2_help_3')], [RB.t('x2_help_4')]]); info['!cols'] = [{ wch: 110 }];
      X.utils.book_append_sheet(wb, info, RB.t('x2_help_sheet'));
      save(X, wb, 'roadbook-modello-run.xlsx');
    });
  }

  /* elenco con codice e link di invito per ogni persona (da usare per inviare gli accessi) */
  function exportCodes() {
    return lib().then(function (X) {
      var head = [RB.t('last_name'), RB.t('first_name'), RB.t('role'), RB.t('phone'), 'Email', RB.t('xc_code'), RB.t('xc_link'), 'WhatsApp'];
      var rows = [head], link = [], wa = [];
      RB.members().filter(function (m) { return m.active && m.access_code; }).forEach(function (m, i) {
        var d = RB.waDigits(m.phone);
        rows.push([m.last_name, m.first_name, RB.titleName(m.title), m.phone || '', m.email || '', m.access_code.slice(0, 4) + '-' + m.access_code.slice(4), RB.inviteLink(m.access_code), d ? 'WhatsApp' : '']);
        link.push(i + 1); if (d) wa.push([i + 1, 'https://wa.me/' + d + '?text=' + encodeURIComponent(RB.inviteText(m))]);
      });
      var ws = X.utils.aoa_to_sheet(rows);
      link.forEach(function (r) { var c = ws['G' + (r + 1)]; if (c) c.l = { Target: c.v }; });
      wa.forEach(function (x) { var c = ws['H' + (x[0] + 1)]; if (c) c.l = { Target: x[1] }; });
      ws['!cols'] = [18, 16, 18, 16, 26, 12, 48, 12].map(function (w) { return { wch: w }; });
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, RB.t('xc_sheet'));
      save(X, wb, 'roadbook-codici-accesso.xlsx');
    });
  }

  /* tabella qualsiasi (report): intestazioni, righe, nome del foglio */
  function exportTable(name, head, rows) {
    return lib().then(function (X) {
      var wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet([head].concat(rows));
      ws['!cols'] = head.map(function (h0) { return { wch: Math.max(12, String(h0).length + 4) }; });
      X.utils.book_append_sheet(wb, ws, String(name).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Report');
      save(X, wb, 'roadbook-' + String(name).replace(/[^\w\-]+/g, '_').toLowerCase() + '.xlsx');
    });
  }

  /* copia completa prima di un reset: soci, Run, iscrizioni, pagamenti, spese (un foglio ciascuno) */
  function exportAll() {
    return lib().then(function (X) {
      var d = RB.S.d || {}, p = RB.S.pay || {}, wb = X.utils.book_new();
      function sheet(name, head, rows) { var ws = X.utils.aoa_to_sheet([head].concat(rows)); ws['!cols'] = head.map(function (h0) { return { wch: Math.max(12, String(h0).length + 4) }; }); X.utils.book_append_sheet(wb, ws, name); }
      function mn(id) { var m = RB.mem(id); return m ? [m.last_name, m.first_name] : ['', '']; }
      function rn(id) { var r = RB.run(id); return r ? r.title : ''; }
      sheet('Soci', ['Cognome', 'Nome', 'Telefono', 'Email', 'Data di nascita', 'N. Tessera', 'Moto', 'Ruolo', 'Data iscrizione', 'Scadenza HOG', 'Liberatoria', 'Attivo', 'Note'],
        RB.members().map(function (m) { return [m.last_name, m.first_name, m.phone || '', m.email || '', m.birth_date || '', m.tessera || '', m.bike || '', RB.titleName(m.title), m.joined_on || '', m.hog_until || '', m.release_year || '', m.active ? 'Si' : 'No', m.notes || '']; }));
      sheet('Run', ['Titolo', 'Data', 'Giorni', 'Stato', 'Ritrovo', 'Destinazione', 'Km', 'Difficoltà', 'Quota'],
        (d.runs || []).map(function (r) { return [r.title, String(r.run_date || '').slice(0, 16).replace('T', ' '), r.days || 1, r.status || '', r.meeting_point || '', r.destination || '', r.km || '', r.difficulty || '', r.fee || '']; }));
      sheet('Iscrizioni', ['Run', 'Cognome', 'Nome', 'Risposta', 'Passeggero', 'Camera', 'Presente'],
        (d.signups || []).map(function (s) { var n = mn(s.member_id); return [rn(s.run_id), n[0], n[1], s.status, s.passengers || 0, s.room || '', s.checked_in ? 'Si' : '']; }));
      sheet('Pagamenti', ['Run', 'Cognome', 'Nome', 'Data', 'Metodo', 'Importo', 'Nota'],
        (p.payments || []).map(function (x) { var n = mn(x.member_id); return [rn(x.run_id), n[0], n[1], x.paid_on, x.method, +x.amount, x.note || '']; }));
      sheet('Spese', ['Run', 'Voce', 'Data', 'Importo', 'Nota'], (p.expenses || []).map(function (x) { return [rn(x.run_id), x.label, x.paid_on, +x.amount, x.note || '']; }));
      save(X, wb, 'roadbook-copia-' + new Date().toISOString().slice(0, 10) + '.xlsx');
    });
  }

  /* programma di un Run da file: .xlsx/.xls/.ods/.csv (primo foglio), .docx (testo), .txt */
  function programText(file) {
    var name = String(file && file.name || '').toLowerCase();
    if (/\.txt$/.test(name)) return file.text();
    if (/\.doc$/.test(name)) return Promise.reject(new Error('doc-old'));
    if (!/\.(xlsx|xls|ods|csv|docx)$/.test(name)) return Promise.reject(new Error('type'));
    return Promise.all([lib(), file.arrayBuffer()]).then(function (v) {
      var X = v[0], buf = new Uint8Array(v[1]);
      if (/\.docx$/.test(name)) {
        var z = X.CFB.read(buf, { type: 'array' }), f = X.CFB.find(z, '/word/document.xml');
        if (!f) throw new Error('docx');
        return window.RBL.docxText(new TextDecoder('utf-8').decode(f.content));
      }
      var wb = X.read(buf, { type: 'array', cellDates: true }), ws = wb.Sheets[wb.SheetNames[0]];
      return window.RBL.rowsToProgram(X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }));
    });
  }

  RB.xls = { readBook: readBook, programText: programText, runTemplate: runTemplate, exportTable: exportTable, read: read, template: template, exportMembers: exportMembers, exportCodes: exportCodes, exportAll: exportAll };
})();
