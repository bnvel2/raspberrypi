/* ProtoLab — éditeur : rendu des 3 vues et interactions */
'use strict';
var App = {
  prj: null, view: 'bb', sel: [], cam: { bb: { x: 80, y: 140, z: 1 }, sch: { x: 60, y: 60, z: 1 }, pcb: { x: 60, y: 60, z: 1 } },
  sim: null, running: false, speed: 1, dt: 1e-4, sound: true, pcbLayer: 'top', drag: null, hover: null, mouse: [0, 0], fileHandle: null
};
var $ = function (id) { return document.getElementById(id); };
var S = PL.S;

// ------------------------------------------------------------------ Projet / historique
App.setProject = function (prj, keepCam) {
  App.prj = prj; App.sel = []; App.stopSim(true); App.demo = false;
  if (!App.hist) App.hist = new PL.History(function () { return App.prj; }, function (s) { App.prj = s; App.sel = []; App.changed(true); });
  if (!keepCam) setTimeout(function () { PL.VIEWS.forEach(function (v) { App.fit(v); }); App.render(); }, 0);
  $('notes').value = prj.notes || '';
  if (App.ui) App.ui.title();
  if (App.ardui && App.ardui._ready) App.ardui.projectChanged();
  App.changed(true);
};
App.checkpoint = function () { App.hist.push(); };
App.changed = function (noRebuild) {
  App.cache = null;
  if (App.running) App.rebuildSim();
  App.autosave();
  App.requestRender();
  if (App.ui) App.ui.inspector();
};
App.autosave = function () {
  clearTimeout(App._as);
  App._as = setTimeout(function () { try { localStorage.setItem('protolab.autosave', JSON.stringify(App.prj)); } catch (e) {} }, 600);
};
App.partById = function (id) { for (var i = 0; i < App.prj.parts.length; i++) if (App.prj.parts[i].id === id) return App.prj.parts[i]; return null; };
App.wireById = function (id) { for (var i = 0; i < App.prj.wires.length; i++) if (App.prj.wires[i].id === id) return App.prj.wires[i]; return null; };
App.conn = function () {
  if (!App.cache) { var gc = PL.globalConn(App.prj); App.cache = { gc: gc, rats: {} }; }
  return App.cache;
};

// ------------------------------------------------------------------ Caméra
App.scale = function (v) { v = v || App.view; return PL.UNITPX[v] * App.cam[v].z; };
App.toWorld = function (mx, my) { var c = App.cam[App.view], s = App.scale(); return [(mx - c.x) / s, (my - c.y) / s]; };
App.viewItemsBBox = function (v) {
  var b = null;
  function add(r) { if (!b) b = r.slice(); else { b[0] = Math.min(b[0], r[0]); b[1] = Math.min(b[1], r[1]); b[2] = Math.max(b[2], r[2]); b[3] = Math.max(b[3], r[3]); } }
  App.prj.parts.forEach(function (p) { if (PL.LIB[p.type].views[v] && p[v]) add(PL.bboxWorld(p, v)); });
  App.prj.wires.forEach(function (w) { if (w.view === v) w.pts.forEach(function (q) { add([q[0], q[1], q[0], q[1]]); }); });
  return b;
};
App.fit = function (v) {
  v = v || App.view;
  var el = $('canvas'), W = el.clientWidth || 900, H = el.clientHeight || 600, b = App.viewItemsBBox(v);
  if (!b) { App.cam[v] = { x: W / 2, y: H / 2, z: 1 }; return; }
  var pad = 2, bw = (b[2] - b[0]) + pad * 2, bh = (b[3] - b[1]) + pad * 2;
  var z = Math.min(W / (bw * PL.UNITPX[v]), H / (bh * PL.UNITPX[v]));
  z = Math.max(0.15, Math.min(4, z));
  var s = PL.UNITPX[v] * z;
  App.cam[v] = { z: z, x: W / 2 - ((b[0] + b[2]) / 2) * s, y: H / 2 - ((b[1] + b[3]) / 2) * s };
};
App.zoomAt = function (f, mx, my) {
  var c = App.cam[App.view], w = App.toWorld(mx, my);
  c.z = Math.max(0.1, Math.min(8, c.z * f));
  var s = App.scale();
  c.x = mx - w[0] * s; c.y = my - w[1] * s;
  App.requestRender();
};

// ------------------------------------------------------------------ Rendu
App.requestRender = function () { if (App._rr) return; App._rr = requestAnimationFrame(function () { App._rr = 0; App.render(); }); };
App.partsInView = function (v) {
  return App.prj.parts.filter(function (p) { return PL.LIB[p.type].views[v] && p[v]; })
    .sort(function (a, b) { var za = (a.type.indexOf('bb-') === 0 || a.type === 'pcbboard') ? 0 : 1, zb = (b.type.indexOf('bb-') === 0 || b.type === 'pcbboard') ? 0 : 1; return za - zb; });
};
var COPPER = { top: '#e8a33d', bottom: '#3d8bd9' };
App.render = function () {
  if (!App.prj) return;
  var v = App.view, c = App.cam[v], s = App.scale(), svg = $('canvas');
  var artMode = v === 'pcb' && App.pcbMode && App.pcbMode !== 'normal';
  svg.setAttribute('class', (artMode ? 'v-pcbart' : 'v-' + v) + (App.drag && App.drag.mode === 'pan' ? ' pan' : ''));
  var cn = App.conn(), lc = cn.gc.locals[v];
  var simSt = App.running && App.sim ? App.sim.state : {};
  var selIds = {}; App.sel.forEach(function (x) { selIds[x.id] = 1; });
  var out = [];
  out.push('<defs><filter id="blur" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="' + (v === 'pcb' ? 1 : 0.35) + '"/></filter>');
  if (v === 'sch') out.push('<pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#e3e6ee" stroke-width="0.03"/></pattern><pattern id="grid10" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="url(#grid)"/><path d="M10 0H0V10" fill="none" stroke="#cfd5e2" stroke-width="0.05"/></pattern>');
  else if (v === 'pcb') out.push('<pattern id="grid10" width="2.54" height="2.54" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="0.12" fill="#3d3d3d"/></pattern>');
  else out.push('<pattern id="grid10" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx="0.5" cy="0.5" r="0.04" fill="#c6ccd3"/></pattern>');
  out.push('</defs>');
  out.push('<g transform="translate(' + S.n(c.x) + ' ' + S.n(c.y) + ') scale(' + S.n(s) + ')">');
  var W = svg.clientWidth, H = svg.clientHeight, w0 = App.toWorld(0, 0), w1 = App.toWorld(W, H);
  if (artMode) {
    var art = PL.pcbArt(App.prj, App.pcbMode);
    out.push(art ? art.svg : '');
    out.push('</g>');
    svg.innerHTML = out.join('');
    $('hint').textContent = art ? '' : 'Ajoutez une carte pour afficher le typon.';
    var rr = PL.ratsnest(App.prj, 'pcb', cn.gc).unrouted, ri0 = $('routeInfo');
    ri0.textContent = rr ? rr + ' liaison(s) non routée(s) : typon incomplet' : ({ 'typon-bottom': 'Typon cuivre dessous, vu côté composants', 'typon-top': 'Typon cuivre dessus, en miroir', implant: 'Plan d’implantation, vu de dessus' })[App.pcbMode];
    ri0.className = rr ? 'todo' : 'ok';
    return;
  }
  out.push('<rect x="' + S.n(w0[0] - 5) + '" y="' + S.n(w0[1] - 5) + '" width="' + S.n(w1[0] - w0[0] + 10) + '" height="' + S.n(w1[1] - w0[1] + 10) + '" fill="url(#grid10)"/>');

  // pièces
  var parts = App.partsInView(v);
  parts.forEach(function (p) {
    var d = PL.LIB[p.type], g = p[v], st = simSt[p.id];
    var dim = App.running && App.sim && App.sim.unsim[p.id];
    var inner = d[v].draw(p.props, st, p, g.r || 0);
    if (v === 'pcb' && d.pcb.pads) {
      var pads = d.pcb.pads(p.props), side = g.side === 'bottom';
      pads.forEach(function (q) {
        var col = '#d4a52c';
        if (q.shape === 'circle') inner += S.circ(q.x, q.y, q.w / 2, col);
        else inner += S.rect(q.x - q.w / 2, q.y - q.h / 2, q.w, q.h, col, null, 0, q.shape === 'oval' ? S.n(Math.min(q.w, q.h) / 2) : 0);
        if (q.drill) inner += S.circ(q.x, q.y, q.drill / 2, '#1b1b1b');
      });
      var bbl = d.pcb.bbox(p.props);
      if (d.pcb.pads(p.props).length && p.type !== 'via') inner += S.text((bbl[0] + bbl[2]) / 2, bbl[1] - 1, p.ref, 1.3, '#f2f2f2', 'middle', g.r);
    }
    out.push('<g transform="translate(' + S.n(g.x) + ' ' + S.n(g.y) + ') rotate(' + (g.r || 0) + ')"' + (dim ? ' opacity="0.35"' : '') + '>' + inner + '</g>');
  });

  // fils / pistes
  var wires = App.prj.wires.filter(function (w) { return w.view === v; });
  if (v === 'pcb') wires.sort(function (a, b) { return (a.layer === 'top') - (b.layer === 'top'); });
  wires.forEach(function (w) {
    var d = 'M' + w.pts.map(function (q) { return S.n(q[0]) + ' ' + S.n(q[1]); }).join('L');
    var sel = selIds[w.id];
    if (v === 'bb') {
      if (sel) out.push(S.path(d, 'none', '#4dabf7', 0.55, ' opacity="0.6"'));
      out.push(S.path(d, 'none', '#00000066', 0.34) + S.path(d, 'none', w.color || '#2a7de1', 0.24));
      out.push(S.circ(w.pts[0][0], w.pts[0][1], 0.17, '#9aa0a6') + S.circ(w.pts[w.pts.length - 1][0], w.pts[w.pts.length - 1][1], 0.17, '#9aa0a6'));
    } else if (v === 'sch') {
      if (sel) out.push(S.path(d, 'none', '#4dabf7', 0.4, ' opacity="0.6"'));
      out.push(S.path(d, 'none', '#1d3557', 0.11));
    } else {
      if (sel) out.push(S.path(d, 'none', '#fff', w.width + 0.5, ' opacity="0.5"'));
      if (w.strap) out.push(S.path(d, 'none', '#d8dde3', 0.6, ' stroke-dasharray="1.2 0.6"'));
      else out.push(S.path(d, 'none', COPPER[w.layer] || COPPER.top, w.width, w.layer === 'bottom' ? ' opacity="0.85"' : ''));
    }
    if (sel) w.pts.forEach(function (q, i) { if (i > 0 && i < w.pts.length - 1) out.push(S.circ(q[0], q[1], v === 'pcb' ? 0.5 : 0.18, '#fff', '#4dabf7', 0.06)); });
  });

  // pastilles de connexion (vert = relié, rouge = libre) + jonctions du schéma
  var counts = lc.at, markers = [];
  parts.forEach(function (p) {
    if (p.type.indexOf('bb-') === 0 || p.type === 'pcbboard' || v === 'pcb') return;
    PL.pinsWorld(p, v).forEach(function (q) {
      var k = counts[PL.key(q[0], q[1])], linked = k && k.length > 1;
      if (v === 'bb') markers.push(S.circ(q[0], q[1], 0.14, linked ? '#2fb36d' : '#e03131', null, 0, ' opacity="0.9"'));
      else if (!linked) markers.push(S.circ(q[0], q[1], 0.16, 'none', '#e03131', 0.06));
    });
  });
  if (v === 'sch') Object.keys(counts).forEach(function (k) {
    if (counts[k].length >= 3) { var xy = k.split(','); markers.push(S.circ(xy[0] / 100, xy[1] / 100, 0.22, '#1d3557')); }
  });
  out.push(markers.join(''));

  // surbrillance du réseau survolé (trous de la plaque reliés)
  if (App.hover && App.hover.key && v !== 'pcb') {
    var root = lc.uf.find(App.hover.key), hl = '';
    parts.forEach(function (p) {
      PL.pinsWorld(p, v).forEach(function (q, i) {
        if (lc.uf.find(p.id + ':' + i) === root) hl += S.rect(q[0] - 0.24, q[1] - 0.24, 0.48, 0.48, 'none', '#20c997', 0.08, 0.08);
      });
    });
    out.push(hl);
  }
  if (App.hover && App.hover.key && v === 'pcb') {
    var gr = cn.gc.uf.find(App.hover.key), hl2 = '';
    parts.forEach(function (p) { PL.pinsWorld(p, 'pcb').forEach(function (q, i) { if (cn.gc.uf.find(p.id + ':' + i) === gr) hl2 += S.circ(q[0], q[1], 1.1, 'none', '#20c997', 0.25); }); });
    out.push(hl2);
  }

  // chevelu
  var rats = cn.rats[v] || (cn.rats[v] = PL.ratsnest(App.prj, v, cn.gc));
  var rc = { bb: '#e03131', sch: '#7048e8', pcb: '#ffe066' }[v], rw = v === 'pcb' ? 0.18 : 0.07;
  rats.lines.forEach(function (l) { out.push(S.line(l[0][0], l[0][1], l[1][0], l[1][1], rc, rw, ' stroke-dasharray="' + (v === 'pcb' ? '0.8 0.5' : '0.3 0.2') + '"')); });
  var ri = $('routeInfo');
  var nPins = App.prj.parts.filter(function (p) { return PL.LIB[p.type].views[v] && !PL.LIB[p.type].noRats; }).length;
  if (!nPins) { ri.textContent = ''; ri.className = ''; }
  else if (rats.unrouted) { ri.textContent = rats.unrouted + ' liaison' + (rats.unrouted > 1 ? 's' : '') + ' à réaliser (pointillés)'; ri.className = 'todo'; }
  else { ri.textContent = 'Toutes les liaisons sont réalisées'; ri.className = 'ok'; }

  // sélection
  App.sel.forEach(function (x) {
    if (x.kind !== 'part') return;
    var p = App.partById(x.id); if (!p || !p[v] || !PL.LIB[p.type].views[v]) return;
    var b = PL.bboxWorld(p, v), m = v === 'pcb' ? 0.6 : 0.2;
    out.push(S.rect(b[0] - m, b[1] - m, b[2] - b[0] + 2 * m, b[3] - b[1] + 2 * m, 'none', '#228be6', v === 'pcb' ? 0.25 : 0.08, 0.2, ' stroke-dasharray="' + (v === 'pcb' ? '1 0.6' : '0.4 0.25') + '"'));
  });
  if (App.drag && App.drag.mode === 'box') {
    var a = App.drag.start, bpt = App.drag.cur;
    out.push(S.rect(Math.min(a[0], bpt[0]), Math.min(a[1], bpt[1]), Math.abs(bpt[0] - a[0]), Math.abs(bpt[1] - a[1]), '#228be622', '#228be6', 0.05));
  }
  out.push('</g>');
  svg.innerHTML = out.join('');
  $('hint').textContent = App.prj.parts.some(function (p) { return PL.LIB[p.type].views[v] && p[v]; }) ? '' :
    (v === 'pcb' ? 'Aucune empreinte : ajoutez des composants.' : 'Glissez des composants depuis la bibliothèque de gauche.');
};

// ------------------------------------------------------------------ Repérage sous la souris
App.hitTol = function () { return { bb: 0.36, sch: 0.45, pcb: 1.0 }[App.view]; };
// connecteurs (broches + trous) : renvoie le plus proche
App.hitPin = function (w, includeBoard) {
  var v = App.view, best = null, tol = App.hitTol();
  App.partsInView(v).forEach(function (p) {
    var isBoard = p.type.indexOf('bb-') === 0;
    if (isBoard && !includeBoard) return;
    PL.pinsWorld(p, v).forEach(function (q, i) {
      var d = Math.sqrt(PL.dist2(q, w));
      var tolp = tol;
      if (v === 'pcb') { var pd = PL.LIB[p.type].pcb.pads(p.props)[i]; tolp = Math.max(0.8, Math.max(pd.w, pd.h) / 2); }
      if (d <= tolp && (!best || d < best.d || (best.board && !isBoard && d < best.d + 0.2))) best = { d: d, part: p, pin: i, pt: q, key: p.id + ':' + i, board: isBoard };
    });
  });
  return best;
};
App.hitWirePoint = function (w) {
  var v = App.view, best = null, tol = App.hitTol();
  App.prj.wires.forEach(function (wr) {
    if (wr.view !== v) return;
    wr.pts.forEach(function (q, i) { var d = Math.sqrt(PL.dist2(q, w)); if (d <= tol && (!best || d < best.d)) best = { d: d, wire: wr, i: i, pt: q }; });
  });
  return best;
};
function segDist(p, a, b) {
  var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  var x = a[0] + t * dx, y = a[1] + t * dy;
  return Math.sqrt((p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y));
}
App.hitWire = function (w) {
  var v = App.view, best = null;
  App.prj.wires.forEach(function (wr) {
    if (wr.view !== v) return;
    var tol = v === 'pcb' ? Math.max(0.6, wr.width / 2 + 0.3) : (v === 'bb' ? 0.3 : 0.3);
    for (var i = 1; i < wr.pts.length; i++) { var d = segDist(w, wr.pts[i - 1], wr.pts[i]); if (d <= tol && (!best || d < best.d)) best = { d: d, wire: wr, seg: i }; }
  });
  return best;
};
App.hitPart = function (w) {
  var ps = App.partsInView(App.view).slice().reverse();
  for (var i = 0; i < ps.length; i++) {
    var b = PL.bboxWorld(ps[i], App.view);
    if (w[0] >= b[0] && w[0] <= b[2] && w[1] >= b[1] && w[1] <= b[3]) return ps[i];
  }
  return null;
};
App.hitRats = function (w) {
  var cn = App.conn(), rats = cn.rats[App.view] || PL.ratsnest(App.prj, App.view, cn.gc), tol = App.view === 'pcb' ? 0.8 : 0.3;
  for (var i = 0; i < rats.lines.length; i++) if (segDist(w, rats.lines[i][0], rats.lines[i][1]) < tol) return rats.lines[i];
  return null;
};
App.grid = function () { return { bb: 1, sch: 1, pcb: 0.635 }[App.view]; };
App.snap = function (w) { var g = App.grid(); return [Math.round(w[0] / g) * g, Math.round(w[1] / g) * g]; };
// accroche d'une extrémité de fil : broche / trou / point de fil, sinon grille
App.snapEnd = function (w, excludeWire) {
  var p = App.hitPin(w, true);
  if (p) return { pt: p.pt.slice(), key: p.key };
  var best = null, tol = App.hitTol();
  App.prj.wires.forEach(function (wr) {
    if (wr.view !== App.view || wr === excludeWire) return;
    if (App.view === 'pcb' && (wr.layer || 'top') !== App.pcbLayer) return;
    wr.pts.forEach(function (q) { var d = Math.sqrt(PL.dist2(q, w)); if (d <= tol && (!best || d < best.d)) best = { d: d, pt: q.slice() }; });
  });
  if (best) return { pt: best.pt };
  return { pt: App.snap(w) };
};

// ------------------------------------------------------------------ Sélection / édition
App.select = function (items, add) {
  if (!add) App.sel = [];
  items.forEach(function (it) { if (!App.sel.some(function (s) { return s.id === it.id; })) App.sel.push(it); });
  App.requestRender(); App.ui.inspector();
};
App.selParts = function () { return App.sel.filter(function (s) { return s.kind === 'part'; }).map(function (s) { return App.partById(s.id); }).filter(Boolean); };
App.deleteSel = function () {
  if (!App.sel.length) return;
  App.checkpoint();
  var ids = {}; App.sel.forEach(function (s) { ids[s.id] = 1; });
  App.prj.parts = App.prj.parts.filter(function (p) { return !ids[p.id]; });
  App.prj.wires = App.prj.wires.filter(function (w) { return !ids[w.id]; });
  App.sel = [];
  App.changed();
};
App.rotateSel = function (dir) {
  var ps = App.selParts().filter(function (p) { return p[App.view] && p.type.indexOf('bb-') !== 0; });
  if (!ps.length) return;
  App.checkpoint();
  ps.forEach(function (p) {
    var g = p[App.view], before = PL.pinsWorld(p, App.view);
    g.r = ((g.r || 0) + (dir || 90) + 360) % 360; g.user = true;
    // les fils accrochés suivent les broches
    var after = PL.pinsWorld(p, App.view);
    App.prj.wires.forEach(function (w) {
      if (w.view !== App.view) return;
      [0, w.pts.length - 1].forEach(function (i) { before.forEach(function (q, k) { if (PL.key(q[0], q[1]) === PL.key(w.pts[i][0], w.pts[i][1])) w.pts[i] = after[k].slice(); }); });
    });
  });
  App.changed();
};
App.duplicateSel = function () {
  var ps = App.selParts().filter(function (p) { return p.type.indexOf('bb-') !== 0 || true; });
  if (!ps.length) return;
  App.checkpoint();
  var news = [];
  ps.forEach(function (p) {
    var q = PL.addPart(App.prj, p.type, JSON.parse(JSON.stringify(p.props)), null);
    if (p[App.view]) { q[App.view] = { x: p[App.view].x + (App.view === 'pcb' ? 5.08 : 2), y: p[App.view].y + (App.view === 'pcb' ? 5.08 : 2), r: p[App.view].r }; }
    news.push({ kind: 'part', id: q.id });
  });
  App.sel = news;
  App.changed();
};
App.addPartAt = function (type, w) {
  var d = PL.LIB[type];
  if (!d.views[App.view]) { App.ui.toast('« ' + d.name + ' » n’existe pas dans la vue ' + PL.VIEWNAME[App.view] + '.', 'warn'); return; }
  App.checkpoint();
  if (type === 'pcbboard' && App.prj.parts.some(function (p) { return p.type === 'pcbboard'; })) App.ui.toast('Il y a déjà une carte : modifiez ses dimensions dans l’inspecteur.', 'warn');
  var opts = {}; opts[App.view] = [0, 0, 0];
  var p = PL.addPart(App.prj, type, null, App.view === 'bb' ? [0, 0, 0] : null, opts);
  // centre de la pièce sous la souris, broche 1 sur la grille
  var b = PL.bboxWorld(p, App.view), g = App.view === 'pcb' ? 1.27 : 1;
  p[App.view].x = Math.round((w[0] - (b[0] + b[2]) / 2) / g) * g;
  p[App.view].y = Math.round((w[1] - (b[1] + b[3]) / 2) / g) * g;
  p[App.view].user = true;
  App.sel = [{ kind: 'part', id: p.id }];
  App.changed();
  return p;
};

// ------------------------------------------------------------------ Glisser une pièce (avec ce qui y est accroché)
App.beginPartDrag = function (parts, w) {
  var v = App.view, moving = {}, pinKeys = {};
  parts.forEach(function (p) { moving[p.id] = p; });
  // si une plaque d'essai bouge : tout ce qui y est planté bouge aussi
  parts.slice().forEach(function (p) {
    if (v === 'bb' && p.type.indexOf('bb-') === 0) {
      var holes = {}; PL.pinsWorld(p, 'bb').forEach(function (q) { holes[PL.key(q[0], q[1])] = 1; });
      App.prj.parts.forEach(function (o) { if (o.bb && !moving[o.id] && PL.LIB[o.type].views.bb && PL.pinsWorld(o, 'bb').some(function (q) { return holes[PL.key(q[0], q[1])]; })) moving[o.id] = o; });
    }
  });
  Object.keys(moving).forEach(function (id) { PL.pinsWorld(moving[id], v).forEach(function (q) { pinKeys[PL.key(q[0], q[1])] = 1; }); });
  var pts = [];
  App.prj.wires.forEach(function (wr) {
    if (wr.view !== v) return;
    var ends = [0, wr.pts.length - 1].filter(function (i) { return pinKeys[PL.key(wr.pts[i][0], wr.pts[i][1])]; });
    if (ends.length === 2 && v === 'bb') wr.pts.forEach(function (q, i) { pts.push({ w: wr, i: i, o: q.slice() }); });
    else ends.forEach(function (i) { pts.push({ w: wr, i: i, o: wr.pts[i].slice() }); });
    // fils sélectionnés : se déplacent en entier
    if (App.sel.some(function (s) { return s.id === wr.id; })) wr.pts.forEach(function (q, i) { if (!pts.some(function (x) { return x.w === wr && x.i === i; })) pts.push({ w: wr, i: i, o: q.slice() }); });
  });
  App.drag = { mode: 'part', start: w, parts: Object.keys(moving).map(function (id) { var p = moving[id]; return { p: p, o: [p[v].x, p[v].y] }; }), pts: pts, moved: false, snap: JSON.stringify(App.prj) };
};

// ------------------------------------------------------------------ Souris
App.initCanvas = function () {
  var svg = $('canvas');
  function mpos(e) { var r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  svg.addEventListener('pointerdown', function (e) {
    svg.setPointerCapture(e.pointerId);
    var m = mpos(e), w = App.toWorld(m[0], m[1]);
    App.mouse = m;
    if (e.button === 1 || e.button === 2 || App.spaceDown) { App.drag = { mode: 'pan', m0: m, c0: { x: App.cam[App.view].x, y: App.cam[App.view].y } }; App.requestRender(); return; }
    if (e.button !== 0) return;
    // interaction pendant la simulation
    if (App.running && App.sim) {
      var hp = App.hitPart(w);
      if (hp) {
        var d = PL.LIB[hp.type], st = App.sim.state[hp.id];
        if (d.interactive === 'press' && st) { if (e.shiftKey) st.pressed = !st.pressed; else { st.pressed = true; App.drag = { mode: 'press', st: st }; } App.requestRender(); return; }
        if (d.interactive === 'toggle') { App.checkpoint(); hp.props.pos = hp.props.pos ? 0 : 1; App.select([{ kind: 'part', id: hp.id }]); App.requestRender(); App.ui.inspector(); App.autosave(); return; }
      }
    }
    // nouveau fil depuis un point de fil existant (Alt)
    var wp = App.hitWirePoint(w);
    if (wp && e.altKey) { App.startWire(wp.pt.slice()); return; }
    // extrémité / coude d'un fil
    if (wp) {
      App.select([{ kind: 'wire', id: wp.wire.id }], e.shiftKey);
      App.drag = { mode: 'wpt', w: wp.wire, i: wp.i, moved: false, snap: JSON.stringify(App.prj) };
      return;
    }
    // broche / trou -> nouveau fil
    var hp2 = App.hitPin(w, true);
    if (hp2) { App.startWire(hp2.pt.slice(), hp2.key); return; }
    // segment de fil -> sélection, coude si on tire
    var ws = App.hitWire(w);
    if (ws) {
      if (e.altKey) { App.startWire(App.snap(w)); return; }
      App.select([{ kind: 'wire', id: ws.wire.id }], e.shiftKey);
      App.drag = { mode: 'seg', w: ws.wire, seg: ws.seg, start: w, m0: m, moved: false, snap: JSON.stringify(App.prj) };
      return;
    }
    var part = App.hitPart(w);
    if (part) {
      var already = App.sel.some(function (s) { return s.id === part.id; });
      if (e.shiftKey || e.ctrlKey) { if (already) App.sel = App.sel.filter(function (s) { return s.id !== part.id; }); else App.sel.push({ kind: 'part', id: part.id }); App.ui.inspector(); App.requestRender(); return; }
      if (!already) App.select([{ kind: 'part', id: part.id }]);
      App.beginPartDrag(App.selParts(), w);
      return;
    }
    // double-clic sur le chevelu géré dans dblclick ; sinon : vide
    if (e.shiftKey) { App.drag = { mode: 'box', start: w, cur: w }; return; }
    App.select([]);
    App.drag = { mode: 'pan', m0: m, c0: { x: App.cam[App.view].x, y: App.cam[App.view].y } };
  });

  svg.addEventListener('pointermove', function (e) {
    var m = mpos(e), w = App.toWorld(m[0], m[1]), D = App.drag;
    App.mouse = m;
    $('stCoord').textContent = App.view === 'pcb' ? ('x ' + w[0].toFixed(2) + ' mm  y ' + w[1].toFixed(2) + ' mm') : ('x ' + w[0].toFixed(1) + '  y ' + w[1].toFixed(1) + ' (pas 2,54 mm)');
    if (!D) { App.updateHover(w, m); return; }
    var v = App.view;
    if (D.mode === 'pan') { App.cam[v].x = D.c0.x + m[0] - D.m0[0]; App.cam[v].y = D.c0.y + m[1] - D.m0[1]; App.requestRender(); return; }
    if (D.mode === 'box') { D.cur = w; App.requestRender(); return; }
    if (D.mode === 'part') {
      var g = v === 'pcb' ? 1.27 : 1;
      var dx = Math.round((w[0] - D.start[0]) / g) * g, dy = Math.round((w[1] - D.start[1]) / g) * g;
      if (!dx && !dy && !D.moved) return;
      D.moved = true;
      D.parts.forEach(function (x) { x.p[v].x = x.o[0] + dx; x.p[v].y = x.o[1] + dy; x.p[v].user = true; });
      D.pts.forEach(function (x) { x.w.pts[x.i] = [x.o[0] + dx, x.o[1] + dy]; });
      App.cache = null; App.requestRender(); App.updateHover(w, m);
      return;
    }
    if (D.mode === 'wpt' || D.mode === 'new') {
      var sn = App.snapEnd(w, D.w);
      if (D.mode === 'wpt' && D.i > 0 && D.i < D.w.pts.length - 1) sn = { pt: App.snap(w) };
      D.w.pts[D.i] = sn.pt; D.moved = true;
      App.hover = sn.key ? { key: sn.key } : null;
      App.cache = null; App.requestRender();
      return;
    }
    if (D.mode === 'seg') {
      if (!D.moved && Math.abs(m[0] - D.m0[0]) + Math.abs(m[1] - D.m0[1]) < 5) return;
      if (!D.moved) { D.w.pts.splice(D.seg, 0, App.snap(w)); D.moved = true; D.mode = 'wpt'; D.i = D.seg; }
      return;
    }
  });

  svg.addEventListener('pointerup', function (e) {
    var D = App.drag; App.drag = null;
    if (!D) return;
    if (D.mode === 'press') { D.st.pressed = false; App.requestRender(); return; }
    if (D.mode === 'pan') { App.requestRender(); return; }
    if (D.mode === 'box') {
      var a = D.start, b = D.cur, r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], items = [];
      App.partsInView(App.view).forEach(function (p) { var bb = PL.bboxWorld(p, App.view); if (bb[0] >= r[0] && bb[2] <= r[2] && bb[1] >= r[1] && bb[3] <= r[3]) items.push({ kind: 'part', id: p.id }); });
      App.prj.wires.forEach(function (w) { if (w.view === App.view && w.pts.every(function (q) { return q[0] >= r[0] && q[0] <= r[2] && q[1] >= r[1] && q[1] <= r[3]; })) items.push({ kind: 'wire', id: w.id }); });
      App.select(items, true); return;
    }
    if (D.mode === 'new') {
      var w = D.w, len = 0;
      for (var i = 1; i < w.pts.length; i++) len += Math.sqrt(PL.dist2(w.pts[i - 1], w.pts[i]));
      if (len < 0.01) { App.prj.wires.pop(); App.hover = null; App.changed(); return; }
      App.hist.undo.push(D.snap); App.hist.redo = [];
      App.sel = [{ kind: 'wire', id: w.id }];
      App.hover = null; App.changed(); return;
    }
    if (D.moved && D.snap) {
      if (D.mode === 'wpt') { // fil de longueur nulle -> supprimé ; points en double -> fusionnés
        var wr = D.w;
        wr.pts = wr.pts.filter(function (q, k) { return k === 0 || PL.key(q[0], q[1]) !== PL.key(wr.pts[k - 1][0], wr.pts[k - 1][1]); });
        if (wr.pts.length < 2) App.prj.wires = App.prj.wires.filter(function (x) { return x !== wr; });
      }
      App.hist.undo.push(D.snap); App.hist.redo = [];
      App.hover = null;
      App.changed();
    }
  });

  svg.addEventListener('dblclick', function (e) {
    var m = mpos(e), w = App.toWorld(m[0], m[1]);
    var wp = App.hitWirePoint(w);
    if (wp && wp.i > 0 && wp.i < wp.wire.pts.length - 1) { App.checkpoint(); wp.wire.pts.splice(wp.i, 1); App.changed(); return; }
    var rl = App.hitRats(w);
    if (rl) { App.checkpoint(); PL.addWire(App.prj, App.view, [rl[0], rl[1]], App.autoColor(rl[0]), { layer: App.pcbLayer, width: 0.6 }); App.changed(); App.ui.toast('Liaison créée à partir du chevelu.'); return; }
  });

  svg.addEventListener('wheel', function (e) {
    e.preventDefault();
    var m = mpos(e), w = App.toWorld(m[0], m[1]);
    if (App.running && App.sim && !e.ctrlKey) {
      var hp = App.hitPart(w), d = hp && PL.LIB[hp.type];
      var sp = d && d.props.filter(function (pr) { return pr.kind === 'slider' && pr.live; })[0];
      if (sp) {
        var stp = (sp.max - sp.min) / 50, val = Math.max(sp.min, Math.min(sp.max, hp.props[sp.k] + (e.deltaY < 0 ? stp : -stp)));
        hp.props[sp.k] = Math.round(val / sp.step) * sp.step; App.select([{ kind: 'part', id: hp.id }]); App.autosave(); App.requestRender(); return;
      }
    }
    App.zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, m[0], m[1]);
  }, { passive: false });

  svg.addEventListener('pointerleave', function () { $('tooltip').style.display = 'none'; });

  // dépôt depuis la bibliothèque
  var wrap = $('canvasWrap');
  wrap.addEventListener('dragover', function (e) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  wrap.addEventListener('drop', function (e) {
    e.preventDefault();
    var type = e.dataTransfer.getData('text/x-protolab') || e.dataTransfer.getData('text/plain');
    if (!PL.LIB[type]) return;
    var m = mpos(e); App.addPartAt(type, App.toWorld(m[0], m[1]));
  });
};
App.autoColor = function (pt) {
  if (App.view !== 'bb') return undefined;
  var h = App.hitPin(pt, true);
  if (h) { var nm = PL.pinNames(h.part)[h.pin] || ''; if (/Rail \+/.test(nm) || nm === '+' || nm === '5V' || nm === 'VIN') return '#e03131'; if (/Rail −/.test(nm) || nm === '−' || nm === 'GND' || nm === 'Masse') return '#222'; }
  return '#2a7de1';
};
App.startWire = function (pt, key) {
  var snap = JSON.stringify(App.prj);
  var w = PL.addWire(App.prj, App.view, [pt, pt.slice()], App.autoColor(pt), { layer: App.pcbLayer, width: 0.6 });
  App.drag = { mode: 'new', w: w, i: 1, snap: snap };
  App.hover = key ? { key: key } : null;
};

App.updateHover = function (w, m) {
  var tip = $('tooltip'), txt = '', v = App.view, old = App.hover && App.hover.key;
  var hp = App.hitPin(w, true);
  App.hover = hp ? { key: hp.key } : null;
  if (hp) {
    var nm = PL.pinNames(hp.part)[hp.pin];
    txt = hp.board ? ('Trou ' + nm) : (hp.part.ref + ' · broche ' + (hp.pin + 1) + ' : ' + nm);
    if (App.running && App.sim) { var V = App.sim.pinV(hp.key); if (V !== undefined) txt += '\nTension : ' + PL.fmt(V, 'V'); }
  } else {
    var part = App.hitPart(w);
    if (part && part.type.indexOf('bb-') !== 0 && part.type !== 'pcbboard') {
      var d = PL.LIB[part.type];
      txt = part.ref + ' — ' + d.name + (App.ui ? App.ui.valueSummary(part) : '');
      if (d.interactive && App.running) txt += '\n(cliquez pour ' + (d.interactive === 'press' ? 'appuyer' : 'basculer') + ')';
    }
  }
  if (txt) { tip.textContent = txt; tip.style.display = 'block'; tip.style.left = (m[0] + 14) + 'px'; tip.style.top = (m[1] + 14) + 'px'; }
  else tip.style.display = 'none';
  if ((App.hover && App.hover.key) !== old) App.requestRender();
};

// ------------------------------------------------------------------ Clavier
App.initKeys = function () {
  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    var k = e.key, c = e.ctrlKey || e.metaKey;
    if (c && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) App.hist.doRedo(); else App.hist.doUndo(); return; }
    if (c && (k === 'y' || k === 'Y')) { e.preventDefault(); App.hist.doRedo(); return; }
    if (c && (k === 's' || k === 'S')) { e.preventDefault(); App.io.save(e.shiftKey); return; }
    if (c && (k === 'o' || k === 'O')) { e.preventDefault(); App.io.open(); return; }
    if (c && (k === 'n' || k === 'N')) { e.preventDefault(); App.ui.act('new'); return; }
    if (c && (k === 'd' || k === 'D')) { e.preventDefault(); App.duplicateSel(); return; }
    if (c && (k === 'a' || k === 'A')) { e.preventDefault(); App.ui.act('selall'); return; }
    if (c && (k === 'r' || k === 'R')) { e.preventDefault(); App.autoroute(); return; }
    if (c && k >= '1' && k <= '3') { e.preventDefault(); App.setView(PL.VIEWS[+k - 1]); return; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); App.deleteSel(); return; }
    if (k === 'r' || k === 'R') { App.rotateSel(e.shiftKey ? -90 : 90); return; }
    if (k === 'f' || k === 'F') { App.fit(); App.requestRender(); return; }
    if (k === 'l' || k === 'L') { App.ui.act('layer'); return; }
    if (k === '+' || k === '=') { App.zoomAt(1.2, $('canvas').clientWidth / 2, $('canvas').clientHeight / 2); return; }
    if (k === '-') { App.zoomAt(1 / 1.2, $('canvas').clientWidth / 2, $('canvas').clientHeight / 2); return; }
    if (k === 'F5') { e.preventDefault(); App.toggleSim(); return; }
    if (k === 'F1') { e.preventDefault(); App.ui.act('help'); return; }
    if (k === 'Escape') { App.select([]); return; }
    if (k === ' ') { App.spaceDown = true; e.preventDefault(); return; }
    var arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[k] && App.sel.length) {
      e.preventDefault(); var g = App.view === 'pcb' ? 1.27 : 1;
      App.beginPartDrag(App.selParts(), [0, 0]);
      var D = App.drag; App.drag = null;
      App.hist.undo.push(D.snap); App.hist.redo = [];
      D.parts.forEach(function (x) { x.p[App.view].x += arrows[k][0] * g; x.p[App.view].y += arrows[k][1] * g; });
      D.pts.forEach(function (x) { x.w.pts[x.i] = [x.o[0] + arrows[k][0] * g, x.o[1] + arrows[k][1] * g]; });
      App.changed();
    }
  });
  document.addEventListener('keyup', function (e) { if (e.key === ' ') App.spaceDown = false; });
};

App.setView = function (v) {
  App.view = v;
  document.querySelectorAll('#tabs>button').forEach(function (b) { b.classList.toggle('on', b.dataset.view === v); });
  if (v === 'pcb' && !App.prj.parts.some(function (p) { return p.type === 'pcbboard'; })) { PL.addPart(App.prj, 'pcbboard', null, null, { pcb: [0, 0, 0] }); App.cache = null; }
  App.hover = null;
  $('routeBtn').style.display = v === 'bb' ? 'none' : '';
  $('pcbMode').style.display = v === 'pcb' ? '' : 'none';
  $('printBtn').style.display = v === 'pcb' && App.pcbMode && App.pcbMode !== 'normal' ? '' : 'none';
  App.requestRender(); App.ui.inspector();
  $('stHint').textContent = { bb: 'Glissez depuis une patte ou un trou pour tirer un fil. Tirez le milieu d’un fil pour le couder. Double-clic sur un coude pour le supprimer.', sch: 'Reliez les broches par des fils. Les pointillés montrent les liaisons faites dans les autres vues : « Autoroutage » (Ctrl+R) les trace proprement.', pcb: 'Tracez les pistes entre pastilles (couche active : touche L) ou cliquez sur « Autoroutage » (Ctrl+R).' }[v];
};


// ------------------------------------------------------------------ Autoroutage
App.autoroute = function (mode) {
  var v = App.view;
  if (v === 'bb') { App.ui.toast('L’autoroutage s’applique au schéma et au circuit imprimé : passez dans l’une de ces vues.', 'warn'); return; }
  if (v === 'pcb' && !App.prj.parts.some(function (p) { return p.type === 'pcbboard'; })) { App.ui.toast('Ajoutez d’abord une carte.', 'warn'); return; }
  var before = PL.ratsnest(App.prj, v).unrouted;
  // vue jamais câblée ni arrangée à la main : on dispose d'abord les composants
  if (!mode && !App.prj.wires.some(function (w) { return w.view === v; }) && !App.prj.parts.some(function (p) { return p[v] && p[v].user; })) mode = 'place';
  if (!before && mode !== 'place') { App.ui.toast('Toutes les liaisons de cette vue sont déjà réalisées.'); return; }
  App.checkpoint();
  var prj = JSON.parse(JSON.stringify(App.prj));
  if (mode === 'place') {
    prj.wires = prj.wires.filter(function (w) { return w.view !== v; });
    if (v === 'pcb') prj.parts = prj.parts.filter(function (p) { return p.type !== 'via'; });
    PL.Router.place(prj, v);
  }
  $('stHint').textContent = 'Routage en cours…';
  var out = PL.Router.auto(prj, v);
  App.setView(v);
  if (out.error) { App.ui.toast(out.error, 'err'); return; }
  App.prj = out.prj; App.sel = [];
  App.changed();
  App.fit(v); App.requestRender();
  var r = out.res, left = PL.ratsnest(App.prj, v).unrouted;
  var msg = r.routed + ' liaison' + (r.routed > 1 ? 's' : '') + ' routée' + (r.routed > 1 ? 's' : '') + (v === 'pcb' ? (r.straps ? (r.vias.length ? ' (' + (r.vias.length / 2) + ' strap(s) à câbler côté composants)' : ' (simple face, sans strap)') : (r.vias.length ? ' (' + r.vias.length + ' via' + (r.vias.length > 1 ? 's' : '') + ')' : ' (sans via)')) : '') + '.';
  if (!left) { App.ui.toast(msg + ' Routage terminé.'); return; }
  App.ui.toast(msg + ' ' + left + ' liaison(s) restent à router.' + (v === 'pcb' && App.prj.parts.some(function (p) { return p.type === 'pcbboard' && +p.props.layers === 1; }) ? ' Pour ce montage, passez la carte en double face (inspecteur de la carte).' : ''), 'warn');
  if (mode !== 'place' && confirm(left + ' liaison(s) n’ont pas pu être routées avec la disposition actuelle.\n\nRéorganiser automatiquement les composants de cette vue et tout router ?')) App.autoroute('place');
};
App.autoplace = function () {
  var v = App.view;
  if (v === 'bb') { App.ui.toast('Le placement automatique concerne le schéma et le circuit imprimé.', 'warn'); return; }
  App.checkpoint();
  App.prj.wires = App.prj.wires.filter(function (w) { return w.view !== v; });
  if (v === 'pcb') App.prj.parts = App.prj.parts.filter(function (p) { return p.type !== 'via'; });
  PL.Router.place(App.prj, v);
  App.changed(); App.fit(v); App.requestRender();
  App.ui.toast('Composants disposés. Lancez « Autoroutage » pour tracer les liaisons.');
};

// ------------------------------------------------------------------ Simulation
App.toggleSim = function () { if (App.running) App.stopSim(); else App.startSim(); };
App.rebuildSim = function () {
  var old = App.sim;
  App.sim = new PL.Sim(App.prj); App.sim.dt = App.dt;
  // conserver l'état des boutons appuyés
  if (old) Object.keys(old.state).forEach(function (id) { if (App.sim.state[id] && old.state[id].pressed) App.sim.state[id].pressed = old.state[id].pressed; });
  App._msgSeen = 0;
  App.ui.messages();
};
App.startSim = function () {
  App.running = true; App.rebuildSim();
  var b = $('simBtn'); b.textContent = 'Arrêter la simulation'; b.classList.add('on');
  if (!App.sim.simParts.length) App.ui.toast('Rien à simuler : ajoutez une source (pile, alimentation) et des composants.', 'warn');
  else if (!App.sim.hasGround) App.ui.toast('Aucune source ni masse : la référence 0 V est choisie arbitrairement.', 'warn');
  App._last = performance.now();
  App.loop();
  App.ui.inspector();
};
App.stopSim = function (silent) {
  App.running = false;
  if (App._raf) cancelAnimationFrame(App._raf);
  var b = $('simBtn'); if (b) { b.textContent = 'Lancer la simulation'; b.classList.remove('on'); }
  App.audio(false);
  if (!silent && App.ui) { App.requestRender(); App.ui.inspector(); }
};
App.loop = function () {
  if (!App.running) return;
  var now = performance.now(), wall = Math.min(0.1, (now - App._last) / 1000); App._last = now;
  var sim = App.sim;
  sim.dt = App.dt;
  var target = wall * App.speed, t0 = sim.t, c0 = performance.now();
  sim.run(target, 14);
  var achieved = (sim.t - t0) / Math.max(1e-9, target);
  $('simTime').textContent = 't = ' + PL.fmt(sim.t, 's', 4) + (achieved < 0.95 ? '  (×' + (App.speed * achieved).toFixed(2).replace('.', ',') + ' réel)' : '');
  if (sim.messages.length > (App._msgSeen || 0)) {
    for (var i = App._msgSeen || 0; i < sim.messages.length; i++) App.ui.toast(sim.messages[i].ref + ' : ' + sim.messages[i].msg, sim.messages[i].sev);
    App._msgSeen = sim.messages.length; App.ui.messages();
  }
  if (sim.fail > 50 && !App._failWarn) { App._failWarn = true; App.ui.toast('Le calcul a du mal à converger : réduisez le pas de calcul ou vérifiez le circuit (court-circuit ?).', 'warn'); }
  // son du buzzer
  var buzz = App.prj.parts.some(function (p) { return p.type === 'buzzer' && sim.state[p.id] && sim.state[p.id].on; });
  App.audio(buzz && App.sound);
  App.render();
  App.ui.liveInspector();
  App.ui.scope();
  if (App.ardui) App.ardui.tick();
  App._raf = requestAnimationFrame(App.loop);
};
App.audio = function (on) {
  try {
    if (on && !App._osc) {
      App._actx = App._actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = App._actx.createOscillator(), g = App._actx.createGain();
      o.type = 'square'; o.frequency.value = 2400; g.gain.value = 0.03; o.connect(g); g.connect(App._actx.destination); o.start(); App._osc = o;
    } else if (!on && App._osc) { App._osc.stop(); App._osc = null; }
  } catch (e) {}
};
