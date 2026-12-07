/* ProtoLab — fichiers, exports (image, nomenclature, netlist, SPICE, Gerber) et démarrage */
'use strict';
App.io = (function () {
  var IO = {};
  function download(name, data, mime) {
    if (IO.nativeDownload) return IO.nativeDownload(name, data, mime);
    var blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function base() { return (App.prj.name || 'projet').replace(/[^\wÀ-ÿ\- ]+/g, '').trim().replace(/\s+/g, '_') || 'projet'; }

  // ---------------------------------------------------------------- ouvrir / enregistrer
  IO.save = function (asNew) {
    var data = JSON.stringify(App.prj, null, 1);
    if (window.showSaveFilePicker && (asNew || !App.fileHandle)) {
      window.showSaveFilePicker({ suggestedName: base() + '.protolab', types: [{ description: 'Projet ProtoLab', accept: { 'application/json': ['.protolab'] } }] })
        .then(function (h) { App.fileHandle = h; return write(h, data); }).catch(function (e) { if (e && e.name !== 'AbortError') { download(base() + '.protolab', data); } });
      return;
    }
    if (App.fileHandle) { write(App.fileHandle, data); return; }
    download(base() + '.protolab', data);
    App.ui.toast('Projet enregistré dans vos téléchargements.');
  };
  function write(h, data) { return h.createWritable().then(function (w) { return w.write(data).then(function () { return w.close(); }); }).then(function () { App.ui.toast('Projet enregistré : ' + h.name); }); }
  IO.load = function (text, name) {
    try {
      var p = JSON.parse(text);
      if (p.format !== 'protolab') throw new Error('ce n’est pas un projet ProtoLab');
      p.parts = p.parts.filter(function (q) { return PL.LIB[q.type]; });
      App.checkpoint(); App.setProject(p); App.ui.title(); App.ui.toast('Projet ouvert : ' + (name || p.name));
    } catch (e) { App.ui.toast('Impossible d’ouvrir le fichier : ' + e.message, 'err'); }
  };
  IO.open = function () {
    if (window.showOpenFilePicker) {
      window.showOpenFilePicker({ types: [{ description: 'Projet ProtoLab', accept: { 'application/json': ['.protolab', '.json'] } }] })
        .then(function (hs) { App.fileHandle = hs[0]; return hs[0].getFile(); }).then(function (f) { return f.text().then(function (t) { IO.load(t, f.name); }); })
        .catch(function (e) { if (e && e.name !== 'AbortError') $('fileIn').click(); });
      return;
    }
    $('fileIn').click();
  };

  // ---------------------------------------------------------------- images
  IO.exportImage = function (fmt) {
    var v = App.view, b = App.viewItemsBBox(v);
    if (!b) { App.ui.toast('La vue est vide.', 'warn'); return; }
    var pad = v === 'pcb' ? 3 : 1.5, s = PL.UNITPX[v] * 2;
    var cam = App.cam[v], saved = { x: cam.x, y: cam.y, z: cam.z };
    var W = (b[2] - b[0] + 2 * pad) * s, H = (b[3] - b[1] + 2 * pad) * s;
    cam.z = 2; cam.x = -(b[0] - pad) * s; cam.y = -(b[1] - pad) * s;
    var svgEl = $('canvas'), oldSel = App.sel, oldHover = App.hover; App.sel = []; App.hover = null;
    App.render();
    var inner = svgEl.innerHTML;
    cam.x = saved.x; cam.y = saved.y; cam.z = saved.z; App.sel = oldSel; App.hover = oldHover; App.render();
    var bg = { bb: '#ffffff', sch: '#ffffff', pcb: '#262626' }[v];
    inner = inner.replace(/<rect[^>]*fill="url\(#grid10\)"[^>]*\/>/, '');
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(W) + '" height="' + Math.round(H) + '" viewBox="0 0 ' + Math.round(W) + ' ' + Math.round(H) + '" font-family="DejaVu Sans, Arial, sans-serif"><rect width="100%" height="100%" fill="' + bg + '"/>' + inner + '</svg>';
    var name = base() + '_' + { bb: 'plaque', sch: 'schema', pcb: 'pcb' }[v];
    if (fmt === 'svg') { download(name + '.svg', svg, 'image/svg+xml'); return; }
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas'); c.width = Math.round(W); c.height = Math.round(H);
      c.getContext('2d').drawImage(img, 0, 0);
      c.toBlob(function (bl) { download(name + '.png', bl); });
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  // ---------------------------------------------------------------- typon / implantation
  var ARTNAME = { 'typon-bottom': 'typon_cuivre_dessous', 'typon-top': 'typon_cuivre_dessus_miroir', implant: 'implantation' };
  IO.exportArt = function (mode) {
    var svg = PL.pcbArtSVG(App.prj, mode);
    if (!svg) { App.ui.toast('Ajoutez d’abord une carte dans la vue Circuit imprimé.', 'warn'); return; }
    if (mode !== 'implant' && PL.ratsnest(App.prj, 'pcb').unrouted) App.ui.toast('Attention : des liaisons ne sont pas encore routées, le typon est incomplet.', 'warn');
    download(base() + '_' + ARTNAME[mode] + '.svg', svg, 'image/svg+xml');
  };
  IO.printArt = function (mode) {
    var svg = PL.pcbArtSVG(App.prj, mode);
    if (!svg) { App.ui.toast('Ajoutez d’abord une carte dans la vue Circuit imprimé.', 'warn'); return; }
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    var d = f.contentWindow.document;
    d.open(); d.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + PL.esc(App.prj.name) + '</title><style>@page{margin:10mm}body{margin:0}svg{display:block}</style></head><body>' + svg + '</body></html>'); d.close();
    setTimeout(function () { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(function () { f.remove(); }, 2000); }, 300);
    App.ui.toast('Dans la fenêtre d’impression, choisissez l’échelle 100 % (taille réelle) pour un typon à l’échelle 1:1.');
  };

  // ---------------------------------------------------------------- nomenclature
  function valueOf(p) {
    var d = PL.LIB[p.type], out = [];
    d.props.forEach(function (pr) {
      if (pr.kind === 'hidden' || pr.kind === 'nanoio' || pr.kind === 'slider' && pr.live) return;
      var v = p.props[pr.k];
      out.push(pr.kind === 'value' ? PL.fmt(v, pr.unit) : (pr.fmt ? pr.fmt(v) : (typeof v === 'number' && pr.unit ? PL.fmt(v, pr.unit) : v)));
    });
    return out.join(' ');
  }
  IO.bomCSV = function () {
    var groups = {};
    App.prj.parts.forEach(function (p) {
      var d = PL.LIB[p.type]; if (d.noBOM) return;
      var key = p.type + '|' + valueOf(p);
      (groups[key] = groups[key] || { d: d, v: valueOf(p), refs: [] }).refs.push(p.ref);
    });
    var rows = [['Quantité', 'Repères', 'Désignation', 'Valeur / caractéristiques', 'Boîtier / empreinte']];
    Object.keys(groups).sort().forEach(function (k) {
      var g = groups[k], fpn = g.d.pcb && g.d.pcb.info ? g.d.pcb.info(PL.defaults(g.d.type)) : (g.d.pkg || '');
      rows.push([g.refs.length, g.refs.sort().join(' '), g.d.name, g.v, g.d.pkg || fpn]);
    });
    return '﻿' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
  };
  IO.bom = function () { download(base() + '_nomenclature.csv', IO.bomCSV(), 'text/csv;charset=utf-8'); };

  // ---------------------------------------------------------------- netlist
  function netTable() {
    var nets = PL.nets(App.prj), list = [];
    Object.keys(nets.groups).forEach(function (r) {
      var pins = nets.groups[r].filter(function (k) { var p = App.partById(k.split(':')[0]); return p && p.type.indexOf('bb-') !== 0; });
      if (pins.length) list.push(pins);
    });
    return list;
  }
  IO.netlist = function () {
    var list = netTable().filter(function (n) { return n.length > 1; }), txt = 'Liste des connexions — ' + App.prj.name + '\n' + new Date().toLocaleString('fr-FR') + '\n\n';
    list.forEach(function (n, i) {
      txt += 'Réseau ' + (i + 1) + ' :\n';
      n.forEach(function (k) { var a = k.split(':'), p = App.partById(a[0]); txt += '   ' + p.ref + ' broche ' + (+a[1] + 1) + ' (' + PL.pinNames(p)[+a[1]] + ')\n'; });
    });
    download(base() + '_connexions.txt', txt);
  };
  IO.spice = function () {
    var sim = new PL.Sim(App.prj), names = {}, k = 1;
    function nn(key) { var r = sim.gc.uf.find(key), idx = sim.rootIdx[r]; if (idx === sim.ground) return '0'; if (!names[r]) names[r] = 'N' + (k++); return names[r]; }
    var t = '* ' + App.prj.name + ' — netlist SPICE exportée par ProtoLab\n', models = {};
    App.prj.parts.forEach(function (p) {
      var d = PL.LIB[p.type], P = p.props, pin = function (i) { return nn(p.id + ':' + i); };
      switch (p.type) {
        case 'resistor': t += 'R' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' ' + P.R + '\n'; break;
        case 'cap': case 'ecap': t += 'C' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' ' + P.C + '\n'; break;
        case 'inductor': t += 'L' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' ' + P.L + '\n'; break;
        case 'pot': t += 'R' + p.ref + 'A ' + pin(0) + ' ' + pin(1) + ' ' + Math.max(1, P.R * P.pos) + '\nR' + p.ref + 'B ' + pin(1) + ' ' + pin(2) + ' ' + Math.max(1, P.R * (1 - P.pos)) + '\n'; break;
        case 'ldr': t += 'R' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' ' + Math.round(d.rOf(P)) + ' ; LDR à ' + P.lux + ' lux\n'; break;
        case 'ntc': t += 'R' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' ' + Math.round(d.rOf(P)) + ' ; CTN à ' + P.T + ' °C\n'; break;
        case 'led': t += 'D' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' DLED\n'; models.DLED = '.model DLED D(IS=1e-19 N=2 RS=5)'; break;
        case 'd1n4148': t += 'D' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' D1N4148\n'; models.D1N4148 = '.model D1N4148 D(IS=2.52n N=1.752 RS=0.568 BV=100)'; break;
        case 'd1n4007': t += 'D' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' D1N4007\n'; models.D1N4007 = '.model D1N4007 D(IS=7.6n N=1.9 RS=0.04 BV=1000)'; break;
        case 'zener': t += 'D' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' DZ' + P.Vz + '\n'; models['DZ' + P.Vz] = '.model DZ' + P.Vz + ' D(IS=1n N=1.6 BV=' + P.Vz + ' IBV=5m)'; break;
        case 'battery': t += 'V' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' DC ' + ({ '9V': 9, '4.5V': 4.5, AA2: 3, AA4: 6, CR2032: 3, LiPo: 3.7, '12V': 12 })[P.kind] + '\n'; break;
        case 'psu': t += 'V' + p.ref + ' ' + pin(0) + ' ' + pin(1) + ' DC ' + P.V + '\n'; break;
        case 'fgen': t += 'V' + p.ref + ' ' + pin(0) + ' ' + pin(1) + (P.wave === 'sinus' ? ' SIN(' + P.off + ' ' + P.A + ' ' + P.f + ')' : ' PULSE(' + (P.off - P.A) + ' ' + (P.off + P.A) + ' 0 1u 1u ' + (0.5 / P.f) + ' ' + (1 / P.f) + ')') + '\n'; break;
        default:
          if (/^(npn|pnp|tip)/.test(p.type)) {
            var order = d.pinNames(P).map(function (x) { return x.slice(-2, -1); }), m = {}; order.forEach(function (x, i) { m[x] = pin(i); });
            var mod = p.type.toUpperCase(); t += 'Q' + p.ref + ' ' + m.C + ' ' + m.B + ' ' + m.E + ' ' + mod + '\n';
            models[mod] = '.model ' + mod + ' ' + (p.type.indexOf('pnp') === 0 ? 'PNP' : 'NPN') + '(IS=1e-14 BF=200)';
          } else if (d.sim && !d.noBOM) t += '* ' + p.ref + ' (' + d.name + ') : modèle non exporté — broches ' + d.pinNames(P).map(function (x, i) { return x + '=' + pin(i); }).join(' ') + '\n';
      }
    });
    Object.keys(models).forEach(function (m) { t += models[m] + '\n'; });
    t += '.tran 100u 2\n.end\n';
    download(base() + '.cir', t);
  };

  // ---------------------------------------------------------------- chevelu -> fils, DRC
  IO.rats2wires = function () {
    var cn = App.conn(), r = PL.ratsnest(App.prj, App.view, cn.gc);
    if (!r.lines.length) { App.ui.toast('Aucune liaison en attente dans cette vue.'); return; }
    App.checkpoint();
    var used = {}; Object.keys(cn.gc.locals[App.view].at).forEach(function (k) { used[k] = 1; });
    r.lines.forEach(function (l) {
      var pts = [l[0], l[1]];
      if (App.view === 'sch' && l[0][0] !== l[1][0] && l[0][1] !== l[1][1]) {
        // coude en L, sans jamais tomber sur une broche ou un point déjà existant
        var c1 = [l[1][0], l[0][1]], c2 = [l[0][0], l[1][1]];
        if (!used[PL.key(c1[0], c1[1])]) pts = [l[0], c1, l[1]]; else if (!used[PL.key(c2[0], c2[1])]) pts = [l[0], c2, l[1]];
        if (pts.length === 3) used[PL.key(pts[1][0], pts[1][1])] = 1;
      }
      PL.addWire(App.prj, App.view, pts, '#2a7de1', { layer: App.pcbLayer, width: 0.6 });
    });
    App.changed();
    App.ui.toast(r.lines.length + ' liaison(s) tracée(s) en ligne directe. Pensez à les arranger (ou à vérifier les croisements sur le PCB).');
  };
  IO.drc = function () {
    var prj = App.prj, out = [], board = prj.parts.filter(function (p) { return p.type === 'pcbboard'; })[0];
    var r = PL.ratsnest(prj, 'pcb', App.conn().gc);
    if (r.unrouted) out.push(r.unrouted + ' liaison(s) non routée(s) sur le circuit imprimé.');
    var fps = prj.parts.filter(function (p) { return PL.LIB[p.type].views.pcb && p.pcb && p.type !== 'pcbboard' && p.type !== 'via'; });
    if (board) {
      var bb = PL.bboxWorld(board, 'pcb');
      fps.forEach(function (p) { var b = PL.bboxWorld(p, 'pcb'); if (b[0] < bb[0] || b[1] < bb[1] || b[2] > bb[2] || b[3] > bb[3]) out.push(p.ref + ' dépasse du contour de la carte.'); });
    }
    for (var i = 0; i < fps.length; i++) for (var j = i + 1; j < fps.length; j++) if (PL.overlaps(PL.bboxWorld(fps[i], 'pcb'), PL.bboxWorld(fps[j], 'pcb'), -0.2)) out.push(fps[i].ref + ' et ' + fps[j].ref + ' se chevauchent.');
    // espacement entre pistes de réseaux différents (0,3 mm)
    var gc = App.conn().gc, lc = gc.locals.pcb, tr = prj.wires.filter(function (w) { return w.view === 'pcb' && !w.strap; });
    function segd(a, b, c, d) { return Math.min(sd(a, c, d), sd(b, c, d), sd(c, a, b), sd(d, a, b)); }
    function sd(p, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
    function cross(a, b, c, d) { function o(p, q, r) { return Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); } return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; }
    var bad = 0;
    for (i = 0; i < tr.length; i++) for (j = i + 1; j < tr.length; j++) {
      var A = tr[i], B = tr[j]; if (A.layer !== B.layer) continue;
      if (gc.uf.find('w' + A.id + ':0') === gc.uf.find('w' + B.id + ':0')) continue;
      for (var a = 1; a < A.pts.length; a++) for (var b2 = 1; b2 < B.pts.length; b2++) {
        var dd = cross(A.pts[a - 1], A.pts[a], B.pts[b2 - 1], B.pts[b2]) ? 0 : segd(A.pts[a - 1], A.pts[a], B.pts[b2 - 1], B.pts[b2]);
        if (dd - A.width / 2 - B.width / 2 < 0.3) { bad++; if (bad <= 10) out.push('Pistes trop proches ou qui se croisent sur la couche ' + (A.layer === 'top' ? 'dessus' : 'dessous') + ' (écart ' + Math.max(0, dd - A.width / 2 - B.width / 2).toFixed(2).replace('.', ',') + ' mm < 0,3 mm).'); }
      }
    }
    App.ui.modal('Contrôle des règles de conception (DRC)', out.length ? '<ul>' + out.map(function (x) { return '<li>' + PL.esc(x) + '</li>'; }).join('') + '</ul><p class="desc">Règles : liaisons complètes, composants dans la carte et sans chevauchement, isolement de 0,3 mm entre pistes de réseaux différents.</p>' : '<p>Aucun problème détecté : la carte est prête à être fabriquée.</p>');
  };

  // ---------------------------------------------------------------- Gerber + Excellon + ZIP
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  IO.zip = function (files) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      var dd = new Date(), dosT = (dd.getHours() << 11) | (dd.getMinutes() << 5) | (dd.getSeconds() >> 1), dosD = ((dd.getFullYear() - 1980) << 9) | ((dd.getMonth() + 1) << 5) | dd.getDate();
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, dosT, true); c.setUint16(14, dosD, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    });
    var csz = central.reduce(function (a, b) { return a + b.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csz, true); e.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/zip' });
  };
  IO.gerberFiles = function () {
    var prj = App.prj, board = prj.parts.filter(function (p) { return p.type === 'pcbboard'; })[0];
    if (!board) return null;
    var B = PL.bboxWorld(board, 'pcb');
    function X(x) { return Math.round((x - B[0]) * 1e6); } function Y(y) { return Math.round((B[3] - y) * 1e6); }
    function head(title, extra) { return 'G04 ProtoLab - ' + title.normalize('NFD').replace(/[^\x20-\x7e]/g, '') + '*\n%FSLAX46Y46*%\n%MOMM*%\n' + (extra || '') + '%LPD*%\n'; }
    var pads = [], drills = {}, silk = [];
    prj.parts.forEach(function (p) {
      var d = PL.LIB[p.type]; if (!d.views.pcb || !p.pcb || p.type === 'pcbboard') return;
      var r = p.pcb.r || 0, list = d.pcb.pads(p.props);
      list.forEach(function (q) {
        var c = PL.rot([q.x, q.y], r), sw = (r % 180) !== 0;
        pads.push({ x: c[0] + p.pcb.x, y: c[1] + p.pcb.y, shape: q.shape, w: sw ? q.h : q.w, h: sw ? q.w : q.h });
        if (q.drill) (drills[q.drill.toFixed(2)] = drills[q.drill.toFixed(2)] || []).push([c[0] + p.pcb.x, c[1] + p.pcb.y]);
      });
      silk.push(PL.bboxWorld(p, 'pcb'));
    });
    function copper(layer) {
      var ap = {}, n = 10, defs = '', body = '';
      function aper(key, def) { if (!ap[key]) { ap[key] = 'D' + (n++); defs += '%AD' + ap[key] + def + '*%\n'; } return ap[key]; }
      pads.forEach(function (q) {
        var key, def;
        if (q.shape === 'circle') { key = 'C' + q.w; def = 'C,' + q.w.toFixed(3); }
        else if (q.shape === 'rect') { key = 'R' + q.w + 'x' + q.h; def = 'R,' + q.w.toFixed(3) + 'X' + q.h.toFixed(3); }
        else { key = 'O' + q.w + 'x' + q.h; def = 'O,' + q.w.toFixed(3) + 'X' + q.h.toFixed(3); }
        body += aper(key, def) + '*\nX' + X(q.x) + 'Y' + Y(q.y) + 'D03*\n';
      });
      prj.wires.forEach(function (w) {
        if (w.view !== 'pcb' || w.layer !== layer || w.strap) return;
        body += aper('T' + w.width, 'C,' + w.width.toFixed(3)) + '*\nX' + X(w.pts[0][0]) + 'Y' + Y(w.pts[0][1]) + 'D02*\n';
        for (var i = 1; i < w.pts.length; i++) body += 'X' + X(w.pts[i][0]) + 'Y' + Y(w.pts[i][1]) + 'D01*\n';
      });
      return head('cuivre ' + (layer === 'top' ? 'dessus' : 'dessous'), '%TF.GenerationSoftware,ProtoLab,ProtoLab,1.2*%\n%TF.FileFunction,Copper,L' + (layer === 'top' ? '1,Top' : '2,Bot') + '*%\n%TF.FilePolarity,Positive*%\n') + defs + body + 'M02*\n';
    }
    var sk = head('sérigraphie dessus', '%TF.FileFunction,Legend,Top*%\n') + '%ADD10C,0.150*%\nD10*\n';
    silk.forEach(function (b) { sk += 'X' + X(b[0]) + 'Y' + Y(b[1]) + 'D02*\nX' + X(b[2]) + 'Y' + Y(b[1]) + 'D01*\nX' + X(b[2]) + 'Y' + Y(b[3]) + 'D01*\nX' + X(b[0]) + 'Y' + Y(b[3]) + 'D01*\nX' + X(b[0]) + 'Y' + Y(b[1]) + 'D01*\n'; });
    sk += 'M02*\n';
    var edge = head('contour', '%TF.FileFunction,Profile,NP*%\n') + '%ADD10C,0.100*%\nD10*\nX' + X(B[0]) + 'Y' + Y(B[1]) + 'D02*\nX' + X(B[2]) + 'Y' + Y(B[1]) + 'D01*\nX' + X(B[2]) + 'Y' + Y(B[3]) + 'D01*\nX' + X(B[0]) + 'Y' + Y(B[3]) + 'D01*\nX' + X(B[0]) + 'Y' + Y(B[1]) + 'D01*\nM02*\n';
    var drl = 'M48\n; ProtoLab - percages\nFMAT,2\nMETRIC,TZ\n', tools = Object.keys(drills).sort();
    tools.forEach(function (d, i) { drl += 'T' + (i + 1) + 'C' + d + '\n'; });
    // trous de fixation aux coins
    var mh = [[3.5, 3.5], [board.props.w - 3.5, 3.5], [3.5, board.props.h - 3.5], [board.props.w - 3.5, board.props.h - 3.5]];
    drl += 'T' + (tools.length + 1) + 'C3.20\n%\nG90\nG05\n';
    tools.forEach(function (d, i) { drl += 'T' + (i + 1) + '\n'; drills[d].forEach(function (q) { drl += 'X' + ((q[0] - B[0])).toFixed(3) + 'Y' + ((B[3] - q[1])).toFixed(3) + '\n'; }); });
    drl += 'T' + (tools.length + 1) + '\n'; mh.forEach(function (q) { drl += 'X' + q[0].toFixed(3) + 'Y' + (board.props.h - q[1]).toFixed(3) + '\n'; });
    drl += 'T0\nM30\n';
    // vernis épargne (solder resist) : pastilles élargies de 0,1 mm
    function mask(side) {
      var ap = {}, n2 = 10, defs = '', body = '';
      pads.forEach(function (q) {
        var w = q.w + 0.2, h = q.h + 0.2, key = q.shape + w + 'x' + h;
        if (!ap[key]) { ap[key] = 'D' + (n2++); defs += '%AD' + ap[key] + (q.shape === 'circle' ? 'C,' + w.toFixed(3) : (q.shape === 'rect' ? 'R,' : 'O,') + w.toFixed(3) + 'X' + h.toFixed(3)) + '*%\n'; }
        body += ap[key] + '*\nX' + X(q.x) + 'Y' + Y(q.y) + 'D03*\n';
      });
      return head('vernis épargne ' + (side === 'Top' ? 'dessus' : 'dessous'), '%TF.FileFunction,Soldermask,' + side + '*%\n%TF.FilePolarity,Negative*%\n') + defs + body + 'M02*\n';
    }
    // fichier de placement (pick and place), origine = coin inférieur gauche de la carte
    var pnp = 'Designator,Value,Package,Center-X(mm),Center-Y(mm),Rotation,Layer\r\n';
    prj.parts.forEach(function (p) {
      var d = PL.LIB[p.type]; if (!d.views.pcb || !p.pcb || p.type === 'pcbboard' || p.type === 'via') return;
      var bb = PL.bboxWorld(p, 'pcb');
      var q = function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; };
      pnp += [p.ref, q(PL.partValue(p) || d.name), q(d.pcb.info ? d.pcb.info(p.props) : d.pkg || ''), (((bb[0] + bb[2]) / 2) - B[0]).toFixed(3), (B[3] - (bb[1] + bb[3]) / 2).toFixed(3), (p.pcb.r || 0), 'Top'].join(',') + '\r\n';
    });
    var n = (prj.name || 'projet').replace(/[\\/:*?"<>|]+/g, '').trim() || 'projet';
    var F = {
      top: n + ' - CADCAM Top Copper.GBR', bot: n + ' - CADCAM Bottom Copper.GBR', tsr: n + ' - CADCAM Top Solder Resist.GBR', bsr: n + ' - CADCAM Bottom Solder Resist.GBR',
      silk: n + ' - CADCAM Top Silk Screen.GBR', edge: n + ' - CADCAM Mechanical 1.GBR', drl: n + ' - CADCAM Drill.DRL', pnp: n + ' - CADCAM Pick and Place.CSV', bom: n + ' - BOM.CSV'
    };
    var readme = 'Fichiers de fabrication CADCAM générés par ProtoLab (nommage façon Proteus ARES)\r\nProjet : ' + prj.name + '\r\nCarte : ' + board.props.w + ' x ' + board.props.h + ' mm, double face, FR-4 1,6 mm, cuivre 35 µm\r\n\r\n' +
      F.top + '\t cuivre dessus (Gerber RS-274X/X2)\r\n' + F.bot + '\t cuivre dessous\r\n' + F.tsr + '\t vernis épargne dessus\r\n' + F.bsr + '\t vernis épargne dessous\r\n' + F.silk + '\t sérigraphie dessus (contours des composants)\r\n' + F.edge + '\t contour de la carte\r\n' + F.drl + '\t perçages (Excellon, mm)\r\n' + F.pnp + '\t coordonnées de placement des composants\r\n' + F.bom + '\t nomenclature\r\n' + n + ' - Typons et implantation.PDF\t impression 1:1 (typons dessous / dessus miroir, implantation)\r\n\r\n' +
      'Unités : mm, format 4.6, origine = coin inférieur gauche de la carte.\r\nVérifiez les fichiers dans une visionneuse Gerber avant de commander la carte.\r\n';
    return [{ name: F.top, data: copper('top') }, { name: F.bot, data: copper('bottom') }, { name: F.tsr, data: mask('Top') }, { name: F.bsr, data: mask('Bot') }, { name: F.silk, data: sk }, { name: F.edge, data: edge }, { name: F.drl, data: drl }, { name: F.pnp, data: pnp }, { name: F.bom, data: IO.bomCSV() }, { name: 'READ-ME.TXT', data: readme }];
  };

  // ---------------------------------------------------------------- PDF 1:1 (typons + implantation)
  // Chaque page est rendue à 600 points par pouce et placée à sa taille réelle sur une page A4.
  IO.artPDF = function (modes) {
    var DPI = 600, MM = 72 / 25.4;
    function page(mode) {
      return new Promise(function (res, rej) {
        var a = PL.pcbArt(App.prj, mode); if (!a) return rej(new Error('pas de carte'));
        var b = a.bbox, wmm = b[2] - b[0], hmm = b[3] - b[1];
        var W = Math.round(wmm / 25.4 * DPI), H = Math.round(hmm / 25.4 * DPI);
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="' + [b[0], b[1], wmm, hmm].map(PL.S.n).join(' ') + '" font-family="DejaVu Sans, Arial, sans-serif"><rect x="' + b[0] + '" y="' + b[1] + '" width="' + wmm + '" height="' + hmm + '" fill="#fff"/>' + a.svg + '</svg>';
        var img = new Image();
        img.onload = function () {
          var c = document.createElement('canvas'); c.width = W; c.height = H;
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
          c.toBlob(function (bl) { bl.arrayBuffer().then(function (buf) { res({ jpg: new Uint8Array(buf), W: W, H: H, wmm: wmm, hmm: hmm }); }); }, 'image/jpeg', 0.97);
        };
        img.onerror = function () { rej(new Error('rendu impossible')); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
    }
    return Promise.all(modes.map(page)).then(function (pages) {
      var enc = new TextEncoder(), chunks = [], offs = [], pos = 0;
      function add(x) { var u = typeof x === 'string' ? enc.encode(x) : x; chunks.push(u); pos += u.length; }
      function obj(i, body) { offs[i] = pos; add(i + ' 0 obj\n'); body.forEach(add); add('\nendobj\n'); }
      add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
      var np = pages.length, kids = [];
      for (var k = 0; k < np; k++) kids.push((3 + 3 * k) + ' 0 R');
      obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
      obj(2, ['<< /Type /Pages /Count ' + np + ' /Kids [' + kids.join(' ') + '] >>']);
      pages.forEach(function (pg, k) {
        var land = pg.wmm > pg.hmm && pg.wmm > 190;
        var PW = land ? 841.89 : 595.28, PH = land ? 595.28 : 841.89;
        var iw = pg.wmm * MM, ih = pg.hmm * MM;
        if (iw > PW - 40 || ih > PH - 40) { PW = iw + 56.7; PH = ih + 56.7; }
        var x = (PW - iw) / 2, y = PH - 28.35 - ih;
        var pid = 3 + 3 * k, cid = pid + 1, iid = pid + 2;
        var content = 'q ' + iw.toFixed(3) + ' 0 0 ' + ih.toFixed(3) + ' ' + x.toFixed(3) + ' ' + y.toFixed(3) + ' cm /Im' + k + ' Do Q';
        obj(pid, ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW.toFixed(2) + ' ' + PH.toFixed(2) + '] /Resources << /XObject << /Im' + k + ' ' + iid + ' 0 R >> >> /Contents ' + cid + ' 0 R >>']);
        obj(cid, ['<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream']);
        obj(iid, ['<< /Type /XObject /Subtype /Image /Width ' + pg.W + ' /Height ' + pg.H + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + pg.jpg.length + ' >>\nstream\n', pg.jpg, '\nendstream']);
      });
      var nobj = 3 + 3 * np, xref = pos;
      var t = 'xref\n0 ' + nobj + '\n0000000000 65535 f \n';
      for (var i = 1; i < nobj; i++) t += ('0000000000' + offs[i]).slice(-10) + ' 00000 n \n';
      t += 'trailer\n<< /Size ' + nobj + ' /Root 1 0 R /Info << /Producer (ProtoLab) >> >>\nstartxref\n' + xref + '\n%%EOF\n';
      add(t);
      var out = new Uint8Array(pos), o = 0; chunks.forEach(function (c) { out.set(c, o); o += c.length; });
      return out;
    });
  };
  function pdfModes() { var single = App.prj.parts.some(function (p) { return p.type === 'pcbboard' && +p.props.layers === 1; }); return single ? ['typon-bottom', 'implant'] : ['typon-bottom', 'typon-top', 'implant']; }
  IO.pdf = function () {
    if (!PL.pcbArt(App.prj, 'implant')) { App.ui.toast('Ajoutez d’abord une carte dans la vue Circuit imprimé.', 'warn'); return; }
    IO.artPDF(pdfModes()).then(function (pdf) { download(base() + ' - Typons et implantation.pdf', new Blob([pdf], { type: 'application/pdf' })); })
      .catch(function (e) { App.ui.toast('PDF impossible : ' + e.message, 'err'); });
  };
  IO.resume = function () {
    var s = null; try { s = localStorage.getItem('protolab.previous'); } catch (e) {}
    if (!s) { App.ui.toast('Aucun travail précédent enregistré.', 'warn'); return; }
    App.demo = false; App.checkpoint(); App.fileHandle = null; App.filePath = null;
    var prj = JSON.parse(s); prj.parts = prj.parts.filter(function (q) { return PL.LIB[q.type]; });
    App.setProject(prj); App.ui.title(); App.ui.toast('Dernier travail rechargé : ' + (prj.name || 'sans titre'));
  };
  IO.gerber = function () {
    var f = IO.gerberFiles();
    if (!f) { App.ui.toast('Ajoutez d’abord une carte dans la vue Circuit imprimé.', 'warn'); return; }
    var r = PL.ratsnest(App.prj, 'pcb', App.conn().gc);
    if (r.unrouted) App.ui.toast('Attention : ' + r.unrouted + ' liaison(s) ne sont pas encore routées sur le PCB.', 'warn');
    var name = (App.prj.name || 'projet').replace(/[\\/:*?"<>|]+/g, '').trim() || 'projet';
    IO.artPDF(pdfModes()).then(function (pdf) { f.push({ name: name + ' - Typons et implantation.PDF', data: pdf }); })
      .catch(function () {}).then(function () { download(base() + '_CADCAM.zip', IO.zip(f)); });
  };
  return IO;
})();

// ------------------------------------------------------------------ Démarrage
window.addEventListener('load', function () {
  App.ui.init();
  App.ardui.init(); App.ardui._ready = true;
  App.initCanvas();
  App.initKeys();
  $('fileIn').onchange = function () { var f = this.files[0]; if (!f) return; f.text().then(function (t) { App.io.load(t, f.name); }); this.value = ''; };
  // au démarrage : démonstration du NE555 monostable, routée (schéma + circuit imprimé) et simulée ;
  // le travail précédent reste disponible (Fichier › Reprendre le dernier travail)
  try { var s = localStorage.getItem('protolab.autosave'); if (s && JSON.parse(s).name !== 'Monostable NE555') localStorage.setItem('protolab.previous', s); } catch (e) {}
  var ex = PL.EXAMPLES.filter(function (e) { return /Monostable/.test(e.name); })[0] || PL.EXAMPLES[0];
  App.setProject(ex.build());
  App.ui.title();
  App.setView('bb');
  App.demo = true;
  setTimeout(function () {
    if (!App.demo) return; // un fichier a été ouvert entre-temps
    App.startSim();
    setTimeout(function () {
      if (!App.demo || !App.running) return;
      var bp = App.prj.parts.filter(function (p) { return p.type === 'button'; })[0], st = bp && App.sim.state[bp.id];
      if (st) { st.pressed = true; App.requestRender(); setTimeout(function () { st.pressed = false; App.requestRender(); }, 400); }
      App.ui.toast('Démonstration : NE555 monostable. Le bouton BP1 vient d’être appuyé, la LED reste allumée ≈ 5 s. Cliquez sur BP1 pour redéclencher ; onglets Schéma et Circuit imprimé : déjà routés.');
    }, 1200);
  }, 400);
  window.addEventListener('resize', function () { App.requestRender(); });
  window.addEventListener('beforeunload', function () { try { localStorage.setItem('protolab.autosave', JSON.stringify(App.prj)); } catch (e) {} });
});
