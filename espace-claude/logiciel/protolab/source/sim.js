/* ProtoLab — simulateur : analyse nodale modifiée, Newton-Raphson, transitoire (Euler implicite) */
'use strict';
PL.E = {
  // Condensateur (modèle compagnon d'Euler implicite) avec contrôle de polarité / tension
  cap: function (ctx, a, b, getC, st, p, polar) {
    st.V = 0; st.I = 0;
    ctx.add({
      stamp: function (S) { if (st.burnt) return; var C = getC(); S.vr(a, b, st.V, S.dt / Math.max(1e-15, C)); },
      post: function (V, t, dt) {
        if (st.burnt) return;
        var v = V(a) - V(b), C = getC();
        st.I = C * (v - st.V) / dt; st.V = v;
        if (polar && v < -1.5) { st.burnt = true; ctx.warn('Le condensateur ' + ctx.part.ref + ' a explosé : il est branché à l’envers (' + PL.fmt(v, 'V') + '). Le + doit aller vers le potentiel le plus haut.'); }
        else if (Math.abs(v) > p.Vmax * 1.15) { st.burnt = polar; st.smoke = true; ctx.warn('Le condensateur ' + ctx.part.ref + ' subit ' + PL.fmt(Math.abs(v), 'V') + ' pour ' + p.Vmax + ' V max.'); }
      }
    });
  },
  // Inductance (Euler implicite)
  ind: function (ctx, a, b, getL, st) {
    st.I = 0;
    ctx.add({
      stamp: function (S) { var g = S.dt / Math.max(1e-12, getL()); S.g(a, b, g); S.cur(a, b, st.I); },
      post: function (V, t, dt) { st.I = st.I + dt / Math.max(1e-12, getL()) * (V(a) - V(b)); }
    });
  }
};

PL.Sim = function (prj) {
  this.prj = prj;
  this.t = 0;
  this.dt = 1e-4;
  this.state = {};
  this.messages = [];
  this._msgKeys = {};
  this.fail = 0;
  this.build();
};

PL.Sim.prototype.build = function () {
  var self = this, prj = this.prj, gc = PL.globalConn(prj);
  var rootIdx = {}, N = 0, els = [], grounds = [];
  this.nodeOfKey = {};
  this.simParts = [];
  this.unsim = {};
  this.devices = [];
  function nodeOf(key) {
    var r = gc.uf.find(key);
    if (rootIdx[r] === undefined) rootIdx[r] = N++;
    self.nodeOfKey[key] = rootIdx[r];
    return rootIdx[r];
  }
  prj.parts.forEach(function (part) {
    var d = PL.LIB[part.type];
    if (!d.sim) { if (d.nosim) self.unsim[part.id] = true; return; }
    var names = PL.pinNames(part), nd = [];
    for (var i = 0; i < names.length; i++) nd.push(nodeOf(part.id + ':' + i));
    var st = self.state[part.id] = {};
    var ctx = {
      part: part, st: st,
      add: function (e) { e.part = part; els.push(e); },
      node: function () { return N++; },
      ground: function (n, prio) { grounds.push([prio || 1, n]); },
      warn: function (m) { self.warn(part, m); },
      sim: self,
      dev: function (d) { d.part = part; d.st = d.st || st; self.devices.push(d); return d; },
      changed: function () { self.dirty = true; }
    };
    try { d.sim(ctx, part.props, nd); self.simParts.push(part); }
    catch (e) { self.warn(part, 'Erreur de modèle pour ' + part.ref + ' : ' + e.message); }
  });
  // masse : la référence de plus haute priorité, sinon le nœud 0
  grounds.sort(function (a, b) { return b[0] - a[0]; });
  var g = grounds.length ? grounds[0][1] : (N ? 0 : -1);
  this.N = N; this.ground = g; this.els = els;
  this.hasGround = grounds.length > 0;
  // correspondance nœud -> ligne de la matrice
  var M = new Int32Array(Math.max(1, N)), k = 0;
  for (var i = 0; i < N; i++) M[i] = (i === g) ? -1 : k++;
  this.M = M; this.n = k;
  this.V = new Float64Array(Math.max(1, N));
  this.A = new Float64Array(k * k);
  this.z = new Float64Array(k);
  this.hasNL = true;
  this.gc = gc; this.rootIdx = rootIdx;
  this.empty = (els.length === 0);
};

PL.Sim.prototype.warn = function (part, m) {
  var key = part.id + ':' + m.replace(/[−\-]?[\d][\d,.]*\s?[pnµmkMG]?/g, '#').slice(0, 60);
  if (this._msgKeys[key]) return;
  this._msgKeys[key] = 1;
  this.messages.push({ t: this.t, part: part.id, ref: part.ref, msg: m, sev: /grill|explos|claqu|fum|fondu|court-circuit|détruit/i.test(m) ? 'err' : 'warn' });
};

PL.Sim.prototype._stamper = function () {
  var self = this, A = this.A, z = this.z, M = this.M, n = this.n, Vv = this.V;
  var S = {
    dt: this.dt, t: this.t,
    g: function (a, b, G) {
      a = a < 0 ? -1 : M[a]; b = b < 0 ? -1 : M[b];
      if (a >= 0) A[a * n + a] += G;
      if (b >= 0) A[b * n + b] += G;
      if (a >= 0 && b >= 0) { A[a * n + b] -= G; A[b * n + a] -= G; }
    },
    inj: function (a, I) { a = a < 0 ? -1 : M[a]; if (a >= 0) z[a] += I; },
    vr: function (a, b, V, R) { var G = 1 / R; S.g(a, b, G); S.inj(a, V * G); S.inj(b, -V * G); },
    cur: function (a, b, I) { S.inj(a, -I); S.inj(b, I); },
    // source de courant commandée : injecte gm·(V(p) − V(m)) dans le nœud x
    vccs: function (x, p, m, gm) {
      x = x < 0 ? -1 : M[x]; p = p < 0 ? -1 : M[p]; m = m < 0 ? -1 : M[m];
      if (x < 0) return;
      if (p >= 0) A[x * n + p] -= gm;
      if (m >= 0) A[x * n + m] += gm;
    },
    nl: function (nodes, f) {
      var k = nodes.length, v0 = new Array(k), i, j;
      for (i = 0; i < k; i++) v0[i] = nodes[i] < 0 ? 0 : Vv[nodes[i]];
      var I0 = f(v0), J = [];
      for (j = 0; j < k; j++) {
        var h = 1e-6 * Math.max(1, Math.abs(v0[j]));
        var v1 = v0.slice(); v1[j] += h;
        var I1 = f(v1);
        for (i = 0; i < k; i++) { (J[i] = J[i] || [])[j] = (I1[i] - I0[i]) / h; }
      }
      for (i = 0; i < k; i++) {
        var ri = nodes[i] < 0 ? -1 : M[nodes[i]];
        if (ri < 0) continue;
        var acc = -I0[i];
        for (j = 0; j < k; j++) {
          var cj = nodes[j] < 0 ? -1 : M[nodes[j]];
          acc += J[i][j] * v0[j];
          if (cj >= 0) A[ri * n + cj] += J[i][j];
        }
        z[ri] += acc;
      }
    }
  };
  return S;
};

// Élimination de Gauss avec pivot partiel (en place)
PL.Sim.solve = function (A, z, n) {
  var x = new Float64Array(n), i, j, k;
  for (k = 0; k < n; k++) {
    var p = k, mx = Math.abs(A[k * n + k]);
    for (i = k + 1; i < n; i++) { var a = Math.abs(A[i * n + k]); if (a > mx) { mx = a; p = i; } }
    if (mx < 1e-18) { A[k * n + k] = 1e-12; continue; }
    if (p !== k) {
      for (j = k; j < n; j++) { var t = A[k * n + j]; A[k * n + j] = A[p * n + j]; A[p * n + j] = t; }
      var tz = z[k]; z[k] = z[p]; z[p] = tz;
    }
    var piv = A[k * n + k];
    for (i = k + 1; i < n; i++) {
      var f = A[i * n + k] / piv;
      if (f === 0) continue;
      for (j = k + 1; j < n; j++) A[i * n + j] -= f * A[k * n + j];
      z[i] -= f * z[k];
    }
  }
  for (i = n - 1; i >= 0; i--) {
    var s = z[i];
    for (j = i + 1; j < n; j++) s -= A[i * n + j] * x[j];
    x[i] = s / A[i * n + i];
  }
  return x;
};

PL.Sim.prototype.step = function () {
  var n = this.n, N = this.N, V = this.V, M = this.M, els = this.els;
  if (this.empty) { this.t += this.dt; return; }
  var S = this._stamper(), it, converged = false;
  var maxIt = 80;
  for (it = 0; it < maxIt; it++) {
    this.A.fill(0); this.z.fill(0);
    for (var e = 0; e < els.length; e++) if (els[e].stamp) els[e].stamp(S);
    for (var d = 0; d < n; d++) this.A[d * n + d] += 1e-9;
    var x = PL.Sim.solve(this.A, this.z, n);
    var maxd = 0, lim = it < 10 ? 5 : 2;
    for (var i = 0; i < N; i++) {
      var r = M[i];
      if (r < 0) { V[i] = 0; continue; }
      var nv = x[r];
      if (!isFinite(nv)) nv = 0;
      var dv = nv - V[i];
      if (dv > lim) dv = lim; else if (dv < -lim) dv = -lim;
      if (Math.abs(dv) > maxd) maxd = Math.abs(dv);
      V[i] += dv;
    }
    if (maxd < 1e-6 + 1e-6 * 10) { converged = true; break; }
  }
  if (!converged) this.fail++;
  this.iters = it;
  var self = this, t = this.t + this.dt;
  function Vf(k) { return k < 0 ? 0 : V[k]; }
  for (var e2 = 0; e2 < els.length; e2++) if (els[e2].post) els[e2].post(Vf, t, this.dt);
  this.t = t;
};

PL.Sim.prototype.run = function (seconds, budgetMs) {
  var t1 = this.t + seconds, start = Date.now(), steps = 0;
  while (this.t < t1 - 1e-12) {
    this.step(); steps++;
    if (budgetMs && (steps & 7) === 0 && Date.now() - start > budgetMs) break;
  }
  return steps;
};

// Tension d'une broche (pour l'info-bulle)
PL.Sim.prototype.pinV = function (key) {
  var k = this.rootIdx[this.gc.uf.find(key)];
  if (k === undefined) return undefined;
  return k < 0 ? 0 : this.V[k];
};
