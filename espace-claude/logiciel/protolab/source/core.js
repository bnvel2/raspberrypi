/* ProtoLab — noyau : unités, géométrie, modèle de projet, connectivité */
'use strict';
var PL = (typeof PL !== 'undefined') ? PL : {};

// Échelles : 1 unité « plaque » ou « schéma » = 0,1 pouce ; 1 unité « PCB » = 1 mm
PL.VIEWS = ['bb', 'sch', 'pcb'];
PL.UNITPX = { bb: 20, sch: 12, pcb: 20 / 2.54 };
PL.VIEWNAME = { bb: 'Plaque d’essai', sch: 'Schéma', pcb: 'Circuit imprimé' };

// ---------------------------------------------------------------- Valeurs
PL.PREFIX = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
PL.parseVal = function (s) {
  if (typeof s === 'number') return s;
  s = String(s).trim().replace(/\s/g, '').replace(',', '.').replace(/(Ω|ohms?|F|H|V|A|W|Hz)$/i, '');
  var m = s.match(/^([-+]?\d*\.?\d+)(?:e([-+]?\d+))?([pnuµμmkKMG]?)(\d*)$/);
  if (!m) return NaN;
  var v = parseFloat(m[1] + (m[2] ? 'e' + m[2] : ''));
  if (m[3]) {
    v *= PL.PREFIX[m[3]];
    if (m[4]) v += parseFloat('0.' + m[4]) * PL.PREFIX[m[3]]; // notation 4k7
  }
  return v;
};
PL.fmt = function (v, unit, digits) {
  if (v === undefined || v === null || isNaN(v)) return '—';
  if (!isFinite(v)) return (v > 0 ? '+∞ ' : '−∞ ') + (unit || '');
  digits = digits || 3;
  var a = Math.abs(v), p = '', d = v;
  var tab = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  if (a === 0) { d = 0; p = ''; }
  else for (var i = 0; i < tab.length; i++) { if (a >= tab[i][0] * 0.9995) { d = v / tab[i][0]; p = tab[i][1]; break; } if (i === tab.length - 1) { d = v / tab[i][0]; p = tab[i][1]; } }
  var s = Number(d.toPrecision(digits));
  return String(s).replace('.', ',') + ' ' + p + (unit || '');
};

// ---------------------------------------------------------------- Géométrie
PL.rot = function (pt, r) {
  var x = pt[0], y = pt[1];
  switch (((r % 360) + 360) % 360) {
    case 90: return [-y, x];
    case 180: return [-x, -y];
    case 270: return [y, -x];
    default: return [x, y];
  }
};
PL.key = function (x, y) { return Math.round(x * 100) + ',' + Math.round(y * 100); };
PL.dist2 = function (a, b) { var dx = a[0] - b[0], dy = a[1] - b[1]; return dx * dx + dy * dy; };
PL.esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };

// ---------------------------------------------------------------- Bibliothèque
PL.LIB = {};
PL.LIBORDER = [];
PL.isBoard = function (t) { return t === 'nano' || t === 'uno' || t === 'esp32'; };
PL.def = function (d) {
  d.views = d.views || { bb: true, sch: true, pcb: true };
  d.props = d.props || [];
  PL.LIB[d.type] = d;
  PL.LIBORDER.push(d.type);
  return d;
};
PL.defaults = function (type) {
  var d = PL.LIB[type], p = {};
  d.props.forEach(function (pr) { p[pr.k] = (pr.def && typeof pr.def === 'object') ? JSON.parse(JSON.stringify(pr.def)) : pr.def; });
  return p;
};

// Broches d'une pièce dans une vue, en coordonnées du monde (unités de la vue)
PL.pinsLocal = function (part, view) {
  var d = PL.LIB[part.type];
  if (!d.views[view] || !d[view]) return [];
  return d[view].pins(part.props, part);
};
PL.pinsWorld = function (part, view) {
  var loc = PL.pinsLocal(part, view), g = part[view];
  if (!g) return [];
  return loc.map(function (p) { var q = PL.rot(p, g.r || 0); return [q[0] + g.x, q[1] + g.y]; });
};
PL.pinNames = function (part) {
  var d = PL.LIB[part.type];
  return d.pinNames ? d.pinNames(part.props, part) : [];
};
// boîte englobante locale [x0,y0,x1,y1] -> monde
PL.bboxWorld = function (part, view) {
  var d = PL.LIB[part.type], g = part[view];
  var b = d[view].bbox(part.props, part);
  var c = [PL.rot([b[0], b[1]], g.r), PL.rot([b[2], b[1]], g.r), PL.rot([b[0], b[3]], g.r), PL.rot([b[2], b[3]], g.r)];
  var xs = c.map(function (p) { return p[0]; }), ys = c.map(function (p) { return p[1]; });
  return [Math.min.apply(0, xs) + g.x, Math.min.apply(0, ys) + g.y, Math.max.apply(0, xs) + g.x, Math.max.apply(0, ys) + g.y];
};

// ---------------------------------------------------------------- Projet
PL.newProject = function () {
  return { format: 'protolab', version: 1, name: 'Sans titre', parts: [], wires: [], nextId: 1, notes: '' };
};
PL.uid = function (prj) { return 'n' + (prj.nextId++); };
PL.nextRef = function (prj, prefix) {
  var used = {};
  prj.parts.forEach(function (p) { used[p.ref] = 1; });
  for (var i = 1; ; i++) if (!used[prefix + i]) return prefix + i;
};

// ---------------------------------------------------------------- Union-find
PL.UF = function () { this.p = {}; };
PL.UF.prototype.find = function (a) {
  var p = this.p;
  if (p[a] === undefined) { p[a] = a; return a; }
  while (p[a] !== a) { p[a] = p[p[a]]; a = p[a]; }
  return a;
};
PL.UF.prototype.union = function (a, b) {
  var ra = this.find(a), rb = this.find(b);
  if (ra !== rb) this.p[ra] = rb;
};

// Connectivité propre à une vue : coïncidence géométrique des broches,
// extrémités et coudes de fils, plus les bus internes des pièces.
PL.localConn = function (prj, view) {
  var uf = new PL.UF(), at = {};
  // sur le circuit imprimé, une piste ne touche que les points de SA couche ;
  // pastilles traversantes et vias relient les deux couches
  function put(x, y, k, layer) {
    uf.find(k);
    var base = PL.key(x, y), ks = view !== 'pcb' ? [base] : (layer ? [base + '|' + layer] : [base + '|top', base + '|bottom']);
    ks.forEach(function (kk) { (at[kk] = at[kk] || []).push(k); });
  }
  prj.parts.forEach(function (part) {
    var d = PL.LIB[part.type];
    if (!d.views[view] || !part[view]) return;
    var pw = PL.pinsWorld(part, view);
    pw.forEach(function (q, i) { put(q[0], q[1], part.id + ':' + i); });
    var buses = d.buses ? d.buses(part.props, part, view) : null;
    if (buses) buses.forEach(function (b) { for (var i = 1; i < b.length; i++) uf.union(part.id + ':' + b[0], part.id + ':' + b[i]); });
  });
  prj.wires.forEach(function (w) {
    if (w.view !== view) return;
    for (var i = 0; i < w.pts.length; i++) put(w.pts[i][0], w.pts[i][1], 'w' + w.id + ':' + i, view === 'pcb' ? (w.layer === 'bottom' ? 'bottom' : 'top') : null);
    for (var j = 1; j < w.pts.length; j++) uf.union('w' + w.id + ':0', 'w' + w.id + ':' + j);
  });
  Object.keys(at).forEach(function (k) { var l = at[k]; for (var i = 1; i < l.length; i++) uf.union(l[0], l[i]); });
  return { uf: uf, at: at };
};

// Connectivité globale (les trois vues réunies) => réseaux électriques
PL.globalConn = function (prj) {
  var uf = new PL.UF(), locals = {};
  PL.VIEWS.forEach(function (v) {
    var lc = PL.localConn(prj, v); locals[v] = lc;
    Object.keys(lc.uf.p).forEach(function (k) { uf.union(k, lc.uf.find(k)); });
  });
  // les clés de fils sont propres à chaque vue : préfixer pour éviter les collisions
  return { uf: uf, locals: locals };
};

// Liste des réseaux : tableau de listes de clés « idPièce:broche »
PL.nets = function (prj, gc) {
  gc = gc || PL.globalConn(prj);
  var groups = {};
  prj.parts.forEach(function (part) {
    var n = PL.pinNames(part).length;
    for (var i = 0; i < n; i++) {
      var k = part.id + ':' + i, r = gc.uf.find(k);
      (groups[r] = groups[r] || []).push(k);
    }
  });
  return { groups: groups, gc: gc };
};

// Chevelu (ratsnest) d'une vue : liaisons du réseau global non réalisées dans cette vue
PL.ratsnest = function (prj, view, gc) {
  gc = gc || PL.globalConn(prj);
  var lc = gc.locals[view], lines = [], byId = {};
  prj.parts.forEach(function (p) { byId[p.id] = p; });
  var nets = {};
  prj.parts.forEach(function (part) {
    var d = PL.LIB[part.type];
    if (!d.views[view] || !part[view] || d.noRats) return;
    var pw = PL.pinsWorld(part, view);
    pw.forEach(function (q, i) {
      var k = part.id + ':' + i, g = gc.uf.find(k);
      (nets[g] = nets[g] || []).push({ k: k, pt: q, local: lc.uf.find(k) });
    });
  });
  var unrouted = 0;
  Object.keys(nets).forEach(function (g) {
    var pins = nets[g];
    var clusters = {};
    pins.forEach(function (p) { (clusters[p.local] = clusters[p.local] || []).push(p); });
    var cl = Object.keys(clusters).map(function (k) { return clusters[k]; });
    if (cl.length < 2) return;
    unrouted += cl.length - 1;
    // Prim sur les grappes
    var inTree = [cl[0]], rest = cl.slice(1);
    while (rest.length) {
      var best = null;
      inTree.forEach(function (a) {
        rest.forEach(function (b, bi) {
          a.forEach(function (pa) { b.forEach(function (pb) {
            var d = PL.dist2(pa.pt, pb.pt);
            if (!best || d < best.d) best = { d: d, a: pa.pt, b: pb.pt, bi: bi };
          }); });
        });
      });
      lines.push([best.a, best.b]);
      inTree.push(rest[best.bi]);
      rest.splice(best.bi, 1);
    }
  });
  return { lines: lines, unrouted: unrouted };
};

// ---------------------------------------------------------------- Historique
PL.History = function (getState, setState) {
  this.get = getState; this.set = setState; this.undo = []; this.redo = [];
};
PL.History.prototype.push = function () {
  this.undo.push(JSON.stringify(this.get()));
  if (this.undo.length > 150) this.undo.shift();
  this.redo = [];
};
PL.History.prototype.doUndo = function () {
  if (!this.undo.length) return false;
  this.redo.push(JSON.stringify(this.get()));
  this.set(JSON.parse(this.undo.pop()));
  return true;
};
PL.History.prototype.doRedo = function () {
  if (!this.redo.length) return false;
  this.undo.push(JSON.stringify(this.get()));
  this.set(JSON.parse(this.redo.pop()));
  return true;
};

if (typeof module !== 'undefined') module.exports = PL;

// ---------------------------------------------------------------- Ajout de pièces
PL.overlaps = function (a, b, m) { m = m || 0; return !(a[2] + m <= b[0] || b[2] + m <= a[0] || a[3] + m <= b[1] || b[3] + m <= a[1]); };
// Trouve une place libre dans une vue (balayage en grille autour d'un point de départ)
PL.freeSpot = function (prj, part, view, start) {
  var d = PL.LIB[part.type];
  if (!d.views[view] || !d[view]) return;
  var others = prj.parts.filter(function (q) { return q !== part && q[view] && PL.LIB[q.type].views[view] && q.type !== 'pcbboard'; })
    .map(function (q) { return PL.bboxWorld(q, view); });
  var step = view === 'pcb' ? 2.54 : 2, margin = view === 'pcb' ? 1.5 : 1.5;
  var sx = start ? start[0] : (view === 'pcb' ? 5 : 4), sy = start ? start[1] : (view === 'pcb' ? 8 : 4);
  var maxW = view === 'pcb' ? 75 : 70;
  part[view] = { x: 0, y: 0, r: (part[view] && part[view].r) || 0 };
  var b0 = PL.bboxWorld(part, view), g = view === 'pcb' ? 1.27 : 1;
  for (var row = 0; row < 300; row++) {
    for (var col = 0; col * step < maxW; col++) {
      part[view].x = Math.round((sx + col * step - b0[0]) / g) * g;
      part[view].y = Math.round((sy + row * step - b0[1]) / g) * g;
      var bb = PL.bboxWorld(part, view);
      if (others.every(function (o) { return !PL.overlaps(bb, o, margin); })) return;
    }
  }
};
PL.addPart = function (prj, type, props, bb, opts) {
  var d = PL.LIB[type];
  var part = { id: PL.uid(prj), type: type, ref: PL.nextRef(prj, d.ref), props: PL.defaults(type) };
  if (props) Object.keys(props).forEach(function (k) { part.props[k] = props[k]; });
  prj.parts.push(part);
  PL.VIEWS.forEach(function (v) {
    if (!d.views[v]) return;
    if (v === 'bb' && bb) part.bb = { x: bb[0], y: bb[1], r: bb[2] || 0 };
    else if (opts && opts[v]) part[v] = { x: opts[v][0], y: opts[v][1], r: opts[v][2] || 0 };
    else PL.freeSpot(prj, part, v, v === 'bb' ? [-2, 20] : null);
  });
  return part;
};
PL.addWire = function (prj, view, pts, color, extra) {
  var w = { id: PL.uid(prj), view: view, pts: pts.map(function (p) { return [p[0], p[1]]; }) };
  if (view === 'bb') w.color = color || '#2a7de1';
  if (view === 'pcb') { w.width = (extra && extra.width) || 0.6; w.layer = (extra && extra.layer) || 'top'; }
  prj.wires.push(w);
  return w;
};
