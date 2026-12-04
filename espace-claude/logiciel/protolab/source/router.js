/* ProtoLab — routeur automatique (algorithme A* sur grille)
   - Circuit imprimé : 2 couches, pistes à 0°/45°/90°, vias, isolement entre réseaux
   - Schéma : fils orthogonaux qui contournent les symboles
*/
'use strict';
PL.Router = (function () {
  // ---------------------------------------------------------------- tas binaire
  function Heap() { this.k = []; this.v = []; }
  Heap.prototype.push = function (key, val) {
    var k = this.k, v = this.v, i = k.length;
    k.push(key); v.push(val);
    while (i > 0) { var p = (i - 1) >> 1; if (k[p] <= k[i]) break; var t = k[p]; k[p] = k[i]; k[i] = t; t = v[p]; v[p] = v[i]; v[i] = t; i = p; }
  };
  Heap.prototype.pop = function () {
    var k = this.k, v = this.v, top = v[0], last = k.length - 1;
    k[0] = k[last]; v[0] = v[last]; k.pop(); v.pop();
    var i = 0, n = k.length;
    for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < n && k[l] < k[m]) m = l; if (r < n && k[r] < k[m]) m = r; if (m === i) break; var t = k[m]; k[m] = k[i]; k[i] = t; t = v[m]; v[m] = v[i]; v[i] = t; i = m; }
    return top;
  };
  Heap.prototype.size = function () { return this.k.length; };

  var D8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  var D4 = [[1, 0], [0, 1], [-1, 0], [0, -1]];

  function route(prj, view, opt) {
    opt = opt || {};
    var pcb = view === 'pcb';
    var gc = PL.globalConn(prj), lc = gc.locals[view];
    var g = pcb ? 0.635 : 1, L = pcb ? 2 : 1;
    var TW = opt.width || 0.5, CLR = opt.clearance || 0.3;
    var B;
    if (pcb) {
      var board = prj.parts.filter(function (p) { return p.type === 'pcbboard'; })[0];
      if (!board) return { error: 'Aucune carte : ajoutez une carte de circuit imprimé.' };
      B = PL.bboxWorld(board, 'pcb');
    } else {
      B = null;
      prj.parts.forEach(function (p) { if (PL.LIB[p.type].views.sch && p.sch) { var b = PL.bboxWorld(p, 'sch'); B = B ? [Math.min(B[0], b[0]), Math.min(B[1], b[1]), Math.max(B[2], b[2]), Math.max(B[3], b[3])] : b.slice(); } });
      if (!B) return { error: 'Schéma vide.' };
      B = [Math.floor(B[0]) - 6, Math.floor(B[1]) - 6, Math.ceil(B[2]) + 6, Math.ceil(B[3]) + 6];
    }
    var ox = B[0], oy = B[1], W = Math.floor((B[2] - B[0]) / g + 1e-6) + 1, H = Math.floor((B[3] - B[1]) / g + 1e-6) + 1, N = W * H * L;
    function cx(x) { return Math.round((x - ox) / g); }
    function cy(y) { return Math.round((y - oy) / g); }
    function idx(x, y, l) { return (l * H + y) * W + x; }
    function inside(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }

    var blocked = new Uint8Array(N), own = new Int32Array(N).fill(-1), halo = new Int32Array(N).fill(-1), comp = new Int32Array(N).fill(-1);
    var segH = pcb ? null : new Int32Array(N).fill(-1), segV = pcb ? null : new Int32Array(N).fill(-1);
    var anchors = new Map();

    // identifiants entiers des réseaux et des grappes (ce qui est déjà relié dans cette vue)
    var netId = {}, nNet = 0, compId = {}, nComp = 0;
    function net(key) { var r = gc.uf.find(key); if (netId[r] === undefined) netId[r] = nNet++; return netId[r]; }
    function cmp(key) { var r = lc.uf.find(key); if (compId[r] === undefined) compId[r] = nComp++; return compId[r]; }

    function setHalo(c, n) { if (halo[c] === -1 || halo[c] === n) halo[c] = n; else halo[c] = -3; }
    function markDisk(px, py, rx, ry, fn) { // rectangle centré (px,py), demi-dimensions rx, ry (mm)
      var x0 = Math.ceil((px - rx - ox) / g - 1e-6), x1 = Math.floor((px + rx - ox) / g + 1e-6), y0 = Math.ceil((py - ry - oy) / g - 1e-6), y1 = Math.floor((py + ry - oy) / g + 1e-6);
      for (var y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (var x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) fn(x, y);
    }

    // carte simple face : seule la couche du dessous est utilisable
    var single = pcb && +board.props.layers === 1, straps = single && opt.straps;
    if (single && !straps) for (var c1 = 0; c1 < W * H; c1++) blocked[c1] = 1;
    // bords de la carte (PCB) : 1 mm de garde
    if (pcb) {
      var m = Math.ceil(1.0 / g);
      for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) if (x < m || y < m || x >= W - m || y >= H - m) for (var l = 0; l < L; l++) blocked[idx(x, y, l)] = 1;
    }

    // pastilles / broches
    prj.parts.forEach(function (p) {
      var d = PL.LIB[p.type];
      if (!d.views[view] || !p[view] || p.type === 'pcbboard' || p.type.indexOf('bb-') === 0) return;
      var pins = PL.pinsWorld(p, view);
      if (!pcb) {
        var bb = PL.bboxWorld(p, 'sch');
        for (var yy = Math.ceil(bb[1] - oy); yy <= Math.floor(bb[3] - oy); yy++) for (var xx = Math.ceil(bb[0] - ox); xx <= Math.floor(bb[2] - ox); xx++) if (inside(xx, yy)) blocked[idx(xx, yy, 0)] = 1;
      }
      var pads = pcb ? d.pcb.pads(p.props) : null;
      pins.forEach(function (q, i) {
        var key = p.id + ':' + i, n = net(key), c = cmp(key);
        if (pcb) {
          var pd = pads[i], sw = ((p.pcb.r || 0) % 180) !== 0, rx = (sw ? pd.h : pd.w) / 2, ry = (sw ? pd.w : pd.h) / 2;
          markDisk(q[0], q[1], rx, ry, function (x, y) { for (var l = 0; l < L; l++) { var k = idx(x, y, l); own[k] = n; comp[k] = (straps && l === 0) ? -1 : c; if (l === 1 || !single || straps) blocked[k] = 0; } anchors.set(idx(x, y, 0), { pt: q }); });
          markDisk(q[0], q[1], rx + CLR + TW / 2, ry + CLR + TW / 2, function (x, y) { for (var l = 0; l < L; l++) setHalo(idx(x, y, l), n); });
        } else {
          var x = cx(q[0]), y = cy(q[1]); if (!inside(x, y)) return;
          var k = idx(x, y, 0); own[k] = n; comp[k] = c; blocked[k] = 0; anchors.set(k, { pt: q });
        }
      });
    });

    // fils / pistes existants
    function rasterSeg(a, b, cb) {
      var x0 = (a[0] - ox) / g, y0 = (a[1] - oy) / g, x1 = (b[0] - ox) / g, y1 = (b[1] - oy) / g;
      var steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2));
      var last = -1;
      for (var s = 0; s <= steps; s++) {
        var x = Math.round(x0 + (x1 - x0) * s / steps), y = Math.round(y0 + (y1 - y0) * s / steps);
        if (!inside(x, y)) continue;
        var k = y * W + x; if (k === last) continue; last = k; cb(x, y, s === 0 || s === steps);
      }
    }
    prj.wires.forEach(function (w) {
      if (w.view !== view) return;
      var key = 'w' + w.id + ':0', n = net(key), c = cmp(key), l = pcb ? (w.layer === 'bottom' ? 1 : 0) : 0;
      var hr = pcb ? Math.ceil(((w.width || 0.6) / 2 + CLR + TW / 2) / g - 1e-6) : 0;
      for (var i = 1; i < w.pts.length; i++) {
        var a = w.pts[i - 1], b = w.pts[i], horiz = Math.abs(b[1] - a[1]) < 1e-6, vert = Math.abs(b[0] - a[0]) < 1e-6;
        (function (seg) {
          rasterSeg(a, b, function (x, y, end) {
            var k = idx(x, y, l);
            if (pcb) {
              own[k] = n; comp[k] = c; if (l === 1 || !single || straps) blocked[k] = 0;
              if (!anchors.has(idx(x, y, 0)) || !anchors.get(idx(x, y, 0)).pt) anchors.set(k, { w: w, seg: seg });
              for (var dy = -hr; dy <= hr; dy++) for (var dx = -hr; dx <= hr; dx++) if (inside(x + dx, y + dy)) setHalo(idx(x + dx, y + dy, l), n);
            } else {
              comp[k] = c;
              if (end) { own[k] = n; } else { if (horiz) segH[k] = (segH[k] === -1 || segH[k] === n) ? n : -3; else if (vert) segV[k] = (segV[k] === -1 || segV[k] === n) ? n : -3; else own[k] = n; }
              if (!anchors.has(k)) anchors.set(k, { w: w, seg: seg });
            }
          });
        })(i);
      }
    });

    function pass(c, n) {
      if (blocked[c]) return false;
      if (own[c] === n) return true;
      if (own[c] !== -1) return false;
      if (pcb && halo[c] !== -1 && halo[c] !== n) return false;
      return true;
    }
    function viaOk(x, y, n) {
      for (var l = 0; l < 2; l++) {
        if (!pass(idx(x, y, l), n)) return false;
        for (var k = 0; k < 4; k++) { var xx = x + D4[k][0], yy = y + D4[k][1]; if (!inside(xx, yy) || !pass(idx(xx, yy, l), n)) return false; }
      }
      return true;
    }

    // ------------------------------------------------------------ recherche A*
    var ND = pcb ? 9 : 5; // directions + « aucune »
    var gs = new Float64Array(N * ND), par = new Int32Array(N * ND), stamp = new Int32Array(N * ND), run = 0;
    function astar(n, ca, cbTarget, tx, ty) {
      run++;
      var heap = new Heap(), DIRS = pcb ? D8 : D4, NONE = ND - 1;
      function h(x, y) { var dx = Math.abs(x - tx), dy = Math.abs(y - ty); return pcb ? (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) : dx + dy; }
      for (var c = 0; c < N; c++) if (comp[c] === ca) {
        var s = c * ND + NONE; stamp[s] = run; gs[s] = 0; par[s] = -1;
        var r = c % (W * H), x = r % W, y = (r / W) | 0;
        heap.push(h(x, y), s);
      }
      var budget = 400000;
      while (heap.size() && budget-- > 0) {
        var st = heap.pop(), cell = (st / ND) | 0, dir = st % ND, gcur = gs[st];
        var l = (cell / (W * H)) | 0, r2 = cell % (W * H), x0 = r2 % W, y0 = (r2 / W) | 0;
        if (comp[cell] === cbTarget) return st;
        // virage dans le schéma : interdit sur un fil d'un autre réseau
        for (var d = 0; d < DIRS.length; d++) {
          var x = x0 + DIRS[d][0], y = y0 + DIRS[d][1];
          if (!inside(x, y)) continue;
          var c2 = idx(x, y, l);
          if (!pass(c2, n) && comp[c2] !== cbTarget) continue;
          if (straps && l === 0 && own[c2] === n && comp[c2] === -1) continue;
          if (straps && l === 0 && (d & 1)) continue; // les straps (fils de pontage) sont droits
          var cost = ((d & 1) && pcb ? 1.414 : 1) * (straps && l === 0 ? 4 : 1);
          if (pcb && (d & 1)) { if (!pass(idx(x0 + DIRS[d][0], y0, l), n) || !pass(idx(x0, y0 + DIRS[d][1], l), n)) continue; }
          if (!pcb) {
            var hz = (d % 2) === 0;
            if (hz ? (segH[c2] !== -1 && segH[c2] !== n) : (segV[c2] !== -1 && segV[c2] !== n)) continue;
            if (dir !== NONE && dir !== d) {
              if ((segH[cell] !== -1 && segH[cell] !== n) || (segV[cell] !== -1 && segV[cell] !== n)) continue;
              if ((dir + 2) % 4 === d) continue;
            }
          }
          if (dir !== NONE && dir !== d) cost += pcb ? 0.6 : 2;
          var ns = c2 * ND + d, ng = gcur + cost;
          if (stamp[ns] === run && gs[ns] <= ng) continue;
          stamp[ns] = run; gs[ns] = ng; par[ns] = st;
          heap.push(ng + h(x, y) * 1.05, ns);
        }
        if (pcb && viaOk(x0, y0, n)) {
          var c3 = idx(x0, y0, 1 - l), vs = c3 * ND + NONE, vg = gcur + (straps ? 30 : 12);
          if (!(stamp[vs] === run && gs[vs] <= vg)) { stamp[vs] = run; gs[vs] = vg; par[vs] = st; heap.push(vg + h(x0, y0), vs); }
        }
      }
      return -1;
    }

    // ------------------------------------------------------------ liaisons à router
    var rats = PL.ratsnest(prj, view, gc).lines.map(function (l) {
      var a = null, b = null;
      prj.parts.forEach(function (p) { if (!PL.LIB[p.type].views[view] || !p[view]) return; PL.pinsWorld(p, view).forEach(function (q, i) { if (!a && PL.key(q[0], q[1]) === PL.key(l[0][0], l[0][1])) a = p.id + ':' + i; if (!b && PL.key(q[0], q[1]) === PL.key(l[1][0], l[1][1])) b = p.id + ':' + i; }); });
      return { a: a, b: b, pa: l[0], pb: l[1], len: Math.sqrt(PL.dist2(l[0], l[1])) };
    }).filter(function (r) { return r.a && r.b; });
    if (opt.order === 'desc') rats.sort(function (u, v) { return v.len - u.len; });
    else if (opt.order === 'rand') { var seed = opt.seed || 1; rats.forEach(function (r) { seed = (seed * 16807) % 2147483647; r.rk = seed; }); rats.sort(function (u, v) { return u.rk - v.rk; }); }
    else rats.sort(function (u, v) { return u.len - v.len; });

    var newWires = [], newVias = [], fails = [];
    function cellPt(x, y) { return [ox + x * g, oy + y * g]; }
    function attach(cell, pt) { // relie électriquement l'extrémité : centre de pastille ou point inséré dans un fil
      var an = anchors.get(cell) || anchors.get(cell % (W * H));
      if (!an) return null;
      if (an.pt) return an.pt.slice();
      var w = an.w;
      for (var i = 0; i < w.pts.length; i++) if (PL.key(w.pts[i][0], w.pts[i][1]) === PL.key(pt[0], pt[1])) return pt;
      w.pts.splice(an.seg, 0, pt.slice());
      // décaler les ancres de ce fil après insertion
      anchors.forEach(function (v) { if (v.w === w && v.seg > an.seg) v.seg++; });
      an.seg++;
      return pt;
    }

    rats.forEach(function (r) {
      var n = net(r.a), ca = cmp(r.a), cbb = cmp(r.b);
      // les grappes ont pu fusionner pendant le routage
      var qa = PL.key(r.pa[0], r.pa[1]), ia = idx(cx(r.pa[0]), cy(r.pa[1]), L - 1), ib = idx(cx(r.pb[0]), cy(r.pb[1]), L - 1);
      if (!inside(cx(r.pa[0]), cy(r.pa[1])) || !inside(cx(r.pb[0]), cy(r.pb[1]))) { fails.push(r); return; }
      ca = comp[ia]; cbb = comp[ib];
      if (ca === cbb) return;
      if (ca < 0 || cbb < 0) { fails.push(r); return; }
      var end = astar(n, ca, cbb, cx(r.pb[0]), cy(r.pb[1]));
      if (end < 0) { fails.push(r); return; }
      // reconstruction du chemin
      var path = [], s = end;
      while (s >= 0) { path.push((s / ND) | 0); s = par[s]; }
      path.reverse();
      var segs = [], cur = null;
      path.forEach(function (c) {
        var l = (c / (W * H)) | 0, rr = c % (W * H), x = rr % W, y = (rr / W) | 0;
        if (!cur || cur.l !== l) { if (cur) { newVias.push(cellPt(x, y)); } cur = { l: l, pts: [] }; segs.push(cur); }
        cur.pts.push([x, y, c]);
      });
      segs.forEach(function (sg, si) {
        // simplification : on ne garde que les changements de direction
        var pts = sg.pts, keep = [pts[0]], kpos = [0];
        for (var i = 1; i < pts.length - 1; i++) {
          var a = pts[i - 1], b = pts[i], c2 = pts[i + 1];
          var d1 = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])], d2 = [Math.sign(c2[0] - b[0]), Math.sign(c2[1] - b[1])];
          if (d1[0] !== d2[0] || d1[1] !== d2[1]) { keep.push(b); kpos.push(i); }
        }
        if (pts.length > 1) { keep.push(pts[pts.length - 1]); kpos.push(pts.length - 1); }
        var poly = keep.map(function (q) { return cellPt(q[0], q[1]); });
        if (si === 0) { var p0 = attach(keep[0][2], poly[0]); if (p0 && PL.key(p0[0], p0[1]) !== PL.key(poly[0][0], poly[0][1])) poly.unshift(p0); }
        if (si === segs.length - 1) { var last = keep[keep.length - 1]; var p1 = attach(last[2], poly[poly.length - 1]); if (p1 && PL.key(p1[0], p1[1]) !== PL.key(poly[poly.length - 1][0], poly[poly.length - 1][1])) poly.push(p1); }
        if (poly.length >= 2) {
          var nw = { pts: poly, layer: sg.l === 1 ? 'bottom' : 'top', strap: !!(straps && sg.l === 0) };
          newWires.push(nw);
          // ancres : chaque cellule du tracé pointe vers le segment qui la contient
          var off = (si === 0 && poly.length > keep.length && PL.key(poly[0][0], poly[0][1]) !== PL.key(cellPt(keep[0][0], keep[0][1])[0], cellPt(keep[0][0], keep[0][1])[1])) ? 1 : 0, ki = 0;
          pts.forEach(function (q, j) {
            while (ki < kpos.length - 1 && kpos[ki + 1] <= j) ki++;
            var segi = Math.min(poly.length - 1, ki + 1 + off);
            if (!anchors.has(q[2]) || !anchors.get(q[2]).pt) anchors.set(q[2], { w: nw, seg: segi });
          });
        }
      });
      // occupation des cellules du nouveau tracé
      var hr = Math.ceil((TW / 2 + CLR + TW / 2) / g - 1e-6);
      path.forEach(function (c, i) {
        var l = (c / (W * H)) | 0, rr = c % (W * H), x = rr % W, y = (rr / W) | 0;
        if (pcb) {
          own[c] = n;
          for (var dy = -hr; dy <= hr; dy++) for (var dx = -hr; dx <= hr; dx++) if (inside(x + dx, y + dy)) setHalo(idx(x + dx, y + dy, l), n);
        } else {
          var prev = path[i - 1], next = path[i + 1];
          var isTurn = !prev || !next || ((prev % W === c % W) !== (c % W === next % W));
          if (isTurn) own[c] = n; else if (prev % W === c % W) segV[c] = n; else segH[c] = n;
        }
      });
      // fusion des grappes
      for (var c = 0; c < N; c++) if (comp[c] === cbb) comp[c] = ca;
      path.forEach(function (c) { comp[c] = ca; });
      if (pcb) newVias.forEach(function () {});
    });
    return { wires: newWires, vias: newVias, failed: fails.length, routed: rats.length - fails.length, total: rats.length, fails: fails, straps: !!straps };
  }

  // Applique le résultat au projet
  function apply(prj, view, res) {
    res.wires.forEach(function (w) { var nw = PL.addWire(prj, view, w.pts, '#1d3557', { layer: w.layer, width: w.strap ? 0.6 : 0.5 }); if (w.strap) nw.strap = true; });
    res.vias.forEach(function (v) {
      var p = { id: PL.uid(prj), type: 'via', ref: PL.nextRef(prj, res.straps ? 'W' : 'V'), props: res.straps ? { strap: 1 } : {} };
      p.pcb = { x: v[0], y: v[1], r: 0 };
      prj.parts.push(p);
    });
  }
  // Plusieurs essais (ordres différents), on garde le meilleur
  function auto(prj, view) {
    var orders = [{ order: 'asc' }, { order: 'desc' }, { order: 'rand', seed: 7 }, { order: 'rand', seed: 1234 }, { order: 'rand', seed: 99991 }, { order: 'rand', seed: 4242 }];
    var bd = view === 'pcb' && prj.parts.filter(function (p) { return p.type === 'pcbboard'; })[0];
    if (bd && +bd.props.layers === 1) { // simple face : d'abord sans strap, puis avec straps si nécessaire
      orders = orders.concat(orders.map(function (o) { return { order: o.order, seed: o.seed, straps: true }; }));
    }
    var best = null, t0 = Date.now();
    for (var i = 0; i < orders.length; i++) {
      var copy = JSON.parse(JSON.stringify(prj));
      var r = route(copy, view, orders[i]);
      if (r.error) return r;
      var len = 0; r.wires.forEach(function (w) { for (var k = 1; k < w.pts.length; k++) len += Math.sqrt(PL.dist2(w.pts[k - 1], w.pts[k])); });
      var score = r.failed * 1e6 + r.vias.length * (r.straps ? 400 : 20) + len;
      if (!best || score < best.score) best = { score: score, prj: copy, res: r };
      if (r.failed === 0 && i >= 1 && (!r.straps || i >= 7)) break;
      if (Date.now() - t0 > 6000) break;
    }
    // le meilleur essai est appliqué sur sa copie (les fils existants ont pu recevoir des points d'accroche)
    apply(best.prj, view, best.res);
    return { prj: best.prj, res: best.res };
  }

  // ---------------------------------------------------------------- placement automatique
  function order(prj, view) {
    var gc = PL.globalConn(prj), parts = prj.parts.filter(function (p) { var d = PL.LIB[p.type]; return d.views[view] && p[view] && p.type !== 'pcbboard' && p.type !== 'via' && p.type.indexOf('bb-') !== 0; });
    var netsOf = {};
    parts.forEach(function (p) { netsOf[p.id] = {}; PL.pinNames(p).forEach(function (n, i) { netsOf[p.id][gc.uf.find(p.id + ':' + i)] = 1; }); });
    function shared(a, b) { var n = 0; for (var k in netsOf[a.id]) if (netsOf[b.id][k]) n++; return n; }
    var src = parts.filter(function (p) { return /battery|psu|fgen|nano/.test(p.type); })[0] || parts.slice().sort(function (a, b) { return PL.pinNames(b).length - PL.pinNames(a).length; })[0];
    var out = [], left = parts.slice();
    if (!src) return out;
    out.push(src); left.splice(left.indexOf(src), 1);
    while (left.length) {
      var bestP = null, bestS = -1;
      left.forEach(function (p) { var sc = 0; out.forEach(function (q, i) { sc += shared(p, q) * (1 + i / out.length); }); if (sc > bestS) { bestS = sc; bestP = p; } });
      out.push(bestP); left.splice(left.indexOf(bestP), 1);
    }
    return out;
  }
  function place(prj, view) {
    var list = order(prj, view);
    var pcb = view === 'pcb', gap = pcb ? 4 : 5, grid = pcb ? 1.27 : 1;
    var board = pcb ? prj.parts.filter(function (p) { return p.type === 'pcbboard'; })[0] : null;
    var x0 = pcb ? board.pcb.x + 4 : 2, y0 = pcb ? board.pcb.y + 4 : 2;
    if (pcb) gap = +board.props.layers === 1 ? 9 : 6;
    var area = 0; list.forEach(function (p) { p[view].x = 0; p[view].y = 0; var b = PL.bboxWorld(p, view); area += (b[2] - b[0] + gap) * (b[3] - b[1] + gap); });
    var maxW = pcb ? Math.max(40, Math.min(160, Math.sqrt(area) * 1.5)) : Math.max(60, Math.sqrt(list.length) * 22);
    var x = x0, y = y0, rowH = 0;
    list.forEach(function (p) {
      p[view].r = p[view].r || 0;
      p[view].x = 0; p[view].y = 0;
      var b = PL.bboxWorld(p, view), w = b[2] - b[0], h = b[3] - b[1];
      if (x > x0 && x + w > x0 + maxW) { x = x0; y += rowH + gap; rowH = 0; }
      p[view].x = Math.round((x - b[0]) / grid) * grid; p[view].y = Math.round((y - b[1]) / grid) * grid;
      x += w + gap; rowH = Math.max(rowH, h);
    });
    if (pcb) { // la carte s'ajuste aux composants (marge pour le routage et les trous de fixation)
      var mx = 0; list.forEach(function (p) { mx = Math.max(mx, PL.bboxWorld(p, view)[2]); });
      board.props.w = Math.max(30, Math.ceil((mx + 7 - board.pcb.x) / 2.54) * 2.54);
      board.props.h = Math.max(25, Math.ceil((y + rowH + 7 - board.pcb.y) / 2.54) * 2.54);
      board.props.w = Math.round(board.props.w * 100) / 100; board.props.h = Math.round(board.props.h * 100) / 100;
      list.forEach(function (p) { p[view].x += 3; p[view].y += 3; });
    }
  }
  return { route: route, apply: apply, auto: auto, place: place };
})();
