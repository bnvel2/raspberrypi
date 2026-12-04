/* ProtoLab — aides de dessin SVG (toutes les coordonnées sont en unités de vue) */
'use strict';
PL.S = (function () {
  function n(v) { return Math.round(v * 1000) / 1000; }
  var S = {};
  S.n = n;
  S.line = function (x1, y1, x2, y2, stroke, w, extra) {
    return '<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '" stroke="' + (stroke || '#222') + '" stroke-width="' + (w || 0.1) + '" stroke-linecap="round"' + (extra || '') + '/>';
  };
  S.rect = function (x, y, w, h, fill, stroke, sw, rx, extra) {
    return '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" fill="' + (fill || 'none') + '"' +
      (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 0.1) + '"' : '') + (rx ? ' rx="' + rx + '"' : '') + (extra || '') + '/>';
  };
  S.circ = function (cx, cy, r, fill, stroke, sw, extra) {
    return '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r) + '" fill="' + (fill || 'none') + '"' +
      (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 0.1) + '"' : '') + (extra || '') + '/>';
  };
  S.path = function (d, fill, stroke, sw, extra) {
    return '<path d="' + d + '" fill="' + (fill || 'none') + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 0.1) + '" stroke-linejoin="round" stroke-linecap="round"' : '') + (extra || '') + '/>';
  };
  // texte toujours lisible : contre-rotation selon l'orientation de la pièce
  S.text = function (x, y, t, size, fill, anchor, r, extra) {
    var tr = r ? ' transform="rotate(' + (-r) + ' ' + n(x) + ' ' + n(y) + ')"' : '';
    return '<text x="' + n(x) + '" y="' + n(y) + '" font-size="' + size + '" fill="' + (fill || '#222') + '" text-anchor="' + (anchor || 'middle') + '" dominant-baseline="central"' + tr + (extra || '') + '>' + PL.esc(t) + '</text>';
  };
  S.lead = function (x1, y1, x2, y2) { return S.line(x1, y1, x2, y2, '#a9adb1', 0.13); };
  S.g = function (inner, tr) { return '<g' + (tr ? ' transform="' + tr + '"' : '') + '>' + inner + '</g>'; };

  // Fumée animée (composant hors limites)
  S.smoke = function (x, y) {
    return '<g class="smoke" transform="translate(' + n(x) + ',' + n(y) + ')">' +
      S.circ(0, 0, 0.55, '#777', null, 0, ' opacity="0.75"') + S.circ(0.5, -0.5, 0.7, '#999', null, 0, ' opacity="0.65"') +
      S.circ(-0.3, -1.1, 0.8, '#aaa', null, 0, ' opacity="0.55"') + S.circ(0.4, -1.7, 0.6, '#bbb', null, 0, ' opacity="0.45"') + '</g>';
  };
  S.burnt = function (x, y) { return S.line(x - 0.45, y - 0.45, x + 0.45, y + 0.45, '#c00', 0.16) + S.line(x - 0.45, y + 0.45, x + 0.45, y - 0.45, '#c00', 0.16); };
  S.glow = function (x, y, r, color, b) {
    if (!b || b < 0.01) return '';
    b = Math.min(1, b);
    return S.circ(x, y, r * 2.4, color, null, 0, ' opacity="' + n(0.35 * b) + '" filter="url(#blur)"') + S.circ(x, y, r, color, null, 0, ' opacity="' + n(0.85 * b) + '"');
  };

  // Code couleur des résistances (4 anneaux)
  var COL = ['#111', '#7b3f00', '#d20', '#f80', '#fd0', '#0a0', '#12c', '#90c', '#888', '#fff'];
  S.bands = function (R) {
    if (!(R > 0)) return ['#111', '#111', '#111', '#c9a227'];
    var e = Math.floor(Math.log10(R)) - 1, d = Math.round(R / Math.pow(10, e));
    if (d >= 100) { d = Math.round(d / 10); e++; }
    var m = e >= 0 ? COL[Math.min(9, e)] : (e === -1 ? '#c9a227' : '#c0c0c0');
    return [COL[Math.floor(d / 10)], COL[d % 10], m, '#c9a227'];
  };
  return S;
})();
