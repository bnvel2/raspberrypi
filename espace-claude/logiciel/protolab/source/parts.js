/* ProtoLab — bibliothèque de composants
   Chaque pièce définit :
   - bb  : vue plaque d'essai (unités 0,1" = pas de la plaque), dessin réaliste vu de dessus
   - sch : symbole normalisé (unités 0,1")
   - pcb : empreinte physique réelle (unités mm) : pastilles, perçages, sérigraphie
   - sim : modèle électrique pour le simulateur
*/
'use strict';
(function () {
  var S = PL.S, n = S.n;
  var LEAD = '#a9adb1', INK = '#1d2a3a', SILK = '#f2f2f2';
  var Vt = 0.025852;

  // ================================================================ Aides vue schéma
  function lbl(part, r, x1, y1, x2, y2, val) {
    var s = S.text(x1, y1, part.ref || '', 0.85, '#1a4f9c', 'middle', r, ' font-weight="600"');
    if (val) s += S.text(x2, y2, val, 0.8, '#333', 'middle', r);
    return s;
  }
  // symbole à deux bornes : broches en (-3,0) et (3,0)
  function sch2(body, valFn, opts) {
    opts = opts || {};
    var L = opts.L || 3;
    return {
      pins: function () { return [[-L, 0], [L, 0]]; },
      bbox: function () { return [-L, -1.6, L, 1.6]; },
      draw: function (p, st, part, r) {
        return S.line(-L, 0, -(opts.in || 1), 0, INK, 0.1) + S.line(opts.in || 1, 0, L, 0, INK, 0.1) + body(p, st, part) +
          lbl(part, r, 0, -1.3, 0, 1.35, valFn ? valFn(p) : '');
      }
    };
  }
  // boîte de circuit intégré : spec = {l:[idx], r:[idx], t:[idx], b:[idx]} indices de broches (base 0)
  function schBox(spec, title, W) {
    function geo(p, part) {
      var names = PL.LIB[part.type].pinNames(p, part).map(function (x) { var m = String(x).match(/\(([^)]+)\)/); return m ? m[1] : x; });
      var nl = spec.l.length, nr = spec.r.length, nt = (spec.t || []).length, nb = (spec.b || []).length;
      var w = W || Math.max(6, 2 * Math.max(nt, nb) + 2);
      var h = 2 * Math.max(nl, nr) + 2;
      var pins = [];
      spec.l.forEach(function (i, k) { pins[i] = [-2, 2 + 2 * k]; });
      spec.r.forEach(function (i, k) { pins[i] = [w + 2, 2 + 2 * k]; });
      (spec.t || []).forEach(function (i, k) { pins[i] = [2 + 2 * k, -2]; });
      (spec.b || []).forEach(function (i, k) { pins[i] = [2 + 2 * k, h + 2]; });
      for (var i = 0; i < names.length; i++) if (!pins[i]) pins[i] = [0, 0];
      return { w: w, h: h, pins: pins, names: names };
    }
    return {
      pins: function (p, part) { return geo(p, part).pins; },
      bbox: function (p, part) { var g = geo(p, part); return [-2, -2, g.w + 2, g.h + 2]; },
      draw: function (p, st, part, r) {
        var g = geo(p, part), s = S.rect(0, 0, g.w, g.h, '#fffdf2', INK, 0.12);
        g.pins.forEach(function (q, i) {
          var nm = g.names[i];
          if (q[0] === -2) { s += S.line(-2, q[1], 0, q[1], INK, 0.1) + S.text(0.3, q[1], nm, 0.7, '#333', 'start', r) + S.text(-1, q[1] - 0.45, String(i + 1), 0.55, '#888', 'middle', r); }
          else if (q[0] === g.w + 2) { s += S.line(g.w, q[1], g.w + 2, q[1], INK, 0.1) + S.text(g.w - 0.3, q[1], nm, 0.7, '#333', 'end', r) + S.text(g.w + 1, q[1] - 0.45, String(i + 1), 0.55, '#888', 'middle', r); }
          else if (q[1] === -2) { s += S.line(q[0], -2, q[0], 0, INK, 0.1) + S.text(q[0], 0.6, nm, 0.6, '#333', 'middle', r) + S.text(q[0] + 0.5, -1, String(i + 1), 0.55, '#888', 'start', r); }
          else if (q[1] === g.h + 2) { s += S.line(q[0], g.h, q[0], g.h + 2, INK, 0.1) + S.text(q[0], g.h - 0.6, nm, 0.6, '#333', 'middle', r) + S.text(q[0] + 0.5, g.h + 1, String(i + 1), 0.55, '#888', 'start', r); }
        });
        s += S.text(g.w / 2, -0.8 - ((spec.t || []).length ? 1.6 : 0), part.ref, 0.85, '#1a4f9c', 'middle', r, ' font-weight="600"');
        s += S.text(g.w / 2, g.h / 2, typeof title === 'function' ? title(p) : title, 0.85, '#333', 'middle', r, ' font-weight="600"');
        return s;
      }
    };
  }

  // ================================================================ Aides empreintes PCB (mm)
  function FP(gen) {
    return {
      pins: function (p) { return gen(p).pads.map(function (q) { return [q.x, q.y]; }); },
      pads: function (p) { return gen(p).pads; },
      bbox: function (p) { return gen(p).bbox; },
      draw: function (p) { return gen(p).silk; },
      info: function (p) { return gen(p).name; }
    };
  }
  function pad(x, y, d, drill, sq) { return { x: x, y: y, shape: sq ? 'rect' : 'circle', w: d, h: d, drill: drill }; }
  function oval(x, y, w, h, drill, sq) { return { x: x, y: y, shape: sq ? 'rect' : 'oval', w: w, h: h, drill: drill }; }
  function sl(x1, y1, x2, y2) { return S.line(x1, y1, x2, y2, SILK, 0.15); }
  function sr(x, y, w, h) { return S.rect(x, y, w, h, 'none', SILK, 0.15); }
  function sc(x, y, r) { return S.circ(x, y, r, 'none', SILK, 0.15); }

  var fp = {
    axial: function (pitch, L, D, polar, name) {
      return { name: name || ('Axial ' + n(pitch) + ' mm'), pads: [pad(0, 0, 1.8, 0.8, polar), pad(pitch, 0, 1.8, 0.8)],
        silk: sr(pitch / 2 - L / 2, -D / 2, L, D) + sl(0.9, 0, pitch / 2 - L / 2, 0) + sl(pitch / 2 + L / 2, 0, pitch - 0.9, 0) +
          (polar ? sl(pitch / 2 - L / 2 + 0.6, -D / 2, pitch / 2 - L / 2 + 0.6, D / 2) : ''),
        bbox: [-1.2, -D / 2 - 0.4, pitch + 1.2, D / 2 + 0.4] };
    },
    inline: function (nb, pitch, name, padD, drill) {
      var pads = [];
      for (var i = 0; i < nb; i++) pads.push(pad(i * pitch, 0, padD || 1.7, drill || 1.0, i === 0));
      return { name: name || ('Connecteur 1×' + nb + ' pas ' + pitch + ' mm'), pads: pads,
        silk: sr(-pitch / 2, -pitch / 2, nb * pitch, pitch), bbox: [-pitch / 2 - 0.3, -pitch / 2 - 0.3, (nb - 0.5) * pitch + 0.3, pitch / 2 + 0.3] };
    },
    dip: function (nb, row, name, bodyW) {
      var pads = [], h = nb / 2;
      for (var i = 0; i < nb; i++) {
        var x = i < h ? i * 2.54 : (nb - 1 - i) * 2.54, y = i < h ? 0 : -row;
        pads.push(oval(x, y, 1.6, 2.2, 0.8, i === 0));
      }
      var L = (h - 1) * 2.54 + 2.6, bw = bodyW || (row - 1.6);
      var x0 = -1.3, y0 = -row / 2 - bw / 2;
      return { name: name || ('DIP-' + nb + ' (' + (row === 7.62 ? '0,3"' : '0,6"') + ')'), pads: pads,
        silk: sr(x0, y0, L, bw) + S.path('M' + n(x0) + ' ' + n(-row / 2 - 0.8) + ' A0.8 0.8 0 0 1 ' + n(x0) + ' ' + n(-row / 2 + 0.8), 'none', SILK, 0.15),
        bbox: [x0 - 0.3, -row - 1.4, x0 + L + 0.3, 1.4] };
    },
    to92: function () {
      return { name: 'TO-92 (pas 2,54 mm)', pads: [oval(0, 0, 1.5, 1.9, 0.75, true), oval(2.54, 0, 1.5, 1.9, 0.75), oval(5.08, 0, 1.5, 1.9, 0.75)],
        silk: S.path('M-0.3 -1.4 L5.38 -1.4 A3.2 3.2 0 0 0 -0.3 -1.4', 'none', SILK, 0.15), bbox: [-1, -4.8, 6.1, 1.2] };
    },
    to220: function () {
      return { name: 'TO-220 vertical (pas 2,54 mm)', pads: [oval(0, 0, 1.9, 2.6, 1.1, true), oval(2.54, 0, 1.9, 2.6, 1.1), oval(5.08, 0, 1.9, 2.6, 1.1)],
        silk: sr(-2.56, -3.2, 10.2, 4.6) + sl(-2.56, -2.0, 7.64, -2.0), bbox: [-2.9, -3.5, 7.9, 1.6] };
    },
    radial: function (pitch, D, polar, name) {
      var c = pitch / 2;
      return { name: name || ('Radial pas ' + n(pitch) + ' mm, Ø' + D + ' mm'), pads: [pad(0, 0, 1.6, 0.8, polar), pad(pitch, 0, 1.6, 0.8)],
        silk: sc(c, 0, D / 2) + (polar ? S.text(-1.6, -1.6, '+', 1.4, SILK) : ''), bbox: [c - D / 2 - 0.3, -D / 2 - 0.3, c + D / 2 + 0.3, D / 2 + 0.3] };
    },
    disc: function (pitch, w) {
      return { name: 'Céramique disque pas ' + pitch + ' mm', pads: [pad(0, 0, 1.6, 0.8), pad(pitch, 0, 1.6, 0.8)],
        silk: sr(pitch / 2 - w / 2, -1.3, w, 2.6), bbox: [-1, -1.6, pitch + 1, 1.6] };
    },
    led5: function (d) {
      d = d || 5;
 return { name: 'LED Ø' + d + ' mm (pas 2,54 mm) — pastille carrée = cathode', pads: [pad(0, 0, 1.8, 0.9), pad(2.54, 0, 1.8, 0.9, true)],
        silk: S.text(-1.9, -1.9, '+', 1.4, SILK) + S.path('M' + n(1.27 + d / 2 + 0.4) + ' ' + n(-Math.sqrt(Math.pow(d / 2 + 0.4, 2) - 0.0) * 0.6) + ' A' + n(d / 2 + 0.4) + ' ' + n(d / 2 + 0.4) + ' 0 1 0 ' + n(1.27 + d / 2 + 0.4) + ' ' + n(Math.sqrt(Math.pow(d / 2 + 0.4, 2)) * 0.6), 'none', SILK, 0.15) +
          sl(1.27 + d / 2 + 0.4, -(d / 2 + 0.4) * 0.6, 1.27 + d / 2 + 0.4, (d / 2 + 0.4) * 0.6),
        bbox: [1.27 - d / 2 - 0.8, -d / 2 - 0.8, 1.27 + d / 2 + 0.8, d / 2 + 0.8] };
    },
    tact: function () {
      return { name: 'Bouton tactile 6×6 mm', pads: [pad(0, 0, 2, 1.1, true), pad(6.5, 0, 2, 1.1), pad(0, -4.5, 2, 1.1), pad(6.5, -4.5, 2, 1.1)],
        silk: sr(0.25, -5.25, 6, 6) + sc(3.25, -2.25, 1.75), bbox: [-1.2, -5.7, 7.7, 1.2] };
    }
  };

  // ================================================================ Aides plaque d'essai
  // petit repère imprimé à côté d'une patte (polarité, nom de broche)
  function mark(x, y, t, size) { return S.text(x, y, t, size || 0.38, '#3b4148', 'middle', 0, ' font-weight="700" stroke="#ffffff" stroke-width="0.09" paint-order="stroke"'); }
  function bbAxial(p, bodyFn, pitch, L) {
    var c = pitch / 2;
    return S.lead(0, 0, c - L / 2 + 0.1, 0) + S.lead(c + L / 2 - 0.1, 0, pitch, 0) + bodyFn(c);
  }
  function dipBB(nb, rowU) {
    rowU = rowU || 3;
    var h = nb / 2;
    return {
      pins: function () {
        var r = [];
        for (var i = 0; i < nb; i++) r.push(i < h ? [i, 0] : [nb - 1 - i, -rowU]);
        return r;
      },
      bbox: function () { return [-0.5, -rowU - 0.3, h - 0.5, 0.3]; },
      body: function (label, color) {
        var s = '';
        for (var i = 0; i < h; i++) {
          s += S.rect(i - 0.17, -0.55, 0.34, 0.55, '#c9ccd0') + S.rect(i - 0.17, -rowU, 0.34, 0.55, '#c9ccd0');
        }
        s += S.rect(-0.45, -rowU + 0.42, h - 0.1, rowU - 0.84, color || '#2b2b2b', '#111', 0.04, 0.1);
        s += S.path('M-0.45 ' + n(-rowU / 2 - 0.35) + ' a0.35 0.35 0 0 1 0 0.7', '#111', '#555', 0.03);
        s += S.circ(0.05, -0.85, 0.12, '#555');
        s += S.text((h - 1) / 2, -rowU / 2, label, Math.min(0.62, (h - 0.6) / Math.max(4, label.length) * 1.6), '#e8e8e8', 'middle', 0, ' font-family="monospace"');
        return s;
      }
    };
  }
  function to92BB(label, letters) {
    return {
      pins: function () { return [[0, 0], [1, 0], [2, 0]]; },
      bbox: function () { return [-0.4, -1.4, 2.4, 0.2]; },
      draw: function (p, st) {
        var s = S.lead(0, 0, 0, -0.5) + S.lead(1, 0, 1, -0.5) + S.lead(2, 0, 2, -0.5) +
          S.path('M-0.25 -0.45 L2.25 -0.45 L2.25 -1.1 Q1 -1.55 -0.25 -1.1 Z', '#252525', '#111', 0.04) +
          S.text(1, -0.8, label, 0.32, '#ddd');
        (letters || []).forEach(function (t, i) { s += mark(i + 0.3, -0.22, t, 0.32); });
        if (st && st.burnt) s += S.smoke(1, -1.4);
        return s;
      }
    };
  }
  function to220BB(label, letters) {
    return {
      pins: function () { return [[0, 0], [1, 0], [2, 0]]; },
      bbox: function () { return [-1.05, -4.1, 3.05, 0.2]; },
      draw: function (p, st) {
        var s = S.lead(0, 0, 0, -0.8) + S.lead(1, 0, 1, -0.8) + S.lead(2, 0, 2, -0.8) +
          S.rect(-1.0, -4.05, 4.0, 1.6, '#c9ccd0', '#888', 0.04) + S.circ(1, -3.3, 0.36, '#eee', '#888', 0.04) +
          S.rect(-1.0, -2.5, 4.0, 1.8, '#222', '#111', 0.04) + S.text(1, -1.6, label, 0.45, '#ddd');
        (letters || []).forEach(function (t, i) { s += mark(i + (t.length > 1 ? 0 : 0.3), -0.3, t, t.length > 1 ? 0.26 : 0.32); });
        if (st && (st.burnt || st.hot)) s += st.burnt ? S.smoke(1, -2.5) : S.rect(-1.0, -4.05, 4.0, 3.35, '#ff5a00', null, 0, 0.1, ' opacity="0.35"');
        return s;
      }
    };
  }

  // ================================================================ Modèles de simulation
  // f(vs) renvoie le courant ENTRANT dans le composant par chacune de ses bornes
  function dexp(x, xm) { return x < xm ? Math.exp(x) : Math.exp(xm) * (1 + x - xm); }
  function softplus(x, k) { var z = x / k; return z > 30 ? x : (z < -30 ? 0 : k * Math.log(1 + Math.exp(z))); }
  function smin(a, b, k) { return b - softplus(b - a, k || 0.02); }
  PL.M = { dexp: dexp, softplus: softplus, smin: smin, Vt: Vt };

  function diodeI(v, Is, nn, bv, nbv) {
    var xm = Math.log(8 / Is);
    var i = Is * (dexp(v / (nn * Vt), xm) - 1);
    if (bv) i -= 5e-3 * dexp((-v - bv) / ((nbv || 1) * Vt), Math.log(8 / 5e-3));
    return i + 1e-12 * v;
  }
  PL.M.diodeI = diodeI;
  function ledParams(color) {
    var vf = { rouge: 1.9, orange: 2.0, jaune: 2.05, vert: 2.1, bleu: 3.0, blanc: 3.1, ir: 1.3 }[color] || 2.0;
    return { Is: 0.02 / Math.exp(vf / (2 * Vt)), n: 2, vf: vf };
  }
  var LEDCOL = { rouge: '#ff2a1a', orange: '#ff8c1a', jaune: '#ffe11a', vert: '#2bff3a', bleu: '#2a6bff', blanc: '#ffffff', ir: '#7a2030' };
  var LEDBODY = { rouge: '#c0302a', orange: '#d9772a', jaune: '#d9c32a', vert: '#2f9a3a', bleu: '#3a5fc0', blanc: '#e6e6e6', ir: '#4a3a46' };

  // élément « diode » générique avec mesures et dégâts
  function addDiode(ctx, a, k, prm, st, imax, name) {
    st.I = 0;
    ctx.add({
      stamp: function (Sx) { if (!st.burnt) Sx.nl([a, k], function (v) { var i = diodeI(v[0] - v[1], prm.Is, prm.n, prm.bv, prm.nbv); return [i, -i]; }); },
      post: function (V, t, dt) {
        if (st.burnt) { st.I = 0; return; }
        var vd = V(a) - V(k); st.V = vd; st.I = diodeI(vd, prm.Is, prm.n, prm.bv, prm.nbv);
        st.If = (st.If || 0) + (Math.abs(st.I) - (st.If || 0)) * Math.min(1, dt / 0.02); // échauffement (constante 20 ms)
        if (imax && st.If > imax) { st.burnt = true; ctx.warn(name + ' a grillé : ' + PL.fmt(st.I, 'A') + ' alors que le maximum est ' + PL.fmt(imax, 'A') + '. Ajoutez une résistance en série.'); }
      }
    });
  }

  function bjtI(vb, vc, ve, prm, pnp) {
    var s = pnp ? -1 : 1, nn = prm.n || 1, xm = Math.log(20 / prm.Is);
    var vbe = s * (vb - ve), vbc = s * (vb - vc);
    var ef = prm.Is * (dexp(vbe / (nn * Vt), xm) - 1), er = prm.Is * (dexp(vbc / (nn * Vt), xm) - 1);
    var ic = (ef - er) - er / prm.br, ib = ef / prm.bf + er / prm.br;
    ic += 1e-12 * (vc - ve) * s; ib += 1e-12 * (vb - ve) * s;
    return [s * ib, s * ic, -s * (ib + ic)];
  }
  function addBJT(ctx, nb, nc, ne, prm, pnp, st, name) {
    ctx.add({
      stamp: function (Sx) { if (!st.burnt) Sx.nl([nb, nc, ne], function (v) { return bjtI(v[0], v[1], v[2], prm, pnp); }); },
      post: function (V, t, dt) {
        if (st.burnt) return;
        var i = bjtI(V(nb), V(nc), V(ne), prm, pnp);
        st.Ib = i[0]; st.Ic = i[1]; st.Vce = V(nc) - V(ne); st.Vbe = V(nb) - V(ne);
        var P = Math.abs(st.Vce * st.Ic) + Math.abs(st.Vbe * st.Ib), k = Math.min(1, dt / 0.05);
        st.P = (st.P || 0) + (P - (st.P || 0)) * k; st.Icf = (st.Icf || 0) + (Math.abs(st.Ic) - (st.Icf || 0)) * k;
        if (st.Icf > prm.icmax * 1.5) { st.burnt = true; ctx.warn(name + ' a grillé : courant collecteur ' + PL.fmt(Math.abs(st.Ic), 'A') + ' > ' + PL.fmt(prm.icmax, 'A') + ' max.'); }
        else if (st.P > prm.pmax * 2) { st.burnt = true; ctx.warn(name + ' a grillé : ' + PL.fmt(st.P, 'W') + ' dissipés (max ' + PL.fmt(prm.pmax, 'W') + ').'); }
        else if (Math.abs(st.Vce) > prm.vceo * 1.2) { st.burnt = true; ctx.warn(name + ' a claqué : tension collecteur-émetteur ' + PL.fmt(Math.abs(st.Vce), 'V') + ' > ' + prm.vceo + ' V. Sur une charge inductive (relais, moteur), placez une diode de roue libre.'); }
        else if (Math.abs(st.Vbe) > 6 && st.Vbe * (pnp ? 1 : -1) > 6) { ctx.warn(name + ' : jonction base-émetteur polarisée en inverse à plus de 6 V.'); }
      }
    });
  }

  function mosI(vg, vd, vs, prm, pch) {
    var sg = pch ? -1 : 1;
    vg *= sg; vd *= sg; vs *= sg;
    var swap = vd < vs, d = swap ? vs : vd, s = swap ? vd : vs;
    var vgs = vg - s, vds = d - s;
    var vov = softplus(vgs - prm.vth, 0.03);
    var id = vds < vov ? prm.k * (vov * vds - vds * vds / 2) : prm.k / 2 * vov * vov;
    id *= (1 + 0.01 * vds);
    if (swap) id = -id;
    // diode de structure (source -> drain)
    var ib = diodeI(vs - vd, 1e-12, 1.2);
    var idr = id - ib + 1e-12 * (vd - vs);
    return [sg * 1e-12 * (vg - vs), sg * idr, -sg * idr - sg * 1e-12 * (vg - vs)];
  }

  // ================================================================ PLAQUES D'ESSAI
  function breadboard(type, name, cols) {
    var NT = cols * 10, railX = [];
    for (var g = 1; g + 4 <= cols - 1; g += 6) for (var j = 0; j < 5; j++) railX.push(g + j);
    var RY = [-3, -2, 13, 14], RN = ['+ haut', '− haut', '+ bas', '− bas'];
    var pins = [], names = [];
    for (var c = 0; c < cols; c++) for (var r = 0; r < 10; r++) { pins.push([c, r < 5 ? r : r + 2]); names.push('abcdefghij'[r].toUpperCase() + (c + 1)); }
    RY.forEach(function (y, k) { railX.forEach(function (x, j) { pins.push([x, y]); names.push('Rail ' + RN[k] + ' ' + (j + 1)); }); });
    var buses = [];
    for (c = 0; c < cols; c++) { var a = [], b = []; for (r = 0; r < 5; r++) { a.push(c * 10 + r); b.push(c * 10 + 5 + r); } buses.push(a, b); }
    for (var k = 0; k < 4; k++) { var bb = []; for (j = 0; j < railX.length; j++) bb.push(NT + k * railX.length + j); buses.push(bb); }
    var cache = null;
    function draw() {
      if (cache) return cache;
      var s = S.rect(-1.4, -4.4, cols + 1.8, 19.8, '#f4f1e8', '#cfc8b4', 0.06, 0.35);
      s += S.rect(-1.4, 5.15, cols + 1.8, 0.7, '#e6e1d2');
      [[-3.65, '#d33'], [-1.35, '#2b5fc8'], [12.35, '#d33'], [14.65, '#2b5fc8']].forEach(function (l) { s += S.line(railX[0] - 0.5, l[0], railX[railX.length - 1] + 0.5, l[0], l[1], 0.07); });
      s += S.text(-0.8, -3, '+', 0.7, '#d33') + S.text(-0.8, -2, '−', 0.7, '#2b5fc8') + S.text(-0.8, 13, '+', 0.7, '#d33') + S.text(-0.8, 14, '−', 0.7, '#2b5fc8');
      var holes = '';
      pins.forEach(function (q) { holes += 'M' + n(q[0] - 0.16) + ' ' + n(q[1] - 0.16) + 'h0.32v0.32h-0.32z'; });
      s += S.path(holes, '#3a3a3a');
      for (r = 0; r < 10; r++) { var y = r < 5 ? r : r + 2, L = 'abcdefghij'[r]; s += S.text(-0.75, y, L, 0.42, '#999') + S.text(cols - 0.2, y, L, 0.42, '#999'); }
      for (c = 0; c < cols; c++) if (c === 0 || (c + 1) % 5 === 0) { s += S.text(c, -0.8, String(c + 1), 0.4, '#999') + S.text(c, 11.8, String(c + 1), 0.4, '#999'); }
      cache = s; return s;
    }
    PL.def({
      type: type, name: name, cat: 'Plaques d’essai', ref: 'BB', views: { bb: true }, noRats: true, passive: true,
      desc: 'Plaque de prototypage sans soudure (' + (NT + 4 * railX.length) + ' points). Les 5 trous d’une même colonne (a-e ou f-j) sont reliés ; chaque rail d’alimentation est relié sur toute sa longueur.',
      pinNames: function () { return names; },
      buses: function () { return buses; },
      bb: { pins: function () { return pins; }, bbox: function () { return [-1.4, -4.4, cols + 0.4, 15.4]; }, draw: draw }
    });
  }
  breadboard('bb-half', 'Plaque d’essai demi (400 pts)', 30);
  breadboard('bb-full', 'Plaque d’essai complète (830 pts)', 63);

  // ================================================================ PASSIFS
  PL.def({
    type: 'resistor', name: 'Résistance', cat: 'Passifs', ref: 'R', pkg: 'Axiale 1/4 W (6,3 × 2,4 mm)',
    desc: 'Limite le courant. Code couleur à 4 anneaux mis à jour selon la valeur.',
    props: [{ k: 'R', label: 'Résistance', unit: 'Ω', def: 220, kind: 'value', series: [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2] },
      { k: 'Pmax', label: 'Puissance max', unit: 'W', def: 0.25, kind: 'select', options: [0.125, 0.25, 0.5, 1, 2] },
      { k: 'pitch', label: 'Écartement des pattes', def: 4, kind: 'select', options: [3, 4, 5, 6, 8, 10], fmt: function (v) { return v + ' trous (' + PL.fmt(v * 2.54e-3, 'm') + ')'; } }],
    pinNames: function () { return ['1', '2']; },
    bb: {
      pins: function (p) { return [[0, 0], [p.pitch, 0]]; },
      bbox: function (p) { return [-0.2, -0.55, p.pitch + 0.2, 0.55]; },
      draw: function (p, st) {
        var b = S.bands(p.R);
        return bbAxial(p, function (c) {
          var s = S.rect(c - 1.24, -0.47, 2.48, 0.94, '#dcc79c', '#b09a6c', 0.04, 0.35);
          [-0.75, -0.42, -0.09, 0.72].forEach(function (x, i) { s += S.rect(c + x - 0.09, -0.46, 0.18, 0.92, b[i]); });
          if (st && st.smoke) s += S.smoke(c, -0.6);
          else if (st && st.hot) s += S.rect(c - 1.24, -0.47, 2.48, 0.94, '#ff5a00', null, 0, 0.35, ' opacity="0.35"');
          return s;
        }, p.pitch, 2.48);
      }
    },
    sch: sch2(function () { return S.rect(-1.2, -0.45, 2.4, 0.9, '#fff', INK, 0.12); }, function (p) { return PL.fmt(p.R, 'Ω'); }),
    pcb: FP(function (p) { var pitch = p.pitch >= 4 ? p.pitch * 2.54 : 7.62; return fp.axial(pitch, 6.3, 2.4, false, 'Axiale pas ' + n(pitch) + ' mm, perçage 0,8 mm'); }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.add({
        stamp: function (Sx) { if (!st.smoke || true) Sx.g(nd[0], nd[1], 1 / Math.max(1e-3, p.R)); },
        post: function (V, t, dt) {
          var v = V(nd[0]) - V(nd[1]); st.V = v; st.I = v / p.R; st.P = v * v / p.R;
          st.Pf = (st.Pf || 0) + (st.P - (st.Pf || 0)) * Math.min(1, dt / 0.3); // inertie thermique
          st.hot = st.Pf > p.Pmax;
          if (st.Pf > 2 * p.Pmax && !st.smoke) { st.smoke = true; ctx.warn(ctx.part.ref + ' fume : elle dissipe ' + PL.fmt(st.P, 'W') + ' pour ' + PL.fmt(p.Pmax, 'W') + ' max. Prenez une valeur plus grande ou une résistance plus puissante.'); }
        }
      });
    },
    meas: function (st) { return [['Tension', PL.fmt(st.V, 'V')], ['Courant', PL.fmt(st.I, 'A')], ['Puissance', PL.fmt(st.P, 'W')]]; }
  });

  PL.def({
    type: 'pot', name: 'Potentiomètre', cat: 'Passifs', ref: 'RV', pkg: 'Ajustable 3386 / pot 9 mm, 3 pattes pas 2,54 mm',
    desc: 'Résistance variable à 3 bornes : le curseur (broche 2) divise la tension. Réglez la position avec le curseur de l’inspecteur ou la molette de la souris pendant la simulation.',
    props: [{ k: 'R', label: 'Résistance totale', unit: 'Ω', def: 10000, kind: 'value' },
      { k: 'pos', label: 'Position du curseur', def: 0.5, kind: 'slider', min: 0, max: 1, step: 0.01, live: true, fmt: function (v) { return Math.round(v * 100) + ' %'; } }],
    pinNames: function () { return ['1', 'Curseur', '3']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0], [2, 0]]; },
      bbox: function () { return [-0.5, -2.2, 2.5, 0.2]; },
      draw: function (p) {
        var a = (-135 + 270 * p.pos) * Math.PI / 180, cx = 1, cy = -1.2;
        return S.lead(0, 0, 0, -0.3) + S.lead(1, 0, 1, -0.3) + S.lead(2, 0, 2, -0.3) +
          S.rect(-0.45, -2.15, 2.9, 1.95, '#2c5fb0', '#1b3f7a', 0.05, 0.15) + S.circ(cx, cy, 0.72, '#e9e9e9', '#999', 0.05) +
          S.line(cx, cy, cx + 0.6 * Math.sin(a), cy - 0.6 * Math.cos(a), '#333', 0.14);
      }
    },
    sch: {
      pins: function () { return [[-3, 0], [0, -2], [3, 0]]; },
      bbox: function () { return [-3, -2, 3, 1.6]; },
      draw: function (p, st, part, r) {
        return S.line(-3, 0, -1.2, 0, INK, 0.1) + S.line(1.2, 0, 3, 0, INK, 0.1) + S.rect(-1.2, -0.45, 2.4, 0.9, '#fff', INK, 0.12) +
          S.line(0, -2, 0, -0.55, INK, 0.1) + S.path('M-0.3 -0.95 L0 -0.5 L0.3 -0.95', 'none', INK, 0.1) + lbl(part, r, -2.2, -1.2, 0, 1.35, PL.fmt(p.R, 'Ω'));
      }
    },
    pcb: FP(function () { var f = fp.inline(3, 2.54, 'Potentiomètre ajustable 3 pattes pas 2,54 mm'); f.silk = sr(-2.3, -3.4, 9.7, 4.8) + sc(2.54, -1, 1.6); f.bbox = [-2.6, -3.7, 7.7, 1.7]; return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.add({
        stamp: function (Sx) { var r1 = Math.max(0.5, p.R * p.pos), r2 = Math.max(0.5, p.R * (1 - p.pos)); Sx.g(nd[0], nd[1], 1 / r1); Sx.g(nd[1], nd[2], 1 / r2); },
        post: function (V) { st.Vw = V(nd[1]) - V(nd[0]); st.R1 = p.R * p.pos; }
      });
    },
    meas: function (st, p) { return [['R entre 1 et curseur', PL.fmt(p.R * p.pos, 'Ω')], ['R curseur et 3', PL.fmt(p.R * (1 - p.pos), 'Ω')]]; }
  });

  PL.def({
    type: 'ldr', name: 'Photorésistance (LDR)', cat: 'Capteurs', ref: 'LDR', pkg: 'GL5528 Ø5 mm, pas 2,54 mm',
    desc: 'Sa résistance diminue quand la lumière augmente (≈ 1 MΩ dans le noir, ≈ 10 kΩ à 10 lux, ≈ 1 kΩ en plein jour). Réglez l’éclairement dans l’inspecteur.',
    props: [{ k: 'lux', label: 'Éclairement', def: 100, kind: 'slider', min: 0, max: 1000, step: 1, live: true, fmt: function (v) { return v + ' lux'; } }],
    pinNames: function () { return ['1', '2']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0]]; }, bbox: function () { return [-0.3, -1.6, 1.3, 0.2]; },
      draw: function (p) {
        return S.lead(0, 0, 0, -0.5) + S.lead(1, 0, 1, -0.5) + S.circ(0.5, -0.95, 0.62, '#e8dfc8', '#b8a880', 0.05) +
          S.path('M0.1 -1.15 h0.8 M0.9 -1.15 v0.13 M0.9 -1.02 h-0.8 M0.1 -1.02 v0.13 M0.1 -0.89 h0.8 M0.9 -0.89 v0.13 M0.9 -0.76 h-0.8', 'none', '#c0392b', 0.06) +
          S.circ(0.5, -0.95, 0.62, '#ffeb6b', null, 0, ' opacity="' + n(Math.min(0.5, p.lux / 1500)) + '"');
      }
    },
    sch: sch2(function () { return S.rect(-1.2, -0.45, 2.4, 0.9, '#fff', INK, 0.12) + S.path('M-1.4 -1.7 L-0.6 -0.8 M-0.9 -0.8 L-0.6 -0.8 L-0.6 -1.1 M-0.6 -1.9 L0.2 -1.0 M-0.1 -1.0 L0.2 -1.0 L0.2 -1.3', 'none', INK, 0.09); }, function (p) { return p.lux + ' lx'; }),
    pcb: FP(function () { var f = fp.radial(2.54, 5.1); f.name = 'LDR Ø5 mm pas 2,54 mm'; return f; }),
    rOf: function (p) { return p.lux <= 0.01 ? 1e6 : Math.min(1e6, 10000 * Math.pow(p.lux / 10, -0.7)); },
    sim: function (ctx, p, nd) {
      var d = PL.LIB.ldr, st = ctx.st;
      ctx.add({ stamp: function (Sx) { Sx.g(nd[0], nd[1], 1 / d.rOf(p)); }, post: function (V) { st.R = d.rOf(p); st.V = V(nd[0]) - V(nd[1]); } });
    },
    meas: function (st, p) { return [['Résistance', PL.fmt(PL.LIB.ldr.rOf(p), 'Ω')], ['Tension', PL.fmt(st.V, 'V')]]; }
  });

  PL.def({
    type: 'ntc', name: 'Thermistance CTN 10 kΩ', cat: 'Capteurs', ref: 'TH', pkg: 'Goutte époxy, pas 2,54 mm',
    desc: 'CTN (NTC) : résistance de 10 kΩ à 25 °C, B = 3950 K. Elle diminue quand la température augmente.',
    props: [{ k: 'T', label: 'Température', def: 25, kind: 'slider', min: -20, max: 120, step: 1, live: true, fmt: function (v) { return v + ' °C'; } },
      { k: 'R25', label: 'R à 25 °C', unit: 'Ω', def: 10000, kind: 'value' }],
    pinNames: function () { return ['1', '2']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0]]; }, bbox: function () { return [-0.3, -1.6, 1.3, 0.2]; },
      draw: function () { return S.lead(0, 0, 0.35, -0.9) + S.lead(1, 0, 0.65, -0.9) + S.path('M0.5 -1.55 C1.05 -1.5 0.95 -0.7 0.5 -0.7 C0.05 -0.7 -0.05 -1.5 0.5 -1.55 Z', '#2f6fb8', '#1c4b80', 0.04); }
    },
    sch: sch2(function () { return S.rect(-1.2, -0.45, 2.4, 0.9, '#fff', INK, 0.12) + S.path('M-1.5 0.9 L-0.7 0.9 L1.3 -1.0', 'none', INK, 0.09) + S.text(1.6, -1.1, '-t°', 0.6, INK); }, function (p) { return p.T + ' °C'; }),
    pcb: FP(function () { var f = fp.radial(2.54, 4, false, 'CTN goutte pas 2,54 mm'); return f; }),
    rOf: function (p) { return p.R25 * Math.exp(3950 * (1 / (p.T + 273.15) - 1 / 298.15)); },
    sim: function (ctx, p, nd) {
      var d = PL.LIB.ntc, st = ctx.st;
      ctx.add({ stamp: function (Sx) { Sx.g(nd[0], nd[1], 1 / d.rOf(p)); }, post: function (V) { st.V = V(nd[0]) - V(nd[1]); } });
    },
    meas: function (st, p) { return [['Résistance', PL.fmt(PL.LIB.ntc.rOf(p), 'Ω')]]; }
  });

  PL.def({
    type: 'cap', name: 'Condensateur céramique', cat: 'Passifs', ref: 'C', pkg: 'Disque céramique, pas 2,54 mm',
    desc: 'Condensateur non polarisé (céramique / polyester), pour le découplage et le filtrage.',
    props: [{ k: 'C', label: 'Capacité', unit: 'F', def: 100e-9, kind: 'value' }, { k: 'Vmax', label: 'Tension max', unit: 'V', def: 50, kind: 'select', options: [16, 25, 50, 100] }],
    pinNames: function () { return ['1', '2']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0]]; }, bbox: function () { return [-0.35, -1.75, 1.35, 0.2]; },
      draw: function (p, st) {
        var code = (function (c) { var pf = c * 1e12; if (pf < 100) return String(Math.round(pf)); var e = Math.floor(Math.log10(pf)) - 1; return String(Math.round(pf / Math.pow(10, e))) + e; })(p.C);
        return S.lead(0, 0, 0.2, -0.7) + S.lead(1, 0, 0.8, -0.7) + S.path('M0.5 -1.7 C1.25 -1.7 1.3 -0.6 0.5 -0.6 C-0.3 -0.6 -0.25 -1.7 0.5 -1.7 Z', '#e08a2b', '#b5651d', 0.04) + S.text(0.5, -1.15, code, 0.34, '#4a2a00') + (st && st.smoke ? S.smoke(0.5, -1.7) : '');
      }
    },
    sch: sch2(function () { return S.line(-0.25, -0.9, -0.25, 0.9, INK, 0.16) + S.line(0.25, -0.9, 0.25, 0.9, INK, 0.16); }, function (p) { return PL.fmt(p.C, 'F'); }, { in: 0.25 }),
    pcb: FP(function () { return fp.disc(2.54, 4.5); }),
    sim: function (ctx, p, nd) { PL.E.cap(ctx, nd[0], nd[1], function () { return p.C; }, ctx.st, p, false); },
    meas: function (st) { return [['Tension', PL.fmt(st.V, 'V')], ['Courant', PL.fmt(st.I, 'A')]]; }
  });

  PL.def({
    type: 'ecap', name: 'Condensateur électrolytique', cat: 'Passifs', ref: 'C', pkg: 'Radial Ø5 à Ø10 mm',
    desc: 'Condensateur polarisé : la patte longue (+) vers le potentiel le plus haut. Inversé ou en surtension, il explose !',
    props: [{ k: 'C', label: 'Capacité', unit: 'F', def: 100e-6, kind: 'value' }, { k: 'Vmax', label: 'Tension max', unit: 'V', def: 25, kind: 'select', options: [6.3, 10, 16, 25, 35, 50, 63] }],
    pinNames: function () { return ['+', '−']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0]]; }, bbox: function () { return [-0.6, -3.1, 1.6, 0.2]; },
      draw: function (p, st) {
        if (st && st.burnt) return S.lead(0, 0, 0, -0.5) + S.lead(1, 0, 1, -0.5) + S.path('M-0.5 -0.5 L1.5 -0.5 L1.5 -1.9 L1.1 -2.4 L0.7 -1.9 L0.3 -2.5 L-0.1 -1.9 L-0.5 -2.3 Z', '#26314d', '#111', 0.04) + S.smoke(0.5, -2.6);
        return S.lead(0, 0, 0, -0.5) + S.lead(1, 0, 1, -0.5) + mark(-0.42, -0.25, '+') + mark(1.42, -0.25, '−') + S.rect(-0.55, -3.0, 2.1, 2.5, '#26314d', '#151c2e', 0.04, 0.25) +
          S.rect(1.05, -3.0, 0.45, 2.5, '#9aa3b8') + S.text(1.28, -1.75, '−', 0.45, '#26314d') + S.text(0.25, -1.75, PL.fmt(p.C, 'F').replace(' ', ''), 0.36, '#ddd', 'middle', 0, ' transform="rotate(-90 0.25 -1.75)"');
      }
    },
    sch: sch2(function () { return S.line(-0.3, -0.9, -0.3, 0.9, INK, 0.16) + S.path('M0.35 -0.9 Q0.15 0 0.35 0.9', 'none', INK, 0.16) + S.text(-0.8, -0.8, '+', 0.7, INK); }, function (p) { return PL.fmt(p.C, 'F'); }, { in: 0.3 }),
    pcb: FP(function (p) { var D = p.C > 470e-6 ? 10 : (p.C > 47e-6 ? 6.3 : 5); return fp.radial(D >= 10 ? 5 : 2.5, D, true); }),
    sim: function (ctx, p, nd) { PL.E.cap(ctx, nd[0], nd[1], function () { return p.C; }, ctx.st, p, true); },
    meas: function (st) { return [['Tension', PL.fmt(st.V, 'V')], ['Courant', PL.fmt(st.I, 'A')]]; }
  });

  PL.def({
    type: 'inductor', name: 'Inductance', cat: 'Passifs', ref: 'L', pkg: 'Axiale (type résistance) pas 10,16 mm',
    desc: 'Bobine : s’oppose aux variations du courant.',
    props: [{ k: 'L', label: 'Inductance', unit: 'H', def: 1e-3, kind: 'value' }, { k: 'R', label: 'Résistance série', unit: 'Ω', def: 2, kind: 'value' }],
    pinNames: function () { return ['1', '2']; },
    bb: {
      pins: function () { return [[0, 0], [4, 0]]; }, bbox: function () { return [-0.2, -0.6, 4.2, 0.6]; },
      draw: function () { return bbAxial(null, function (c) { return S.rect(c - 1.2, -0.5, 2.4, 1, '#3f8f4f', '#2a6638', 0.04, 0.35) + S.rect(c - 0.6, -0.5, 0.18, 1, '#7b3f00') + S.rect(c - 0.25, -0.5, 0.18, 1, '#111') + S.rect(c + 0.1, -0.5, 0.18, 1, '#d20'); }, 4, 2.4); }
    },
    sch: sch2(function () { return S.path('M-1.4 0 a0.35 0.35 0 0 1 0.7 0 a0.35 0.35 0 0 1 0.7 0 a0.35 0.35 0 0 1 0.7 0 a0.35 0.35 0 0 1 0.7 0', 'none', INK, 0.12); }, function (p) { return PL.fmt(p.L, 'H'); }, { in: 1.4 }),
    pcb: FP(function () { return fp.axial(10.16, 7, 3, false, 'Axiale pas 10,16 mm'); }),
    sim: function (ctx, p, nd) { var m = ctx.node(); PL.E.ind(ctx, nd[0], m, function () { return p.L; }, ctx.st); ctx.add({ stamp: function (Sx) { Sx.g(m, nd[1], 1 / Math.max(0.01, p.R)); } }); },
    meas: function (st) { return [['Courant', PL.fmt(st.I, 'A')]]; }
  });

  PL.def({
    type: 'crystal', name: 'Quartz', cat: 'Passifs', ref: 'Y', pkg: 'HC-49/S, pas 4,88 mm', nosim: true,
    desc: 'Résonateur à quartz (non simulé). Empreinte HC-49/S.',
    props: [{ k: 'f', label: 'Fréquence', unit: 'Hz', def: 16e6, kind: 'value' }],
    pinNames: function () { return ['1', '2']; },
    bb: { pins: function () { return [[0, 0], [2, 0]]; }, bbox: function () { return [-0.6, -1.4, 2.6, 0.2]; },
      draw: function (p) { return S.lead(0, 0, 0, -0.4) + S.lead(2, 0, 2, -0.4) + S.rect(-0.55, -1.35, 3.1, 1.0, '#d8dadd', '#999', 0.05, 0.5) + S.text(1, -0.85, PL.fmt(p.f, 'Hz').replace(' ', ''), 0.35, '#333'); } },
    sch: sch2(function () { return S.line(-0.6, -0.8, -0.6, 0.8, INK, 0.12) + S.line(0.6, -0.8, 0.6, 0.8, INK, 0.12) + S.rect(-0.35, -0.6, 0.7, 1.2, '#fff', INK, 0.1); }, function (p) { return PL.fmt(p.f, 'Hz'); }, { in: 0.6 }),
    pcb: FP(function () { return { name: 'HC-49/S pas 4,88 mm', pads: [pad(0, 0, 1.6, 0.8), pad(4.88, 0, 1.6, 0.8)], silk: S.rect(-2.4, -2.3, 9.7, 4.6, 'none', SILK, 0.15, 2.3), bbox: [-2.7, -2.6, 7.6, 2.6] }; })
  });

  // ================================================================ SEMI-CONDUCTEURS
  PL.def({
    type: 'led', name: 'LED 5 mm', cat: 'Optoélectronique', ref: 'D', pkg: 'LED Ø5 mm (T-1¾), pas 2,54 mm',
    desc: 'Diode électroluminescente. Patte longue = anode (+), méplat = cathode (−). Courant nominal 20 mA : toujours une résistance en série (R = (Ualim − Uf) / 0,02).',
    props: [{ k: 'color', label: 'Couleur', def: 'rouge', kind: 'select', options: ['rouge', 'orange', 'jaune', 'vert', 'bleu', 'blanc', 'ir'], fmt: function (v) { return v === 'ir' ? 'infrarouge' : v; } },
      { k: 'size', label: 'Diamètre', def: 5, kind: 'select', options: [3, 5], fmt: function (v) { return v + ' mm'; } }],
    pinNames: function () { return ['Anode (+)', 'Cathode (−)']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0]]; }, bbox: function (p) { return [-0.75, p.size === 3 ? -2.95 : -3.75, 1.75, 0.2]; },
      draw: function (p, st) {
        var c = LEDBODY[p.color], g = LEDCOL[p.color], small = p.size === 3;
        var r = small ? 0.6 : 0.98, rr = small ? 0.72 : 1.14, yb = -1.25, yt = small ? -2.15 : -2.6, cx = 0.5;
        // pattes : anode (+) plus longue et coudée, cathode (−) droite
        var s = S.path('M0 0 L0 -0.42 L-0.14 -0.58 L0.06 -0.74 L0.3 -1.02', 'none', LEAD, 0.13) + S.path('M1 0 L1 -0.5 L0.72 -1.02', 'none', LEAD, 0.13);
        // collerette avec méplat côté cathode
        var xf = cx + rr * 0.74;
        s += S.path('M' + n(cx - rr) + ' -1.02 L' + n(xf) + ' -1.02 L' + n(xf) + ' ' + n(yb) + ' L' + n(cx - rr) + ' ' + n(yb) + ' Z', c, '#00000040', 0.03);
        // corps + dôme translucides
        var body = 'M' + n(cx - r) + ' ' + n(yb) + ' L' + n(cx - r) + ' ' + n(yt) + ' A' + n(r) + ' ' + n(r) + ' 0 0 1 ' + n(cx + r) + ' ' + n(yt) + ' L' + n(cx + r) + ' ' + n(yb) + ' Z';
        s += S.path(body, c, '#00000040', 0.03, ' opacity="0.72"');
        // cadre de connexion interne : petite tige (anode) et grande enclume (cathode) avec la puce
        var top = yt - r * 0.15;
        s += S.path('M' + n(cx - 0.26) + ' ' + n(yb) + ' L' + n(cx - 0.26) + ' ' + n(top + 0.35) + ' L' + n(cx - 0.12) + ' ' + n(top + 0.25) + ' L' + n(cx - 0.12) + ' ' + n(yb) + ' Z', '#d0d4da', '#8a9099', 0.02);
        s += S.path('M' + n(cx + 0.06) + ' ' + n(yb) + ' L' + n(cx + 0.06) + ' ' + n(top + 0.2) + ' L' + n(cx + 0.42) + ' ' + n(top + 0.05) + ' L' + n(cx + 0.42) + ' ' + n(top + 0.45) + ' L' + n(cx + 0.3) + ' ' + n(top + 0.5) + ' L' + n(cx + 0.3) + ' ' + n(yb) + ' Z', '#d0d4da', '#8a9099', 0.02);
        s += S.rect(cx + 0.14, top + 0.02, 0.14, 0.12, '#3a3a3a') + S.path('M' + n(cx + 0.2) + ' ' + n(top + 0.02) + ' Q' + n(cx) + ' ' + n(top - 0.35) + ' ' + n(cx - 0.2) + ' ' + n(top + 0.27), 'none', '#c9a227', 0.025);
        // reflet
        s += S.path('M' + n(cx - r * 0.62) + ' ' + n(yb - 0.15) + ' L' + n(cx - r * 0.62) + ' ' + n(yt + 0.05) + ' A' + n(r * 0.62) + ' ' + n(r * 0.62) + ' 0 0 1 ' + n(cx - r * 0.15) + ' ' + n(yt - r * 0.55), 'none', '#ffffff', 0.07, ' opacity="0.45"');
        if (st && st.b > 0.01 && !st.burnt) s += S.glow(cx, yt + 0.1, r * 0.8, g, Math.sqrt(Math.min(1.5, st.b)));
        if (st && st.burnt) s += S.smoke(cx, yt - r - 0.2);
        // repères de polarité
        s += mark(-0.48, -0.25, '+') + mark(1.45, -0.25, '−');
        return s;
      }
    },
    sch: sch2(function (p, st) {
      var g = (st && st.b > 0.02 && !st.burnt) ? LEDCOL[p.color] : '#fff';
      return S.path('M-0.6 -0.65 L-0.6 0.65 L0.5 0 Z', g, INK, 0.11) + S.line(0.55, -0.7, 0.55, 0.7, INK, 0.14) +
        S.path('M0.0 -0.9 L0.6 -1.5 M0.35 -1.5 L0.6 -1.5 L0.6 -1.25 M0.5 -0.7 L1.1 -1.3 M0.85 -1.3 L1.1 -1.3 L1.1 -1.05', 'none', INK, 0.08) +
        S.text(-2.2, -0.45, '+', 0.6, '#666') + S.text(2.2, -0.45, '−', 0.6, '#666');
    }, function (p) { return p.color; }, { in: 0.6 }),
    pcb: FP(function (p) { return fp.led5(p.size); }),
    sim: function (ctx, p, nd) {
      var st = ctx.st, prm = ledParams(p.color);
      addDiode(ctx, nd[0], nd[1], prm, st, 0.05, 'La LED ' + ctx.part.ref);
      ctx.add({ post: function (V, t, dt) { var bi = Math.max(0, st.I) / 0.02, k = Math.min(1, (dt || 1e-4) / 0.015); st.b = st.b === undefined ? bi : st.b + (bi - st.b) * k; } }); // persistance rétinienne (MLI)
    },
    meas: function (st) { return [['Courant', PL.fmt(st.I, 'A')], ['Tension (Uf)', PL.fmt(st.V, 'V')], ['Luminosité', Math.round(Math.min(1, st.b || 0) * 100) + ' %']]; }
  });

  PL.def({
    type: 'rgbled', name: 'LED RVB (cathode commune)', cat: 'Optoélectronique', ref: 'D', pkg: 'LED Ø5 mm 4 pattes, pas 2,54 mm',
    desc: 'Trois LED (rouge, verte, bleue) dans un boîtier. La patte la plus longue est la cathode commune (−).',
    pinNames: function () { return ['Rouge', 'Cathode commune', 'Vert', 'Bleu']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0], [2, 0], [3, 0]]; }, bbox: function () { return [-0.3, -2.8, 3.3, 0.2]; },
      draw: function (p, st) {
        var s = S.lead(0, 0, 1.1, -0.6) + S.lead(1, 0, 1.35, -0.6) + S.lead(2, 0, 1.65, -0.6) + S.lead(3, 0, 1.9, -0.6);
        s += S.path('M0.65 -0.6 L0.65 -1.9 A0.85 0.85 0 0 1 2.35 -1.9 L2.35 -0.6 Z', '#eef', '#99a', 0.04, ' opacity="0.9"');
        if (st && st.rgb) { var c = st.rgb, b = Math.min(1, Math.max(c[0], c[1], c[2])); if (b > 0.02) s += S.glow(1.5, -1.6, 0.7, 'rgb(' + Math.round(255 * Math.min(1, c[0] / b)) + ',' + Math.round(255 * Math.min(1, c[1] / b)) + ',' + Math.round(255 * Math.min(1, c[2] / b)) + ')', b); }
        return s;
      }
    },
    sch: schBox({ l: [0, 2, 3], r: [1] }, 'RVB', 10),
    pcb: FP(function () { var f = fp.inline(4, 2.54, 'LED RVB Ø5 mm 4 pattes'); f.silk = sc(3.81, 0, 3); f.bbox = [0.5, -3.4, 7.2, 3.4]; return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st, sr2 = {}, sg = {}, sb = {};
      addDiode(ctx, nd[0], nd[1], ledParams('rouge'), sr2, 0.05, 'La LED rouge de ' + ctx.part.ref);
      addDiode(ctx, nd[2], nd[1], ledParams('blanc'), sg, 0.05, 'La LED verte de ' + ctx.part.ref);
      addDiode(ctx, nd[3], nd[1], ledParams('blanc'), sb, 0.05, 'La LED bleue de ' + ctx.part.ref);
      ctx.add({ post: function () { st.rgb = [Math.max(0, sr2.I) / 0.02, Math.max(0, sg.I) / 0.02, Math.max(0, sb.I) / 0.02]; st.Ir = sr2.I; st.Ig = sg.I; st.Ib = sb.I; } });
    },
    meas: function (st) { return [['I rouge', PL.fmt(st.Ir, 'A')], ['I vert', PL.fmt(st.Ig, 'A')], ['I bleu', PL.fmt(st.Ib, 'A')]]; }
  });

  function diodeDef(type, name, ref, pkg, desc, prmFn, body, sym, imax, propsArr) {
    PL.def({
      type: type, name: name, cat: 'Semi-conducteurs', ref: ref, pkg: pkg, desc: desc, props: propsArr || [],
      pinNames: function () { return ['Anode', 'Cathode']; },
      bb: { pins: function () { return [[0, 0], [4, 0]]; }, bbox: function () { return [-0.2, -0.5, 4.2, 0.5]; },
        draw: function (p, st) { return bbAxial(p, function (c) { return body(c, p) + (st && st.burnt ? S.smoke(c, -0.5) : ''); }, 4, 1.6) + mark(0.55, -0.42, 'A', 0.34) + mark(3.45, -0.42, 'K', 0.34); } },
      sch: sch2(function (p) { return S.path('M-0.6 -0.65 L-0.6 0.65 L0.5 0 Z', '#fff', INK, 0.11) + sym(p); }, function (p) { return p.Vz ? 'Vz=' + p.Vz + 'V' : name.split(' ').pop(); }, { in: 0.6 }),
      pcb: FP(function () { return fp.axial(10.16, 4.2, 2.2, true, 'DO-35/DO-41 pas 10,16 mm (cathode = pastille carrée ?)'.replace(' (cathode = pastille carrée ?)', '')); }),
      sim: function (ctx, p, nd) { var st = ctx.st; addDiode(ctx, nd[0], nd[1], prmFn(p), st, imax, 'La diode ' + ctx.part.ref); ctx.add({ post: function () { st.P = Math.abs(st.V * st.I); } }); },
      meas: function (st) { return [['Courant', PL.fmt(st.I, 'A')], ['Tension', PL.fmt(st.V, 'V')]]; }
    });
  }
  diodeDef('d1n4148', 'Diode de signal 1N4148', 'D', 'DO-35 verre, pas 10,16 mm', 'Diode rapide de petits signaux (200 mA max). Anneau noir = cathode.',
    function () { return { Is: 2.52e-9, n: 1.752 }; },
    function (c) { return S.rect(c - 0.75, -0.32, 1.5, 0.64, '#e8862a', '#b5651d', 0.03, 0.25) + S.rect(c + 0.45, -0.32, 0.18, 0.64, '#111'); },
    function () { return S.line(0.55, -0.7, 0.55, 0.7, INK, 0.14); }, 0.6);
  diodeDef('d1n4007', 'Diode de redressement 1N4007', 'D', 'DO-41, pas 10,16 mm', 'Diode de puissance 1 A / 1000 V. Anneau gris = cathode. Idéale en diode de roue libre.',
    function () { return { Is: 7.6e-9, n: 1.9 }; },
    function (c) { return S.rect(c - 0.85, -0.42, 1.7, 0.84, '#202020', '#000', 0.03, 0.2) + S.rect(c + 0.5, -0.42, 0.22, 0.84, '#bbb'); },
    function () { return S.line(0.55, -0.7, 0.55, 0.7, INK, 0.14); }, 3);
  diodeDef('zener', 'Diode Zener', 'DZ', 'DO-35 verre, pas 10,16 mm', 'Régule une tension en inverse (cathode vers le +, avec une résistance série).',
    function (p) { return { Is: 1e-9, n: 1.6, bv: p.Vz - 0.05, nbv: 1.2 }; },
    function (c) { return S.rect(c - 0.75, -0.32, 1.5, 0.64, '#ff9a8a', '#b5651d', 0.03, 0.25) + S.rect(c + 0.45, -0.32, 0.18, 0.64, '#111'); },
    function () { return S.path('M0.25 -0.95 L0.55 -0.7 L0.55 0.7 L0.85 0.95', 'none', INK, 0.12); }, 0.15,
    [{ k: 'Vz', label: 'Tension Zener', unit: 'V', def: 5.1, kind: 'select', options: [3.3, 4.7, 5.1, 6.2, 9.1, 12, 15] }]);

  PL.def({
    type: 'bridge', name: 'Pont de diodes', cat: 'Semi-conducteurs', ref: 'BR', pkg: 'Rond W04 (4 pattes)',
    desc: 'Quatre diodes en pont de Graetz : transforme une tension alternative en tension redressée double alternance.',
    pinNames: function () { return ['+', '~', '~', '−']; },
    bb: { pins: function () { return [[0, 0], [1, 0], [2, 0], [3, 0]]; }, bbox: function () { return [-0.3, -2.4, 3.3, 0.2]; },
      draw: function () { return S.lead(0, 0, 0.6, -0.7) + S.lead(1, 0, 1.2, -0.7) + S.lead(2, 0, 1.8, -0.7) + S.lead(3, 0, 2.4, -0.7) + S.circ(1.5, -1.45, 0.95, '#222', '#000', 0.04) + S.text(1.5, -1.75, '+  ~  ~  −', 0.3, '#ddd') + S.text(1.5, -1.25, 'W04', 0.32, '#ddd'); } },
    sch: schBox({ l: [1, 2], r: [0, 3] }, '≈ / =', 6),
    pcb: FP(function () { var f = fp.inline(4, 2.54, 'Pont rond W04'); f.silk = sc(3.81, 0, 4.6); f.bbox = [-1, -4.9, 8.6, 4.9]; return f; }),
    sim: function (ctx, p, nd) {
      var prm = { Is: 7.6e-9, n: 1.9 }, a = {}, b = {}, c = {}, d = {};
      addDiode(ctx, nd[1], nd[0], prm, a, 6, 'Le pont ' + ctx.part.ref); addDiode(ctx, nd[2], nd[0], prm, b, 6, 'Le pont ' + ctx.part.ref);
      addDiode(ctx, nd[3], nd[1], prm, c, 6, 'Le pont ' + ctx.part.ref); addDiode(ctx, nd[3], nd[2], prm, d, 6, 'Le pont ' + ctx.part.ref);
    }
  });

  function bjtDef(type, name, pinsOrder, prm, pnp, desc, pkgT) {
    var nm = { B: 'Base', C: 'Collecteur', E: 'Émetteur' };
    var big = pkgT === 'TO-220';
    PL.def({
      type: type, name: name, cat: 'Transistors', ref: 'Q', pkg: (big ? 'TO-220' : 'TO-92') + ' — brochage ' + pinsOrder.join('-') + ' (vu de face)',
      desc: desc + ' β ≈ ' + prm.bf + ', Ic max ' + PL.fmt(prm.icmax, 'A') + ', Vce max ' + prm.vceo + ' V.',
      pinNames: function () { return pinsOrder.map(function (x) { return nm[x] + ' (' + x + ')'; }); },
      bb: big ? to220BB(name.split(' ')[1], pinsOrder) : to92BB(name.split(' ')[1], pinsOrder),
      sch: {
        pins: function () { var r = []; pinsOrder.forEach(function (x, i) { r[i] = x === 'B' ? [-3, 0] : (x === 'C' ? [1, -3] : [1, 3]); }); return r; },
        bbox: function () { return [-3, -3, 2.2, 3]; },
        draw: function (p, st, part, r) {
          var s = S.circ(0.4, 0, 1.6, '#fff', INK, 0.1) + S.line(-3, 0, -0.4, 0, INK, 0.1) + S.line(-0.4, -1, -0.4, 1, INK, 0.16) +
            S.line(-0.4, -0.45, 1, -1.5, INK, 0.1) + S.line(1, -1.5, 1, -3, INK, 0.1) + S.line(-0.4, 0.45, 1, 1.5, INK, 0.1) + S.line(1, 1.5, 1, 3, INK, 0.1);
          s += pnp ? S.path('M-0.15 0.95 L-0.35 0.5 L0.15 0.55 Z', INK, INK, 0.05) : S.path('M0.95 1.47 L0.45 1.42 L0.75 1.05 Z', INK, INK, 0.05);
          return s + S.text(2.4, -1.1, part.ref, 0.85, '#1a4f9c', 'start', r, ' font-weight="600"') + S.text(2.4, 0.2, name.split(' ')[1], 0.75, '#333', 'start', r);
        }
      },
      pcb: FP(function () { return big ? fp.to220() : fp.to92(); }),
      sim: function (ctx, p, nd) {
        var m = {}; pinsOrder.forEach(function (x, i) { m[x] = nd[i]; });
        addBJT(ctx, m.B, m.C, m.E, prm, pnp, ctx.st, 'Le transistor ' + ctx.part.ref);
      },
      meas: function (st) { return [['Ib', PL.fmt(st.Ib, 'A')], ['Ic', PL.fmt(st.Ic, 'A')], ['Vbe', PL.fmt(st.Vbe, 'V')], ['Vce', PL.fmt(st.Vce, 'V')], ['Puissance', PL.fmt(st.P, 'W')]]; }
    });
  }
  bjtDef('npn2222', 'NPN 2N2222', ['E', 'B', 'C'], { Is: 1e-14, bf: 200, br: 3, icmax: 0.8, pmax: 0.625, vceo: 40 }, false, 'Transistor NPN polyvalent de commutation.');
  bjtDef('npn547', 'NPN BC547', ['C', 'B', 'E'], { Is: 7e-15, bf: 290, br: 6, icmax: 0.1, pmax: 0.5, vceo: 45 }, false, 'Transistor NPN petit signal.');
  bjtDef('pnp557', 'PNP BC557', ['C', 'B', 'E'], { Is: 1e-14, bf: 250, br: 4, icmax: 0.1, pmax: 0.5, vceo: 45 }, true, 'Transistor PNP petit signal.');
  bjtDef('pnp3906', 'PNP 2N3906', ['E', 'B', 'C'], { Is: 1.4e-14, bf: 180, br: 4, icmax: 0.2, pmax: 0.625, vceo: 40 }, true, 'Transistor PNP polyvalent.');
  bjtDef('tip120', 'Darlington TIP120', ['B', 'C', 'E'], { Is: 1e-12, n: 2, bf: 1000, br: 5, icmax: 5, pmax: 2, vceo: 60 }, false, 'Darlington NPN de puissance pour moteurs et charges lourdes (sans radiateur : 2 W).', 'TO-220');

  function mosDef(type, name, pinsOrder, prm, pch, desc, big) {
    var nm = { G: 'Grille (G)', D: 'Drain (D)', S: 'Source (S)' };
    PL.def({
      type: type, name: name, cat: 'Transistors', ref: 'Q', pkg: (big ? 'TO-220' : 'TO-92') + ' — brochage ' + pinsOrder.join('-'),
      desc: desc + ' Vgs(th) ≈ ' + prm.vth + ' V, Id max ' + PL.fmt(prm.icmax, 'A') + '.',
      pinNames: function () { return pinsOrder.map(function (x) { return nm[x]; }); },
      bb: big ? to220BB(name.split(' ')[1], pinsOrder) : to92BB(name.split(' ')[1], pinsOrder),
      sch: {
        pins: function () { var r = []; pinsOrder.forEach(function (x, i) { r[i] = x === 'G' ? [-3, 0] : (x === 'D' ? [1, -3] : [1, 3]); }); return r; },
        bbox: function () { return [-3, -3, 2.2, 3]; },
        draw: function (p, st, part, r) {
          var s = S.circ(0.4, 0, 1.6, '#fff', INK, 0.1) + S.line(-3, 0, -0.6, 0, INK, 0.1) + S.line(-0.6, -0.9, -0.6, 0.9, INK, 0.12) +
            S.line(-0.25, -1, -0.25, -0.5, INK, 0.16) + S.line(-0.25, -0.25, -0.25, 0.25, INK, 0.16) + S.line(-0.25, 0.5, -0.25, 1, INK, 0.16) +
            S.line(-0.25, -0.75, 1, -0.75, INK, 0.1) + S.line(1, -0.75, 1, -3, INK, 0.1) + S.line(-0.25, 0.75, 1, 0.75, INK, 0.1) + S.line(1, 0.75, 1, 3, INK, 0.1) + S.line(-0.25, 0, 1, 0, INK, 0.1) + S.line(1, 0, 1, 0.75, INK, 0.1);
          s += pch ? S.path('M0.65 0 L0.2 -0.25 L0.2 0.25 Z', INK) : S.path('M-0.2 0 L0.25 -0.25 L0.25 0.25 Z', INK);
          return s + S.text(2.4, -1.1, part.ref, 0.85, '#1a4f9c', 'start', r, ' font-weight="600"') + S.text(2.4, 0.2, name.split(' ')[1], 0.75, '#333', 'start', r);
        }
      },
      pcb: FP(function () { return big ? fp.to220() : fp.to92(); }),
      sim: function (ctx, p, nd) {
        var m = {}, st = ctx.st; pinsOrder.forEach(function (x, i) { m[x] = nd[i]; });
        ctx.add({
          stamp: function (Sx) { if (!st.burnt) Sx.nl([m.G, m.D, m.S], function (v) { return mosI(v[0], v[1], v[2], prm, pch); }); },
          post: function (V) {
            if (st.burnt) return;
            var i = mosI(V(m.G), V(m.D), V(m.S), prm, pch); st.Id = i[1]; st.Vgs = V(m.G) - V(m.S); st.Vds = V(m.D) - V(m.S); st.P = Math.abs(st.Id * st.Vds);
            st.Pf = (st.Pf || 0) + (st.P - (st.Pf || 0)) * Math.min(1, 1e-4 / 0.05);
            if (Math.abs(st.Id) > prm.icmax * 1.5 || st.Pf > prm.pmax * 2) { st.burnt = true; ctx.warn('Le MOSFET ' + ctx.part.ref + ' a grillé (' + PL.fmt(Math.abs(st.Id), 'A') + ', ' + PL.fmt(st.P, 'W') + ').'); }
            if (Math.abs(st.Vgs) > 20) { st.burnt = true; ctx.warn('Le MOSFET ' + ctx.part.ref + ' : grille claquée (|Vgs| > 20 V).'); }
          }
        });
      },
      meas: function (st) { return [['Id', PL.fmt(st.Id, 'A')], ['Vgs', PL.fmt(st.Vgs, 'V')], ['Vds', PL.fmt(st.Vds, 'V')], ['Puissance', PL.fmt(st.P, 'W')]]; }
    });
  }
  mosDef('n7000', 'MOSFET-N 2N7000', ['S', 'G', 'D'], { vth: 2.1, k: 0.06, icmax: 0.2, pmax: 0.4 }, false, 'MOSFET canal N petit signal, commandable par une sortie logique 5 V.');
  mosDef('irf520', 'MOSFET-N IRF520', ['G', 'D', 'S'], { vth: 4, k: 0.5, icmax: 9, pmax: 2 }, false, 'MOSFET canal N de puissance (à commander en 10 V pour être bien saturé).', true);
  mosDef('irlz44', 'MOSFET-N IRLZ44N', ['G', 'D', 'S'], { vth: 1.5, k: 6, icmax: 47, pmax: 2 }, false, 'MOSFET canal N « logic level » : saturé dès 5 V sur la grille. Parfait avec Arduino.', true);
  mosDef('irf9540', 'MOSFET-P IRF9540', ['G', 'D', 'S'], { vth: 3, k: 0.5, icmax: 19, pmax: 2 }, true, 'MOSFET canal P de puissance (commutation côté +).', true);

  // ================================================================ RÉGULATEURS
  function regDef(type, name, pins, desc, model) {
    PL.def({
      type: type, name: name, cat: 'Alimentation', ref: 'U', pkg: 'TO-220 — brochage ' + pins.join(' / '), desc: desc,
      pinNames: function () { return pins; },
      bb: to220BB(name.split(' ')[0], pins.map(function (x) { var m = x.match(/\(([^)]+)\)/); return m ? m[1] : x; })),
      sch: schBox(type === 'lm317' ? { l: [2], r: [1], b: [0] } : { l: [0], r: [2], b: [1] }, name.split(' ')[0], 8),
      pcb: FP(function () { return fp.to220(); }),
      sim: model,
      meas: function (st) { return [['Tension d’entrée', PL.fmt(st.Vin, 'V')], ['Tension de sortie', PL.fmt(st.Vout, 'V')], ['Courant de sortie', PL.fmt(st.Iout, 'A')], ['Puissance dissipée', PL.fmt(st.P, 'W')]]; }
    });
  }
  function fixedReg(Vo) {
    return function (ctx, p, nd) {
      var st = ctx.st, IN = nd[0], G = nd[1], OUT = nd[2];
      function f(v) {
        var vin = v[0] - v[1], vo = v[2] - v[1];
        var vt = Math.max(0, smin(Vo, vin - 2, 0.05));
        var io = (vo - vt) / 0.05; // courant entrant par OUT
        var iq = 0.005 * Math.min(1, softplus(vin, 0.1) / 3);
        var iin = softplus(-io, 0.002) + iq;
        return [iin, -(iin + io), io];
      }
      ctx.add({
        stamp: function (Sx) { Sx.nl([IN, G, OUT], f); },
        post: function (V) {
          var v = [V(IN), V(G), V(OUT)], i = f(v);
          st.Vin = v[0] - v[1]; st.Vout = v[2] - v[1]; st.Iout = -i[2]; st.P = Math.max(0, (st.Vin - st.Vout) * st.Iout);
          st.hot = st.P > 2;
          if (st.Iout > 1.6) ctx.warn(ctx.part.ref + ' : surcharge (' + PL.fmt(st.Iout, 'A') + ' > 1,5 A) — protection en courant.');
          if (st.P > 2) ctx.warn(ctx.part.ref + ' chauffe : ' + PL.fmt(st.P, 'W') + ' dissipés — ajoutez un radiateur.');
          if (st.Vin > 35) { ctx.warn(ctx.part.ref + ' : tension d’entrée > 35 V.'); }
          if (st.Vin > 0.5 && st.Vin < Vo + 1.9) ctx.warn(ctx.part.ref + ' : tension d’entrée trop faible (il faut au moins ' + (Vo + 2) + ' V pour réguler).');
        }
      });
    };
  }
  regDef('lm7805', '7805 régulateur 5 V', ['Entrée (IN)', 'Masse (GND)', 'Sortie (OUT)'], 'Régulateur linéaire fixe 5 V, 1,5 A. Entrée de 7 à 35 V. Condensateurs conseillés : 330 nF en entrée, 100 nF en sortie.', fixedReg(5));
  regDef('lm7812', '7812 régulateur 12 V', ['Entrée (IN)', 'Masse (GND)', 'Sortie (OUT)'], 'Régulateur linéaire fixe 12 V, 1,5 A. Entrée de 14,5 à 35 V.', fixedReg(12));
  regDef('lm317', 'LM317 régulateur ajustable', ['Réglage (ADJ)', 'Sortie (OUT)', 'Entrée (IN)'], 'Régulateur ajustable 1,25 à 37 V : Vout = 1,25 × (1 + R2/R1). R1 = 240 Ω entre OUT et ADJ, R2 entre ADJ et la masse.',
    function (ctx, p, nd) {
      var st = ctx.st, ADJ = nd[0], OUT = nd[1], IN = nd[2];
      function f(v) {
        var vt = smin(v[0] + 1.25, v[2] - 2, 0.05);
        var io = (v[1] - vt) / 0.05, ia = -50e-6, iq = 0.004 * Math.min(1, softplus(v[2] - v[1], 0.1));
        var iin = -(io + ia);
        return [ia, io, iin];
      }
      ctx.add({
        stamp: function (Sx) { Sx.nl([ADJ, OUT, IN], f); },
        post: function (V) { var i = f([V(ADJ), V(OUT), V(IN)]); st.Vin = V(IN); st.Vout = V(OUT); st.Iout = -i[1]; st.P = Math.max(0, (st.Vin - st.Vout) * st.Iout); if (st.P > 2) ctx.warn(ctx.part.ref + ' chauffe : ' + PL.fmt(st.P, 'W') + ' — radiateur nécessaire.'); }
      });
    });

  // ================================================================ SOURCES
  var BATT = {
    '9V': { V: 9, R: 1.7, label: 'Pile 9 V (6LR61)' }, '4.5V': { V: 4.5, R: 0.8, label: 'Pile plate 4,5 V' }, 'AA2': { V: 3, R: 0.3, label: '2 × AA (3 V)' },
    'AA4': { V: 6, R: 0.5, label: '4 × AA (6 V)' }, 'CR2032': { V: 3, R: 15, label: 'Pile bouton CR2032 (3 V)' }, 'LiPo': { V: 3.7, R: 0.1, label: 'Accu Li-ion 3,7 V' }, '12V': { V: 12, R: 0.05, label: 'Batterie 12 V' }
  };
  PL.def({
    type: 'battery', name: 'Pile / batterie', cat: 'Alimentation', ref: 'BT', pkg: 'Coupleur à fils (2 pastilles)',
    desc: 'Source de tension avec sa résistance interne réaliste. Fil rouge = +, fil noir = −. Le − sert de référence 0 V si aucune masse n’est placée.',
    props: [{ k: 'kind', label: 'Modèle', def: '9V', kind: 'select', options: Object.keys(BATT), fmt: function (v) { return BATT[v].label; } }],
    pinNames: function () { return ['+', '−']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0]]; }, bbox: function () { return [-2, -9.2, 3.2, 0.2]; },
      draw: function (p, st) {
        var b = BATT[p.kind], s = S.path('M0 0 C0 -1.5 0 -2 0.3 -3.2', 'none', '#d22', 0.2) + S.path('M1 0 C1 -1.5 1 -2 0.9 -3.2', 'none', '#222', 0.2);
        if (p.kind === '9V') s += S.rect(-1.6, -9.0, 4.2, 5.8, '#1d1d1d', '#000', 0.05, 0.25) + S.rect(-1.6, -9.0, 4.2, 1.5, '#d9a20f') + S.text(0.5, -6, '9V', 1.2, '#eee', 'middle', 0, ' font-weight="bold"') + S.rect(-0.6, -3.4, 2.2, 0.4, '#333');
        else if (p.kind === 'CR2032') s += S.circ(0.5, -5.5, 2.2, '#c7cbd0', '#888', 0.08) + S.text(0.5, -5.5, 'CR2032', 0.55, '#333');
        else { s += S.rect(-1.6, -9.0, 4.2, 5.8, '#2a2a2a', '#111', 0.05, 0.2); s += S.text(0.5, -6.1, b.label.split('(')[0], 0.55, '#f3c', 'middle'); s += S.text(0.5, -5.2, b.V + ' V', 0.9, '#fff'); }
        s += S.text(-0.45, -1.2, '+', 0.6, '#d22') + S.text(1.45, -1.2, '−', 0.6, '#555');
        if (st && st.short) s += S.smoke(0.5, -9.2);
        return s;
      }
    },
    sch: {
      pins: function () { return [[0, -3], [0, 3]]; }, bbox: function () { return [-1.4, -3, 3.4, 3]; },
      draw: function (p, st, part, r) {
        return S.line(0, -3, 0, -0.35, INK, 0.1) + S.line(0, 0.35, 0, 3, INK, 0.1) + S.line(-1.1, -0.35, 1.1, -0.35, INK, 0.12) + S.line(-0.55, 0.35, 0.55, 0.35, INK, 0.2) +
          S.text(-0.9, -1, '+', 0.7, INK) + S.text(1.4, -0.6, part.ref, 0.85, '#1a4f9c', 'start', r, ' font-weight="600"') + S.text(1.4, 0.6, BATT[p.kind].V + ' V', 0.8, '#333', 'start', r);
      }
    },
    pcb: FP(function () { var f = fp.inline(2, 2.54, 'Pastilles pour fils (pas 2,54 mm)'); f.silk += S.text(0, -2.2, '+', 1.4, SILK) + S.text(2.54, -2.2, '−', 1.4, SILK); f.bbox[1] = -3; return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.ground(nd[1], 2);
      ctx.add({
        stamp: function (Sx) { var b = BATT[p.kind]; Sx.vr(nd[0], nd[1], b.V, b.R); },
        post: function (V, t, dt) { var b = BATT[p.kind]; st.V = V(nd[0]) - V(nd[1]); st.I = (b.V - st.V) / b.R; st.If = (st.If || 0) + (st.I - (st.If || 0)) * Math.min(1, dt / 0.1); st.short = st.If > (p.kind === 'CR2032' ? 0.15 : 3); if (st.short) ctx.warn(ctx.part.ref + ' débite ' + PL.fmt(st.I, 'A') + ' : court-circuit ! La pile chauffe et se vide très vite.'); }
      });
    },
    meas: function (st) { return [['Tension aux bornes', PL.fmt(st.V, 'V')], ['Courant débité', PL.fmt(st.I, 'A')], ['Puissance fournie', PL.fmt(st.V * st.I, 'W')]]; }
  });

  PL.def({
    type: 'psu', name: 'Alimentation de laboratoire', cat: 'Alimentation', ref: 'PS', views: { bb: true, sch: true }, pkg: 'Appareil de table (bornes bananes)',
    desc: 'Alimentation stabilisée réglable avec limitation de courant (passe en mode CC, courant constant, si la charge demande plus que la limite).',
    props: [{ k: 'V', label: 'Tension réglée', unit: 'V', def: 5, kind: 'slider', min: 0, max: 30, step: 0.1, live: true, fmt: function (v) { return PL.fmt(v, 'V'); } },
      { k: 'Ilim', label: 'Limite de courant', unit: 'A', def: 1, kind: 'slider', min: 0.01, max: 3, step: 0.01, live: true, fmt: function (v) { return PL.fmt(v, 'A'); } }],
    pinNames: function () { return ['+', '−']; },
    bb: {
      pins: function () { return [[0, 0], [3, 0]]; }, bbox: function () { return [-2.5, -7.2, 5.5, 0.6]; },
      draw: function (p, st) {
        var v = st && st.V !== undefined ? st.V : 0, i = st && st.I !== undefined ? st.I : 0;
        return S.rect(-2.4, -7.1, 7.8, 7.6, '#cfd3d8', '#8b9096', 0.06, 0.3) + S.rect(-1.9, -6.6, 6.8, 2.6, '#0f1a12', '#333', 0.05, 0.1) +
          S.text(1.5, -5.75, (st && st.V !== undefined ? v.toFixed(2) : p.V.toFixed(2)) + ' V', 0.95, '#ff5a3c', 'middle', 0, ' font-family="monospace"') +
          S.text(1.5, -4.6, (st && st.I !== undefined ? i.toFixed(3) : '0.000') + ' A', 0.8, '#3cff6a', 'middle', 0, ' font-family="monospace"') +
          (st && st.cc ? S.text(4.3, -4.6, 'CC', 0.5, '#ff0') : S.text(4.3, -4.6, 'CV', 0.5, '#3cff6a')) +
          S.circ(-0.6, -2.3, 0.6, '#bbb', '#777', 0.05) + S.circ(3.6, -2.3, 0.6, '#bbb', '#777', 0.05) +
          S.circ(0, 0, 0.42, '#d22', '#900', 0.06) + S.circ(3, 0, 0.42, '#222', '#000', 0.06) + S.text(0, -1, '+', 0.6, '#d22') + S.text(3, -1, '−', 0.6, '#222') + S.text(1.5, -2.3, 'LAB PSU', 0.45, '#555');
      }
    },
    sch: {
      pins: function () { return [[0, -3], [0, 3]]; }, bbox: function () { return [-1.6, -3, 3.4, 3]; },
      draw: function (p, st, part, r) { return S.circ(0, 0, 1.3, '#fff', INK, 0.1) + S.line(0, -3, 0, -1.3, INK, 0.1) + S.line(0, 1.3, 0, 3, INK, 0.1) + S.text(0, -0.5, '+', 0.8, INK) + S.text(0, 0.6, '−', 0.8, INK) + S.text(1.6, -0.6, part.ref, 0.85, '#1a4f9c', 'start', r, ' font-weight="600"') + S.text(1.6, 0.6, PL.fmt(p.V, 'V'), 0.8, '#333', 'start', r); }
    },
    sim: function (ctx, p, nd) {
      var st = ctx.st; ctx.ground(nd[1], 3); st.cc = false;
      // mode tension constante (CV) ou courant constant (CC), choisi d'un pas de calcul à l'autre
      ctx.add({
        stamp: function (Sx) { if (st.cc) { Sx.cur(nd[1], nd[0], p.Ilim); Sx.g(nd[0], nd[1], 1e-4); } else Sx.vr(nd[0], nd[1], p.V, 0.01); },
        post: function (V) {
          st.V = V(nd[0]) - V(nd[1]);
          st.I = st.cc ? p.Ilim - st.V * 1e-4 : (p.V - st.V) / 0.01;
          if (!st.cc && st.I > p.Ilim) st.cc = true; else if (st.cc && st.V > p.V) st.cc = false;
        }
      });
    },
    meas: function (st) { return [['Tension', PL.fmt(st.V, 'V')], ['Courant', PL.fmt(st.I, 'A')], ['Mode', st.cc ? 'courant constant (limite atteinte)' : 'tension constante']]; }
  });

  PL.def({
    type: 'fgen', name: 'Générateur de signaux (GBF)', cat: 'Alimentation', ref: 'G', views: { bb: true, sch: true }, pkg: 'Appareil de table (sortie BNC)',
    desc: 'Générateur basse fréquence : sinus, carré ou triangle, amplitude crête et décalage réglables, résistance de sortie 50 Ω. À observer à l’oscilloscope.',
    props: [{ k: 'wave', label: 'Forme', def: 'sinus', kind: 'select', options: ['sinus', 'carré', 'triangle'] },
      { k: 'f', label: 'Fréquence', unit: 'Hz', def: 50, kind: 'value' },
      { k: 'A', label: 'Amplitude crête', unit: 'V', def: 5, kind: 'slider', min: 0, max: 15, step: 0.1, live: true, fmt: function (v) { return PL.fmt(v, 'V'); } },
      { k: 'off', label: 'Décalage', unit: 'V', def: 0, kind: 'slider', min: -10, max: 10, step: 0.1, live: true, fmt: function (v) { return PL.fmt(v, 'V'); } }],
    pinNames: function () { return ['Sortie', 'Masse']; },
    bb: {
      pins: function () { return [[0, 0], [2, 0]]; }, bbox: function () { return [-3, -6.2, 5, 0.6]; },
      draw: function (p) {
        var wv = p.wave === 'carré' ? 'M-1.8 -4 h0.9 v-1.2 h0.9 v1.2 h0.9 v-1.2 h0.9' : (p.wave === 'triangle' ? 'M-1.8 -4 l0.9 -1.2 l0.9 1.2 l0.9 -1.2 l0.9 1.2' : 'M-1.8 -4.6 q0.45 -1.2 0.9 0 t0.9 0 t0.9 0 t0.9 0');
        return S.rect(-2.9, -6.1, 7.8, 6.6, '#3a4a5c', '#222', 0.06, 0.3) + S.rect(-2.3, -5.6, 4.7, 2.2, '#cfe8ff', '#123', 0.05) + S.path(wv, 'none', '#0a3d7a', 0.1) +
          S.text(1, -2.6, PL.fmt(p.f, 'Hz'), 0.6, '#fff') + S.circ(3.6, -4.5, 0.7, '#ccc', '#555', 0.06) +
          S.circ(0, 0, 0.42, '#c9a227', '#7a6010', 0.06) + S.circ(2, 0, 0.42, '#222', '#000', 0.06) + S.text(0, -1, 'OUT', 0.42, '#fff') + S.text(2, -1, 'GND', 0.42, '#fff');
      }
    },
    sch: {
      pins: function () { return [[0, -3], [0, 3]]; }, bbox: function () { return [-1.6, -3, 3.4, 3]; },
      draw: function (p, st, part, r) { return S.circ(0, 0, 1.3, '#fff', INK, 0.1) + S.line(0, -3, 0, -1.3, INK, 0.1) + S.line(0, 1.3, 0, 3, INK, 0.1) + S.path('M-0.8 0 q0.4 -0.9 0.8 0 t0.8 0', 'none', INK, 0.1) + S.text(1.6, -0.6, part.ref, 0.85, '#1a4f9c', 'start', r, ' font-weight="600"') + S.text(1.6, 0.6, PL.fmt(p.f, 'Hz'), 0.8, '#333', 'start', r); }
    },
    wave: function (p, t) {
      var ph = (t * p.f) % 1, w;
      if (p.wave === 'carré') w = ph < 0.5 ? 1 : -1; else if (p.wave === 'triangle') w = ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph; else w = Math.sin(2 * Math.PI * ph);
      return p.off + p.A * w;
    },
    sim: function (ctx, p, nd) {
      var st = ctx.st, d = PL.LIB.fgen; ctx.ground(nd[1], 1);
      ctx.add({ stamp: function (Sx) { Sx.vr(nd[0], nd[1], d.wave(p, Sx.t), 50); }, post: function (V) { st.V = V(nd[0]) - V(nd[1]); } });
    }
  });

  PL.def({
    type: 'gnd', name: 'Masse (0 V)', cat: 'Alimentation', ref: 'GND', views: { sch: true }, passive: true,
    desc: 'Symbole de masse : fixe la référence 0 V du schéma (toutes les masses sont reliées entre elles).',
    pinNames: function () { return ['GND']; },
    buses: null,
    sch: { pins: function () { return [[0, 0]]; }, bbox: function () { return [-1, 0, 1, 2]; },
      draw: function () { return S.line(0, 0, 0, 1, INK, 0.1) + S.line(-1, 1, 1, 1, INK, 0.14) + S.line(-0.6, 1.4, 0.6, 1.4, INK, 0.12) + S.line(-0.25, 1.8, 0.25, 1.8, INK, 0.1); } },
    sim: function (ctx, p, nd) { ctx.ground(nd[0], 10); }
  });

  // ================================================================ INTERRUPTEURS / ÉLECTROMÉCANIQUE
  PL.def({
    type: 'button', name: 'Bouton-poussoir', cat: 'Interrupteurs', ref: 'BP', pkg: 'Bouton tactile 6 × 6 mm, 4 pattes',
    desc: 'Bouton à 4 pattes : les pattes face à face (de part et d’autre de la rainure) sont toujours reliées. Pendant la simulation, cliquez dessus pour appuyer (Maj + clic : reste enfoncé).',
    pinNames: function () { return ['1', '2', '3', '4']; },
    buses: function () { return [[0, 2], [1, 3]]; },
    bb: {
      pins: function () { return [[0, 0], [2, 0], [0, -3], [2, -3]]; }, bbox: function () { return [-0.35, -3.35, 2.35, 0.35]; },
      draw: function (p, st) {
        var pr = st && st.pressed;
        return S.rect(-0.3, -3.1, 2.6, 2.6, '#1f1f1f', '#000', 0.05, 0.15) + S.circ(1, -1.8, 0.75, pr ? '#555' : '#333', '#000', 0.05) + S.circ(1, -1.8, 0.55, pr ? '#c33' : '#e74c3c', null, 0) +
          S.rect(-0.15, -0.6, 0.3, 0.6, '#c9ccd0') + S.rect(1.85, -0.6, 0.3, 0.6, '#c9ccd0') + S.rect(-0.15, -3, 0.3, 0.6, '#c9ccd0') + S.rect(1.85, -3, 0.3, 0.6, '#c9ccd0');
      }
    },
    sch: {
      pins: function () { return [[-3, 0], [3, 0], [-3, 1], [3, 1]]; }, bbox: function () { return [-3, -2, 3, 1.4]; },
      draw: function (p, st, part, r) {
        var pr = st && st.pressed;
        return S.line(-3, 0, -1.2, 0, INK, 0.1) + S.line(1.2, 0, 3, 0, INK, 0.1) + S.line(-3, 1, -3, 0, INK, 0.06) + S.line(3, 1, 3, 0, INK, 0.06) + S.circ(-1.2, 0, 0.15, '#fff', INK, 0.08) + S.circ(1.2, 0, 0.15, '#fff', INK, 0.08) +
          S.line(-1.3, pr ? -0.25 : -0.9, 1.3, pr ? -0.25 : -0.9, INK, 0.12) + S.line(0, pr ? -0.25 : -0.9, 0, -1.6, INK, 0.1) + S.line(-0.5, -1.6, 0.5, -1.6, INK, 0.1) + S.text(0, 0.6, part.ref, 0.75, '#1a4f9c', 'middle', r, ' font-weight="600"');
      }
    },
    pcb: FP(function () { return fp.tact(); }),
    interactive: 'press',
    sim: function (ctx, p, nd) { var st = ctx.st; ctx.add({ stamp: function (Sx) { if (st.pressed) Sx.g(nd[0], nd[1], 1 / 0.05); } }); }
  });

  PL.def({
    type: 'switch', name: 'Interrupteur à glissière (inverseur)', cat: 'Interrupteurs', ref: 'SW', pkg: 'Glissière SS12D00, 3 pattes pas 2,54 mm',
    desc: 'Inverseur unipolaire : la borne commune (milieu) est reliée soit à la borne 1, soit à la borne 3. Cliquez dessus pendant la simulation pour basculer.',
    props: [{ k: 'pos', label: 'Position', def: 0, kind: 'select', options: [0, 1], live: true, fmt: function (v) { return v ? 'commun relié à 3' : 'commun relié à 1'; } }],
    pinNames: function () { return ['1', 'Commun', '3']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0], [2, 0]]; }, bbox: function () { return [-0.9, -1.5, 2.9, 0.2]; },
      draw: function (p) { return S.lead(0, 0, 0, -0.4) + S.lead(1, 0, 1, -0.4) + S.lead(2, 0, 2, -0.4) + S.rect(-0.85, -1.45, 3.7, 1.05, '#b9bcc0', '#777', 0.05, 0.08) + S.rect(-0.55, -1.25, 3.1, 0.65, '#555') + S.rect(p.pos ? 1.15 : -0.45, -1.35, 1.25, 0.85, '#222', '#000', 0.04, 0.08); }
    },
    sch: {
      pins: function () { return [[-3, 0], [3, -1], [3, 1]]; }, bbox: function () { return [-3, -1.8, 3, 1.6]; },
      draw: function (p, st, part, r) {
        return S.line(-3, 0, -1, 0, INK, 0.1) + S.line(1.2, -1, 3, -1, INK, 0.1) + S.line(1.2, 1, 3, 1, INK, 0.1) + S.circ(-1, 0, 0.15, '#fff', INK, 0.08) + S.circ(1.2, -1, 0.15, '#fff', INK, 0.08) + S.circ(1.2, 1, 0.15, '#fff', INK, 0.08) +
          S.line(-0.9, 0, 1.1, p.pos ? 0.85 : -0.85, INK, 0.12) + S.text(0, -1.4, part.ref, 0.75, '#1a4f9c', 'middle', r, ' font-weight="600"');
      }
    },
    pcb: FP(function () { var f = fp.inline(3, 2.54, 'Glissière 3 pattes pas 2,54 mm'); f.silk = sr(-1.7, -2.3, 8.5, 4.6); f.bbox = [-2, -2.6, 7.1, 2.6]; return f; }),
    interactive: 'toggle',
    sim: function (ctx, p, nd) { ctx.add({ stamp: function (Sx) { Sx.g(nd[1], p.pos ? nd[2] : nd[0], 1 / 0.05); } }); }
  });
  // remarque : dans le symbole, la broche 2 (commun) est à gauche
  PL.LIB['switch'].sch.pinsOrder = true;
  (function () { var s = PL.LIB['switch'].sch; var f = s.pins; s.pins = function () { var q = f(); return [q[1], q[0], q[2]]; }; })();

  PL.def({
    type: 'relay', name: 'Relais 5 V (SRD-05VDC)', cat: 'Interrupteurs', ref: 'K', pkg: 'Relais SRD (19 × 15,5 mm), 5 pattes',
    desc: 'Relais électromécanique : quand la bobine est alimentée (≈ 70 mA sous 5 V), le commun bascule du contact repos (NC) au contact travail (NO). Bobine = inductance : placez une diode de roue libre en parallèle.',
    props: [{ k: 'Vn', label: 'Tension de bobine', unit: 'V', def: 5, kind: 'select', options: [5, 12], fmt: function (v) { return v + ' V'; } }],
    pinNames: function () { return ['Bobine 1', 'Bobine 2', 'Commun (COM)', 'Repos (NC)', 'Travail (NO)']; },
    bb: {
      pins: function () { return [[0, 0], [0, -6], [1, -3], [7, 0], [7, -6]]; }, bbox: function () { return [-0.5, -6.6, 7.5, 0.6]; },
      draw: function (p, st) {
        var on = st && st.on, u = on ? -4.45 : -1.55, C = '#e8c15a', k, s;
        s = S.rect(-0.45, -6.55, 7.9, 7.1, '#1f5fbf', '#123d80', 0.06, 0.2) + S.text(3.5, -5.95, 'SRD-' + (p.Vn === 12 ? '12' : '05') + 'VDC', 0.6, '#fff');
        // fenêtre transparente : bobine à gauche, contact mobile à droite
        s += S.rect(-0.2, -5.35, 7.4, 4.7, '#0f2b57', '#7fa8e6', 0.05, 0.15);
        s += S.rect(0, -4.9, 0.75, 3.8, on ? '#ffb347' : '#a8642a', '#5c3312', 0.05, 0.08);
        for (k = 0; k < 6; k++) s += S.line(0.05, -4.55 + k * 0.62, 0.7, -4.4 + k * 0.62, on ? '#fff0c9' : '#7d4517', 0.07);
        if (on) s += S.glow(0.37, -3, 0.45, '#ffb347', 0.5);
        s += S.line(5.9, -4.9, 7, -4.9, C, 0.16) + S.line(5.9, -1.1, 7, -1.1, C, 0.16);           // contacts fixes NO (haut) et NC (bas)
        s += S.circ(5.9, -4.8, 0.2, on ? '#7dff8a' : '#cfd6e0', '#444', 0.04) + S.circ(5.9, -1.2, 0.2, on ? '#cfd6e0' : '#7dff8a', '#444', 0.04);
        s += S.line(1, -3, 5.8, u, on ? '#7dff8a' : '#f4f4f4', 0.24) + S.circ(5.8, u, 0.17, C, '#444', 0.04) + S.circ(1, -3, 0.24, C, '#444', 0.05); // lame mobile (commun)
        s += S.text(1.75, -3.75, 'COM', 0.42, '#dfe9fb') + S.text(6.65, -4.4, 'NO', 0.42, '#dfe9fb') + S.text(6.65, -1.65, 'NC', 0.42, '#dfe9fb');
        return s + S.text(3.5, -0.08, on ? 'COLLÉ' : 'REPOS', 0.6, on ? '#7dff8a' : '#cfe0fb', 'middle', 0, ' font-weight="bold"');
      }
    },
    sch: {
      pins: function () { return [[-3, -2], [-3, 2], [3, 0], [6, -2], [6, 2]]; }, bbox: function () { return [-3, -2.6, 6, 2.6]; },
      draw: function (p, st, part, r) {
        var on = st && st.on;
        return S.line(-3, -2, -1, -2, INK, 0.1) + S.line(-3, 2, -1, 2, INK, 0.1) + S.line(-1, -2, -1, -1, INK, 0.1) + S.line(-1, 1, -1, 2, INK, 0.1) + S.rect(-1.6, -1, 1.2, 2, '#fff', INK, 0.12) +
          S.line(-0.4, 0, 1.6, 0, INK, 0.06, ' stroke-dasharray="0.2 0.2"') + S.line(3, 0, 4, 0, INK, 0.1) + S.circ(4, 0, 0.12, '#fff', INK, 0.08) +
          S.line(4.6, -2, 6, -2, INK, 0.1) + S.line(4.6, 2, 6, 2, INK, 0.1) + S.line(4.6, -2, 4.6, -1.2, INK, 0.1) + S.line(4.6, 2, 4.6, 1.2, INK, 0.1) +
          S.line(4, 0, 4.7, on ? 1.2 : -1.2, INK, 0.12) + S.text(1.5, -2.2, part.ref, 0.85, '#1a4f9c', 'middle', r, ' font-weight="600"');
      }
    },
    pcb: FP(function () {
      return { name: 'Relais SRD 5 pattes (19 × 15,5 mm)', pads: [pad(0, -6, 2, 1.2), pad(0, 6, 2, 1.2), pad(-2, 0, 2.2, 1.3, true), pad(12.1, -6, 2.2, 1.3), pad(12.1, 6, 2.2, 1.3)],
        silk: sr(-3.5, -7.8, 19, 15.6), bbox: [-3.8, -8.1, 15.8, 8.1] };
    }),
    sim: function (ctx, p, nd) {
      var st = ctx.st, m = ctx.node(), R = p.Vn === 12 ? 400 : 70, ist = {};
      PL.E.ind(ctx, nd[0], m, function () { return p.Vn === 12 ? 0.4 : 0.05; }, ist);
      ctx.add({
        stamp: function (Sx) { Sx.g(m, nd[1], 1 / R); Sx.g(nd[0], nd[1], 1 / 10000); Sx.g(nd[2], st.on ? nd[4] : nd[3], 1 / 0.05); },
        post: function (V) { var i = Math.abs(ist.I || 0), inom = p.Vn / R; st.Icoil = ist.I; if (!st.on && i > 0.6 * inom) st.on = true; else if (st.on && i < 0.2 * inom) st.on = false; st.Vcoil = V(nd[0]) - V(nd[1]); }
      });
    },
    meas: function (st) { return [['Courant bobine', PL.fmt(st.Icoil, 'A')], ['Tension bobine', PL.fmt(st.Vcoil, 'V')], ['État', st.on ? 'collé (COM relié à NO)' : 'repos (COM relié à NC)']]; }
  });

  // ================================================================ ACTIONNEURS
  PL.def({
    type: 'motor', name: 'Moteur à courant continu', cat: 'Actionneurs', ref: 'M', pkg: 'Moteur 130 (3-6 V), fils soudés',
    desc: 'Petit moteur 3-6 V (résistance ≈ 8 Ω). Une sortie de microcontrôleur ne peut pas l’alimenter directement : utilisez un transistor et une diode de roue libre.',
    props: [{ k: 'Vn', label: 'Tension nominale', unit: 'V', def: 6, kind: 'select', options: [3, 6, 12], fmt: function (v) { return v + ' V'; } }],
    pinNames: function () { return ['+', '−']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0]]; }, bbox: function () { return [-1.6, -6.6, 2.6, 0.2]; },
      draw: function (p, st) {
        var a = st && st.ang ? st.ang : 0, cx = 0.5, cy = -4.3;
        var s = S.path('M0 0 C0 -1 0.2 -1.5 0.2 -2', 'none', '#d22', 0.16) + S.path('M1 0 C1 -1 0.8 -1.5 0.8 -2', 'none', '#222', 0.16);
        s += S.rect(-1.4, -6.5, 3.8, 4.5, '#c9ccd0', '#888', 0.06, 0.8) + S.circ(cx, cy, 1.1, '#e9e9e9', '#888', 0.05);
        s += S.line(cx, cy, cx + Math.cos(a), cy + Math.sin(a), '#333', 0.18) + S.line(cx, cy, cx - Math.cos(a), cy - Math.sin(a), '#e74c3c', 0.18) + S.circ(cx, cy, 0.2, '#555');
        if (st && st.smoke) s += S.smoke(cx, -6.6);
        return s;
      }
    },
    sch: sch2(function () { return S.circ(0, 0, 1.1, '#fff', INK, 0.12) + S.text(0, 0.05, 'M', 1, INK, 'middle', 0, ' font-weight="bold"'); }, function (p) { return p.Vn + ' V'; }, { in: 1.1 }),
    pcb: FP(function () { var f = fp.inline(2, 5.08, 'Pastilles fils moteur (pas 5,08 mm)', 2.2, 1.2); return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st, R = p.Vn * p.Vn / 2.5, k = 0;
      st.ang = 0;
      ctx.add({
        stamp: function (Sx) { Sx.g(nd[0], nd[1], 1 / R); },
        post: function (V, t, dt) { var v = V(nd[0]) - V(nd[1]); st.V = v; st.I = v / R; st.ang = (st.ang + 40 * (v / p.Vn) * dt) % (2 * Math.PI); st.rpm = Math.round(9000 * v / p.Vn); if (Math.abs(v) > p.Vn * 1.6 && !st.smoke) { st.smoke = true; ctx.warn('Le moteur ' + ctx.part.ref + ' est en surtension (' + PL.fmt(v, 'V') + ' pour ' + p.Vn + ' V nominal).'); } }
      });
    },
    meas: function (st) { return [['Tension', PL.fmt(st.V, 'V')], ['Courant', PL.fmt(st.I, 'A')], ['Vitesse', (st.rpm || 0) + ' tr/min']]; }
  });

  PL.def({
    type: 'buzzer', name: 'Buzzer actif 5 V', cat: 'Actionneurs', ref: 'BZ', pkg: 'Buzzer Ø12 mm, pas 7,6 mm',
    desc: 'Buzzer à oscillateur intégré : il sonne dès qu’il est alimenté (patte + la plus longue). Le son est joué par l’ordinateur si le son est activé.',
    pinNames: function () { return ['+', '−']; },
    bb: {
      pins: function () { return [[0, 0], [3, 0]]; }, bbox: function () { return [-0.9, -2.9, 3.9, 0.9]; },
      draw: function (p, st) {
        var on = st && st.on;
        return S.circ(1.5, -1, 1.85, '#151515', '#000', 0.05) + S.circ(1.5, -1, 0.3, '#333') + S.text(-0.3, -2.4, '+', 0.6, '#ddd') +
          (on ? S.path('M3.6 -2.2 q0.5 1.2 0 2.4 M4.1 -2.7 q0.8 1.7 0 3.4', 'none', '#e67e22', 0.12) : '');
      }
    },
    sch: sch2(function () { return S.path('M-1 -0.9 L1 -0.9 L1 -0.2 Q0 0.9 -1 -0.2 Z', '#fff', INK, 0.12) + S.line(-0.6, -0.9, -0.6, 0, INK, 0.1) + S.line(0.6, -0.9, 0.6, 0, INK, 0.1); }, function () { return 'buzzer'; }, { in: 0.6 }),
    pcb: FP(function () { return { name: 'Buzzer Ø12 mm pas 7,6 mm', pads: [pad(0, 0, 2, 1, true), pad(7.6, 0, 2, 1)], silk: sc(3.8, 0, 6) + S.text(-1.8, -2.2, '+', 1.4, SILK), bbox: [-2.5, -6.3, 10.1, 6.3] }; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.add({ stamp: function (Sx) { Sx.g(nd[0], nd[1], 1 / 200); }, post: function (V) { var v = V(nd[0]) - V(nd[1]); st.V = v; st.on = v > 2.5; st.I = v / 200; if (v > 9) ctx.warn('Le buzzer ' + ctx.part.ref + ' est en surtension (' + PL.fmt(v, 'V') + ').'); } });
    },
    meas: function (st) { return [['Tension', PL.fmt(st.V, 'V')], ['État', st.on ? 'sonne' : 'muet']]; }
  });

  PL.def({
    type: 'lamp', name: 'Ampoule', cat: 'Actionneurs', ref: 'LA', pkg: 'Douille E10, fils',
    desc: 'Lampe à incandescence (filament résistif).',
    props: [{ k: 'Vn', label: 'Tension nominale', unit: 'V', def: 6, kind: 'select', options: [3.5, 6, 12], fmt: function (v) { return v + ' V'; } }, { k: 'Pn', label: 'Puissance nominale', unit: 'W', def: 0.3, kind: 'select', options: [0.2, 0.3, 0.6, 1.2, 5] }],
    pinNames: function () { return ['1', '2']; },
    bb: {
      pins: function () { return [[0, 0], [2, 0]]; }, bbox: function () { return [-0.9, -4.3, 2.9, 0.2]; },
      draw: function (p, st) {
        var b = st && st.b ? Math.min(1, st.b) : 0;
        var s = S.lead(0, 0, 0.6, -1.2) + S.lead(2, 0, 1.4, -1.2) + S.rect(0.4, -1.9, 1.2, 0.8, '#b8a25a', '#8a7230', 0.04) + S.circ(1, -3, 1.25, '#f7f7ee', '#aaa', 0.05, ' opacity="0.9"') + S.path('M0.6 -2 L0.7 -3.2 L1.3 -3.2 L1.4 -2', 'none', '#555', 0.06);
        if (st && st.burnt) return s + S.burnt(1, -3);
        return s + S.glow(1, -3, 0.9, '#ffd84a', b);
      }
    },
    sch: sch2(function () { return S.circ(0, 0, 0.9, '#fff', INK, 0.12) + S.line(-0.64, -0.64, 0.64, 0.64, INK, 0.1) + S.line(-0.64, 0.64, 0.64, -0.64, INK, 0.1); }, function (p) { return p.Vn + ' V ' + PL.fmt(p.Pn, 'W'); }, { in: 0.9 }),
    pcb: FP(function () { return fp.inline(2, 5.08, 'Pastilles fils lampe (pas 5,08 mm)', 2.2, 1.2); }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.add({
        stamp: function (Sx) { if (!st.burnt) Sx.g(nd[0], nd[1], p.Pn / (p.Vn * p.Vn)); },
        post: function (V) { var v = V(nd[0]) - V(nd[1]); st.V = v; st.I = st.burnt ? 0 : v * p.Pn / (p.Vn * p.Vn); st.b = Math.pow(Math.abs(v) / p.Vn, 3); if (Math.abs(v) > p.Vn * 1.5 && !st.burnt) { st.burnt = true; ctx.warn('L’ampoule ' + ctx.part.ref + ' a grillé (' + PL.fmt(v, 'V') + ' pour ' + p.Vn + ' V nominal).'); } }
      });
    },
    meas: function (st) { return [['Tension', PL.fmt(st.V, 'V')], ['Courant', PL.fmt(st.I, 'A')]]; }
  });

  PL.def({
    type: 'seg7', name: 'Afficheur 7 segments', cat: 'Optoélectronique', ref: 'DS', pkg: 'Afficheur 0,56" DIP-10 (rangées 15,24 mm)',
    desc: 'Huit LED (segments a à g + point). Cathode commune (bornes 3 et 8) ou anode commune. Une résistance par segment !',
    props: [{ k: 'common', label: 'Type', def: 'cathode', kind: 'select', options: ['cathode', 'anode'], fmt: function (v) { return v + ' commune'; } }, { k: 'color', label: 'Couleur', def: 'rouge', kind: 'select', options: ['rouge', 'vert', 'bleu', 'jaune'] }],
    pinNames: function () { return ['e', 'd', 'Commun', 'c', 'dp', 'b', 'a', 'Commun', 'f', 'g']; },
    buses: function () { return [[2, 7]]; },
    bb: {
      pins: function () { return [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, -6], [3, -6], [2, -6], [1, -6], [0, -6]]; },
      bbox: function () { return [-0.6, -6.6, 4.6, 0.6]; },
      draw: function (p, st) {
        var on = (st && st.seg) || [], g = LEDCOL[p.color], off = '#3a3a3a';
        function seg(i) { return on[i] > 0.05 ? g : off; }
        var s = S.rect(-0.55, -6.55, 5.1, 7.1, '#202020', '#000', 0.05, 0.1);
        var X = 1.0, Y = -5.2, W = 2.0, H = 2.0, t = 0.32;
        // ordre segments : a b c d e f g dp -> indices broches 6,5,3,1,0,8,9,4
        s += S.rect(X + 0.2, Y, W - 0.4, t, seg(0), null, 0, 0.1) + S.rect(X + W - t, Y + 0.2, t, H - 0.4, seg(1), null, 0, 0.1) +
          S.rect(X + W - t, Y + H + 0.2, t, H - 0.4, seg(2), null, 0, 0.1) + S.rect(X + 0.2, Y + 2 * H - t, W - 0.4, t, seg(3), null, 0, 0.1) +
          S.rect(X, Y + H + 0.2, t, H - 0.4, seg(4), null, 0, 0.1) + S.rect(X, Y + 0.2, t, H - 0.4, seg(5), null, 0, 0.1) +
          S.rect(X + 0.2, Y + H - t / 2, W - 0.4, t, seg(6), null, 0, 0.1) + S.circ(X + W + 0.45, Y + 2 * H - 0.15, 0.2, seg(7));
        return s;
      }
    },
    sch: schBox({ l: [6, 5, 3, 1, 0, 8, 9, 4], r: [2, 7] }, '8.', 6),
    pcb: FP(function () { var f = fp.dip(10, 15.24, 'Afficheur 7 seg. 0,56" (12,7 × 19 mm)', 17.5); return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st, order = [6, 5, 3, 1, 0, 8, 9, 4], sts = [], prm = ledParams(p.color);
      order.forEach(function (pi, k) {
        sts[k] = {};
        if (p.common === 'anode') addDiode(ctx, nd[2], nd[pi], prm, sts[k], 0.05, 'Le segment ' + 'abcdefgP'[k] + ' de ' + ctx.part.ref);
        else addDiode(ctx, nd[pi], nd[2], prm, sts[k], 0.05, 'Le segment ' + 'abcdefgP'[k] + ' de ' + ctx.part.ref);
      });
      ctx.add({ post: function () { st.seg = sts.map(function (x) { return Math.max(0, x.I) / 0.01; }); st.Itot = sts.reduce(function (a, x) { return a + Math.max(0, x.I); }, 0); } });
    },
    meas: function (st) { return [['Courant total', PL.fmt(st.Itot, 'A')]]; }
  });

  // ================================================================ CIRCUITS INTÉGRÉS
  function icDef(o) {
    var nb = o.pins.length, geo = dipBB(nb, o.row || 3);
    PL.def({
      type: o.type, name: o.name, cat: o.cat || 'Circuits intégrés', ref: 'U', pkg: 'DIP-' + nb + ' (pas 2,54 mm, rangées ' + ((o.row || 3) * 2.54).toFixed(2).replace('.', ',') + ' mm)',
      desc: o.desc, props: o.props || [],
      pinNames: function () { return o.pins; },
      buses: o.buses,
      bb: { pins: geo.pins, bbox: geo.bbox, draw: function (p, st) { return geo.body(o.label || o.name.split(' ')[0]) + (st && st.burnt ? S.smoke((nb / 2 - 1) / 2, -2) : ''); } },
      sch: schBox(o.sch, o.label || o.name.split(' ')[0], o.schW),
      pcb: FP(function () { return fp.dip(nb, (o.row || 3) * 2.54); }),
      sim: o.sim, meas: o.meas
    });
  }

  icDef({
    type: 'ne555', name: 'NE555 temporisateur', label: 'NE555',
    desc: 'Le célèbre « 555 » : monostable, astable (clignotant, générateur de son)… En astable : f ≈ 1,44 / ((R1 + 2·R2)·C).',
    pins: ['GND', 'TRIG', 'OUT', 'RESET', 'CTRL', 'THR', 'DIS', 'VCC'],
    sch: { l: [1, 5, 6, 4], r: [2], t: [7, 3], b: [0] }, schW: 8,
    sim: function (ctx, p, nd) {
      var st = ctx.st, G = nd[0], TR = nd[1], OUT = nd[2], RS = nd[3], CT = nd[4], TH = nd[5], DI = nd[6], VC = nd[7], X = ctx.node();
      st.q = 0;
      ctx.add({
        stamp: function (Sx) {
          Sx.g(VC, CT, 1 / 5000); Sx.g(CT, X, 1 / 5000); Sx.g(X, G, 1 / 5000); Sx.g(VC, G, 1 / 3000); Sx.g(RS, VC, 1 / 1e6);
          if (st.q) Sx.vr(VC, OUT, 1.7, 15); else Sx.vr(OUT, G, 0.1, 10);
          if (!st.q) Sx.g(DI, G, 1 / 15);
        },
        post: function (V) {
          var vg = V(G), vcc = V(VC) - vg, vct = V(CT) - vg, q = st.q;
          if (vcc < 3) q = 0;
          else if (V(RS) - vg < 0.7) q = 0;
          else if (V(TR) - vg < vct / 2) q = 1;
          else if (V(TH) - vg > vct) q = 0;
          if (q !== st.q) { st.q = q; ctx.changed(); }
          st.Vout = V(OUT) - vg; st.vcc = vcc;
          if (vcc > 16.5 && !st.burnt) { st.burnt = true; ctx.warn(ctx.part.ref + ' (NE555) : alimentation > 16 V !'); }
        }
      });
    },
    meas: function (st) { return [['Sortie', PL.fmt(st.Vout, 'V')], ['Bascule interne', st.q ? 'haut' : 'bas'], ['Alimentation', PL.fmt(st.vcc, 'V')]]; }
  });

  // AOP à pôle dominant : étage d'entrée transconductance -> nœud intégrateur borné -> suiveur de sortie
  function opampSim(units, hd) {
    return function (ctx, p, nd) {
      var st = ctx.st, VCC = nd[units.vcc], VEE = nd[units.vee];
      st.outs = [];
      var gm = 1, R0 = 2e5, Cc = gm / (2 * Math.PI * 1e6);
      units.list.forEach(function (u, k) {
        var IP = nd[u[0]], IM = nd[u[1]], OUT = nd[u[2]], X = ctx.node(), cst = {};
        PL.E.cap(ctx, X, -1, function () { return Cc; }, cst, { Vmax: 1e9 }, false);
        function clamp(v) { // [X, vcc, vee]
          var hi = diodeI(v[0] - (v[1] - hd[1]) + 0.45, 1e-12, 1), lo = diodeI((v[2] + hd[0]) - v[0] + 0.45, 1e-12, 1);
          return [hi - lo, -hi, lo];
        }
        function outf(v) { // [X, out, vcc, vee]
          var io = (v[1] - v[0]) / 40;
          var on = Math.min(1, softplus(v[2] - v[3] - 1, 0.1));
          var icc = 0.0004 * on + softplus(-io, 0.0005), iee = -(icc + io);
          return [0, io, icc, iee];
        }
        ctx.add({
          stamp: function (Sx) {
            // courant gm·(V+ − V−) injecté dans X
            Sx.vccs(X, IP, IM, gm);
            Sx.g(X, -1, 1 / R0);
            Sx.g(IP, VEE, 1e-12); Sx.g(IM, VEE, 1e-12);
            Sx.nl([X, VCC, VEE], clamp);
            Sx.nl([X, OUT, VCC, VEE], outf);
          },
          post: function (V) { st.outs[k] = V(OUT); var s2 = V(VCC) - V(VEE); st.vs = s2; if (s2 > 32 && !st.burnt) { st.burnt = true; ctx.warn(ctx.part.ref + ' : alimentation > 32 V !'); } }
        });
      });
    };
  }
  icDef({
    type: 'lm358', name: 'LM358 double AOP', label: 'LM358', cat: 'Circuits intégrés',
    desc: 'Deux amplificateurs opérationnels, alimentation unique 3 à 32 V. Sortie jusqu’à 0 V (mais Vcc − 1,5 V max en haut).',
    pins: ['OUT1', 'IN1−', 'IN1+', 'GND', 'IN2+', 'IN2−', 'OUT2', 'VCC'],
    sch: { l: [2, 1, 4, 5], r: [0, 6], t: [7], b: [3] }, schW: 8,
    sim: opampSim({ list: [[2, 1, 0], [4, 5, 6]], vcc: 7, vee: 3 }, [0.02, 1.5]),
    meas: function (st) { return [['Sortie 1', PL.fmt(st.outs && st.outs[0], 'V')], ['Sortie 2', PL.fmt(st.outs && st.outs[1], 'V')]]; }
  });
  icDef({
    type: 'lm741', name: 'LM741 AOP', label: 'µA741',
    desc: 'Amplificateur opérationnel classique, alimentation symétrique ±5 à ±18 V. Sortie à ~1,5 V des rails.',
    pins: ['Offset N1', 'IN−', 'IN+', 'V−', 'Offset N2', 'OUT', 'V+', 'NC'],
    sch: { l: [2, 1, 0], r: [5, 4, 7], t: [6], b: [3] }, schW: 8,
    sim: opampSim({ list: [[2, 1, 5]], vcc: 6, vee: 3 }, [1.5, 1.5]),
    meas: function (st) { return [['Sortie', PL.fmt(st.outs && st.outs[0], 'V')]]; }
  });

  // portes logiques : gates = [[entrées..., sortie]] en numéros de broche (base 1)
  function logicDef(type, name, fam, fn, gates, desc, schmitt) {
    var pins = []; for (var i = 0; i < 14; i++) pins[i] = '';
    gates.forEach(function (g, k) { var L = 'ABCDEF'[k]; g.slice(0, -1).forEach(function (pp, j) { pins[pp - 1] = (g.length > 2 ? (j ? 'B' : 'A') : 'A') + (k + 1); }); pins[g[g.length - 1] - 1] = 'Y' + (k + 1); });
    pins[13] = fam === 'HC' ? 'VCC' : 'VDD'; pins[6] = fam === 'HC' ? 'GND' : 'VSS';
    var ins = [], outs = []; gates.forEach(function (g) { g.slice(0, -1).forEach(function (x) { ins.push(x - 1); }); outs.push(g[g.length - 1] - 1); });
    icDef({
      type: type, name: name, label: name.split(' ')[0], cat: 'Logique', pins: pins,
      desc: desc + (fam === 'HC' ? ' Famille 74HC : alimentation 2 à 6 V.' : ' Famille CMOS 4000 : alimentation 3 à 18 V.') + ' Ne laissez jamais une entrée en l’air.',
      sch: { l: ins, r: outs, t: [13], b: [6] }, schW: 8,
      sim: function (ctx, p, nd) {
        var st = ctx.st, V0 = nd[6], VC = nd[13], Ro = fam === 'HC' ? 50 : 300;
        st.out = gates.map(function () { return 0; });
        ctx.add({
          stamp: function (Sx) {
            if (st.burnt || !st.pw) return;
            gates.forEach(function (g, k) { var o = nd[g[g.length - 1] - 1]; if (st.out[k]) Sx.g(o, VC, 1 / Ro); else Sx.g(o, V0, 1 / Ro); });
            Sx.g(VC, V0, 1 / 20000);
          },
          post: function (V) {
            var vg = V(V0), vcc = V(VC) - vg, ch = false;
            var pw = vcc > 1.5;
            if (pw !== !!st.pw) { st.pw = pw; ch = true; }
            st.vcc = vcc;
            gates.forEach(function (g, k) {
              var lv = g.slice(0, -1).map(function (pp, j) {
                var x = (V(nd[pp - 1]) - vg) / Math.max(0.1, vcc), key = k + '_' + j;
                st.lv = st.lv || {};
                if (schmitt) { if (x > 0.6) st.lv[key] = 1; else if (x < 0.4) st.lv[key] = 0; return st.lv[key] || 0; }
                return x > 0.5 ? 1 : 0;
              });
              var o = fn(lv) ? 1 : 0;
              if (o !== st.out[k]) { st.out[k] = o; ch = true; }
            });
            if (ch) ctx.changed();
            var vmax = fam === 'HC' ? 7 : 20;
            if (vcc > vmax && !st.burnt) { st.burnt = true; ctx.warn(ctx.part.ref + ' (' + name.split(' ')[0] + ') a grillé : alimentation ' + PL.fmt(vcc, 'V') + ' > ' + (vmax - 1) + ' V.'); }
          }
        });
      },
      meas: function (st) { return [['Alimentation', PL.fmt(st.vcc, 'V')], ['Sorties', (st.out || []).map(function (x, i) { return 'Y' + (i + 1) + '=' + x; }).join('  ')]]; }
    });
  }
  var G4 = [[1, 2, 3], [4, 5, 6], [9, 10, 8], [12, 13, 11]], G4C = [[1, 2, 3], [5, 6, 4], [8, 9, 10], [12, 13, 11]], G6 = [[1, 2], [3, 4], [5, 6], [9, 8], [11, 10], [13, 12]];
  function and(a) { return a[0] && a[1]; } function nand(a) { return !(a[0] && a[1]); } function or(a) { return a[0] || a[1]; } function nor(a) { return !(a[0] || a[1]); } function xor(a) { return a[0] !== a[1]; } function not(a) { return !a[0]; }
  logicDef('hc00', '74HC00 4 × NAND', 'HC', nand, G4, 'Quatre portes NON-ET (NAND) à 2 entrées.');
  logicDef('hc02', '74HC02 4 × NOR', 'HC', nor, [[2, 3, 1], [5, 6, 4], [8, 9, 10], [11, 12, 13]], 'Quatre portes NON-OU (NOR) à 2 entrées.');
  logicDef('hc04', '74HC04 6 × NON', 'HC', not, G6, 'Six inverseurs (NOT).');
  logicDef('hc08', '74HC08 4 × ET', 'HC', and, G4, 'Quatre portes ET (AND) à 2 entrées.');
  logicDef('hc32', '74HC32 4 × OU', 'HC', or, G4, 'Quatre portes OU (OR) à 2 entrées.');
  logicDef('hc86', '74HC86 4 × OU-X', 'HC', xor, G4, 'Quatre portes OU exclusif (XOR) à 2 entrées.');
  logicDef('cd4011', 'CD4011 4 × NAND', 'CD', nand, G4C, 'Quatre portes NON-ET (NAND) CMOS.');
  logicDef('cd4093', 'CD4093 4 × NAND trigger', 'CD', nand, G4C, 'Quatre NAND à trigger de Schmitt (hystérésis) : idéal pour un oscillateur RC ou un anti-rebond.', true);
  logicDef('cd4069', 'CD4069 6 × NON', 'CD', not, G6, 'Six inverseurs CMOS.');
  logicDef('cd4081', 'CD4081 4 × ET', 'CD', and, G4C, 'Quatre portes ET CMOS.');
  logicDef('cd4071', 'CD4071 4 × OU', 'CD', or, G4C, 'Quatre portes OU CMOS.');

  icDef({
    type: 'cd4017', name: 'CD4017 compteur décimal', label: 'CD4017', cat: 'Logique',
    desc: 'Compteur Johnson à 10 sorties décodées : à chaque front montant sur CLK, la sortie active (de Q0 à Q9) avance d’un cran. Base du « chenillard » avec un NE555. EN (13) et RST (15) à la masse pour compter.',
    pins: ['Q5', 'Q1', 'Q0', 'Q2', 'Q6', 'Q7', 'Q3', 'VSS', 'Q8', 'Q4', 'Q9', 'CO', 'EN', 'CLK', 'RST', 'VDD'],
    sch: { l: [13, 12, 14], r: [2, 1, 3, 6, 9, 0, 4, 5, 8, 10, 11], t: [15], b: [7] }, schW: 8,
    sim: function (ctx, p, nd) {
      var st = ctx.st, V0 = nd[7], VD = nd[15], Q = [2, 1, 3, 6, 9, 0, 4, 5, 8, 10];
      st.cnt = 0; st.clk = 0;
      ctx.add({
        stamp: function (Sx) {
          if (st.burnt || !st.pw) return;
          Q.forEach(function (pi, k) { Sx.g(nd[pi], k === st.cnt ? VD : V0, 1 / 300); });
          Sx.g(nd[11], st.cnt < 5 ? VD : V0, 1 / 300); Sx.g(VD, V0, 1 / 20000);
        },
        post: function (V) {
          var vg = V(V0), vdd = V(VD) - vg, ch = false;
          var pw = vdd > 2.5; if (pw !== !!st.pw) { st.pw = pw; ch = true; }
          function hi(i) { var x = (V(nd[i]) - vg) / Math.max(0.1, vdd); return x > 0.55 ? 1 : (x < 0.45 ? 0 : -1); }
          var clk = hi(13), rst = hi(14), en = hi(12);
          if (rst === 1 && st.cnt !== 0) { st.cnt = 0; ch = true; }
          else if (clk === 1 && st.clk === 0 && en !== 1 && pw) { st.cnt = (st.cnt + 1) % 10; ch = true; }
          if (clk !== -1) st.clk = clk;
          st.vdd = vdd;
          if (ch) ctx.changed();
          if (vdd > 20 && !st.burnt) { st.burnt = true; ctx.warn(ctx.part.ref + ' (CD4017) : alimentation > 18 V !'); }
        }
      });
    },
    meas: function (st) { return [['Compteur', 'Q' + (st.cnt || 0)], ['Alimentation', PL.fmt(st.vdd, 'V')]]; }
  });

  // ================================================================ CONNECTIQUE
  PL.def({
    type: 'header', name: 'Barrette mâle', cat: 'Connectique', ref: 'J', passive: true, pkg: 'Barrette sécable 1 rangée, pas 2,54 mm',
    desc: 'Connecteur mâle au pas de 2,54 mm (pour fils Dupont ou modules).',
    props: [{ k: 'n', label: 'Nombre de broches', def: 4, kind: 'select', options: [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20] }],
    pinNames: function (p) { var r = []; for (var i = 0; i < p.n; i++) r.push(String(i + 1)); return r; },
    bb: {
      pins: function (p) { var r = []; for (var i = 0; i < p.n; i++) r.push([i, 0]); return r; }, bbox: function (p) { return [-0.5, -0.5, p.n - 0.5, 0.5]; },
      draw: function (p) { var s = S.rect(-0.5, -0.5, p.n, 1, '#1c1c1c', '#000', 0.04); for (var i = 0; i < p.n; i++) s += S.rect(i - 0.16, -0.16, 0.32, 0.32, '#e3c25a', '#a8862a', 0.03); return s; }
    },
    sch: { pins: function (p) { var r = []; for (var i = 0; i < p.n; i++) r.push([-2, i * 2]); return r; }, bbox: function (p) { return [-2, -1, 2, 2 * p.n - 1]; },
      draw: function (p, st, part, r) { var s = S.rect(-0.2, -1, 1.6, 2 * p.n, '#fff', INK, 0.1); for (var i = 0; i < p.n; i++) s += S.line(-2, i * 2, 0.6, i * 2, INK, 0.1) + S.circ(0.6, i * 2, 0.2, INK) + S.text(-1, i * 2 - 0.45, String(i + 1), 0.55, '#888', 'middle', r); return s + S.text(0.6, -1.7, part.ref, 0.85, '#1a4f9c', 'middle', r, ' font-weight="600"'); } },
    pcb: FP(function (p) { return fp.inline(p.n, 2.54); })
  });
  PL.def({
    type: 'fheader', name: 'Barrette femelle', cat: 'Connectique', ref: 'J', passive: true, pkg: 'Barrette femelle 1 rangée, pas 2,54 mm',
    desc: 'Connecteur femelle au pas de 2,54 mm.',
    props: [{ k: 'n', label: 'Nombre de broches', def: 4, kind: 'select', options: [2, 3, 4, 5, 6, 8, 10, 15] }],
    pinNames: function (p) { var r = []; for (var i = 0; i < p.n; i++) r.push(String(i + 1)); return r; },
    bb: {
      pins: function (p) { var r = []; for (var i = 0; i < p.n; i++) r.push([i, 0]); return r; }, bbox: function (p) { return [-0.5, -0.5, p.n - 0.5, 0.5]; },
      draw: function (p) { var s = S.rect(-0.5, -0.5, p.n, 1, '#262626', '#000', 0.04); for (var i = 0; i < p.n; i++) s += S.rect(i - 0.2, -0.2, 0.4, 0.4, '#050505'); return s; }
    },
    sch: PL.LIB.header.sch,
    pcb: FP(function (p) { return fp.inline(p.n, 2.54, 'Barrette femelle 1×' + p.n); })
  });
  PL.def({
    type: 'terminal', name: 'Bornier à vis 2 points', cat: 'Connectique', ref: 'J', passive: true, pkg: 'Bornier vert pas 5,08 mm',
    desc: 'Bornier à vis pour raccorder des fils (alimentation, moteur…).',
    pinNames: function () { return ['1', '2']; },
    bb: { pins: function () { return [[0, 0], [2, 0]]; }, bbox: function () { return [-1, -2.7, 3, 0.6]; },
      draw: function () { return S.rect(-1, -2.7, 4, 3.2, '#2e9a4c', '#1d6b33', 0.05, 0.1) + S.circ(0, -1.6, 0.6, '#c9ccd0', '#777', 0.05) + S.circ(2, -1.6, 0.6, '#c9ccd0', '#777', 0.05) + S.line(-0.4, -1.6, 0.4, -1.6, '#555', 0.12) + S.line(1.6, -1.6, 2.4, -1.6, '#555', 0.12); } },
    sch: PL.LIB.header.sch,
    pcb: FP(function () { var f = fp.inline(2, 5.08, 'Bornier à vis pas 5,08 mm', 2.6, 1.3); f.silk = sr(-2.6, -4.2, 10.3, 8.2); f.bbox = [-2.9, -4.5, 8, 4.3]; return f; })
  });
  PL.LIB.terminal.props = [{ k: 'n', def: 2, kind: 'hidden' }];

  // ================================================================ ARDUINO (Nano, Uno)
  // Deux modes : « programme » (croquis Arduino compilé et exécuté par PL.Arduino)
  // ou « réglage manuel » (chaque broche réglée dans l'inspecteur).
  function ardIsProg(p) { return p.mode === 'prog' || (p.mode === undefined && p.code !== undefined); }
  PL.ardIsProg = ardIsProg;
  var ARD_PROPS = [
    { k: 'mode', label: 'Fonctionnement', def: 'prog', kind: 'select', options: ['prog', 'manuel'], fmt: function (v) { return v === 'manuel' ? 'broches réglées à la main' : 'programme Arduino (croquis)'; } },
    { k: 'usb', label: 'Alimentation', def: 1, kind: 'select', options: [1, 0], fmt: function (v) { return v ? 'par USB (5 V)' : 'par la broche VIN (7-12 V)'; } },
    { k: 'code', label: 'Programme', def: null, kind: 'hidden' },
    { k: 'io', label: 'Broches', def: { D13: { m: 'blink', ms: 500 } }, kind: 'nanoio' }];
  function ardProps() { var r = JSON.parse(JSON.stringify(ARD_PROPS.map(function (x) { var y = {}; for (var k in x) if (k !== 'fmt') y[k] = x[k]; return y; }))); r[0].fmt = ARD_PROPS[0].fmt; r[1].fmt = ARD_PROPS[1].fmt; r[2].def = PL.Arduino ? PL.Arduino.DEFAULT : ''; return r; }
  function pinLabel(i, board) { return board === 'esp32' ? 'GPIO' + i : (i < 14 ? 'D' + i : 'A' + (i - 14)); }
  PL.ardPinLabel = pinLabel;
  // M : { gnd, v5, v33, vin, pins: [indice de broche du composant pour chaque numéro de broche Arduino/GPIO, -1 si absente] }
  function ardSim(ctx, p, nd, M, board) {
    var st = ctx.st, GND = nd[M.gnd], V5 = nd[M.v5], V33 = nd[M.v33], VIN = nd[M.vin], ref = ctx.part.ref, esp = board === 'esp32';
    var IO = board === 'uno' ? PL.UNOIO : board === 'esp32' ? PL.ESPIO : PL.NANOIO;
    var NPIN = M.pins.length;
    ctx.ground(GND, 4);
    st.read = {}; st.board = board; st.prog = ardIsProg(p); st.ard = null; st.codeSrc = null; st.t0 = null; st.warnN = 0;
    var comp = null;
    function cfgOf(i) { return (p.io || {})[pinLabel(i, board)] || { m: 'in' }; }
    function manualLevel(i, t) {
      if (IO.indexOf(pinLabel(i, board)) < 0) return null;
      var cfg = cfgOf(i), m = cfg.m;
      if (m === 'high') return 1; if (m === 'low') return 0;
      if (m === 'blink') return (Math.floor(t * 1000 / (cfg.ms || 500)) % 2) ? 0 : 1;
      if (m === 'pwm') { var T = esp ? 1 / 1000 : 1 / 490; return ((t % T) / T) < (cfg.duty === undefined ? 0.5 : cfg.duty) ? 1 : 0; }
      return null;
    }
    function pinNode(pn) { var k = pn >= 0 && pn < NPIN ? M.pins[pn] : -1; return k >= 0 ? nd[k] : null; }
    ctx.add({
      stamp: function (Sx) {
        if (p.usb) Sx.vr(esp ? VIN : V5, GND, 5, 0.3);
        if (esp) {
          // régulateur 3,3 V (AMS1117) alimenté par VIN (5 V USB) — modèle linéaire suivant la tension d'entrée
          var vinp = st.v5 || 0; if (vinp > 1.2) Sx.vr(V33, GND, Math.min(3.3, vinp - 1.1), 0.3);
          Sx.g(VIN, GND, 1 / 5000);
          Sx.g(V33, GND, 1 / 66); // consommation ~50 mA (WiFi au repos)
        } else {
          if (!p.usb) Sx.nl([VIN, GND, V5], function (v) { var vin = v[0] - v[1], vo = v[2] - v[1]; var vt = Math.max(0, smin(5, vin - 1.2, 0.05)); var i = (vo - vt) / 0.1; var iin = softplus(-i, 0.002) + 0.02 * Math.min(1, softplus(vin - 1, 0.1)); return [iin, -(iin + i), i]; });
          Sx.g(V5, GND, 1 / 250); // consommation de la carte ~20 mA
        }
        var vb = st.vio || 0, ard = st.ard, prog = ardIsProg(p);
        if (!esp && (st.v5 || 0) > 3) Sx.vr(V33, GND, 3.3, 2);
        for (var i = 0; i < NPIN; i++) {
          var k = M.pins[i]; if (k < 0) continue;
          var pin = nd[k], lvl = null, pull = 0;
          if (vb > (esp ? 2.6 : 3)) {
            if (prog) { if (ard) { lvl = ard.level(i, Sx.t - st.t0); if (lvl === null) pull = (ard.mode[i] === 2 || (ard.mode[i] === 0 && ard.out[i] === 1 && !esp)) ? 1 : (ard.mode[i] === 3 ? -1 : 0); } }
            else { lvl = manualLevel(i, Sx.t); if (lvl === null) pull = cfgOf(i).m === 'pullup' ? 1 : 0; }
          }
          if (lvl !== null) Sx.vr(pin, GND, lvl * vb, esp ? 30 : 28);
          else if (pull > 0) Sx.g(pin, esp ? V33 : V5, 1 / (esp ? 45000 : 35000));
          else if (pull < 0) Sx.g(pin, GND, 1 / 45000);
          else Sx.g(pin, GND, 1e-9);
        }
      },
      post: function (V, t, dt) {
        var vg = V(GND); st.v5 = V(esp ? VIN : V5) - vg; st.vio = esp ? V(V33) - vg : st.v5; st.pw = st.vio > (esp ? 2.6 : 3);
        var prog = st.prog = ardIsProg(p), ard;
        if (prog) {
          var src = p.code || '';
          if (src !== st.codeSrc) { st.codeSrc = src; comp = PL.Arduino.compile(src, board); st.ard = null; st.err = comp.ok ? null : comp; st.errShown = 0; if (!comp.ok) ctx.warn('Carte ' + ref + ' : erreur dans le programme, ligne ' + comp.line + ' : ' + comp.error); }
          if (!st.pw) { st.ard = null; st.t0 = null; }
          else if (!st.ard && comp && comp.ok) {
            st.ard = new PL.Arduino.Runtime(comp.prog, board); st.t0 = t; st.warnN = 0; st.resets = (st.resets || 0) + 1; st.errShown = 0;
            st.ard.devices = ctx.sim.devices; st.ard.pinNode = pinNode;
          }
        } else st.ard = null;
        ard = st.ard;
        var vio = st.vio;
        for (var i = 0; i < NPIN; i++) {
          var k = M.pins[i]; if (k < 0) continue;
          var v = V(nd[k]) - vg, name = pinLabel(i, board);
          if (ard) { ard.v[i] = v; if (v > 0.6 * vio) ard.dig[i] = 1; else if (v < 0.3 * vio) ard.dig[i] = 0; }
          var outLvl = prog ? (ard ? ard.level(i, t - st.t0) : null) : (st.pw ? manualLevel(i, t) : null);
          if (outLvl === null) {
            if (prog && !ard) { st.read[name] = ''; continue; }
            if (!prog && IO.indexOf(name) < 0) continue;
            var ana = Math.max(0, Math.min(esp ? 4095 : 1023, Math.round(v / Math.max(0.1, esp ? 3.3 : vio) * (esp ? 4095 : 1023))));
            if (prog) st.read[name] = 'entrée ' + (v > 0.6 * vio ? 'HIGH' : v < 0.3 * vio ? 'LOW' : '?') + (PL.Arduino.BOARDS[board].analog.indexOf(i) >= 0 ? ' · ' + ana : '');
            else st.read[name] = (!esp && name[0] === 'A') || (esp && PL.Arduino.BOARDS[board].analog.indexOf(i) >= 0 && cfgOf(i).m === 'in') ? ana + '' : (v > 0.6 * vio ? 'HIGH' : (v < 0.3 * vio ? 'LOW' : '?'));
          } else {
            var target = outLvl * vio, I = Math.abs(v - target) / (esp ? 30 : 28);
            var steady = prog ? (ard.pwm[i] === null && !ard.tone[i] && !ard.servo[i] && ard.dac[i] === null) : (cfgOf(i).m === 'high' || cfgOf(i).m === 'low');
            if (steady && I > 0.04) ctx.warn('Carte ' + ref + ' : la broche ' + name + ' fournit ' + PL.fmt(I, 'A') + ' (> 40 mA max) — elle risque d’être détruite. Utilisez un transistor.');
            if (prog) st.read[name] = 'sortie ' + (ard.dac[i] !== null ? 'CNA ' + PL.fmt(ard.dac[i] * vio, 'V') : ard.servo[i] ? 'servo ' + ard.servo[i].us + ' µs' : ard.tone[i] ? 'tone ' + Math.round(ard.tone[i].f) + ' Hz' : ard.pwm[i] !== null ? 'MLI ' + Math.round(ard.pwm[i] * 100) + ' %' : (ard.out[i] ? 'HIGH' : 'LOW'));
            else st.read[name] = cfgOf(i).m === 'pwm' ? 'MLI ' + Math.round((cfgOf(i).duty === undefined ? 0.5 : cfgOf(i).duty) * 100) + ' %' : (v > vio / 2 ? 'HIGH' : 'LOW');
          }
        }
        if (ard) {
          ard.v5 = vio; ard.dt = dt;
          ard.run(t - st.t0);
          if (ard.warnings && ard.warnings.length > st.warnN) { for (var w = st.warnN; w < ard.warnings.length; w++) ctx.warn('Carte ' + ref + ' : ' + ard.warnings[w]); st.warnN = ard.warnings.length; }
          if (ard.err && !st.errShown) { st.errShown = 1; ctx.warn('Carte ' + ref + ' : ' + ard.err); }
          st.tx = ard.txT >= 0 && (t - st.t0) - ard.txT < 0.04;
        } else st.tx = false;
        var ledPin = PL.Arduino.BOARDS[board].led;
        var lL = M.pins[ledPin] >= 0 || esp ? (prog ? (ard ? ard.level(ledPin, t - (st.t0 || 0)) : null) : manualLevel(ledPin, t)) : null;
        st.L = st.pw && lL === 1;
        st.Lpwm = st.pw && prog && ard && ard.pwm[ledPin] !== null ? ard.pwm[ledPin] : null;
        if (!p.usb && V(VIN) - vg > (esp ? 12 : 20)) ctx.warn('Carte ' + ref + ' : VIN > ' + (esp ? 12 : 20) + ' V, le régulateur va griller.');
        if (esp) { for (var j = 0; j < NPIN; j++) { var kk = M.pins[j]; if (kk >= 0 && V(nd[kk]) - vg > 3.6) { ctx.warn('ESP32 ' + ref + ' : ' + pinLabel(j, board) + ' reçoit ' + PL.fmt(V(nd[kk]) - vg, 'V') + ' : les broches de l’ESP32 supportent 3,3 V maximum (pont diviseur nécessaire)'); break; } } }
      }
    });
  }
  function ardLeds(st, x, y, vertical) { // LED ON, L, TX
    var pw = st && st.pw, L = st && (st.L || st.Lpwm), tx = st && st.tx, s = '';
    var items = [['ON', pw, '#3f3'], ['L', L, '#ffb020'], ['TX', tx, '#ffb020']];
    items.forEach(function (it, k) {
      var xx = vertical ? x : x + k * 1.0, yy = vertical ? y + k * 0.8 : y;
      s += S.rect(xx, yy, 0.45, 0.3, it[1] ? it[2] : '#455', null, 0) + S.text(xx + 0.22, yy + 0.62, it[0], 0.26, '#fff');
      if (it[1]) s += S.glow(xx + 0.22, yy + 0.15, 0.22, it[2], 0.85);
    });
    return s;
  }
  function ardMeas(st) {
    var r = st.board === 'esp32' ? [['VIN', PL.fmt(st.v5, 'V')], ['3,3 V', PL.fmt(st.vio, 'V')]] : [['5 V', PL.fmt(st.v5, 'V')]];
    if (st.prog) r.push(['Programme', st.err ? 'erreur ligne ' + st.err.line : (st.ard ? (st.ard.halted ? 'arrêté' : 'en marche · ' + (st.ard.t).toFixed(1) + ' s') : 'carte non alimentée')]);
    return r;
  }

  // ---------------------------------------------------------------- Nano
  var NANO = ['D1/TX', 'D0/RX', 'RST', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', '3V3', 'AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST', 'GND', 'VIN'];
  PL.NANO = NANO;
  PL.NANOIO = ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'];
  var NANO_MAP = { gnd: 3, v5: 26, v33: 16, vin: 29, pins: [1, 0, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 19, 20, 21, 22, 23, 24, 25] };
  PL.def({
    type: 'nano', name: 'Arduino Nano', cat: 'Microcontrôleurs', ref: 'A', pkg: 'Module DIP-30 (rangées 15,24 mm), 18 × 43 mm',
    desc: 'Carte Arduino Nano (ATmega328P, 16 MHz). Se pique sur la plaque d’essai. Écrivez son programme (croquis) dans l’onglet « Programme Arduino » en bas : il est exécuté pendant la simulation (pinMode, digitalWrite, digitalRead, analogRead, analogWrite, delay, millis, Serial…). Mode « réglage manuel » : chaque broche se règle à la main dans l’inspecteur.',
    props: ardProps(),
    pinNames: function () { return NANO; },
    buses: function () { return [[3, 28], [2, 27]]; },
    bb: {
      pins: function () { var r = []; for (var i = 0; i < 30; i++) r.push(i < 15 ? [i, 0] : [29 - i, -6]); return r; },
      bbox: function () { return [-1.6, -6.7, 14.6, 0.7]; },
      draw: function (p, st) {
        var s = S.rect(-1.55, -6.65, 16.1, 7.3, '#0b6aa8', '#074a76', 0.06, 0.25) + S.rect(-1.9, -4.4, 2.2, 2.8, '#c9ccd0', '#888', 0.05) + S.text(-0.8, -3, 'USB', 0.5, '#555', 'middle', 0, ' transform="rotate(-90 -0.8 -3)"');
        s += S.rect(4.2, -4.4, 3.4, 3.4, '#1a1a1a', null, 0, 0, ' transform="rotate(45 5.9 -2.7)"') + S.text(5.9, -2.7, 'ATMEGA', 0.38, '#bbb');
        for (var i = 0; i < 15; i++) { s += S.circ(i, 0, 0.3, '#e3c25a', '#a8862a', 0.04) + S.circ(i, -6, 0.3, '#e3c25a', '#a8862a', 0.04); s += S.text(i, -0.75, NANO[i].replace('D1/', '').replace('D0/', ''), 0.3, '#fff', 'middle', 0, ' transform="rotate(-90 ' + i + ' -0.75)"') + S.text(i, -5.25, NANO[29 - i], 0.3, '#fff', 'middle', 0, ' transform="rotate(-90 ' + i + ' -5.25)"'); }
        s += S.text(10.5, -3.3, 'Arduino NANO', 0.6, '#fff', 'middle', 0, ' font-weight="bold"');
        s += ardLeds(st, 8.2, -2.3, false);
        if (st && st.prog && st.err) s += S.text(10.5, -2.4, 'erreur programme', 0.38, '#ffd0d0');
        return s;
      }
    },
    sch: schBox({ l: [26, 16, 29, 17, 2, 18, 19, 20, 21, 22, 23, 24, 25], r: [1, 0, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], b: [3, 28], t: [27] }, 'Arduino Nano', 10),
    pcb: FP(function () { var f = fp.dip(30, 15.24, 'Arduino Nano (DIP-30, 0,6")', 17); f.silk = sr(-3.2, -16.8, 43.2, 18.4); f.bbox = [-3.5, -17.1, 40.3, 1.9]; return f; }),
    sim: function (ctx, p, nd) { ardSim(ctx, p, nd, NANO_MAP, 'nano'); },
    meas: ardMeas
  });

  // ---------------------------------------------------------------- Uno
  var UNO = ['D0/RX', 'D1/TX', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'GND', 'AREF', 'SDA', 'SCL', 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
  PL.UNO = UNO;
  PL.UNOIO = ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
  var UNO_MAP = { gnd: 14, v5: 21, v33: 20, vin: 24, pins: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 25, 26, 27, 28, 29, 30, -1, -1] };
  var UNOPOS = (function () {
    var p = [];
    for (var d = 0; d <= 7; d++) p[d] = [26 - d, 0];        // D0…D7 (connecteur de droite)
    for (var e = 8; e <= 13; e++) p[e] = [25 - e, 0];       // D8…D13
    p[14] = [11, 0]; p[15] = [10, 0]; p[16] = [9, 0]; p[17] = [8, 0];  // GND AREF SDA SCL
    p[18] = [10, 19]; p[19] = [11, 19]; p[20] = [12, 19]; p[21] = [13, 19]; p[22] = [14, 19]; p[23] = [15, 19]; p[24] = [16, 19];
    for (var a = 0; a < 6; a++) p[25 + a] = [18 + a, 19];
    return p;
  })();
  PL.def({
    type: 'uno', name: 'Arduino Uno', cat: 'Microcontrôleurs', ref: 'A', pkg: 'Carte 68,6 × 53,3 mm, connecteurs femelles (shield)',
    desc: 'Carte Arduino Uno R3 (ATmega328P, 16 MHz). Reliez ses connecteurs à la plaque d’essai par des fils. Écrivez son programme (croquis) dans l’onglet « Programme Arduino » en bas : il est exécuté pendant la simulation. Broches MLI (~) : 3, 5, 6, 9, 10, 11. A4 = SDA et A5 = SCL.',
    props: ardProps(),
    pinNames: function () { return UNO; },
    buses: function () { return [[14, 22, 23], [16, 29], [17, 30], [18, 21]]; },
    bb: {
      pins: function () { return UNOPOS; },
      bbox: function () { return [-1.7, -1.1, 27.1, 20.1]; },
      draw: function (p, st) {
        var s = S.rect(-0.6, -1, 27.6, 21, '#0e7c86', '#0a5c63', 0.07, 0.6);
        [[1.2, 0.2], [25.4, 1.2], [1.2, 18.6], [25.4, 17.6]].forEach(function (h) { s += S.circ(h[0], h[1], 0.55, '#f4f6f7', '#0a5c63', 0.05); });
        s += S.rect(-1.7, 2.4, 4.6, 4.4, '#c9ccd0', '#7d8287', 0.06, 0.15) + S.rect(-1.3, 3.2, 2.2, 2.8, '#9aa0a6', null, 0) + S.text(1.6, 7.5, 'USB', 0.45, '#e6f2f3');
        s += S.rect(-1.2, 13.2, 4.2, 3.8, '#1c1c1c', '#000', 0.05, 0.2) + S.circ(0.9, 15.1, 0.9, '#333', '#000', 0.05) + S.text(1.0, 17.7, '7-12 V', 0.4, '#e6f2f3');
        s += S.rect(13.2, 12.2, 11.2, 2.6, '#1a1a1a', '#000', 0.04, 0.15) + S.text(18.8, 13.6, 'ATMEGA328P', 0.62, '#c8c8c8');
        for (var k = 0; k < 14; k++) s += S.rect(13.5 + k * 0.78, 11.75, 0.32, 0.45, '#c9ccd0', null, 0) + S.rect(13.5 + k * 0.78, 14.8, 0.32, 0.45, '#c9ccd0', null, 0);
        s += S.rect(5.6, 9.2, 2.2, 1.0, '#d7d9db', '#999', 0.04, 0.1) + S.text(6.7, 9.75, '16 MHz', 0.36, '#333');
        s += S.rect(3.4, 0.9, 1.4, 1.4, '#ddd', '#888', 0.05, 0.1) + S.circ(4.1, 1.6, 0.42, '#b33', null, 0) + S.text(4.1, 2.9, 'RESET', 0.32, '#e6f2f3');
        s += S.text(19.5, 7.0, 'UNO', 2.1, '#ffffff', 'middle', 0, ' font-weight="bold" font-style="italic"') + S.text(19.5, 9.0, 'ARDUINO', 0.8, '#e6f2f3', 'middle', 0, ' letter-spacing="0.15"');
        function header(x0, n, y) { return S.rect(x0 - 0.5, y - 0.5, n, 1, '#1c1c1c', '#000', 0.04, 0.05); }
        s += header(8, 10, 0) + header(19, 8, 0) + header(9, 8, 19) + header(18, 6, 19);
        s += S.rect(8.82, 18.82, 0.36, 0.36, '#555', null, 0);
        UNOPOS.forEach(function (q, i) {
          s += S.rect(q[0] - 0.2, q[1] - 0.2, 0.4, 0.4, '#3b3b3b', '#777', 0.03);
          var lab = UNO[i].replace('D0/RX', 'RX←0').replace('D1/TX', 'TX→1').replace(/^D(\d+)$/, function (m, d) { return ({ 3: 1, 5: 1, 6: 1, 9: 1, 10: 1, 11: 1 }[d] ? '~' : '') + d; });
          var ty = q[1] === 0 ? 1.0 : 17.9, anchor = q[1] === 0 ? 'end' : 'start';
          s += S.text(q[0], ty, lab, 0.36, '#ffffff', anchor, 0, ' transform="rotate(-90 ' + q[0] + ' ' + ty + ')"');
        });
        s += S.text(21.5, 2.7, 'DIGITAL (PWM ~)', 0.42, '#e6f2f3') + S.text(13, 16.5, 'POWER', 0.42, '#e6f2f3') + S.text(20.5, 16.5, 'ANALOG IN', 0.42, '#e6f2f3');
        s += ardLeds(st, 12.0, 3.6, true);
        if (st && st.prog && st.err) s += S.text(19.5, 11.0, 'erreur dans le programme', 0.5, '#ffd0d0');
        return s;
      }
    },
    sch: schBox({ l: [24, 21, 20, 15, 18, 19, 25, 26, 27, 28, 29, 30, 16, 17], r: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], b: [14, 22, 23] }, 'Arduino Uno', 12),
    pcb: FP(function () {
      var pads = UNOPOS.map(function (q, i) { return pad(q[0] * 2.54, q[1] * 2.54, 1.7, 1.0, i === 0); });
      var x0 = -0.6 * 2.54, y0 = -1 * 2.54;
      return { name: 'Shield Arduino Uno (connecteurs mâles au pas 2,54 mm)', pads: pads,
        silk: S.rect(x0, y0, 68.6, 53.3, 'none', SILK, 0.15, 1.5) + sr(8 * 2.54 - 1.27, -1.27, 25.4, 2.54) + sr(19 * 2.54 - 1.27, -1.27, 20.32, 2.54) + sr(10 * 2.54 - 1.27, 19 * 2.54 - 1.27, 17.78, 2.54) + sr(18 * 2.54 - 1.27, 19 * 2.54 - 1.27, 15.24, 2.54),
        bbox: [x0 - 0.3, y0 - 0.3, x0 + 68.9, y0 + 53.6] };
    }),
    sim: function (ctx, p, nd) { ardSim(ctx, p, nd, UNO_MAP, 'uno'); },
    meas: ardMeas
  });


  // ---------------------------------------------------------------- ESP32 DevKit (générique, 30 broches)
  var ESPN = ['VIN', 'GND', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN', '3V3', 'GND', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23'];
  var ESPGPIO = [-1, -1, 13, 12, 14, 27, 26, 25, 33, 32, 35, 34, 39, 36, -1, -1, -1, 15, 2, 4, 16, 17, 5, 18, 19, 21, 3, 1, 22, 23];
  PL.ESP = ESPN;
  PL.ESPIO = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].map(function (g) { return 'GPIO' + g; });
  var ESP_MAP = (function () { var pins = []; for (var g = 0; g < 40; g++) pins[g] = ESPGPIO.indexOf(g); return { gnd: 1, v5: 0, v33: 15, vin: 0, pins: pins }; })();
  PL.def({
    type: 'esp32', name: 'ESP32 DevKit (30 broches)', cat: 'Microcontrôleurs', ref: 'U', pkg: 'Module ESP-WROOM-32, carte 51 × 28 mm, 2 × 15 broches (rangées 22,86 mm)',
    desc: 'Carte ESP32 « DevKit V1 » générique (Espressif ESP32-WROOM-32, double cœur 240 MHz, WiFi + Bluetooth). Logique en 3,3 V : ne jamais appliquer 5 V sur une broche. ADC 12 bits (0-4095), MLI sur toutes les sorties (analogWrite ou ledc), CNA sur GPIO25/26, LED bleue sur GPIO2. GPIO34 à 39 : entrées seulement. Le WiFi est simulé (connexion fictive). Programmez-la dans l’onglet « Programme Arduino ».',
    props: ardProps().map(function (x) { if (x.k === 'code') { var y = {}; for (var q in x) y[q] = x[q]; y.def = PL.Arduino ? PL.Arduino.SKETCH_ESP : ''; return y; } if (x.k === 'io') return { k: 'io', label: 'Broches', def: { GPIO2: { m: 'blink', ms: 500 } }, kind: 'nanoio' }; return x; }),
    pinNames: function () { return ESPN.map(function (n, i) { var g = ESPGPIO[i]; return g >= 0 && !/^D\d+$/.test(n) ? n + ' (GPIO' + g + ')' : (g >= 0 ? 'GPIO' + g : n); }); },
    buses: function () { return [[1, 16]]; },
    bb: {
      pins: function () { var r = []; for (var i = 0; i < 30; i++) r.push(i < 15 ? [i, 0] : [i - 15, -9]); return r; },
      bbox: function () { return [-4.2, -9.8, 18.6, 0.8]; },
      draw: function (p, st) {
        var s = S.rect(-3.2, -9.7, 21.6, 10.4, '#1d1f24', '#0b0c0e', 0.06, 0.3);
        s += S.rect(-4.2, -6.1, 2.6, 3.2, '#c9ccd0', '#888', 0.05, 0.15) + S.text(-2.9, -4.5, 'USB', 0.42, '#555', 'middle', 0, ' transform="rotate(-90 -2.9 -4.5)"');
        s += S.rect(9.6, -8.3, 8.6, 7.6, '#b8bcc2', '#7a7e84', 0.06, 0.1) + S.rect(9.9, -8.0, 7.0, 7.0, '#c9cdd2', '#9aa0a6', 0.04, 0.05);
        s += S.text(13.4, -5.4, 'ESP-WROOM-32', 0.5, '#2a2d31', 'middle', 0, ' font-weight="bold"') + S.text(13.4, -4.5, 'ESPRESSIF', 0.42, '#2a2d31') + S.text(13.4, -3.6, 'Wi-Fi  BT', 0.38, '#2a2d31');
        s += S.path('M17.2 -8.1 h0.8 v1.2 h-0.6 v1.2 h0.6 v1.2 h-0.6 v1.2 h0.6 v1.2 h-0.6 v1.2', 'none', '#c8a24a', 0.12);
        s += S.rect(-0.8, -7.6, 1.4, 1.0, '#ddd', '#888', 0.04, 0.1) + S.text(-0.1, -6.2, 'EN', 0.3, '#ccc') + S.rect(-0.8, -3.0, 1.4, 1.0, '#ddd', '#888', 0.04, 0.1) + S.text(-0.1, -1.6, 'BOOT', 0.3, '#ccc');
        s += S.rect(2.4, -6.4, 2.6, 2.0, '#111', null, 0, 0.1) + S.text(3.7, -5.3, 'CP2102', 0.3, '#999');
        for (var i = 0; i < 15; i++) {
          s += S.circ(i, 0, 0.3, '#e3c25a', '#a8862a', 0.04) + S.circ(i, -9, 0.3, '#e3c25a', '#a8862a', 0.04);
          s += S.text(i, -0.95, ESPN[i], 0.28, '#fff', 'middle', 0, ' transform="rotate(-90 ' + i + ' -0.95)"') + S.text(i, -8.05, ESPN[i + 15], 0.28, '#fff', 'middle', 0, ' transform="rotate(-90 ' + i + ' -8.05)"');
        }
        var pw = st && st.pw, L = st && (st.L || st.Lpwm), tx = st && st.tx;
        s += S.rect(6.0, -6.0, 0.5, 0.35, pw ? '#ff3030' : '#522', null, 0) + S.text(6.25, -5.25, 'PWR', 0.26, '#ccc');
        s += S.rect(7.2, -6.0, 0.5, 0.35, L ? '#3a8bff' : '#223', null, 0) + S.text(7.45, -5.25, 'IO2', 0.26, '#ccc');
        if (pw) s += S.glow(6.25, -5.82, 0.25, '#ff3030', 0.8);
        if (L) s += S.glow(7.45, -5.82, 0.3, '#3a8bff', 0.95);
        if (tx) s += S.rect(2.6, -4.2, 0.3, 0.25, '#ffb020', null, 0);
        s += S.text(5.6, -2.8, 'ESP32 DEVKIT V1', 0.45, '#ddd', 'middle', 0, ' font-weight="bold"');
        if (st && st.prog && st.err) s += S.text(5.6, -2.0, 'erreur programme', 0.36, '#ffb0b0');
        return s;
      }
    },
    sch: schBox({ l: [0, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2], r: [29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17], b: [1, 16] }, 'ESP32 DevKit', 12),
    pcb: FP(function () { var f = fp.dip(30, 22.86, 'ESP32 DevKit V1 (2 × 15, rangées 22,86 mm)', 25); f.silk = sr(-9.5, -24.8, 54.5, 26.8); f.bbox = [-9.8, -25.1, 45.3, 2.1]; return f; }),
    sim: function (ctx, p, nd) { ardSim(ctx, p, nd, ESP_MAP, 'esp32'); },
    meas: ardMeas
  });

  // ================================================================ MODULES POUR MICROCONTRÔLEURS
  function regDev(ctx, nd, kind, roles, extra) {
    var st = ctx.st, d = { kind: kind, node: function (r) { return roles[r] === undefined ? undefined : nd[roles[r]]; }, powered: function () { return !!st.pw; } };
    Object.keys(extra || {}).forEach(function (k) { d[k] = extra[k]; });
    return ctx.dev(d);
  }
  // matrice de points (police 5×7 d'Adafruit-GFX) → chemin SVG
  function glyphPath(code, x, y, dot, pitch) {
    var F = PL.Arduino && PL.Arduino.FONT, d = '';
    if (!F) return '';
    for (var i = 0; i < 5; i++) { var col = F[(code & 255) * 5 + i]; for (var j = 0; j < 8; j++) if (col & (1 << j)) d += 'M' + n(x + i * pitch) + ' ' + n(y + j * pitch) + 'h' + n(dot) + 'v' + n(dot) + 'h' + n(-dot) + 'z'; }
    return d;
  }
  function cgPath(rows, x, y, dot, pitch) { var d = ''; for (var j = 0; j < 8; j++) for (var i = 0; i < 5; i++) if ((rows[j] || 0) & (16 >> i)) d += 'M' + n(x + i * pitch) + ' ' + n(y + j * pitch) + 'h' + n(dot) + 'v' + n(dot) + 'h' + n(-dot) + 'z'; return d; }

  // ---------------------------------------------------------------- écran LCD 16×2 / 20×4
  var LCDPAR = ['VSS', 'VDD', 'V0', 'RS', 'RW', 'E', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'A', 'K'];
  var LCDBL = { vert: ['#9fce3a', '#5f8a14', '#1b2a05'], bleu: ['#2f63ff', '#1a3fb0', '#e8f0ff'], blanc: ['#e8ecef', '#9aa3ab', '#1a1d20'] };
  function lcdDims(p) { var big = p.size === '20x4'; return { cols: big ? 20 : 16, rows: big ? 4 : 2, W: big ? 38.6 : 31.5, H: big ? 23.6 : 14.2 }; }
  PL.def({
    type: 'lcd', name: 'Écran LCD 16×2 / 20×4', cat: 'Afficheurs', ref: 'LCD', pkg: 'Module HD44780 80 × 36 mm (16×2) ou 98 × 60 mm (20×4)',
    desc: 'Afficheur à cristaux liquides (contrôleur HD44780). Version parallèle (16 broches, bibliothèque LiquidCrystal : RS, E, D4-D7 ; V0 règle le contraste : potentiomètre 10 kΩ ou V0 à la masse ; A/K = rétroéclairage), version I2C avec module PCF8574 (4 broches, bibliothèque LiquidCrystal_I2C, adresse 0x27 ou 0x3F) ou Grove LCD RGB (bibliothèque rgb_lcd).',
    props: [{ k: 'iface', label: 'Liaison', def: 'i2c', kind: 'select', options: ['i2c', 'parallel', 'grove'], fmt: function (v) { return v === 'i2c' ? 'I2C (module PCF8574, 4 broches)' : v === 'grove' ? 'Grove LCD RGB (I2C)' : 'parallèle (16 broches)'; } },
      { k: 'addr', label: 'Adresse I2C', def: 0x27, kind: 'select', options: [0x27, 0x3F], fmt: function (v) { return '0x' + v.toString(16).toUpperCase(); } },
      { k: 'size', label: 'Format', def: '16x2', kind: 'select', options: ['16x2', '20x4'], fmt: function (v) { return v === '16x2' ? '16 caractères × 2 lignes' : '20 caractères × 4 lignes'; } },
      { k: 'color', label: 'Rétroéclairage', def: 'bleu', kind: 'select', options: ['bleu', 'vert', 'blanc'] }],
    pinNames: function (p) { return p.iface === 'parallel' ? LCDPAR : ['GND', 'VCC', 'SDA', 'SCL']; },
    bb: {
      pins: function (p) { var r = []; if (p.iface === 'parallel') { for (var i = 0; i < 16; i++) r.push([i, 0]); } else { for (var j = 0; j < 4; j++) r.push([j, 0]); } return r; },
      bbox: function (p) { var D = lcdDims(p); return [-1, -D.H - 0.5, D.W - 1, 0.6]; },
      draw: function (p, st) {
        var D = lcdDims(p), L = st && st.lcd, pw = st && st.pw, x0 = -1, y0 = -D.H - 0.5, s = '';
        s += S.rect(x0, y0, D.W, D.H, '#2a7a3a', '#1c5a29', 0.06, 0.2);
        [[x0 + 1, y0 + 1], [x0 + D.W - 1, y0 + 1], [x0 + 1, y0 + D.H - 1], [x0 + D.W - 1, y0 + D.H - 1]].forEach(function (h) { s += S.circ(h[0], h[1], 0.55, '#e8e8e8', '#155', 0.05); });
        var bx = x0 + 2.3, by = y0 + 2.2, bw = D.W - 4.6, bh = D.H - 5.0;
        s += S.rect(bx, by, bw, bh, '#111', '#000', 0.05, 0.15);
        var C = LCDBL[p.color] || LCDBL.bleu, bl = pw && (p.iface === 'parallel' ? st.blOn : (!L || L.bl));
        var bgc = bl ? C[0] : '#3a4a2a';
        if (L && L.rgb && p.iface === 'grove' && pw) bgc = 'rgb(' + Math.round(40 + L.rgb[0] * 0.84) + ',' + Math.round(40 + L.rgb[1] * 0.84) + ',' + Math.round(40 + L.rgb[2] * 0.84) + ')';
        var sx = bx + 0.6, sy = by + 0.6, sw = bw - 1.2, sh = bh - 1.2;
        s += S.rect(sx, sy, sw, sh, bgc, null, 0, 0.05);
        var cw = sw / D.cols, ch = sh / D.rows, dot = Math.min(cw / 6.2, ch / 9.2) * 0.86, pitch = dot / 0.86;
        var ink = p.color === 'bleu' ? (bl ? '#eef4ff' : '#9fb0d8') : '#10200a', faint = p.color === 'bleu' ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
        var contrast = st && st.contrast !== undefined ? st.contrast : 1;
        var dpath = '', fpath = '';
        for (var r = 0; r < D.rows; r++) for (var c = 0; c < D.cols; c++) {
          var cx = sx + c * cw + (cw - 5 * pitch) / 2, cy = sy + r * ch + (ch - 8 * pitch) / 2;
          fpath += 'M' + n(cx) + ' ' + n(cy) + 'h' + n(5 * pitch - (pitch - dot)) + 'v' + n(8 * pitch - (pitch - dot)) + 'h' + n(-(5 * pitch - (pitch - dot))) + 'z';
          if (!pw) continue;
          if (!L) { if (r === 0 && contrast > 0.2) dpath += cgPath([31, 31, 31, 31, 31, 31, 31, 31], cx, cy, dot, pitch); continue; } // écran non initialisé : pavés sur la 1re ligne
          if (!L.disp) continue;
          var code = (L.buf[r] || [])[((c + L.shift) % 40 + 40) % 40] || 32;
          if (code < 8 || (code >= 8 && code < 16)) dpath += cgPath(L.cg[code & 7] || [], cx, cy, dot, pitch);
          else if (code === 13 || code === 10) dpath += cgPath([31, 17, 21, 17, 21, 17, 31, 0], cx, cy, dot, pitch);
          else if (code !== 32) dpath += glyphPath(code === 0xDF ? 248 : code, cx, cy, dot, pitch);
          if (L.cur && L.cx === c + L.shift && L.cy === r) dpath += 'M' + n(cx) + ' ' + n(cy + 7 * pitch) + 'h' + n(5 * pitch) + 'v' + n(dot) + 'h' + n(-5 * pitch) + 'z';
          if (L.blink && L.cx === c + L.shift && L.cy === r && (Math.floor((typeof performance !== 'undefined' ? performance.now() : 0) / 500) % 2)) dpath += cgPath([31, 31, 31, 31, 31, 31, 31, 31], cx, cy, dot, pitch);
        }
        s += S.path(fpath, faint, null, 0);
        if (dpath) s += S.path(dpath, ink, null, 0, contrast < 1 ? ' opacity="' + Math.max(0.05, contrast).toFixed(2) + '"' : '');
        if (p.iface === 'parallel') {
          for (var i = 0; i < 16; i++) { s += S.rect(i - 0.35, -0.75, 0.7, 0.6, '#d4b25a', null, 0) + S.text(i, -1.3, LCDPAR[i], 0.32, '#fff', 'middle', 0, ' transform="rotate(-90 ' + i + ' -1.3)"'); }
        } else {
          s += S.rect(-0.6, -2.2, 4.2, 2.0, p.iface === 'grove' ? '#e8e8e8' : '#1d3a8a', '#000', 0.04, 0.1) + S.text(1.5, -1.5, p.iface === 'grove' ? 'Grove' : 'PCF8574', 0.36, p.iface === 'grove' ? '#333' : '#fff');
          ['GND', 'VCC', 'SDA', 'SCL'].forEach(function (nm, j) { s += S.rect(j - 0.3, -0.5, 0.6, 0.5, '#222', null, 0) + S.text(j, -0.9, nm, 0.28, p.iface === 'grove' ? '#333' : '#fff'); });
          s += S.text(x0 + D.W - 3, y0 + D.H - 0.8, '0x' + (p.iface === 'grove' ? '3E' : (+p.addr).toString(16).toUpperCase()), 0.5, '#d8f0d8');
        }
        return s;
      }
    },
    sch: { pins: function (p) { var nn = p.iface === 'parallel' ? 16 : 4, r = []; for (var i = 0; i < nn; i++) r.push([i * 2, 6]); return r; },
      bbox: function (p) { var nn = p.iface === 'parallel' ? 16 : 4; return [-1.5, -1, Math.max(12, nn * 2), 6]; },
      draw: function (p, st, part) {
        var nn = p.iface === 'parallel' ? 16 : 4, W = Math.max(12, nn * 2 + 0.5), s = S.rect(-1.5, -1, W, 5, '#fffdf2', INK, 0.12) + S.rect(-0.5, -0.2, W - 2, 2.2, '#dfe9c8', INK, 0.08);
        s += S.text(W / 2 - 1.5, 0.9, 'LCD ' + (p.size || '16x2') + (p.iface !== 'parallel' ? ' I2C' : ''), 0.7, '#333');
        var names = PL.LIB.lcd.pinNames(p);
        for (var i = 0; i < nn; i++) s += S.line(i * 2, 4, i * 2, 6, INK, 0.1) + S.text(i * 2, 3.3, names[i], 0.5, '#333', 'middle');
        return s + S.text(-1.5, -1.6, part.ref, 0.85, '#1a4f9c', 'start', 0, ' font-weight="600"');
      } },
    pcb: FP(function (p) { if (p.iface === 'parallel') { var f = fp.inline(16, 2.54, 'Afficheur LCD 16 broches (pas 2,54 mm)'); var big = p.size === '20x4'; f.silk += sr(-6, -34, big ? 98 : 80, big ? 60 : 36); f.bbox = [-6.3, -34.3, (big ? 92 : 74) + 0.3, 2]; return f; } var g = fp.inline(4, 2.54, 'Module LCD I2C (4 broches)'); g.silk += sr(-4, -34, 80, 36); g.bbox = [-4.3, -34.3, 76.3, 2]; return g; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st, par = p.iface === 'parallel';
      var G = nd[0], VCC = nd[1];
      if (par) {
        var A = nd[14], K = nd[15];
        ctx.add({ stamp: function (Sx) { Sx.g(VCC, G, 1 / 3300); Sx.nl([A, K], function (v) { var u = v[0] - v[1], i = softplus(u - 2.9, 0.05) / 15; return [i, -i]; }); Sx.g(nd[2], G, 1e-9); },
          post: function (V) { var vdd = V(VCC) - V(G); st.pw = vdd > 4; if (!st.pw) st.lcd = null; var u = V(A) - V(K); st.blOn = u > 3.1; st.blI = softplus(u - 2.9, 0.05) / 15; var v0 = V(nd[2]) - V(G); st.contrast = Math.max(0, Math.min(1, (vdd - 0.6 - v0) / (vdd - 1.6))); if (st.blI > 0.08 && !st.blWarn) { st.blWarn = 1; ctx.warn('LCD ' + ctx.part.ref + ' : le rétroéclairage consomme ' + PL.fmt(st.blI, 'A') + ' : ajoutez une résistance de 220 Ω en série avec A'); } } });
        regDev(ctx, nd, 'lcd', { rs: 3, e: 5, d4: 10, d5: 11, d6: 12, d7: 13, vcc: 1, gnd: 0 }, { i2c: false, iface: function () { return 'parallel'; }, size: function () { var D = lcdDims(p); return [D.cols, D.rows]; } });
      } else {
        var SDA = nd[2], SCL = nd[3];
        ctx.add({ stamp: function (Sx) { Sx.g(VCC, G, st.lcd && st.lcd.bl ? 1 / 200 : 1 / 2500); Sx.g(SDA, VCC, 1 / 4700); Sx.g(SCL, VCC, 1 / 4700); },
          post: function (V) { st.pw = V(VCC) - V(G) > 2.7; st.contrast = 1; if (!st.pw) st.lcd = null; } });
        regDev(ctx, nd, 'lcd', { gnd: 0, vcc: 1, sda: 2, scl: 3 }, { i2c: true, addr: function () { return p.iface === 'grove' ? 0x3E : +p.addr; }, iface: function () { return p.iface; }, size: function () { var D = lcdDims(p); return [D.cols, D.rows]; } });
      }
      if (!st.pw) st.lcd = null;
    }
  });

  // ---------------------------------------------------------------- écran OLED SSD1306 128×64 I2C
  PL.def({
    type: 'oled', name: 'Écran OLED 0,96" SSD1306 (I2C)', cat: 'Afficheurs', ref: 'OLED', pkg: 'Module 27 × 27 mm, 128 × 64 pixels, 4 broches pas 2,54 mm',
    desc: 'Petit écran OLED monochrome 128 × 64 pixels piloté par le contrôleur SSD1306 en I2C (adresse 0x3C, parfois 0x3D). Bibliothèques Adafruit_SSD1306 + Adafruit_GFX : display.begin(SSD1306_SWITCHCAPVCC, 0x3C), clearDisplay(), setTextSize(), setCursor(), print(), drawLine()… puis display() pour afficher.',
    props: [{ k: 'addr', label: 'Adresse I2C', def: 0x3C, kind: 'select', options: [0x3C, 0x3D], fmt: function (v) { return '0x' + v.toString(16).toUpperCase(); } },
      { k: 'color', label: 'Couleur', def: 'blanc', kind: 'select', options: ['blanc', 'bleu', 'jaune/bleu'] }],
    pinNames: function () { return ['GND', 'VCC', 'SCL', 'SDA']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0], [2, 0], [3, 0]]; },
      bbox: function () { return [-3.8, -11.2, 7.2, 0.6]; },
      draw: function (p, st) {
        var s = S.rect(-3.8, -11.2, 11, 11, '#1f4f9a', '#143a74', 0.06, 0.3);
        [[-3.1, -10.5], [6.5, -10.5], [-3.1, -0.9], [6.5, -0.9]].forEach(function (h) { s += S.circ(h[0], h[1], 0.4, '#e8e8e8', '#123', 0.04); });
        var x0 = -3.3, y0 = -8.8, w = 10, h = 5.4;
        s += S.rect(x0 - 0.2, y0 - 0.6, w + 0.4, h + 1.4, '#0c0c0c', '#333', 0.05, 0.1);
        var fb = st && st.pw && st.fb, fw = (st && st.fw) || 128, fh = (st && st.fh) || 64, px = w / fw, pyy = h / (fh === 32 ? 64 : fh) * (fh === 32 ? 2 : 1);
        if (fb) {
          var off = st.scroll ? Math.floor((typeof performance !== 'undefined' ? performance.now() : 0) / 40) * st.scroll : 0, d1 = '', d2 = '';
          for (var y = 0; y < fh; y++) {
            var run = -1;
            for (var x = 0; x <= fw; x++) {
              var on = x < fw && (fb[y * fw + (((x - off) % fw) + fw) % fw] ? 1 : 0) ^ (st.inv ? 1 : 0);
              if (on && run < 0) run = x;
              if (!on && run >= 0) { var seg = 'M' + n(x0 + run * px) + ' ' + n(y0 + y * pyy) + 'h' + n((x - run) * px) + 'v' + n(pyy * 0.92) + 'h' + n(-(x - run) * px) + 'z'; if (p.color === 'jaune/bleu' && y < 16) d1 += seg; else d2 += seg; run = -1; }
            }
          }
          var col = p.color === 'bleu' ? '#6fc8ff' : (p.color === 'jaune/bleu' ? '#5fc0ff' : '#f2f6ff');
          if (d1) s += S.path(d1, '#ffd84a', null, 0);
          if (d2) s += S.path(d2, col, null, 0, st.dim ? ' opacity="0.6"' : '');
        }
        ['GND', 'VCC', 'SCL', 'SDA'].forEach(function (nm, j) { s += S.circ(j, 0, 0.3, '#e3c25a', '#a8862a', 0.04) + S.text(j, -0.75, nm, 0.32, '#fff'); });
        s += S.text(1.5, -9.9, 'OLED 0x' + (+p.addr).toString(16).toUpperCase(), 0.42, '#cfe0ff');
        return s;
      }
    },
    sch: schBox({ l: [1, 0], r: [3, 2] }, 'OLED SSD1306', 8),
    pcb: FP(function () { var f = fp.inline(4, 2.54, 'Module OLED 0,96" I2C (4 broches)'); f.silk += sr(-9.6, -26, 27, 27.5); f.bbox = [-9.9, -26.3, 17.7, 1.8]; return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st, G = nd[0], VCC = nd[1];
      ctx.add({ stamp: function (Sx) { Sx.g(VCC, G, 1 / 250); Sx.g(nd[2], VCC, 1 / 10000); Sx.g(nd[3], VCC, 1 / 10000); }, post: function (V) { st.pw = V(VCC) - V(G) > 2.8; if (!st.pw) st.fb = null; if (V(VCC) - V(G) > 6) ctx.warn('OLED ' + ctx.part.ref + ' : plus de 6 V sur VCC, l’écran va griller (3,3 ou 5 V)'); } });
      regDev(ctx, nd, 'oled', { gnd: 0, vcc: 1, scl: 2, sda: 3 }, { i2c: true, addr: function () { return +p.addr; } });
    }
  });

  // ---------------------------------------------------------------- capteur DHT11 / DHT22
  PL.def({
    type: 'dht', name: 'Capteur DHT11 / DHT22 (température, humidité)', cat: 'Capteurs', ref: 'U', pkg: 'Boîtier 4 broches pas 2,54 mm (15,5 × 12 mm)',
    desc: 'Capteur numérique de température et d’humidité à 1 fil. DHT11 (bleu) : 0-50 °C ±2 °C, 20-90 % ; DHT22 / AM2302 (blanc) : −40 à 80 °C ±0,5 °C. Broches : VCC, DATA, NC, GND. Bibliothèque DHT : DHT dht(broche, DHT22); dht.begin(); dht.readTemperature(). Réglez la température et l’humidité dans l’inspecteur pendant la simulation.',
    props: [{ k: 'type', label: 'Modèle', def: 22, kind: 'select', options: [11, 22], fmt: function (v) { return v === 11 ? 'DHT11 (bleu)' : 'DHT22 / AM2302 (blanc)'; } },
      { k: 'T', label: 'Température', def: 22, kind: 'slider', min: -20, max: 60, step: 0.1, live: true, fmt: function (v) { return (+v).toFixed(1) + ' °C'; } },
      { k: 'H', label: 'Humidité', def: 45, kind: 'slider', min: 0, max: 100, step: 1, live: true, fmt: function (v) { return v + ' %'; } }],
    pinNames: function () { return ['VCC', 'DATA', 'NC', 'GND']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0], [2, 0], [3, 0]]; },
      bbox: function () { return [-0.9, -6.6, 3.9, 0.3]; },
      draw: function (p) {
        var c = p.type === 11 ? '#3b8fd9' : '#f1f1f1', e = p.type === 11 ? '#2a6aa5' : '#bbb', s = '';
        for (var i = 0; i < 4; i++) s += S.lead(i, 0, i, -1.2);
        s += S.rect(-0.9, -6.6, 4.8, 5.5, c, e, 0.06, 0.25);
        for (var y = 0; y < 4; y++) for (var x = 0; x < 4; x++) s += S.rect(-0.45 + x * 1.0, -6.1 + y * 0.9, 0.7, 0.55, p.type === 11 ? '#2563a0' : '#d4d4d4', null, 0, 0.1);
        s += S.text(1.5, -1.6, p.type === 11 ? 'DHT11' : 'DHT22', 0.48, p.type === 11 ? '#fff' : '#333', 'middle', 0, ' font-weight="bold"');
        return s + S.text(1.5, 0.6, (+p.T).toFixed(1) + '°C ' + p.H + '%', 0.42, '#555');
      }
    },
    sch: schBox({ l: [0, 3], r: [1, 2] }, 'DHT', 6),
    pcb: FP(function () { var f = fp.inline(4, 2.54, 'DHT11/DHT22 (4 broches pas 2,54 mm)'); f.silk += sr(-2.3, -14, 12.4, 15.5); f.bbox = [-2.6, -14.3, 10.4, 1.8]; return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.add({ stamp: function (Sx) { Sx.g(nd[0], nd[3], 1 / 5000); Sx.g(nd[1], nd[3], 1e-9); }, post: function (V) { var u = V(nd[0]) - V(nd[3]); st.pw = u > 3; if (u > 6) ctx.warn('DHT ' + ctx.part.ref + ' : plus de 6 V, le capteur va griller'); } });
      regDev(ctx, nd, 'dht', { vcc: 0, data: 1, gnd: 3 }, { type: function () { return +p.type; }, temp: function () { var T = +p.T; return +p.type === 11 ? Math.max(0, Math.min(50, T)) : T; }, hum: function () { var H = +p.H; return +p.type === 11 ? Math.max(20, Math.min(90, H)) : H; } });
    },
    meas: function (st, p) { return [['Température', (+p.T).toFixed(1) + ' °C'], ['Humidité', p.H + ' %']]; }
  });

  // ---------------------------------------------------------------- sonde DS18B20 (1-Wire)
  PL.def({
    type: 'ds18b20', name: 'Sonde de température DS18B20 (1-Wire)', cat: 'Capteurs', ref: 'U', pkg: 'TO-92 (pas 2,54 mm)',
    desc: 'Thermomètre numérique 1-Wire (−55 à +125 °C, ±0,5 °C, 9 à 12 bits). Broches : GND, DQ (données), VDD. Une résistance de tirage de 4,7 kΩ entre DQ et VDD est obligatoire. Plusieurs sondes peuvent partager la même broche. Bibliothèques OneWire + DallasTemperature (ou DS18B20).',
    props: [{ k: 'T', label: 'Température', def: 21.5, kind: 'slider', min: -55, max: 125, step: 0.5, live: true, fmt: function (v) { return (+v).toFixed(1) + ' °C'; } }],
    pinNames: function () { return ['GND', 'DQ', 'VDD']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0], [2, 0]]; }, bbox: function () { return [-0.7, -3.2, 2.7, 0.3]; },
      draw: function (p) { return S.lead(0, 0, 0, -1) + S.lead(1, 0, 1, -1) + S.lead(2, 0, 2, -1) + S.path('M-0.7 -1 L2.7 -1 L2.7 -2.1 A1.7 1.4 0 0 0 -0.7 -2.1 Z', '#222', '#000', 0.05) + S.text(1, -1.75, 'DS18B20', 0.34, '#ddd') + S.text(1, 0.75, (+p.T).toFixed(1) + ' °C', 0.4, '#555'); } },
    sch: schBox({ l: [2, 0], r: [1] }, 'DS18B20', 6),
    pcb: FP(function () { var f = fp.to92(); f.name = 'TO-92 (DS18B20)'; return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.add({ stamp: function (Sx) { Sx.g(nd[2], nd[0], 1 / 50000); Sx.g(nd[1], nd[0], 1e-9); }, post: function (V) { var u = V(nd[2]) - V(nd[0]); st.pw = u > 2.8; if (u > 6) ctx.warn('DS18B20 ' + ctx.part.ref + ' : plus de 6 V, la sonde va griller'); } });
      regDev(ctx, nd, 'ds18b20', { gnd: 0, dq: 1, vdd: 2 }, { temp: function () { return +p.T; } });
    },
    meas: function (st, p) { return [['Température', (+p.T).toFixed(1) + ' °C']]; }
  });

  // ---------------------------------------------------------------- capteur AHT10 (I2C)
  PL.def({
    type: 'aht10', name: 'Capteur AHT10 (température, humidité, I2C)', cat: 'Capteurs', ref: 'U', pkg: 'Module 16 × 11 mm, 4 broches pas 2,54 mm',
    desc: 'Capteur de température et d’humidité ASAIR AHT10 en I2C (adresse 0x38). Broches VIN, GND, SCL, SDA. Bibliothèque AHT10 : AHT10 capteur(AHT10_ADDRESS_0X38); capteur.begin(); capteur.readTemperature().',
    props: [{ k: 'addr', label: 'Adresse I2C', def: 0x38, kind: 'select', options: [0x38, 0x39], fmt: function (v) { return '0x' + v.toString(16).toUpperCase(); } },
      { k: 'T', label: 'Température', def: 23, kind: 'slider', min: -40, max: 85, step: 0.1, live: true, fmt: function (v) { return (+v).toFixed(1) + ' °C'; } },
      { k: 'H', label: 'Humidité', def: 50, kind: 'slider', min: 0, max: 100, step: 1, live: true, fmt: function (v) { return v + ' %'; } }],
    pinNames: function () { return ['VIN', 'GND', 'SCL', 'SDA']; },
    bb: { pins: function () { return [[0, 0], [1, 0], [2, 0], [3, 0]]; }, bbox: function () { return [-1, -5, 4, 0.6]; },
      draw: function (p) { var s = S.rect(-1, -5, 5, 4.6, '#6a2a8a', '#4a1a66', 0.06, 0.2) + S.rect(0.6, -3.9, 1.8, 1.4, '#ddd', '#888', 0.04, 0.05) + S.text(1.5, -4.4, 'AHT10', 0.42, '#fff'); ['VIN', 'GND', 'SCL', 'SDA'].forEach(function (nm, j) { s += S.circ(j, 0, 0.3, '#e3c25a', '#a8862a', 0.04) + S.text(j, -0.75, nm, 0.28, '#fff'); }); return s + S.text(1.5, 1.2, (+p.T).toFixed(1) + '°C ' + p.H + '%', 0.42, '#555'); } },
    sch: schBox({ l: [0, 1], r: [3, 2] }, 'AHT10', 6),
    pcb: FP(function () { var f = fp.inline(4, 2.54, 'Module AHT10 (4 broches)'); f.silk += sr(-2.5, -11, 12.6, 12.5); f.bbox = [-2.8, -11.3, 10.4, 1.8]; return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.add({ stamp: function (Sx) { Sx.g(nd[0], nd[1], 1 / 20000); Sx.g(nd[2], nd[0], 1 / 10000); Sx.g(nd[3], nd[0], 1 / 10000); }, post: function (V) { st.pw = V(nd[0]) - V(nd[1]) > 1.8; } });
      regDev(ctx, nd, 'aht10', { vcc: 0, gnd: 1, scl: 2, sda: 3 }, { i2c: true, addr: function () { return +p.addr; }, temp: function () { return +p.T; }, hum: function () { return +p.H; } });
    },
    meas: function (st, p) { return [['Température', (+p.T).toFixed(1) + ' °C'], ['Humidité', p.H + ' %']]; }
  });

  // ---------------------------------------------------------------- servomoteur SG90
  PL.def({
    type: 'servo', name: 'Servomoteur SG90', cat: 'Actionneurs', ref: 'M', pkg: 'Servo 9 g, connecteur femelle 3 points pas 2,54 mm',
    desc: 'Petit servomoteur (0 à 180°) commandé par une impulsion toutes les 20 ms : 0,5 ms → 0°, 1,5 ms → 90°, 2,4 ms → 180°. Fils : marron = GND, rouge = +5 V, orange = commande. Bibliothèque Servo : monServo.attach(9); monServo.write(90);. Alimentez-le en 5 V (il consomme jusqu’à 500 mA en mouvement).',
    props: [],
    pinNames: function () { return ['GND (marron)', '+5 V (rouge)', 'Commande (orange)']; },
    bb: {
      pins: function () { return [[0, 0], [1, 0], [2, 0]]; },
      bbox: function () { return [-3.5, -11.5, 7.5, 0.6]; },
      draw: function (p, st) {
        var s = S.path('M0 0 C0 -2 0.2 -3 0.4 -4', 'none', '#6b3a1a', 0.18) + S.path('M1 0 C1 -2 0.8 -3 0.8 -4', 'none', '#d22', 0.18) + S.path('M2 0 C2 -2 1.6 -3 1.2 -4', 'none', '#f08c00', 0.18);
        s += S.rect(-0.5, -0.6, 3, 0.9, '#111', null, 0, 0.1);
        s += S.rect(-2.2, -9.6, 5.8, 5.8, '#2b6fd6', '#1c4e9c', 0.06, 0.2) + S.rect(-3.4, -8.8, 8.2, 0.7, '#2b6fd6', '#1c4e9c', 0.05, 0.1);
        s += S.text(0.7, -5, 'SG90', 0.5, '#fff', 'middle', 0, ' font-weight="bold"');
        var a = st && st.ang !== undefined ? st.ang : 90, rad = (a - 90) * Math.PI / 180, cx = -0.3, cy = -8.0, L = 3.2;
        s += S.circ(cx, cy, 1.0, '#eee', '#aaa', 0.06);
        var ex = cx + L * Math.sin(rad), ey = cy - L * Math.cos(rad);
        s += S.line(cx, cy, ex, ey, '#f4f4f4', 0.9) + S.line(cx, cy, ex, ey, '#cfcfcf', 0.05) + S.circ(ex, ey, 0.45, '#f4f4f4', '#bbb', 0.05) + S.circ(cx, cy, 0.3, '#888', null, 0);
        return s + S.text(3.4, -10.4, Math.round(a) + '°', 0.55, '#1c4e9c');
      }
    },
    sch: { pins: function () { return [[-2, 2], [-2, 0], [-2, -2]]; }, bbox: function () { return [-2, -3, 4, 3]; },
      draw: function (p, st, part) { return S.circ(1, 0, 2, '#fffdf2', INK, 0.12) + S.text(1, 0, 'M', 1.1, '#333') + S.line(-2, -2, -0.6, -1.2, INK, 0.1) + S.line(-2, 0, -1, 0, INK, 0.1) + S.line(-2, 2, -0.6, 1.2, INK, 0.1) + S.text(1, -2.6, part.ref + ' servo', 0.8, '#1a4f9c', 'middle', 0, ' font-weight="600"'); } },
    pcb: FP(function () { var f = fp.inline(3, 2.54, 'Connecteur servo 3 points (pas 2,54 mm)'); return f; }),
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      if (st.ang === undefined) st.ang = 90;
      ctx.add({
        stamp: function (Sx) { Sx.g(nd[1], nd[0], st.moving ? 1 / 25 : 1 / 500); Sx.g(nd[2], nd[0], 1 / 1e5); },
        post: function (V, t, dt) {
          var u = V(nd[1]) - V(nd[0]); st.pw = u > 4;
          if (u > 7) ctx.warn('Servo ' + ctx.part.ref + ' : plus de 7 V, le servomoteur va griller');
          if (st.pw && st.cmdUs) {
            var tgt = Math.max(0, Math.min(180, (st.cmdUs - 544) * 180 / (2400 - 544))), step = 600 * dt; // 0,1 s / 60°
            st.moving = Math.abs(tgt - st.ang) > 0.5;
            st.ang += Math.max(-step, Math.min(step, tgt - st.ang));
          } else st.moving = false;
        }
      });
      regDev(ctx, nd, 'servo', { gnd: 0, vcc: 1, sig: 2 }, {});
    },
    meas: function (st) { return [['Angle', Math.round(st.ang || 0) + '°'], ['État', st.pw ? (st.moving ? 'en mouvement' : 'à l’arrêt') : 'non alimenté']]; }
  });

  // ================================================================ INSTRUMENTS
  PL.def({
    type: 'multimeter', name: 'Multimètre', cat: 'Instruments', ref: 'XM', views: { bb: true, sch: true }, noBOM: true,
    desc: 'Multimètre numérique. Voltmètre : en parallèle. Ampèremètre : en série (dans le circuit). Ohmmètre : composant hors tension. Reliez les bornes COM et V/Ω/mA avec des fils.',
    props: [{ k: 'mode', label: 'Calibre', def: 'V', kind: 'select', options: ['V', 'A', 'Ω'], live: true, fmt: function (v) { return { V: 'Voltmètre (V continu)', A: 'Ampèremètre (A continu)', 'Ω': 'Ohmmètre (Ω)' }[v]; } }],
    pinNames: function () { return ['COM', 'V/Ω/A']; },
    bb: {
      pins: function () { return [[0, 0], [3, 0]]; }, bbox: function () { return [-1.7, -10.2, 4.7, 0.6]; },
      draw: function (p, st) {
        var txt = st && st.reading !== undefined ? st.reading : '----';
        var a = { V: -40, A: 40, 'Ω': 0 }[p.mode] * Math.PI / 180;
        return S.rect(-1.6, -10.1, 6.2, 10.6, '#f2c200', '#9a7b00', 0.07, 0.5) + S.rect(-1.1, -9.6, 5.2, 9.6, '#2b2b2b', null, 0, 0.3) +
          S.rect(-0.7, -9.1, 4.4, 2.2, '#b9c9a8', '#555', 0.05, 0.15) + S.text(1.5, -8, txt, 0.95, '#111', 'middle', 0, ' font-family="monospace" font-weight="bold"') +
          S.circ(1.5, -4.6, 1.35, '#3a3a3a', '#111', 0.05) + S.line(1.5, -4.6, 1.5 + 1.1 * Math.sin(a), -4.6 - 1.1 * Math.cos(a), '#eee', 0.18) +
          S.text(0.1, -6.2, 'V', 0.5, '#fff') + S.text(1.5, -6.3, 'Ω', 0.5, '#fff') + S.text(2.9, -6.2, 'A', 0.5, '#fff') +
          S.circ(0, 0, 0.42, '#111', '#555', 0.08) + S.circ(3, 0, 0.42, '#c22', '#800', 0.08) + S.text(0, -1.1, 'COM', 0.42, '#fff') + S.text(3, -1.1, 'VΩA', 0.42, '#fff');
      }
    },
    sch: {
      pins: function () { return [[-3, 0], [3, 0]]; }, bbox: function () { return [-3, -1.6, 3, 2.2]; },
      draw: function (p, st, part, r) { return S.line(-3, 0, -1, 0, INK, 0.1) + S.line(1, 0, 3, 0, INK, 0.1) + S.circ(0, 0, 1, '#fff', INK, 0.12) + S.text(0, 0.05, p.mode, 1, INK, 'middle', r, ' font-weight="bold"') + S.text(0, 1.6, (st && st.reading) || part.ref, 0.75, '#1a4f9c', 'middle', r) + S.text(-2.2, -0.5, 'COM', 0.5, '#888', 'middle', r); }
    },
    sim: function (ctx, p, nd) {
      var st = ctx.st;
      ctx.add({
        stamp: function (Sx) {
          if (p.mode === 'V') Sx.g(nd[1], nd[0], 1e-7);
          else if (p.mode === 'A') { if (!st.fuse) Sx.g(nd[1], nd[0], 1 / 0.1); }
          else { Sx.g(nd[1], nd[0], 1e-9); Sx.cur(nd[0], nd[1], 1e-3); }
        },
        post: function (V) {
          var v = V(nd[1]) - V(nd[0]);
          if (p.mode === 'V') st.reading = (Math.abs(v) < 10 ? v.toFixed(3) : v.toFixed(2)) + ' V';
          else if (p.mode === 'A') {
            var i = st.fuse ? 0 : v / 0.1;
            if (Math.abs(i) > 10 && !st.fuse) { st.fuse = true; ctx.warn('Le fusible du multimètre ' + ctx.part.ref + ' a fondu : un ampèremètre se branche en série, jamais directement aux bornes d’une source !'); }
            st.reading = st.fuse ? 'FUSE' : (Math.abs(i) < 1 ? (i * 1000).toFixed(2) + ' mA' : i.toFixed(3) + ' A');
          } else {
            var R = v / 1e-3;
            st.reading = (R > 4e7 || R < 0) ? 'O.L' : (R >= 1e6 ? (R / 1e6).toFixed(2) + ' MΩ' : (R >= 1e3 ? (R / 1e3).toFixed(2) + ' kΩ' : R.toFixed(1) + ' Ω'));
          }
        }
      });
    },
    meas: function (st) { return [['Mesure', st.reading || '—']]; }
  });

  PL.def({
    type: 'scope', name: 'Oscilloscope 2 voies', cat: 'Instruments', ref: 'XS', views: { bb: true, sch: true }, noBOM: true,
    desc: 'Oscilloscope numérique : affiche la tension des voies 1 et 2 par rapport à sa masse en fonction du temps (panneau en bas de l’écran). Impédance d’entrée 1 MΩ.',
    props: [{ k: 'tdiv', label: 'Base de temps', unit: 's/div', def: 0.1, kind: 'select', options: [1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1], live: true, fmt: function (v) { return PL.fmt(v, 's') + '/div'; } },
      { k: 'vdiv', label: 'Sensibilité', unit: 'V/div', def: 2, kind: 'select', options: [0.1, 0.2, 0.5, 1, 2, 5, 10], live: true, fmt: function (v) { return PL.fmt(v, 'V') + '/div'; } }],
    pinNames: function () { return ['Voie 1', 'Voie 2', 'Masse']; },
    bb: {
      pins: function () { return [[0, 0], [2, 0], [4, 0]]; }, bbox: function () { return [-1.6, -8.2, 5.6, 0.6]; },
      draw: function (p, st) {
        var s = S.rect(-1.5, -8.1, 7, 8.6, '#5d6a77', '#333', 0.06, 0.3) + S.rect(-1.0, -7.6, 6, 4.6, '#0b1b12', '#222', 0.05);
        for (var i = 1; i < 10; i++) s += S.line(-1 + i * 0.6, -7.6, -1 + i * 0.6, -3, '#1d3a28', 0.02);
        for (i = 1; i < 8; i++) s += S.line(-1, -7.6 + i * 0.575, 5, -7.6 + i * 0.575, '#1d3a28', 0.02);
        if (st && st.buf && st.buf.length > 1) {
          var span = p.tdiv * 10, t1 = st.buf[st.buf.length - 1][0], t0 = t1 - span;
          [1, 2].forEach(function (ch) {
            var d = '';
            st.buf.forEach(function (q) { if (q[0] < t0) return; var x = -1 + 6 * (q[0] - t0) / span, y = -5.3 - q[ch] / p.vdiv * 0.575; y = Math.max(-7.6, Math.min(-3, y)); d += (d ? 'L' : 'M') + n(x) + ' ' + n(y); });
            if (d) s += S.path(d, 'none', ch === 1 ? '#ffe14a' : '#4adfff', 0.06);
          });
        }
        return s + S.circ(0, 0, 0.42, '#ffe14a', '#806d00', 0.08) + S.circ(2, 0, 0.42, '#4adfff', '#00708a', 0.08) + S.circ(4, 0, 0.42, '#111', '#555', 0.08) +
          S.text(0, -1.1, 'CH1', 0.45, '#fff') + S.text(2, -1.1, 'CH2', 0.45, '#fff') + S.text(4, -1.1, 'GND', 0.45, '#fff') + S.text(2, -2.3, 'OSCILLOSCOPE', 0.42, '#dde');
      }
    },
    sch: schBox({ l: [0, 1], b: [2], r: [] }, 'Oscillo', 6),
    sim: function (ctx, p, nd) {
      var st = ctx.st; st.buf = []; var last = -1;
      ctx.add({
        stamp: function (Sx) { Sx.g(nd[0], nd[2], 1e-6); Sx.g(nd[1], nd[2], 1e-6); },
        post: function (V, t) {
          var span = p.tdiv * 10;
          if (t - last >= span / 400) { last = t; st.buf.push([t, V(nd[0]) - V(nd[2]), V(nd[1]) - V(nd[2])]); }
          while (st.buf.length && st.buf[0][0] < t - span * 1.05) st.buf.shift();
          if (st.buf.length > 2000) st.buf.splice(0, st.buf.length - 2000);
          st.v1 = V(nd[0]) - V(nd[2]); st.v2 = V(nd[1]) - V(nd[2]);
        }
      });
    },
    meas: function (st) { return [['Voie 1', PL.fmt(st.v1, 'V')], ['Voie 2', PL.fmt(st.v2, 'V')]]; }
  });

  // ================================================================ CARTE PCB
  PL.def({
    type: 'pcbboard', name: 'Carte de circuit imprimé', cat: 'Circuit imprimé', ref: 'PCB', views: { pcb: true }, noRats: true, passive: true, noBOM: true,
    desc: 'Contour de la carte (FR-4, double face). Placez les empreintes dessus puis tracez les pistes.',
    props: [{ k: 'w', label: 'Largeur', unit: 'mm', def: 80, kind: 'value' }, { k: 'h', label: 'Hauteur', unit: 'mm', def: 50, kind: 'value' },
      { k: 'layers', label: 'Faces cuivrées', def: 2, kind: 'select', options: [2, 1], fmt: function (v) { return +v === 1 ? 'simple face (cuivre dessous)' : 'double face'; } }],
    pinNames: function () { return []; },
    pcb: { pins: function () { return []; }, pads: function () { return []; }, bbox: function (p) { return [0, 0, p.w, p.h]; },
      draw: function (p) { return S.rect(0, 0, p.w, p.h, '#1f5f2f', '#c9b458', 0.3, 1) + S.circ(3.5, 3.5, 1.6, '#123', '#c9b458', 0.3) + S.circ(p.w - 3.5, 3.5, 1.6, '#123', '#c9b458', 0.3) + S.circ(3.5, p.h - 3.5, 1.6, '#123', '#c9b458', 0.3) + S.circ(p.w - 3.5, p.h - 3.5, 1.6, '#123', '#c9b458', 0.3); } }
  });


  PL.def({
    type: 'via', name: 'Via', cat: '_', ref: 'V', views: { pcb: true }, noRats: true, passive: true, noBOM: true,
    desc: 'Trou métallisé reliant la piste du dessus à celle du dessous (Ø 0,9 mm, perçage 0,4 mm).',
    pinNames: function () { return ['via']; },
    pcb: { pins: function () { return [[0, 0]]; }, pads: function (p) { return p && p.strap ? [{ x: 0, y: 0, shape: 'circle', w: 1.8, h: 1.8, drill: 0.8 }] : [{ x: 0, y: 0, shape: 'circle', w: 0.9, h: 0.9, drill: 0.4 }]; }, bbox: function () { return [-0.45, -0.45, 0.45, 0.45]; }, draw: function () { return ''; }, info: function () { return 'Via Ø 0,9 mm, perçage 0,4 mm'; } }
  });

  // tri des catégories pour le bac à pièces
  PL.CATS = ['Plaques d’essai', 'Passifs', 'Semi-conducteurs', 'Optoélectronique', 'Transistors', 'Circuits intégrés', 'Logique', 'Alimentation', 'Interrupteurs', 'Actionneurs', 'Capteurs', 'Afficheurs', 'Microcontrôleurs', 'Connectique', 'Instruments', 'Circuit imprimé'];
})();
