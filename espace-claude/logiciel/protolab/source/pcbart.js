/* ProtoLab — typon (masque de gravure) et plan d'implantation du circuit imprimé
   Coordonnées en mm, comme la vue Circuit imprimé.
   Convention (identique à Fritzing) : typon du DESSUS en miroir, typon du DESSOUS non inversé,
   pour poser le côté imprimé contre le cuivre. */
'use strict';
PL.pcbArt = function (prj, mode, opts) {
  opts = opts || {};
  var S = PL.S, n = S.n;
  var board = prj.parts.filter(function (p) { return p.type === 'pcbboard'; })[0];
  if (!board) return null;
  var B = PL.bboxWorld(board, 'pcb'), cx = B[0] + B[2];
  var parts = prj.parts.filter(function (p) { var d = PL.LIB[p.type]; return d.views.pcb && p.pcb && p.type !== 'pcbboard'; });
  var layer = mode === 'typon-top' ? 'top' : 'bottom';
  var mirror = mode === 'typon-top' ? !opts.noMirror : !!opts.mirror;
  var out = [];

  function padShape(q, fill, stroke, sw) {
    if (q.shape === 'circle') return S.circ(q.x, q.y, q.w / 2, fill, stroke, sw);
    return S.rect(q.x - q.w / 2, q.y - q.h / 2, q.w, q.h, fill, stroke, sw, q.shape === 'oval' ? n(Math.min(q.w, q.h) / 2) : 0);
  }
  function each(fn) { parts.forEach(function (p) { var d = PL.LIB[p.type]; fn(p, d, d.pcb.pads(p.props), 'translate(' + n(p.pcb.x) + ' ' + n(p.pcb.y) + ') rotate(' + (p.pcb.r || 0) + ')'); }); }

  if (mode === 'typon-top' || mode === 'typon-bottom') {
    var g = [];
    g.push(S.rect(B[0], B[1], B[2] - B[0], B[3] - B[1], '#ffffff', '#000', 0.1));
    prj.wires.forEach(function (w) {
      if (w.view !== 'pcb' || (w.layer || 'top') !== layer || w.strap) return;
      g.push(S.path('M' + w.pts.map(function (q) { return n(q[0]) + ' ' + n(q[1]); }).join('L'), 'none', '#000', w.width || 0.6));
    });
    each(function (p, d, pads, tr) {
      var s = '';
      pads.forEach(function (q) { s += padShape(q, '#000'); });
      // avant-trou pour guider le forêt
      pads.forEach(function (q) { if (q.drill) s += S.circ(q.x, q.y, Math.min(0.35, q.drill / 2 * 0.6), '#fff'); });
      g.push('<g transform="' + tr + '">' + s + '</g>');
    });
    // trous de fixation
    [[3.5, 3.5], [board.props.w - 3.5, 3.5], [3.5, board.props.h - 3.5], [board.props.w - 3.5, board.props.h - 3.5]].forEach(function (m) { g.push(S.circ(B[0] + m[0], B[1] + m[1], 1.6, 'none', '#000', 0.15) + S.circ(B[0] + m[0], B[1] + m[1], 0.3, '#000')); });
    // repères d'angle
    var c = 2;
    [[B[0], B[1], 1, 1], [B[2], B[1], -1, 1], [B[0], B[3], 1, -1], [B[2], B[3], -1, -1]].forEach(function (k) { g.push(S.line(k[0] - k[2] * 1, k[1], k[0] - k[2] * (1 + c), k[1], '#000', 0.15) + S.line(k[0], k[1] - k[3] * 1, k[0], k[1] - k[3] * (1 + c), '#000', 0.15)); });
    out.push('<g' + (mirror ? ' transform="translate(' + n(cx) + ' 0) scale(-1 1)"' : '') + '>' + g.join('') + '</g>');
    out.push(S.text(B[0], B[3] + 3, (prj.name || '') + ' — typon cuivre ' + (layer === 'top' ? 'dessus' : 'dessous') + (mirror ? ' (miroir)' : '') + ' — échelle 1:1 — ' + n(board.props.w) + ' × ' + n(board.props.h) + ' mm', 1.6, '#000', 'start'));
  } else {
    // ---------------------------------------------------------------- plan d'implantation (vu de dessus)
    out.push(S.rect(B[0], B[1], B[2] - B[0], B[3] - B[1], '#ffffff', '#000', 0.25));
    if (opts.tracks !== false) prj.wires.forEach(function (w) {
      if (w.view !== 'pcb') return;
      out.push(S.path('M' + w.pts.map(function (q) { return n(q[0]) + ' ' + n(q[1]); }).join('L'), 'none', w.strap ? '#000' : (w.layer === 'bottom' ? '#c9d6e6' : '#ecd9b8'), w.strap ? 0.45 : (w.width || 0.6)));
      if (w.strap) { var a0 = w.pts[0], a1 = w.pts[w.pts.length - 1]; out.push(S.text((a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2 - 0.8, 'strap', 0.9, '#000')); }
    });
    each(function (p, d, pads, tr) {
      var silk = d.pcb.draw(p.props).replace(/#f2f2f2/g, '#000').replace(/stroke-width="0.15"/g, 'stroke-width="0.2"');
      var s = silk;
      pads.forEach(function (q) { s += padShape(q, '#fff', '#555', 0.15); if (q.drill) s += S.circ(q.x, q.y, q.drill / 2, '#555'); });
      out.push('<g transform="' + tr + '">' + s + '</g>');
      if (p.type === 'via') return;
      var b = PL.bboxWorld(p, 'pcb'), mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
      var val = PL.partValue(p).replace(/^LED /, ''), big = (b[2] - b[0]) >= 12 && (b[3] - b[1]) >= 6;
      if (big) { // grand boîtier : texte au centre
        out.push(S.text(mx, val ? my - 0.9 : my, p.ref, 1.5, '#000', 'middle', 0, ' font-weight="700"'));
        if (val) out.push(S.text(mx, my + 1.0, val, 1.2, '#333', 'middle'));
      } else { // petit composant : repère au-dessus, valeur en dessous
        out.push(S.text(mx, b[1] - 0.9, p.ref, 1.3, '#000', 'middle', 0, ' font-weight="700"'));
        if (val) out.push(S.text(mx, b[3] + 0.9, val, 1.05, '#333', 'middle'));
      }
    });
    out.push(S.text(B[0], B[3] + 3, (prj.name || '') + ' — plan d’implantation des composants (vue de dessus) — ' + n(board.props.w) + ' × ' + n(board.props.h) + ' mm', 1.6, '#000', 'start'));
  }
  return { svg: out.join(''), bbox: [B[0] - 4, B[1] - 4, B[2] + 4, B[3] + 6] };
};

// Valeur courte d'un composant (pour les plans et les étiquettes)
PL.partValue = function (p) {
  var d = PL.LIB[p.type], P = p.props;
  if (P.R !== undefined && p.type !== 'pot' && p.type !== 'inductor') return PL.fmt(P.R, 'Ω').replace(' ', '');
  if (p.type === 'pot') return PL.fmt(P.R, 'Ω').replace(' ', '');
  if (P.C !== undefined) return PL.fmt(P.C, 'F').replace(' ', '');
  if (P.L !== undefined) return PL.fmt(P.L, 'H').replace(' ', '');
  if (p.type === 'zener') return P.Vz + 'V';
  if (p.type === 'led') return 'LED ' + P.color;
  if (d.cat === 'Transistors') return d.name.split(' ')[1];
  if (d.cat === 'Semi-conducteurs') return d.name.split(' ').pop();
  if (/Circuits intégrés|Logique|Alimentation|Microcontrôleurs/.test(d.cat) && p.type !== 'battery') return d.name.split(' ')[0];
  if (p.type === 'header' || p.type === 'fheader') return '1×' + P.n;
  return '';
};

// SVG autonome à l'échelle 1:1 (unités mm)
PL.pcbArtSVG = function (prj, mode, opts) {
  var a = PL.pcbArt(prj, mode, opts); if (!a) return null;
  var b = a.bbox, w = b[2] - b[0], h = b[3] - b[1];
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + PL.S.n(w) + 'mm" height="' + PL.S.n(h) + 'mm" viewBox="' + [b[0], b[1], w, h].map(PL.S.n).join(' ') + '" font-family="DejaVu Sans, Arial, sans-serif"><rect x="' + PL.S.n(b[0]) + '" y="' + PL.S.n(b[1]) + '" width="' + PL.S.n(w) + '" height="' + PL.S.n(h) + '" fill="#fff"/>' + a.svg + '</svg>';
};
