/* ProtoLab — interface : bibliothèque, inspecteur, menus, panneaux */
'use strict';
App.ui = (function () {
  var U = {};
  var WIRECOLORS = [['#e03131', 'rouge'], ['#222', 'noir'], ['#2a7de1', 'bleu'], ['#f2c200', 'jaune'], ['#2f9e44', 'vert'], ['#f08c00', 'orange'], ['#dee2e6', 'blanc'], ['#868e96', 'gris'], ['#9c36b5', 'violet'], ['#8b4513', 'marron']];

  // aperçu SVG d'une pièce
  U.preview = function (type, props, view) {
    var d = PL.LIB[type];
    view = view || (d.views.bb ? 'bb' : (d.views.sch ? 'sch' : 'pcb'));
    var part = { id: 'x', type: type, ref: d.ref + '?', props: props || PL.defaults(type) };
    part[view] = { x: 0, y: 0, r: 0 };
    var b = d[view].bbox(part.props, part), pad = view === 'pcb' ? 1 : 0.3;
    var inner = d[view].draw(part.props, null, part, 0);
    if (view === 'pcb') d.pcb.pads(part.props).forEach(function (q) { inner += q.shape === 'circle' ? PL.S.circ(q.x, q.y, q.w / 2, '#d4a52c') : PL.S.rect(q.x - q.w / 2, q.y - q.h / 2, q.w, q.h, '#d4a52c', null, 0, q.shape === 'oval' ? Math.min(q.w, q.h) / 2 : 0); if (q.drill) inner += PL.S.circ(q.x, q.y, q.drill / 2, '#1b1b1b'); });
    return '<svg viewBox="' + [b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad].map(PL.S.n).join(' ') + '" preserveAspectRatio="xMidYMid meet" style="' + (view === 'pcb' ? 'background:#1f5f2f;border-radius:6px' : '') + '">' + inner + '</svg>';
  };

  // ---------------------------------------------------------------- bibliothèque
  U.bin = function () {
    var q = ($('search').value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), html = '';
    PL.CATS.forEach(function (cat) {
      var items = PL.LIBORDER.filter(function (t) {
        var d = PL.LIB[t]; if (d.cat !== cat) return false;
        if (!q) return true;
        return (d.name + ' ' + (d.desc || '') + ' ' + (d.pkg || '') + ' ' + t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').indexOf(q) >= 0;
      });
      if (!items.length) return;
      html += '<div class="cat' + (U.closed && U.closed[cat] && !q ? ' closed' : '') + '" data-cat="' + cat + '"><h4>' + cat + ' (' + items.length + ')</h4><div class="items">';
      items.forEach(function (t) { html += '<div class="item" draggable="true" data-type="' + t + '" title="' + PL.esc(PL.LIB[t].desc || '') + '">' + U.preview(t) + PL.esc(PL.LIB[t].name) + '</div>'; });
      html += '</div></div>';
    });
    $('binList').innerHTML = html || '<p style="color:#999;padding:8px">Aucun composant trouvé.</p>';
  };
  function initBin() {
    U.closed = {};
    $('search').addEventListener('input', U.bin);
    var list = $('binList');
    list.addEventListener('click', function (e) {
      var h = e.target.closest('h4'); if (h) { var c = h.parentNode.dataset.cat; U.closed[c] = !U.closed[c]; h.parentNode.classList.toggle('closed'); return; }
      var it = e.target.closest('.item'); if (!it) return;
      var el = $('canvas'); App.addPartAt(it.dataset.type, App.toWorld(el.clientWidth / 2, el.clientHeight / 2));
    });
    list.addEventListener('dragstart', function (e) {
      var it = e.target.closest('.item'); if (!it) return;
      e.dataTransfer.setData('text/x-protolab', it.dataset.type); e.dataTransfer.setData('text/plain', it.dataset.type); e.dataTransfer.effectAllowed = 'copy';
    });
    U.bin();
  }

  // ---------------------------------------------------------------- inspecteur
  U.valueSummary = function (part) {
    var d = PL.LIB[part.type], v = '';
    d.props.slice(0, 2).forEach(function (pr) { if (pr.kind === 'value') v += ' ' + PL.fmt(part.props[pr.k], pr.unit); });
    return v;
  };
  function propRow(part, pr) {
    var val = part.props[pr.k], id = 'pp_' + pr.k;
    if (pr.kind === 'hidden' || pr.kind === 'nanoio') return '';
    var h = '<div class="row"><label for="' + id + '">' + pr.label + '</label>';
    if (pr.kind === 'value') {
      h += '<input type="text" id="' + id + '" data-k="' + pr.k + '" data-kind="value" value="' + PL.esc(PL.fmt(val, '', 4).trim()) + '" list="dl_' + pr.k + '" title="Exemples : 4k7, 220, 100n, 10µ, 2.2M"><span class="val">' + (pr.unit || '') + '</span>';
      if (pr.series) {
        h += '<datalist id="dl_' + pr.k + '">';
        [1, 10, 100, 1e3, 1e4, 1e5].forEach(function (m) { pr.series.forEach(function (s) { h += '<option value="' + PL.fmt(s * m, '', 3).trim() + '">'; }); });
        h += '</datalist>';
      }
    } else if (pr.kind === 'select') {
      h += '<select id="' + id + '" data-k="' + pr.k + '" data-kind="select">';
      pr.options.forEach(function (o) { h += '<option value="' + PL.esc(String(o)) + '"' + (String(o) === String(val) ? ' selected' : '') + '>' + PL.esc(pr.fmt ? pr.fmt(o) : (typeof o === 'number' && pr.unit ? PL.fmt(o, pr.unit) : o)) + '</option>'; });
      h += '</select>';
    } else if (pr.kind === 'slider') {
      h += '<input type="range" id="' + id + '" data-k="' + pr.k + '" data-kind="slider" min="' + pr.min + '" max="' + pr.max + '" step="' + pr.step + '" value="' + val + '"><span class="val" id="pv_' + pr.k + '">' + PL.esc(pr.fmt ? pr.fmt(val) : val) + '</span>';
    }
    return h + '</div>';
  }
  var NANOMODES = [['in', 'Entrée'], ['pullup', 'Entrée pull-up'], ['high', 'Sortie HAUT'], ['low', 'Sortie BAS'], ['blink', 'Clignote'], ['pwm', 'MLI (PWM)']];
  function nanoTable(part) {
    if (PL.ardIsProg(part.props)) {
      var r = PL.Arduino.compile(part.props.code || '', part.type), dr = part.props.draft !== undefined && part.props.draft !== part.props.code;
      var h0 = '<section><h5>Programme</h5><div class="desc">' + (r.ok ? '<span style="color:#1d7a35">Programme correct</span> : fonctions ' + r.prog.funcs.map(function (f) { return f + '()'; }).join(', ') : '<span style="color:#b3261e">Erreur ligne ' + r.line + ' : ' + PL.esc(r.error) + '</span>') + (dr ? '<br><i>Modifications non téléversées dans l’éditeur.</i>' : '') + '</div>';
      h0 += '<div class="btns" style="margin-top:6px"><button data-a="code" class="pri">Ouvrir le programme</button><button data-a="serial">Moniteur série</button></div></section>';
      h0 += '<section><h5>État des broches (simulation)</h5><table class="pins nano">';
      (part.type === 'uno' ? ['D0', 'D1'].concat(PL.UNOIO) : part.type === 'esp32' ? PL.ESPIO : ['D0', 'D1'].concat(PL.NANOIO)).forEach(function (name) { h0 += '<tr><td>' + name + '</td><td class="nread" data-read="' + name + '"></td></tr>'; });
      return h0 + '</table></section>';
    }
    var io = part.props.io || {}, h = '<section><h5>Broches de l’Arduino</h5><table class="pins nano">';
    (part.type === 'uno' ? PL.UNOIO : part.type === 'esp32' ? PL.ESPIO : PL.NANOIO).forEach(function (name) {
      var c = io[name] || { m: 'in' };
      if (((name[0] === 'A' && +name[1] >= 6) || /^GPIO(3[4-9])$/.test(name)) && c.m !== 'in') c.m = 'in';
      h += '<tr><td>' + name + '</td><td><select data-nano="' + name + '">';
      var inOnly = /A[67]/.test(name) || /^GPIO(3[4-9])$/.test(name);
      NANOMODES.forEach(function (m) { if (inOnly && m[0] !== 'in') return; if (m[0] === 'pwm' && part.type !== 'esp32' && ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'].indexOf(name) < 0) return; h += '<option value="' + m[0] + '"' + (c.m === m[0] ? ' selected' : '') + '>' + m[1] + '</option>'; });
      h += '</select></td><td>';
      if (c.m === 'blink') h += '<input type="number" data-nanoms="' + name + '" value="' + (c.ms || 500) + '" min="10" step="10" title="Demi-période en ms"> ms';
      if (c.m === 'pwm') h += '<input type="number" data-nanoduty="' + name + '" value="' + Math.round((c.duty === undefined ? 0.5 : c.duty) * 100) + '" min="0" max="100" title="Rapport cyclique"> %';
      h += '</td><td class="nread" data-read="' + name + '"></td></tr>';
    });
    return h + '</table><div class="desc">Les entrées affichent la valeur lue pendant la simulation (digitalRead, ou analogRead de 0 à 1023 pour A0-A7). Sorties limitées à 40 mA.</div></section>';
  }
  U.inspector = function () {
    var el = $('insp'), sel = App.sel, h = '';
    if (!App.prj) return;
    if (!sel.length) {
      var nets = PL.nets(App.prj, App.conn().gc), nn = 0;
      Object.keys(nets.groups).forEach(function (k) { var g = nets.groups[k].filter(function (x) { var p = App.partById(x.split(':')[0]); return p && p.type.indexOf('bb-') !== 0; }); if (g.length > 1) nn++; });
      var cnt = App.prj.parts.filter(function (p) { return p.type.indexOf('bb-') !== 0 && p.type !== 'pcbboard'; }).length;
      h += '<h3>Projet</h3><div class="row"><label>Nom</label><input type="text" id="prjName" value="' + PL.esc(App.prj.name) + '"></div>';
      h += '<section><h5>Résumé</h5><table class="kv"><tr><td>Composants</td><td>' + cnt + '</td></tr><tr><td>Fils (plaque)</td><td>' + App.prj.wires.filter(function (w) { return w.view === 'bb'; }).length + '</td></tr><tr><td>Fils (schéma)</td><td>' + App.prj.wires.filter(function (w) { return w.view === 'sch'; }).length + '</td></tr><tr><td>Pistes (PCB)</td><td>' + App.prj.wires.filter(function (w) { return w.view === 'pcb'; }).length + '</td></tr><tr><td>Équipotentielles</td><td>' + nn + '</td></tr>';
      PL.VIEWS.forEach(function (v) { var r = App.conn().rats[v] || PL.ratsnest(App.prj, v, App.conn().gc); h += '<tr><td>À relier · ' + PL.VIEWNAME[v] + '</td><td>' + r.unrouted + '</td></tr>'; });
      h += '</table></section>';
      h += '<section><h5>Prise en main</h5><div class="desc"><b>Ajouter</b> : glissez un composant de la colonne de gauche (ou cliquez dessus).<br><b>Fil</b> : glissez depuis une patte ou un trou de la plaque. Les trous reliés s’allument en vert.<br><b>Couder un fil</b> : tirez son milieu. Double-clic sur un coude pour l’enlever. <b>Alt</b> + glisser depuis un fil = nouveau fil en dérivation.<br><b>Pivoter</b> : R · <b>Supprimer</b> : Suppr · <b>Déplacer la vue</b> : glisser le fond ou clic droit · <b>Zoom</b> : molette · <b>Sélection multiple</b> : Maj + glisser.<br>Les trois vues partagent les mêmes connexions : ce qui est câblé sur la plaque apparaît en pointillés (« chevelu ») dans le schéma et le circuit imprimé.<br><b>Lancer la simulation</b> : les LED s’allument, les appareils mesurent, et les composants maltraités fument ! Cliquez sur les boutons et interrupteurs, réglez potentiomètres et capteurs à la molette.</div></section>';
      el.innerHTML = h;
      $('prjName').onchange = function () { App.checkpoint(); App.prj.name = this.value; App.autosave(); U.title(); };
      return;
    }
    if (sel.length > 1) {
      el.innerHTML = '<h3>' + sel.length + ' éléments sélectionnés</h3><section class="btns"><button data-a="rot">Pivoter</button><button data-a="dup">Dupliquer</button><button data-a="del">Supprimer</button></section>';
      bindBtns(el); return;
    }
    var s = sel[0];
    if (s.kind === 'wire') {
      var w = App.wireById(s.id); if (!w) { el.innerHTML = ''; return; }
      var len = 0; for (var i = 1; i < w.pts.length; i++) len += Math.sqrt(PL.dist2(w.pts[i - 1], w.pts[i]));
      var mm = w.view === 'pcb' ? len : len * 2.54;
      h += '<h3>' + (w.view === 'pcb' ? 'Piste' : 'Fil') + '</h3><div class="sub">' + PL.VIEWNAME[w.view] + ' · longueur ' + mm.toFixed(1).replace('.', ',') + ' mm · ' + (w.pts.length - 2) + ' coude(s)</div>';
      if (w.view === 'bb') { h += '<section><h5>Couleur</h5><div class="swatches">'; WIRECOLORS.forEach(function (c) { h += '<span data-col="' + c[0] + '" title="' + c[1] + '" style="background:' + c[0] + '" class="' + (w.color === c[0] ? 'on' : '') + '"></span>'; }); h += '</div><div class="desc" style="margin-top:6px">Convention : rouge pour le +, noir pour la masse.</div></section>'; }
      if (w.view === 'pcb') {
        h += '<section><h5>Piste</h5><div class="row"><label>Largeur</label><select id="tw">';
        [0.25, 0.4, 0.6, 0.8, 1.0, 1.5, 2.0].forEach(function (x) { h += '<option value="' + x + '"' + (x === w.width ? ' selected' : '') + '>' + String(x).replace('.', ',') + ' mm' + (x >= 1 ? ' (puissance)' : '') + '</option>'; });
        h += '</select></div><div class="row"><label>Couche</label><select id="tl"><option value="top"' + (w.layer === 'top' ? ' selected' : '') + '>Dessus (composants)</option><option value="bottom"' + (w.layer === 'bottom' ? ' selected' : '') + '>Dessous (soudures)</option></select></div>' +
          '<div class="desc">Une piste de 0,6 mm supporte environ 1,5 A (cuivre 35 µm, échauffement 10 °C).</div></section>';
      }
      h += '<section class="btns"><button data-a="del">Supprimer</button></section>';
      el.innerHTML = h; bindBtns(el);
      el.querySelectorAll('.swatches span').forEach(function (sp) { sp.onclick = function () { App.checkpoint(); w.color = sp.dataset.col; App.changed(true); }; });
      if ($('tw')) { $('tw').onchange = function () { App.checkpoint(); w.width = +this.value; App.changed(true); }; $('tl').onchange = function () { App.checkpoint(); w.layer = this.value; App.changed(true); }; }
      return;
    }
    var part = App.partById(s.id); if (!part) { el.innerHTML = ''; return; }
    var d = PL.LIB[part.type];
    h += '<h3>' + PL.esc(d.name) + '</h3><div class="sub">' + PL.esc(d.cat) + (d.pkg ? ' · ' + PL.esc(d.pkg) : '') + '</div>';
    var pv = d.views[App.view] ? App.view : (d.views.bb ? 'bb' : (d.views.sch ? 'sch' : 'pcb'));
    h += '<div class="prev"' + (pv === 'pcb' ? ' style="background:#262626"' : (pv === 'sch' ? ' style="background:#fbfbf7"' : '')) + '>' + U.preview(part.type, part.props, pv) + '</div>';
    if (part.type.indexOf('bb-') !== 0 && part.type !== 'pcbboard') h += '<div class="row"><label>Repère</label><input type="text" id="pref" value="' + PL.esc(part.ref) + '"></div>';
    d.props.forEach(function (pr) { h += propRow(part, pr); });
    if (PL.isBoard(part.type)) h += nanoTable(part);
    h += '<div id="liveMeas"></div>';
    h += '<section class="btns"><button data-a="rot">Pivoter</button><button data-a="dup">Dupliquer</button><button data-a="del">Supprimer</button>' + (App.view === 'pcb' && d.pcb && d.pcb.pads && d.pcb.pads(part.props).length ? '' : '') + '</section>';
    if (d.desc) h += '<section><h5>Description</h5><div class="desc">' + PL.esc(d.desc) + '</div></section>';
    if (d.pcb && d.pcb.info) h += '<section><h5>Empreinte physique</h5><div class="desc">' + PL.esc(d.pcb.info(part.props)) + '</div>' + U.footprintTable(part) + '</section>';
    var names = PL.pinNames(part);
    if (names.length && names.length <= 40) {
      h += '<section><h5>Broches</h5><table class="pins">';
      var gc = App.conn().gc;
      names.forEach(function (nm, i) {
        var k = part.id + ':' + i, root = gc.uf.find(k), others = [];
        App.prj.parts.forEach(function (q) { if (q === part || q.type.indexOf('bb-') === 0) return; PL.pinNames(q).forEach(function (n2, j) { if (gc.uf.find(q.id + ':' + j) === root) others.push(q.ref + '.' + (j + 1)); }); });
        h += '<tr><td>' + (i + 1) + '</td><td>' + PL.esc(nm) + '</td><td data-pv="' + k + '" style="text-align:right;font-family:monospace"></td><td style="color:#9aa4ae">' + (others.length ? '→ ' + others.slice(0, 4).join(', ') + (others.length > 4 ? '…' : '') : '<i>libre</i>') + '</td></tr>';
      });
      h += '</table></section>';
    }
    el.innerHTML = h; bindBtns(el);
    if ($('pref')) $('pref').onchange = function () { App.checkpoint(); part.ref = this.value.trim() || part.ref; App.changed(true); };
    el.querySelectorAll('[data-k]').forEach(function (inp) {
      var pr = d.props.filter(function (x) { return x.k === inp.dataset.k; })[0];
      if (inp.dataset.kind === 'slider') {
        inp.addEventListener('pointerdown', function () { App.checkpoint(); });
        inp.addEventListener('input', function () { part.props[pr.k] = +inp.value; $('pv_' + pr.k).textContent = pr.fmt ? pr.fmt(+inp.value) : inp.value; App.autosave(); App.requestRender(); if (!pr.live) App.changed(true); });
      } else inp.addEventListener('change', function () {
        var v = inp.value;
        if (inp.dataset.kind === 'value') { v = PL.parseVal(v); if (!(v > 0) && !(v === 0 && pr.k === 'off')) { U.toast('Valeur non comprise : « ' + inp.value + ' ». Exemples : 4k7, 220, 100n, 10µ.', 'warn'); U.inspector(); return; } }
        else { var o = pr.options.filter(function (x) { return String(x) === v; })[0]; v = o === undefined ? v : o; }
        App.checkpoint(); part.props[pr.k] = v;
        if (pr.live) { App.autosave(); App.requestRender(); U.inspector(); } else App.changed(true);
      });
    });
    el.querySelectorAll('[data-nano]').forEach(function (sl) { sl.onchange = function () { App.checkpoint(); var io = part.props.io = part.props.io || {}; var c = io[sl.dataset.nano] = io[sl.dataset.nano] || {}; c.m = sl.value; if (c.m === 'blink' && !c.ms) c.ms = 500; if (c.m === 'pwm' && c.duty === undefined) c.duty = 0.5; App.autosave(); U.inspector(); }; });
    el.querySelectorAll('[data-nanoms]').forEach(function (inp) { inp.onchange = function () { App.checkpoint(); part.props.io[inp.dataset.nanoms].ms = Math.max(10, +inp.value || 500); App.autosave(); }; });
    el.querySelectorAll('[data-nanoduty]').forEach(function (inp) { inp.onchange = function () { App.checkpoint(); part.props.io[inp.dataset.nanoduty].duty = Math.max(0, Math.min(1, (+inp.value || 0) / 100)); App.autosave(); }; });
    U.liveInspector(true);
  };
  U.showTab = function (k) {
    $('bottom').classList.remove('min'); $('bclose').textContent = 'Masquer';
    document.querySelectorAll('#btabs [data-b]').forEach(function (x) { x.classList.toggle('on', x.dataset.b === k); });
    var P = { scope: 'bpScope', msg: 'bpMsg', notes: 'bpNotes', code: 'bpCode', serial: 'bpSerial' };
    Object.keys(P).forEach(function (q) { $(P[q]).hidden = q !== k; });
    $('bottom').classList.toggle('tall', k === 'code' || k === 'serial');
    U.curTab = k; U.scope(); if (App.ardui) App.ardui.onTab(k);
  };
  U.footprintTable = function (part) {
    var d = PL.LIB[part.type]; if (!d.pcb || !d.pcb.pads) return '';
    var pads = d.pcb.pads(part.props); if (!pads.length) return '';
    var dr = {}, b = d.pcb.bbox(part.props);
    pads.forEach(function (q) { if (q.drill) dr[q.drill] = (dr[q.drill] || 0) + 1; });
    return '<table class="kv"><tr><td>Pastilles</td><td>' + pads.length + '</td></tr><tr><td>Perçages</td><td>' + Object.keys(dr).map(function (k) { return dr[k] + ' × Ø' + String(k).replace('.', ',') + ' mm'; }).join(', ') + '</td></tr><tr><td>Encombrement</td><td>' + (b[2] - b[0]).toFixed(1).replace('.', ',') + ' × ' + (b[3] - b[1]).toFixed(1).replace('.', ',') + ' mm</td></tr></table>';
  };
  function bindBtns(el) {
    el.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { ({ rot: function () { App.rotateSel(90); }, dup: App.duplicateSel, del: App.deleteSel, code: function () { App.ardui.open(App.sel[0] && App.sel[0].id); }, serial: function () { App.ardui.openSerial(App.sel[0] && App.sel[0].id); } })[b.dataset.a](); }; });
  }
  U.liveInspector = function (force) {
    var now = performance.now();
    if (!force && now - (U._li || 0) < 200) return;
    U._li = now;
    var box = $('liveMeas'); if (!box || App.sel.length !== 1 || App.sel[0].kind !== 'part') return;
    var part = App.partById(App.sel[0].id); if (!part) return;
    var d = PL.LIB[part.type];
    if (!App.running || !App.sim) { box.innerHTML = d.sim ? '<section><h5>Mesures</h5><div class="desc">Lancez la simulation pour voir tensions et courants.</div></section>' : (d.nosim ? '<section><div class="desc">Ce composant n’est pas simulé.</div></section>' : ''); document.querySelectorAll('[data-pv]').forEach(function (c) { c.textContent = ''; }); document.querySelectorAll('[data-read]').forEach(function (c) { c.textContent = ''; }); return; }
    var st = App.sim.state[part.id];
    var h = '';
    if (st && d.meas) { h += '<section><h5>Mesures (simulation)</h5><table class="kv">'; d.meas(st, part.props).forEach(function (r) { h += '<tr><td>' + r[0] + '</td><td>' + PL.esc(r[1]) + '</td></tr>'; }); h += '</table></section>'; }
    if (st && (st.burnt || st.smoke)) h += '<div class="toast err" style="animation:none">Ce composant a été endommagé. Arrêtez puis relancez la simulation après correction.</div>';
    box.innerHTML = h;
    document.querySelectorAll('[data-pv]').forEach(function (c) { var V = App.sim.pinV(c.dataset.pv); c.textContent = V === undefined ? '' : PL.fmt(V, 'V'); });
    if (PL.isBoard(part.type) && st && st.read) document.querySelectorAll('[data-read]').forEach(function (c) { var r = st.read[c.dataset.read]; c.textContent = r === undefined ? '' : r; });
  };

  // ---------------------------------------------------------------- oscilloscope
  U.scope = function () {
    if (($('bottom').classList.contains('min')) || $('bpScope').hidden) return;
    var now = performance.now(); if (now - (U._sc || 0) < 60) return; U._sc = now;
    var cv = $('scopeCanvas'), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== W) cv.width = W; if (cv.height !== H) cv.height = H;
    var c = cv.getContext('2d'); c.fillStyle = '#07120c'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#163222'; c.lineWidth = 1;
    for (var i = 0; i <= 10; i++) { c.beginPath(); c.moveTo(i * W / 10, 0); c.lineTo(i * W / 10, H); c.stroke(); }
    for (i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(0, i * H / 8); c.lineTo(W, i * H / 8); c.stroke(); }
    c.strokeStyle = '#2c5a3e'; c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.moveTo(W / 2, 0); c.lineTo(W / 2, H); c.stroke();
    var scopes = App.prj.parts.filter(function (p) { return p.type === 'scope'; });
    var sp = App.sel.length === 1 && scopes.filter(function (p) { return p.id === App.sel[0].id; })[0] || scopes[0];
    var info = $('scopeInfo');
    if (!sp) { c.fillStyle = '#4f7a60'; c.font = '13px sans-serif'; c.fillText('Ajoutez un oscilloscope (catégorie Instruments) et reliez ses voies au circuit.', 14, 24); info.innerHTML = ''; return; }
    var st = App.running && App.sim && App.sim.state[sp.id], p = sp.props;
    var html = '<b>' + sp.ref + '</b> · ' + PL.fmt(p.tdiv, 's') + '/div · ' + PL.fmt(p.vdiv, 'V') + '/div<br>';
    if (st && st.buf && st.buf.length > 1) {
      var span = p.tdiv * 10, t1 = st.buf[st.buf.length - 1][0], t0 = t1 - span;
      [[1, '#ffe14a'], [2, '#4adfff']].forEach(function (ch) {
        c.strokeStyle = ch[1]; c.lineWidth = 2; c.beginPath(); var first = true, mn = 1e9, mx = -1e9, sum = 0, cnt = 0, cross = [], prev = null;
        st.buf.forEach(function (q) {
          if (q[0] < t0) return;
          var x = (q[0] - t0) / span * W, y = H / 2 - q[ch[0]] / p.vdiv * H / 8;
          y = Math.max(-2, Math.min(H + 2, y));
          if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y);
          mn = Math.min(mn, q[ch[0]]); mx = Math.max(mx, q[ch[0]]); sum += q[ch[0]]; cnt++;
        });
        c.stroke();
        var mean = cnt ? sum / cnt : 0, prevV = null;
        st.buf.forEach(function (q) { if (q[0] < t0) return; var vv = q[ch[0]]; if (prevV !== null && prevV < mean && vv >= mean && mx - mn > 0.05) cross.push(q[0]); prevV = vv; });
        var f = cross.length >= 2 ? (cross.length - 1) / (cross[cross.length - 1] - cross[0]) : 0;
        html += '<span style="color:' + ch[1] + '">Voie ' + ch[0] + '</span> : min ' + PL.fmt(mn, 'V') + ' · max ' + PL.fmt(mx, 'V') + '<br>&nbsp;&nbsp;moyenne ' + PL.fmt(mean, 'V') + (f ? ' · f ≈ ' + PL.fmt(f, 'Hz') + ' (T ≈ ' + PL.fmt(1 / f, 's') + ')' : '') + '<br>';
      });
    } else html += '<br>Lancez la simulation pour voir les courbes.';
    html += '<br><span style="font-size:11px">Réglez base de temps et sensibilité dans l’inspecteur de l’oscilloscope.</span>';
    info.innerHTML = html;
  };

  // ---------------------------------------------------------------- messages, toasts, modale
  U.toast = function (msg, sev) {
    var t = document.createElement('div'); t.className = 'toast ' + (sev || ''); t.textContent = msg;
    $('toasts').appendChild(t);
    while ($('toasts').children.length > 5) $('toasts').removeChild($('toasts').firstChild);
    setTimeout(function () { t.remove(); }, sev === 'err' ? 9000 : 5000);
  };
  U.messages = function () {
    var ms = App.sim ? App.sim.messages : [];
    $('msgCount').textContent = ms.length ? ms.length : '';
    $('msgList').innerHTML = ms.length ? ms.map(function (m, i) { return '<li class="' + m.sev + '" data-i="' + i + '">[t = ' + PL.fmt(m.t, 's') + '] <b>' + PL.esc(m.ref) + '</b> : ' + PL.esc(m.msg) + '</li>'; }).join('') : '<li style="color:#9aa4ae;cursor:default">Aucun message. Les surcharges, courts-circuits et erreurs de câblage détectés pendant la simulation s’afficheront ici.</li>';
  };
  U.modal = function (title, html) { $('mtitle').textContent = title; $('mbody').innerHTML = html; $('modal').hidden = false; };
  U.title = function () { document.title = (App.prj.name || 'Sans titre') + ' — ProtoLab'; $('stProj').textContent = App.prj.name; };

  // ---------------------------------------------------------------- actions des menus
  U.act = function (a) {
    document.querySelectorAll('.menu.open').forEach(function (m) { m.classList.remove('open'); });
    var acts = {
      'new': function () { if (!confirm('Commencer un nouveau projet ? (les modifications non enregistrées seront perdues)')) return; var p = PL.newProject(); PL.addPart(p, 'bb-half', null, [0, 0, 0]); PL.addPart(p, 'pcbboard', null, null, { pcb: [0, 0, 0] }); App.fileHandle = null; App.hist.undo = []; App.hist.redo = []; App.setProject(p); U.title(); },
      open: App.io.open, resume: App.io.resume, save: function () { App.io.save(false); }, saveas: function () { App.io.save(true); }, print: function () { window.print(); },
      undo: function () { App.hist.doUndo(); }, redo: function () { App.hist.doRedo(); }, rotate: function () { App.rotateSel(90); }, dup: App.duplicateSel, del: App.deleteSel,
      selall: function () { var it = []; App.partsInView(App.view).forEach(function (p) { if (p.type.indexOf('bb-') !== 0 && p.type !== 'pcbboard') it.push({ kind: 'part', id: p.id }); }); App.prj.wires.forEach(function (w) { if (w.view === App.view) it.push({ kind: 'wire', id: w.id }); }); App.select(it); },
      fit: function () { App.fit(); App.requestRender(); }, zin: function () { App.zoomAt(1.25, $('canvas').clientWidth / 2, $('canvas').clientHeight / 2); }, zout: function () { App.zoomAt(0.8, $('canvas').clientWidth / 2, $('canvas').clientHeight / 2); },
      'v-bb': function () { App.setView('bb'); }, 'v-sch': function () { App.setView('sch'); }, 'v-pcb': function () { App.setView('pcb'); },
      togglebottom: function () { $('bottom').classList.toggle('min'); },
      png: function () { App.io.exportImage('png'); }, svg: function () { App.io.exportImage('svg'); }, bom: App.io.bom, netlist: App.io.netlist, spice: App.io.spice, gerber: App.io.gerber,
      rats2wires: App.io.rats2wires, drc: App.io.drc,
      'art-typon-bottom': function () { App.io.exportArt('typon-bottom'); }, 'art-typon-top': function () { App.io.exportArt('typon-top'); }, 'art-implant': function () { App.io.exportArt('implant'); },
      'art-pdf': App.io.pdf, 'art-print': function () { App.io.printArt(App.view === 'pcb' && App.pcbMode !== 'normal' ? App.pcbMode : 'typon-bottom'); },
      autoroute: function () { App.autoroute(); }, placeroute: function () { if (confirm('Effacer le routage de la vue ' + PL.VIEWNAME[App.view] + ', disposer automatiquement les composants puis tout router ?')) App.autoroute('place'); }, autoplace: function () { if (confirm('Effacer le routage de la vue ' + PL.VIEWNAME[App.view] + ' et disposer automatiquement les composants ?')) App.autoplace(); },
      layer: function () { App.pcbLayer = App.pcbLayer === 'top' ? 'bottom' : 'top'; $('layerName').textContent = App.pcbLayer === 'top' ? 'dessus' : 'dessous'; U.toast('Couche active pour les nouvelles pistes : ' + (App.pcbLayer === 'top' ? 'dessus (orange)' : 'dessous (bleu)')); },
      clearwires: function () { if (!confirm('Supprimer tous les fils / pistes de la vue ' + PL.VIEWNAME[App.view] + ' ?')) return; App.checkpoint(); App.prj.wires = App.prj.wires.filter(function (w) { return w.view !== App.view; }); if (App.view === 'pcb') App.prj.parts = App.prj.parts.filter(function (p) { return p.type !== 'via'; }); App.sel = []; App.changed(); },
      help: function () { U.modal('Guide d’utilisation', HELP); },
      about: function () { U.modal('À propos de ProtoLab', '<p><b>ProtoLab v4</b> — atelier d’électronique inspiré de Fritzing.</p><p>Trois vues synchronisées (plaque d’essai, schéma, circuit imprimé), ' + PL.LIBORDER.length + ' composants avec leur empreinte physique réelle, simulateur électrique temporel (analyse nodale, modèles de diodes, transistors bipolaires et MOSFET, AOP, NE555, logique CMOS, CD4017, relais, Arduino Uno et Nano programmables…), détection des surcharges, export Gerber pour fabriquer la carte.</p><p>Fichiers de projet : <code>.protolab</code> (JSON lisible).</p>'); }
    };
    if (acts[a]) acts[a]();
  };

  var HELP = '<h4>Les trois vues</h4><ul><li><b>Plaque d’essai</b> : montage réaliste. Les 5 trous d’une colonne (a-e, f-j) sont reliés ; les rails + et − courent sur toute la longueur. Survolez un trou : tous les points reliés s’allument en vert.</li><li><b>Schéma</b> : symboles normalisés. Tout ce qui est relié dans une autre vue apparaît en pointillés violets (le « chevelu ») : tracez les fils pour faire un schéma propre.</li><li><b>Circuit imprimé</b> : empreintes aux vraies dimensions (mm), pastilles et perçages. Tracez les pistes sur la couche du dessus (orange) ou du dessous (bleu, touche L), puis exportez les fichiers Gerber.</li></ul>' +
    '<h4>Souris</h4><ul><li>Glisser un composant depuis la bibliothèque, ou cliquer dessus pour le placer au centre.</li><li>Glisser depuis une patte, un trou ou une pastille = tirer un fil / une piste.</li><li>Tirer le milieu d’un fil = créer un coude ; double-clic sur un coude = le supprimer.</li><li><b>Alt</b> + glisser depuis un fil = nouveau fil qui part de ce fil.</li><li>Double-clic sur un pointillé du chevelu = créer la liaison directe.</li><li>Glisser le fond, clic droit ou <b>Espace</b> + glisser = déplacer la vue ; molette = zoom ; <b>Maj</b> + glisser = sélection rectangulaire.</li><li>Déplacer une plaque d’essai emporte les composants et fils qui y sont plantés.</li></ul>' +
    '<h4>Clavier</h4><ul><li><code>R</code> pivoter (Maj+R : sens inverse) · <code>Suppr</code> supprimer · <code>Ctrl+D</code> dupliquer · flèches = déplacer</li><li><code>Ctrl+Z</code> / <code>Ctrl+Y</code> annuler / rétablir · <code>Ctrl+S</code> enregistrer · <code>Ctrl+O</code> ouvrir</li><li><code>Ctrl+1/2/3</code> changer de vue · <code>F</code> ajuster · <code>F5</code> simuler · <code>L</code> couche PCB</li></ul>' +
    '<h4>Simulation</h4><ul><li><b>Lancer la simulation</b> calcule le circuit en continu (temps réel ou ralenti/accéléré). Chaque modification relance le calcul.</li><li>LED et ampoules s’allument selon le courant, le moteur tourne, le buzzer sonne, les afficheurs s’éclairent.</li><li>Pendant la simulation : cliquez sur un bouton-poussoir (Maj+clic : bloqué enfoncé) ou un interrupteur ; molette sur un potentiomètre, une LDR, une CTN ou une alimentation pour la régler.</li><li>Survolez une patte pour lire sa tension. L’inspecteur affiche tensions, courants et puissances du composant sélectionné.</li><li><b>Multimètre</b> : voltmètre en parallèle, ampèremètre en série, ohmmètre hors tension. <b>Oscilloscope</b> : courbes dans le panneau du bas, avec mesure de fréquence.</li><li>Composants maltraités : une résistance trop petite fait griller la LED, une résistance surchargée fume, un condensateur chimique à l’envers explose, un transistor sans diode de roue libre sur un relais claque… Les messages expliquent pourquoi.</li></ul>' +
    '<h4>Arduino Uno, Nano et ESP32</h4><ul><li>Ajoutez une carte (catégorie Microcontrôleurs) et reliez ses broches au montage. Le Nano et l’ESP32 DevKit se piquent sur la plaque d’essai ; l’Uno se relie par des fils. L’ESP32 fonctionne en 3,3 V (int sur 32 bits, ADC 12 bits 0-4095, MLI ledc sur toutes les sorties, CNA sur GPIO25/26, WiFi simulé, Serial.printf).</li><li>Onglet <b>Programme Arduino</b> (en bas) : écrivez le croquis en langage Arduino, avec <code>setup()</code> et <code>loop()</code>. <b>Vérifier</b> signale les erreurs avec leur numéro de ligne ; <b>Téléverser</b> (Ctrl+U) envoie le programme dans la carte, qui redémarre. Des exemples sont proposés dans la liste.</li><li>Fonctions simulées : pinMode, digitalWrite, digitalRead, analogRead (0-1023), analogWrite (MLI sur 3, 5, 6, 9, 10, 11), delay, delayMicroseconds, millis, micros, tone, noTone, pulseIn, map, constrain, min, max, abs, random, fonctions mathématiques, bitRead/bitSet…, Serial (begin, print, println, available, read, parseInt, readString…), String. Types : int (16 bits comme sur l’ATmega328P), long, unsigned long, byte, bool, char, float, tableaux, fonctions, #define, const.</li><li>Onglet <b>Moniteur série</b> : affiche ce que la carte envoie avec Serial.print et permet de lui envoyer du texte.</li><li><b>Bibliothèques simulées</b> (avec leurs composants) : LiquidCrystal et LiquidCrystal_I2C (écran LCD 16×2 / 20×4), rgb_lcd (Grove), Adafruit_SSD1306 + Adafruit_GFX (écran OLED), DHT et dht (DHT11/DHT22), OneWire + DallasTemperature et DS18B20 (sonde DS18B20), AHT10, Servo / ESP32Servo (servomoteur SG90), Wire (I2C, scanner d’adresses), WiFi (ESP32, connexion simulée). Les constantes sont reprises des en-têtes d’origine. Autres bibliothèques et interruptions : non simulées (message clair).</li><li>Préprocesseur : #define (aussi avec paramètres), #if / #ifdef / #else / #endif, #include. Langage : struct, enum, tableaux à plusieurs dimensions, passage par référence (&), valeurs par défaut, sprintf, dtostrf, String…</li><li>Mode « réglage manuel » : chaque broche se règle sans programme.</li></ul>' +
    '<h4>Fabrication</h4><ul><li><b>Exporter › Gerber</b> : cuivre dessus/dessous, sérigraphie, contour et fichier de perçage Excellon, prêts pour un fabricant de PCB.</li><li><b>Typon et implantation</b> : dans la vue Circuit imprimé, le menu « Vue » affiche le typon du cuivre dessous (non inversé), du cuivre dessus (en miroir, pour poser le côté imprimé contre le cuivre) ou le plan d’implantation des composants avec repères et valeurs. « Imprimer 1:1 » imprime à la taille réelle (régler l’échelle de l’imprimante sur 100 %).</li><li><b>Nomenclature</b> (CSV pour un tableur), <b>liste des connexions</b> et <b>netlist SPICE</b>.</li><li><b>Autoroutage</b> (Ctrl+R) : trace automatiquement les fils du schéma (orthogonaux) ou les pistes du circuit imprimé (2 couches, vias, isolement 0,3 mm). Si la disposition ne le permet pas, « Placer et router » réorganise les composants puis route tout.</li><li><b>Routage › Contrôle des règles</b> vérifie les liaisons manquantes, les pistes trop proches et les composants hors de la carte.</li></ul>';

  U.init = function () {
    initBin();
    document.querySelectorAll('[data-act]').forEach(function (a) { a.addEventListener('click', function () { U.act(a.dataset.act); }); });
    document.querySelectorAll('.menu>button').forEach(function (b) { b.addEventListener('click', function () { var m = b.parentNode, o = m.classList.contains('open'); document.querySelectorAll('.menu.open').forEach(function (x) { x.classList.remove('open'); }); if (!o) m.classList.add('open'); }); });
    document.addEventListener('pointerdown', function (e) { if (!e.target.closest('.menu')) document.querySelectorAll('.menu.open').forEach(function (x) { x.classList.remove('open'); }); });
    $('exMenu').innerHTML = PL.EXAMPLES.map(function (ex, i) { return '<a data-ex="' + i + '">' + PL.esc(ex.name) + '<small>' + PL.esc(ex.desc) + '</small></a>'; }).join('').replace(/<a /g, '<a style="display:block" ');
    $('exMenu').addEventListener('click', function (e) { var a = e.target.closest('[data-ex]'); if (!a) return; App.checkpoint(); App.fileHandle = null; App.setProject(PL.EXAMPLES[+a.dataset.ex].build()); U.title(); U.toast('Exemple chargé : cliquez sur « Lancer la simulation ».'); document.querySelectorAll('.menu.open').forEach(function (x) { x.classList.remove('open'); }); });
    document.querySelectorAll('#tabs>button').forEach(function (b) { b.onclick = function () { App.setView(b.dataset.view); }; });
    $('routeBtn').onclick = function () { App.autoroute(); };
    App.pcbMode = 'normal';
    $('pcbMode').onchange = function () { App.pcbMode = this.value; App.sel = []; App.setView('pcb'); App.fit('pcb'); App.requestRender(); };
    $('printBtn').onclick = function () { App.io.printArt(App.pcbMode); };
    $('rotBtn').onclick = function () { App.rotateSel(90); }; $('delBtn').onclick = App.deleteSel; $('fitBtn').onclick = function () { App.fit(); App.requestRender(); };
    $('undoBtn').onclick = function () { App.hist.doUndo(); }; $('redoBtn').onclick = function () { App.hist.doRedo(); };
    $('simBtn').onclick = App.toggleSim;
    $('resetBtn').onclick = function () { if (App.running) { App.rebuildSim(); U.toast('Simulation recommencée à t = 0.'); } };
    $('speed').onchange = function () { App.speed = +this.value; };
    $('dt').onchange = function () { App.dt = +this.value; };
    $('soundBtn').onclick = function () { App.sound = !App.sound; this.textContent = App.sound ? 'Son : activé' : 'Son : coupé'; };
    document.querySelectorAll('#btabs [data-b]').forEach(function (b) { b.onclick = function () { $('bottom').classList.remove('min'); document.querySelectorAll('#btabs [data-b]').forEach(function (x) { x.classList.toggle('on', x === b); }); U.showTab(b.dataset.b); }; });
    $('bclose').onclick = function () { $('bottom').classList.toggle('min'); this.textContent = $('bottom').classList.contains('min') ? 'Afficher' : 'Masquer'; };
    $('msgList').onclick = function (e) { var li = e.target.closest('[data-i]'); if (!li) return; var m = App.sim.messages[+li.dataset.i]; App.select([{ kind: 'part', id: m.part }]); };
    $('notes').onchange = function () { App.prj.notes = this.value; App.autosave(); };
    $('mclose').onclick = function () { $('modal').hidden = true; };
    $('modal').onclick = function (e) { if (e.target === $('modal')) $('modal').hidden = true; };
    U.messages();
  };
  return U;
})();
