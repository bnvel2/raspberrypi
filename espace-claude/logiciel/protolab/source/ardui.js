// ================================================================ ÉDITEUR DE PROGRAMME ARDUINO + MONITEUR SÉRIE
App.ardui = (function () {
  'use strict';
  var U = {}, $ = function (id) { return document.getElementById(id); };
  var cur = null, serCur = null, serSeen = {}, serCleared = {}, lastErrLine = 0, unread = 0;

  function boards() { return App.prj ? App.prj.parts.filter(function (p) { return PL.isBoard(p.type); }) : []; }
  function part(id) { return boards().filter(function (p) { return p.id === id; })[0] || null; }
  function label(p) { return p.ref + ' — ' + PL.LIB[p.type].name; }
  function fillSel(sel, id) {
    var bs = boards(), h = '';
    bs.forEach(function (p) { h += '<option value="' + p.id + '"' + (p.id === id ? ' selected' : '') + '>' + PL.esc(label(p)) + (PL.ardIsProg(p.props) ? '' : ' (réglage manuel)') + '</option>'; });
    if (!bs.length) h = '<option value="">aucune carte Arduino dans le projet</option>';
    sel.innerHTML = h;
  }

  // ------------------------------------------------------------ coloration syntaxique
  var KW = /^(void|int|long|short|unsigned|signed|float|double|char|byte|bool|boolean|word|String|const|static|volatile|uint8_t|int8_t|uint16_t|int16_t|uint32_t|int32_t|size_t|if|else|for|while|do|switch|case|default|break|continue|return|sizeof|true|false)$/;
  var FN = /^(setup|loop|pinMode|digitalWrite|digitalRead|analogRead|analogWrite|delay|delayMicroseconds|millis|micros|tone|noTone|pulseIn|map|constrain|min|max|abs|sq|sqrt|pow|sin|cos|tan|random|randomSeed|bitRead|bitSet|bitClear|bitWrite|lowByte|highByte|Serial|begin|print|println|available|read|write|parseInt|parseFloat|readString|readStringUntil|round|floor|ceil|log|exp)$/;
  var CST = /^(HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|LED_BUILTIN|A[0-7]|PI|DEC|HEX|BIN|OCT)$/;
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function highlight(src) {
    var out = '', re = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(^[ \t]*#[^\n]*)|(\b\d[\w.]*|\.\d+\w*)|([A-Za-z_]\w*)|([\s\S])/gm, m;
    while ((m = re.exec(src))) {
      if (m[1]) out += '<i class="cm">' + esc(m[1]) + '</i>';
      else if (m[2]) out += '<i class="st">' + esc(m[2]) + '</i>';
      else if (m[3]) out += '<i class="pp">' + esc(m[3]) + '</i>';
      else if (m[4]) out += '<i class="nu">' + esc(m[4]) + '</i>';
      else if (m[5]) out += KW.test(m[5]) ? '<i class="kw">' + m[5] + '</i>' : FN.test(m[5]) ? '<i class="fn">' + m[5] + '</i>' : CST.test(m[5]) ? '<i class="cs">' + m[5] + '</i>' : m[5];
      else out += esc(m[6]);
    }
    return out + '\n';
  }
  function refresh() {
    var ta = $('codeTa'), src = ta.value;
    var lines = src.split('\n').length, g = '';
    for (var i = 1; i <= lines; i++) g += '<div' + (i === lastErrLine ? ' class="err"' : '') + '>' + i + '</div>';
    $('codeGut').innerHTML = g;
    var hl = highlight(src);
    if (lastErrLine) { var parts = hl.split('\n'); if (parts[lastErrLine - 1] !== undefined) parts[lastErrLine - 1] = '<span class="errline">' + parts[lastErrLine - 1] + ' </span>'; hl = parts.join('\n'); }
    $('codeHl').innerHTML = hl;
    sync();
  }
  function sync() { var ta = $('codeTa'); $('codeHl').scrollTop = ta.scrollTop; $('codeHl').scrollLeft = ta.scrollLeft; $('codeGut').scrollTop = ta.scrollTop; }

  function status(html, cls) { var s = $('codeStatus'); s.innerHTML = html; s.className = cls || ''; }
  function check(quiet) {
    var p0 = part(cur), r = PL.Arduino.compile($('codeTa').value, p0 ? p0.type : 'uno');
    if (r.ok) {
      lastErrLine = 0; var w = r.prog.warnings && r.prog.warnings[0];
      if (w) status('Programme correct, mais <a href="#" data-line="' + w.line + '">ligne ' + w.line + '</a> : ' + PL.esc(w.msg), 'warn');
      else status('Programme correct' + (r.prog.libs && r.prog.libs.length ? ' (bibliothèques : ' + r.prog.libs.join(', ') + ')' : '') + '. ' + (quiet ? '' : 'Cliquez sur « Téléverser » pour l’envoyer dans la carte.'), 'ok');
    }
    else { lastErrLine = r.line; status('<a href="#" data-line="' + r.line + '">Ligne ' + r.line + '</a> : ' + PL.esc(r.error), 'bad'); }
    refresh(); return r;
  }
  function gotoLine(n) {
    var ta = $('codeTa'), lines = ta.value.split('\n'), pos = 0;
    for (var i = 0; i < n - 1 && i < lines.length; i++) pos += lines[i].length + 1;
    ta.focus(); ta.setSelectionRange(pos, pos + (lines[n - 1] || '').length);
    var lh = parseFloat(getComputedStyle(ta).lineHeight) || 18; ta.scrollTop = Math.max(0, (n - 4) * lh); sync();
  }
  function load(id) {
    var p = part(id) || boards()[0];
    cur = p ? p.id : null; fillSel($('codeBoard'), cur);
    var ta = $('codeTa');
    if (!p) { ta.value = ''; ta.disabled = true; status('Ajoutez une carte Arduino Uno ou Nano (catégorie Microcontrôleurs) pour écrire son programme.'); refresh(); return; }
    ta.disabled = false;
    if (!PL.ardIsProg(p.props)) { status('Cette carte est en « réglage manuel » : le programme ne sera exécuté qu’en mode « programme Arduino » (inspecteur).', 'bad'); }
    ta.value = p.props.draft !== undefined ? p.props.draft : (p.props.code || (p.type === 'esp32' ? PL.Arduino.SKETCH_ESP : PL.Arduino.DEFAULT));
    lastErrLine = 0; if (PL.ardIsProg(p.props)) check(true); else refresh();
  }
  function upload() {
    var p = part(cur); if (!p) return;
    var r = check(true); if (!r.ok) { App.ui.toast('Téléversement impossible : corrigez l’erreur ligne ' + r.line + '.', 'warn'); return; }
    App.checkpoint();
    p.props.code = $('codeTa').value; delete p.props.draft;
    if (!PL.ardIsProg(p.props)) p.props.mode = 'prog';
    App.autosave(); App.ui.inspector();
    status('Programme téléversé dans ' + p.ref + ' — la carte redémarre.', 'ok');
    serCleared[p.id] = 0; serSeen[p.id] = 0;
    if (!App.running) App.startSim();
    App.ui.toast('Programme téléversé dans ' + p.ref + '.');
  }

  U.open = function (id) { App.ui.showTab('code'); load(id || cur); };
  U.openSerial = function (id) { serCur = id || serCur; App.ui.showTab('serial'); };
  U.onTab = function (k) {
    if (k === 'code') { if (!part(cur)) load(null); else fillSel($('codeBoard'), cur); setTimeout(refresh, 0); }
    if (k === 'serial') { if (!part(serCur)) serCur = (boards()[0] || {}).id || null; fillSel($('serBoard'), serCur); unread = 0; $('serCount').textContent = ''; renderSerial(true); }
  };
  U.projectChanged = function () { cur = null; serCur = null; serSeen = {}; serCleared = {}; unread = 0; $('serCount').textContent = ''; $('serOut').textContent = ''; if (App.ui.curTab === 'code') load(null); if (App.ui.curTab === 'serial') U.onTab('serial'); };

  // ------------------------------------------------------------ moniteur série
  function ardOf(id) { var st = App.sim && App.running && App.sim.state[id]; return st && st.ard ? st.ard : null; }
  function renderSerial(force) {
    var out = $('serOut'), ard = ardOf(serCur), info = '';
    if (!serCur) { out.textContent = 'Aucune carte Arduino dans le projet.'; $('serInfo').textContent = ''; return; }
    if (!App.running) info = 'simulation arrêtée';
    else if (!ard) info = 'carte non alimentée ou programme en erreur';
    else info = ard.baud ? ard.baud + ' bauds' : 'Serial.begin() pas encore appelé';
    $('serInfo').textContent = info;
    if (!ard) { if (force) out.textContent = out.textContent || ''; return; }
    var start = serCleared[serCur] || 0, total = ard.serialLen;
    if (!force && total === serSeen[serCur]) return;
    serSeen[serCur] = total;
    var txt = ard.serial, keep = total - start;
    txt = keep < txt.length ? txt.slice(txt.length - keep) : txt;
    out.textContent = txt.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if ($('serAuto').checked) out.scrollTop = out.scrollHeight;
  }
  U.tick = function () {
    if (U._rs !== App.sim) { U._rs = App.sim; serSeen = {}; serCleared = {}; } // nouvelle simulation
    if (App.ui.curTab === 'serial') renderSerial(false);
    else {
      var n = 0; boards().forEach(function (p) { var a = ardOf(p.id); if (a) n += a.serialLen; });
      if (n > (U._lastN || 0)) { unread = 1; $('serCount').textContent = '●'; }
      U._lastN = n;
    }
    if (App.ui.curTab === 'code' && cur) {
      var st = App.sim && App.sim.state[cur];
      if (st && st.ard && st.ard.err && !U._errShown) { U._errShown = 1; status(PL.esc(st.ard.err), 'bad'); }
    }
  };
  function send() {
    var ard = ardOf(serCur), v = $('serIn').value, eol = $('serEol').value.replace('\\n', '\n').replace('\\r', '\r');
    if (!ard) { App.ui.toast('Lancez la simulation pour envoyer des données à la carte.', 'warn'); return; }
    ard.inBuf += v + eol; $('serIn').value = ''; $('serIn').focus();
  }

  // ------------------------------------------------------------ initialisation
  U.init = function () {
    var ex = $('codeEx'), h = '<option value="">Exemples de programmes…</option>';
    PL.Arduino.SKETCHES.forEach(function (s, i) { h += '<option value="' + i + '">' + PL.esc(s.name) + '</option>'; });
    ex.innerHTML = h;
    ex.onchange = function () {
      if (this.value === '') return;
      var sk = PL.Arduino.SKETCHES[+this.value]; this.value = '';
      var ta = $('codeTa'); if (ta.disabled) return;
      if (ta.value.trim() && !confirm('Remplacer le programme de l’éditeur par l’exemple « ' + sk.name + ' » ?')) return;
      ta.value = sk.code; onEdit(); check(true);
    };
    $('codeBoard').onchange = function () { load(this.value); };
    $('serBoard').onchange = function () { serCur = this.value; renderSerial(true); };
    $('codeCheck').onclick = function () { check(false); };
    $('codeUpload').onclick = upload;
    $('codeStatus').onclick = function (e) { var a = e.target.closest('[data-line]'); if (a) { e.preventDefault(); gotoLine(+a.dataset.line); } };
    var ta = $('codeTa'), timer = 0;
    function onEdit() {
      var p = part(cur); if (p) { p.props.draft = ta.value; App.autosave(); }
      refresh(); clearTimeout(timer); timer = setTimeout(function () { if (part(cur)) check(true); }, 700);
    }
    ta.addEventListener('input', onEdit);
    ta.addEventListener('scroll', sync);
    ta.addEventListener('keydown', function (e) {
      e.stopPropagation(); // pas de raccourcis de l'éditeur de circuit pendant la frappe
      if (e.key === 'Tab') {
        e.preventDefault(); var s = ta.selectionStart, en = ta.selectionEnd;
        if (s === en) { ta.setRangeText('  ', s, en, 'end'); }
        else { // indenter / désindenter la sélection
          var ls = ta.value.lastIndexOf('\n', s - 1) + 1, block = ta.value.slice(ls, en);
          var nb = e.shiftKey ? block.replace(/^ {1,2}/gm, '') : block.replace(/^/gm, '  ');
          ta.setRangeText(nb, ls, en, 'select');
        }
        onEdit();
      } else if (e.key === 'Enter') {
        e.preventDefault(); var p0 = ta.selectionStart, ls2 = ta.value.lastIndexOf('\n', p0 - 1) + 1, line = ta.value.slice(ls2, p0);
        var ind = line.match(/^\s*/)[0]; if (/\{\s*$/.test(line)) ind += '  ';
        ta.setRangeText('\n' + ind, p0, ta.selectionEnd, 'end'); onEdit();
      } else if (e.key === '}' ) {
        var p1 = ta.selectionStart, ls3 = ta.value.lastIndexOf('\n', p1 - 1) + 1, before = ta.value.slice(ls3, p1);
        if (/^\s+$/.test(before)) { e.preventDefault(); ta.setRangeText(before.slice(0, Math.max(0, before.length - 2)) + '}', ls3, p1, 'end'); onEdit(); }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'u' || e.key === 'U')) { e.preventDefault(); upload(); }
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'v' || e.key === 'V')) { e.preventDefault(); check(false); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); App.io.save(false); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'y' || e.key === 'Z' || e.key === 'Y')) { /* annulation native du texte */ }
    });
    $('serClear').onclick = function () { var a = ardOf(serCur); serCleared[serCur] = a ? a.serialLen : 0; $('serOut').textContent = ''; };
    $('serSend').onclick = send;
    $('serIn').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); send(); } });
    refresh();
  };
  return U;
})();
