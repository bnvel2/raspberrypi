/* ProtoLab — pont avec l'exécutable Windows (fenêtres Ouvrir / Enregistrer natives) */
'use strict';
(function () {
  var m = location.search.match(/[?&]token=([\w-]+)/);
  if (!m) return;
  var TOKEN = m[1];
  PL.NATIVE = true;
  function api(path, body) {
    return fetch(path, { method: body ? 'POST' : 'GET', headers: { 'X-Token': TOKEN, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || r.statusText); return j; }); });
  }
  function ping() { api('/api/ping').catch(function () {}); }
  ping(); setInterval(ping, 2000);
  function toB64(data) {
    return new Promise(function (res) {
      var blob = data instanceof Blob ? data : new Blob([data]);
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result).split(',')[1] || ''); };
      fr.readAsDataURL(blob);
    });
  }
  function baseName() { return (App.prj.name || 'projet').replace(/[\\/:*?"<>|]+/g, '').trim() || 'projet'; }
  App.filePath = null;
  var origSet = App.setProject;
  App.setProject = function (p, k) { App.filePath = null; return origSet(p, k); };

  App.io.nativeDownload = function (name, data) {
    return toB64(data).then(function (b) { return api('/api/save', { name: name, b64: b }); })
      .then(function (r) { if (r.path) App.ui.toast('Fichier enregistré : ' + r.path); })
      .catch(function (e) { App.ui.toast('Enregistrement impossible : ' + e.message, 'err'); });
  };
  App.io.save = function (asNew) {
    var data = JSON.stringify(App.prj, null, 1);
    toB64(data).then(function (b) { return api('/api/save', { name: baseName() + '.protolab', b64: b, project: true, path: asNew ? '' : (App.filePath || '') }); })
      .then(function (r) { if (r.path) { App.filePath = r.path; App.ui.toast('Projet enregistré : ' + r.path); document.title = App.prj.name + ' — ProtoLab'; } })
      .catch(function (e) { App.ui.toast('Enregistrement impossible : ' + e.message, 'err'); });
  };
  App.io.open = function () {
    api('/api/open', {}).then(function (r) { if (r.text !== undefined && r.text !== null && r.path) { App.io.load(r.text, r.name); App.filePath = r.path; } })
      .catch(function (e) { App.ui.toast('Ouverture impossible : ' + e.message, 'err'); });
  };
  window.addEventListener('load', function () {
    setTimeout(function () {
      api('/api/initial').then(function (r) { if (r.text) { App.io.load(r.text, r.name); App.filePath = r.path; } }).catch(function () {});
    }, 300);
  });
})();
