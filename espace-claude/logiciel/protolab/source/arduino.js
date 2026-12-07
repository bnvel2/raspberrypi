// ================================================================ ARDUINO
// Compilateur du langage Arduino (sous-ensemble du C/C++) vers JavaScript,
// et exécution cadencée par le simulateur (temps simulé, broches réelles).
// Les entiers suivent l'AVR (ATmega328P) : int = 16 bits, long = 32 bits.
PL.Arduino = (function () {
  'use strict';
  var A = {};

  // ------------------------------------------------------------ erreurs
  function CErr(line, msg) { this.line = line; this.message = msg; }

  // ------------------------------------------------------------ préprocesseur
  // Gère #define (avec ou sans paramètres), #undef, #include, #if/#ifdef/#ifndef/#elif/#else/#endif, #error.
  // Les lignes inactives sont vidées (les numéros de ligne restent justes).
  function preprocess(src, board) {
    var lines = src.replace(/\r\n?/g, '\n').split('\n'), out = [], defs = {}, includes = [], stack = [], inCom = false;
    Object.keys(board.macros).forEach(function (k) { defs[k] = { body: String(board.macros[k]), line: 0 }; });
    function active() { return stack.every(function (s) { return s.on; }); }
    function evalCond(expr, ln) {
      var e = expr.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
      e = e.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, function (m, a, b) { return defs[a || b] ? ' 1 ' : ' 0 '; });
      for (var it = 0; it < 10; it++) e = e.replace(/\b([A-Za-z_]\w*)\b/g, function (m) { var d = defs[m]; return d && !d.params ? '(' + d.body + ')' : (d ? '0' : ' 0 '); });
      e = e.replace(/\b(0x[0-9a-fA-F]+|\d+)[uUlL]+\b/g, '$1');
      if (!/^[\s\d()+\-*/%<>=!&|^~?:xXa-fA-F.]*$/.test(e)) return false;
      try { return !!(new Function('return (' + (e.trim() || '0') + ');'))(); } catch (err) { throw new CErr(ln, 'condition #if incompréhensible : ' + expr.trim()); }
    }
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i], ln = i + 1;
      // lignes prolongées par « \ »
      var extra = 0;
      while (/\\\s*$/.test(raw) && i + 1 < lines.length) { raw = raw.replace(/\\\s*$/, ' ') + lines[++i]; extra++; }
      var code = raw, k, res = '';
      // ignorer les commentaires pour repérer les directives
      for (k = 0; k < code.length; k++) {
        if (inCom) { if (code[k] === '*' && code[k + 1] === '/') { inCom = false; k++; } res += ' '; continue; }
        if (code[k] === '/' && code[k + 1] === '*') { inCom = true; k++; res += '  '; continue; }
        if (code[k] === '/' && code[k + 1] === '/') break;
        if (code[k] === '"' || code[k] === '\'') { var q = code[k], j = k + 1; while (j < code.length && code[j] !== q) { if (code[j] === '\\') j++; j++; } res += code.slice(k, j + 1); k = j; continue; }
        res += code[k];
      }
      var m = res.match(/^\s*#\s*(\w+)\s*(.*)$/);
      if (m) {
        var dir = m[1], arg = m[2].trim();
        if (dir === 'ifdef' || dir === 'ifndef') { var on = active() && (dir === 'ifdef' ? !!defs[arg.split(/\s/)[0]] : !defs[arg.split(/\s/)[0]]); stack.push({ on: on, taken: on, parent: active() }); }
        else if (dir === 'if') { var on2 = active() && evalCond(arg, ln); stack.push({ on: on2, taken: on2, parent: active() }); }
        else if (dir === 'elif') { var top = stack[stack.length - 1]; if (!top) throw new CErr(ln, '#elif sans #if'); top.on = !top.taken && top.parent && evalCond(arg, ln); if (top.on) top.taken = true; }
        else if (dir === 'else') { var t2 = stack[stack.length - 1]; if (!t2) throw new CErr(ln, '#else sans #if'); t2.on = !t2.taken && t2.parent; t2.taken = true; }
        else if (dir === 'endif') { if (!stack.length) throw new CErr(ln, '#endif sans #if'); stack.pop(); }
        else if (active()) {
          if (dir === 'define') {
            var d = arg.match(/^([A-Za-z_]\w*)(\(([^)]*)\))?\s*(.*)$/);
            if (!d) throw new CErr(ln, '#define incomplet');
            defs[d[1]] = { body: d[4], line: ln, params: d[2] ? d[3].split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; }) : null };
          } else if (dir === 'undef') delete defs[arg.split(/\s/)[0]];
          else if (dir === 'include') {
            var nm = arg.replace(/[<>"]/g, '').trim();
            includes.push({ name: nm, line: ln });
            var L = A.libFor(nm, board);
            if (L && L.macros) Object.keys(L.macros).forEach(function (mk) { if (!defs[mk]) defs[mk] = { body: String(L.macros[mk]), line: 0 }; });
          } else if (dir === 'error') throw new CErr(ln, '#error ' + arg.replace(/^"|"$/g, ''));
        }
        out.push(''); for (var e1 = 0; e1 < extra; e1++) out.push('');
        continue;
      }
      out.push(active() ? raw.replace(/\n/g, ' ') : '');
      for (var e2 = 0; e2 < extra; e2++) out.push('');
    }
    if (stack.length) throw new CErr(lines.length, 'il manque #endif');
    return { text: out.join('\n'), defs: defs, includes: includes };
  }

  // ------------------------------------------------------------ analyse lexicale
  var OPS = ['<<=', '>>=', '...', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::',
    '+', '-', '*', '/', '%', '<', '>', '=', '!', '~', '&', '|', '^', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}'];

  function lexText(src, line0, INTK) {
    var toks = [], i = 0, line = line0 || 1, n = src.length;
    function err(m) { throw new CErr(line, m); }
    function esc() {
      i++; var e = src[i++];
      switch (e) {
        case 'n': return '\n'; case 't': return '\t'; case 'r': return '\r'; case '0': return '\0';
        case '\\': return '\\'; case '\'': return '\''; case '"': return '"';
        case 'x': var h = src.slice(i).match(/^[0-9a-fA-F]{1,2}/); i += h ? h[0].length : 0; return String.fromCharCode(h ? parseInt(h[0], 16) : 0);
        default: return e;
      }
    }
    while (i < n) {
      var c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } if (i >= n) err('commentaire /* … */ non fermé'); i += 2; continue; }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        var s = i, v, kind = INTK, isF = false, hex = false;
        if (c === '0' && /[xX]/.test(src[i + 1] || '')) { hex = true; i += 2; while (/[0-9a-fA-F]/.test(src[i] || '')) i++; v = parseInt(src.slice(s + 2, i), 16); }
        else if (c === '0' && /[bB]/.test(src[i + 1] || '') && /[01]/.test(src[i + 2] || '')) { i += 2; while (/[01]/.test(src[i] || '')) i++; v = parseInt(src.slice(s + 2, i), 2); }
        else {
          while (/[0-9]/.test(src[i] || '')) i++;
          if (src[i] === '.') { isF = true; i++; while (/[0-9]/.test(src[i] || '')) i++; }
          if (/[eE]/.test(src[i] || '') && /[-+0-9]/.test(src[i + 1] || '')) { isF = true; i++; if (/[-+]/.test(src[i] || '')) i++; while (/[0-9]/.test(src[i] || '')) i++; }
          var txt2 = src.slice(s, i);
          v = isF ? parseFloat(txt2) : (txt2.length > 1 && txt2[0] === '0' ? parseInt(txt2, 8) : parseInt(txt2, 10));
        }
        var suf = '';
        while (/[uUlLfF]/.test(src[i] || '') && !(hex && /[fF]/.test(src[i] || ''))) { suf += src[i].toLowerCase(); i++; }
        if (isF || (!hex && suf.indexOf('f') >= 0)) kind = 'f';
        else {
          var uns = suf.indexOf('u') >= 0, lng = suf.indexOf('l') >= 0, big = INTK === 'i32';
          if (lng) kind = uns ? 'u32' : 'i32';
          else if (uns) kind = (v > 65535 || big) ? 'u32' : 'u16';
          else kind = big ? (v > 2147483647 ? 'u32' : 'i32') : (v > 32767 ? (v > 2147483647 ? 'u32' : 'i32') : 'i16');
        }
        if (/[A-Za-z_]/.test(src[i] || '')) err('nombre mal écrit : « ' + src.slice(s, i + 1) + ' »');
        toks.push({ t: 'num', v: v, k: kind, line: line });
        continue;
      }
      if (/[A-Za-z_]/.test(c)) { var s2 = i; while (i < n && /[A-Za-z0-9_]/.test(src[i] || '')) i++; toks.push({ t: 'id', v: src.slice(s2, i), line: line }); continue; }
      if (c === '"') {
        var str = ''; i++;
        while (true) {
          if (i >= n || src[i] === '\n') err('chaîne de caractères non fermée (il manque un guillemet ")');
          if (src[i] === '"') { i++; break; }
          if (src[i] === '\\') { str += esc(); continue; }
          str += src[i++];
        }
        var last = toks[toks.length - 1];
        if (last && last.t === 'str') last.v += str; else toks.push({ t: 'str', v: str, line: line });
        continue;
      }
      if (c === '\'') {
        i++; var ch;
        if (src[i] === '\\') ch = esc(); else ch = src[i++];
        if (src[i] !== '\'') err('caractère mal écrit : utilisez des apostrophes pour UN caractère (\'A\') et des guillemets pour un texte ("ABC")');
        i++; toks.push({ t: 'num', v: (ch || '\0').charCodeAt(0) & 255, k: 'c', line: line }); continue;
      }
      var op = null;
      for (var k = 0; k < OPS.length; k++) if (src.substr(i, OPS[k].length) === OPS[k]) { op = OPS[k]; break; }
      if (!op) err('caractère inattendu « ' + c + ' »');
      toks.push({ t: 'op', v: op, line: line }); i += op.length;
    }
    return toks;
  }
  function lex(src, board, INTK) {
    var pp = preprocess(src, board), toks = lexText(pp.text, 1, INTK), macros = {};
    Object.keys(pp.defs).forEach(function (k) { var d = pp.defs[k]; try { macros[k] = { params: d.params, toks: lexText(d.body, d.line || 1, INTK) }; } catch (e) { macros[k] = { params: d.params, toks: [], bad: e }; } });
    var out = [];
    function clone(list, line) { return list.map(function (x) { var y = {}; for (var q in x) y[q] = x[q]; y.line = line; return y; }); }
    function expand(list, depth, hide) {
      for (var i = 0; i < list.length; i++) {
        var tk = list[i], mc = tk.t === 'id' && macros[tk.v];
        if (!mc || depth > 30 || hide[tk.v]) { out.push(tk); continue; }
        if (mc.bad) throw mc.bad;
        var h2 = {}; for (var hk in hide) h2[hk] = 1; h2[tk.v] = 1;
        if (!mc.params) { expand(clone(mc.toks, tk.line), depth + 1, h2); continue; }
        var nx = list[i + 1];
        if (!nx || nx.t !== 'op' || nx.v !== '(') { out.push(tk); continue; }
        var args = [[]], lvl = 0, j = i + 2;
        for (; j < list.length; j++) {
          var a = list[j];
          if (a.t === 'op' && (a.v === '(' || a.v === '[' || a.v === '{')) lvl++;
          if (a.t === 'op' && (a.v === ')' || a.v === ']' || a.v === '}')) { if (lvl === 0) break; lvl--; }
          if (a.t === 'op' && a.v === ',' && lvl === 0) { args.push([]); continue; }
          args[args.length - 1].push(a);
        }
        if (j >= list.length) throw new CErr(tk.line, 'parenthèse non fermée dans l’appel de la macro ' + tk.v);
        var body = [];
        mc.toks.forEach(function (bt) { var pi = bt.t === 'id' ? mc.params.indexOf(bt.v) : -1; if (pi >= 0) body = body.concat(args[pi] || []); else body.push(bt); });
        expand(clone(body, tk.line), depth + 1, h2);
        i = j;
      }
    }
    expand(toks, 0, {});
    out.push({ t: 'eof', v: '', line: pp.text.split('\n').length });
    return { toks: out, includes: pp.includes };
  }

  // ------------------------------------------------------------ cartes
  var AVRPWM = { 3: 490, 5: 980, 6: 980, 9: 490, 10: 490, 11: 490 };
  var BOARDS = {
    uno: { name: 'Arduino Uno', int: 'i16', vcc: 5, adcMax: 1023, pwm: AVRPWM, sda: 18, scl: 19, led: 13,
      pins: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], analog: [14, 15, 16, 17, 18, 19], inputOnly: [],
      consts: { A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, LED_BUILTIN: 13, SDA: 18, SCL: 19 },
      macros: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega328P__: 1, ARDUINO_ARCH_AVR: 1, ARDUINO_AVR_UNO: 1, F_CPU: 16000000 } },
    nano: { name: 'Arduino Nano', int: 'i16', vcc: 5, adcMax: 1023, pwm: AVRPWM, sda: 18, scl: 19, led: 13,
      pins: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], analog: [14, 15, 16, 17, 18, 19, 20, 21], inputOnly: [20, 21], analogOnly: [20, 21],
      consts: { A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, A6: 20, A7: 21, LED_BUILTIN: 13, SDA: 18, SCL: 19 },
      macros: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega328P__: 1, ARDUINO_ARCH_AVR: 1, ARDUINO_AVR_NANO: 1, F_CPU: 16000000 } },
    esp32: { name: 'ESP32 DevKit', int: 'i32', vcc: 3.3, adcMax: 4095, pwmAll: 1000, sda: 21, scl: 22, led: 2, esp: true,
      pins: [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39],
      analog: [0, 2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 39], inputOnly: [34, 35, 36, 39],
      consts: { LED_BUILTIN: 2, A0: 36, A3: 39, A4: 32, A5: 33, A6: 34, A7: 35, A10: 4, A11: 0, A12: 2, A13: 15, A14: 13, A15: 12, A16: 14, A17: 27, A18: 25, A19: 26,
        DAC1: 25, DAC2: 26, SDA: 21, SCL: 22, TX: 1, RX: 3, MOSI: 23, MISO: 19, SCK: 18, SS: 5, T0: 4, T1: 0, T2: 2, T3: 15, T4: 13, T5: 12, T6: 14, T7: 27, T8: 33, T9: 32,
        INPUT_PULLDOWN: 9, ADC_11db: 3, ADC_6db: 2, ADC_2_5db: 1, ADC_0db: 0 },
      macros: { ARDUINO: 10819, ESP32: 1, ARDUINO_ARCH_ESP32: 1, ARDUINO_ESP32_DEV: 1, CONFIG_IDF_TARGET_ESP32: 1, F_CPU: 240000000 } }
  };
  A.BOARDS = BOARDS;

  // ------------------------------------------------------------ types
  var INTK = 'i16';
  var RANK = { b: 0, c: 0, i8: 0, u8: 0, i16: 1, u16: 2, i32: 3, u32: 4, f: 5, s: 6 };
  var TYPEWORDS = { void: 1, bool: 1, boolean: 1, char: 1, byte: 1, int: 1, short: 1, long: 1, float: 1, double: 1, word: 1, String: 1, unsigned: 1, signed: 1,
    size_t: 1, uint8_t: 1, int8_t: 1, uint16_t: 1, int16_t: 1, uint32_t: 1, int32_t: 1, uint64_t: 1, int64_t: 1, auto: 1 };
  var QUALS = { const: 1, static: 1, volatile: 1, inline: 1, unsigned: 0, PROGMEM: 1, register: 1, extern: 1, constexpr: 1, IRAM_ATTR: 1 };
  var KNAME = { b: 'bool', c: 'char', i8: 'int8_t', u8: 'byte', i16: 'int (16 bits)', u16: 'unsigned int', i32: 'long', u32: 'unsigned long', f: 'float', s: 'String', v: 'void', o: 'objet' };
  function promote(k) { if (INTK === 'i32') return RANK[k] <= 3 ? 'i32' : k; return RANK[k] <= 1 ? 'i16' : k; }
  function maxK(a, b) { a = promote(a); b = promote(b); return RANK[a] >= RANK[b] ? a : b; }
  function wrap(k, c) {
    switch (k) {
      case 'i8': case 'c': return '((' + c + ')<<24>>24)';
      case 'u8': return '((' + c + ')&255)';
      case 'i16': return '((' + c + ')<<16>>16)';
      case 'u16': return '((' + c + ')&65535)';
      case 'i32': return '((' + c + ')|0)';
      case 'u32': return '((' + c + ')>>>0)';
      case 'b': return '((' + c + ')?1:0)';
      case 'f': return '(+(' + c + '))';
      case 's': return '__R.str(' + c + ')';
      default: return c;
    }
  }
  var BASE_CONST = { HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, true: 1, false: 0,
    PI: Math.PI, HALF_PI: Math.PI / 2, TWO_PI: Math.PI * 2, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI, EULER: Math.E, M_PI: Math.PI,
    DEC: 10, HEX: 16, OCT: 8, BIN: 2, NULL: 0, nullptr: 0, LSBFIRST: 0, MSBFIRST: 1, CHANGE: 1, FALLING: 2, RISING: 3, NAN: NaN, INFINITY: Infinity,
    DEFAULT: 1, INTERNAL: 3, EXTERNAL: 0 };
  function numKind(v) { return typeof v === 'number' && (v % 1 !== 0 || !isFinite(v)) ? 'f' : (v > 32767 || v < -32768 ? (v > 2147483647 ? 'u32' : 'i32') : INTK); }

  // bibliothèques : en-tête → { consts, classes, objs, typedefs, macros, boards }
  A.libFor = function (name, board) {
    var n = name.replace(/^.*\//, '').replace(/\.h(pp)?$/i, '');
    var LIBS = A.LIBS || {};
    var key = Object.keys(LIBS).filter(function (k) { return k.toLowerCase() === n.toLowerCase() && (k === n || !LIBS[n]); })[0];
    if (!key && /^(avr|util)\//.test(name)) return {};
    var L = key ? LIBS[key] : null;
    if (L && L.boards && board && L.boards.indexOf(board.id) < 0) return { notFor: L.boards };
    return L;
  };

  // ------------------------------------------------------------ compilation
  function compile(src, bname) {
    var board = BOARDS[bname] || BOARDS.uno; board.id = BOARDS[bname] ? bname : 'uno';
    INTK = board.int;
    var L = lex(src, board, INTK), T = L.toks, pos = 0;
    var globals = {}, funcs = {}, warnings = [];
    var scopes = [], curFn = null, tmpN = 0, loopDepth = 0, switchDepth = 0, uid = 0;
    var CONSTS = {}, CLASSES = {}, OBJS = {}, TYPEDEFS = {}, STRUCTS = {}, ENUMS = {}, usedLibs = [];
    function addConst(k, v, kind) { CONSTS[k] = [v, kind || (typeof v === 'string' ? 's' : numKind(v))]; }
    Object.keys(BASE_CONST).forEach(function (k) { addConst(k, BASE_CONST[k], k === 'true' || k === 'false' ? 'b' : undefined); });
    Object.keys(board.consts).forEach(function (k) { addConst(k, board.consts[k]); });
    L.includes.forEach(function (inc) {
      var lib = A.libFor(inc.name, board);
      if (!lib) {
        var avail = Object.keys(A.LIBS || {}).filter(function (k) { var x = A.LIBS[k]; return !x.hidden && (!x.boards || x.boards.indexOf(board.id) >= 0); }).map(function (k) { return k + '.h'; });
        throw new CErr(inc.line, 'la bibliothèque « ' + inc.name + ' » n’est pas simulée. Bibliothèques disponibles pour ' + board.name + ' : ' + avail.join(', '));
      }
      if (lib.notFor) throw new CErr(inc.line, 'la bibliothèque « ' + inc.name + ' » n’existe que pour ' + lib.notFor.map(function (b) { return BOARDS[b].name; }).join(', '));
      if (lib.name && usedLibs.indexOf(lib.name) < 0) usedLibs.push(lib.name);
      Object.keys(lib.consts || {}).forEach(function (k) { if (!CONSTS[k]) addConst(k, lib.consts[k]); });
      (lib.classes || []).forEach(function (c) { CLASSES[c] = A.CLASSES[c]; if (!CLASSES[c]) throw new CErr(inc.line, 'classe ' + c + ' introuvable'); });
      Object.keys(lib.objs || {}).forEach(function (o) { OBJS[o] = lib.objs[o]; CLASSES[lib.objs[o]] = A.CLASSES[lib.objs[o]]; });
      Object.keys(lib.typedefs || {}).forEach(function (t) { TYPEDEFS[t] = lib.typedefs[t]; });
    });
    // objets toujours présents (Wire est utilisable même sans #include sur ESP32 ; sur AVR il faut Wire.h)
    if (board.esp) { CLASSES.TwoWire = A.CLASSES.TwoWire; if (!OBJS.Wire) OBJS.Wire = 'TwoWire'; CLASSES.EspClass = A.CLASSES.EspClass; OBJS.ESP = 'EspClass'; }

    function peek(o) { return T[pos + (o || 0)]; }
    function next() { return T[pos++]; }
    function is(v, o) { var t = peek(o); return t.t === 'op' && t.v === v; }
    function isId(v, o) { var t = peek(o); return t.t === 'id' && (v === undefined || t.v === v); }
    function err(m, t) { throw new CErr((t || peek()).line, m); }
    function expect(v, what) {
      if (is(v)) return next();
      var t = peek(), prev = T[pos - 1];
      var got = t.t === 'eof' ? 'la fin du programme' : '« ' + (t.t === 'str' ? '"' + t.v + '"' : t.v) + ' »';
      if (v === ';' && prev && prev.line < t.line) throw new CErr(prev.line, 'il manque un point-virgule « ; » à la fin de la ligne');
      if (v === ';') err('il manque un point-virgule « ; » avant ' + got);
      if (v === ')' && prev && prev.line < t.line) throw new CErr(prev.line, 'il manque une parenthèse fermante « ) » sur cette ligne');
      err('« ' + v + ' » attendu' + (what ? ' ' + what : '') + ' mais trouvé ' + got);
    }
    function lookup(name) {
      for (var i = scopes.length - 1; i >= 0; i--) if (scopes[i][name]) return scopes[i][name];
      return globals[name] || null;
    }
    function declare(name, info, t) {
      var sc = scopes.length ? scopes[scopes.length - 1] : globals;
      if (sc[name] && scopes.length) err('la variable « ' + name + ' » est déjà déclarée dans ce bloc', t);
      if (name === 'Serial' || OBJS[name] || CLASSES[name]) err('« ' + name + ' » est un nom réservé d’Arduino, choisissez un autre nom', t);
      sc[name] = info; return info;
    }
    function tmp() { var n = '__t' + (tmpN++); if (curFn) curFn.tmps.push(n); else globTmps.push(n); return n; }
    var globTmps = [];
    function jsName(n) { return '$' + n; }

    // ---------- types
    function isTypeName(v) { return TYPEWORDS[v] || TYPEDEFS[v] || STRUCTS[v] || ENUMS[v]; }
    function startsType(o) {
      var t = peek(o || 0);
      if (t.t !== 'id') return false;
      if (isTypeName(t.v) || QUALS[t.v]) return true;
      if ((t.v === 'struct' || t.v === 'enum') && peek((o || 0) + 1).t === 'id') return true;
      return false;
    }
    function parseType() {
      var words = [], isConst = false, isStatic = false, t0 = peek(), special = null;
      while (peek().t === 'id' && (TYPEWORDS[peek().v] || QUALS[peek().v] !== undefined || ((peek().v === 'struct' || peek().v === 'enum') && peek(1).t === 'id') || (!words.length && !special && (TYPEDEFS[peek().v] || STRUCTS[peek().v] || ENUMS[peek().v])))) {
        var w = next().v;
        if (w === 'const' || w === 'constexpr') isConst = true; else if (w === 'static') isStatic = true;
        else if (w === 'struct' || w === 'enum') { var nm = next().v; if (w === 'struct') { if (!STRUCTS[nm]) err('structure « ' + nm + ' » inconnue', t0); special = { st: nm }; } else special = { en: nm }; }
        else if (TYPEDEFS[w]) special = { td: TYPEDEFS[w] };
        else if (STRUCTS[w]) special = { st: w };
        else if (ENUMS[w]) special = { en: w };
        else if (QUALS[w] === 1) continue; else words.push(w);
      }
      var k;
      if (special && special.td) { k = special.td.k; }
      else if (special && special.st) k = 'st';
      else if (special && special.en) k = INTK;
      else {
        if (!words.length) err('type attendu (int, float, byte, bool, long…)', t0);
        var s = words.join(' ');
        var u = words.indexOf('unsigned') >= 0, nl = words.filter(function (w) { return w === 'long'; }).length;
        if (s === 'void') k = 'v';
        else if (s === 'auto') k = 'auto';
        else if (/\b(bool|boolean)\b/.test(s)) k = 'b';
        else if (/\b(float|double)\b/.test(s)) k = 'f';
        else if (/\bString\b/.test(s)) k = 's';
        else if (/\b(byte|uint8_t)\b/.test(s)) k = 'u8';
        else if (/\bint8_t\b/.test(s)) k = 'i8';
        else if (/\bchar\b/.test(s)) k = u ? 'u8' : 'c';
        else if (/\b(uint16_t)\b/.test(s)) k = 'u16';
        else if (/\b(word|size_t)\b/.test(s)) k = INTK === 'i32' ? 'u32' : 'u16';
        else if (/\bint16_t\b/.test(s)) k = 'i16';
        else if (/\bshort\b/.test(s)) k = u ? 'u16' : 'i16';
        else if (/\b(uint32_t|uint64_t)\b/.test(s)) k = 'u32';
        else if (/\b(int32_t|int64_t)\b/.test(s)) k = 'i32';
        else if (nl) k = u ? 'u32' : 'i32';
        else k = INTK === 'i32' ? (u ? 'u32' : 'i32') : (u ? 'u16' : 'i16');
      }
      var ptr = false;
      while (is('*')) { next(); ptr = true; while (isId('const')) next(); }
      if (ptr && k === 'c') { k = 's'; ptr = false; }
      var ref = false;
      if (is('&')) { next(); ref = true; }
      return { k: k, isConst: isConst, isStatic: isStatic, st: special && special.st, td: special && special.td, ref: ref, ptr: ptr };
    }

    // ---------- expressions
    function E(c, k, lv) { return { c: c, k: k, lv: lv || null }; }
    function asNum(e, what) {
      if (e.k === 's') err('un nombre est attendu' + (what ? ' pour ' + what : '') + ', pas un texte (String)');
      if (e.k === 'v') err('cette fonction ne renvoie pas de valeur (void)');
      if (e.k === 'o' || e.k === 'st') err('un nombre est attendu' + (what ? ' pour ' + what : '') + ', pas un objet');
      return e;
    }
    function conv(e, k) { // conversion pour affectation / passage de paramètre
      if (k === 'auto') return e.c;
      if (k === 's') return e.k === 's' ? e.c : '__R.str(' + e.c + ',"' + e.k + '")';
      if (k === 'st' || k === 'o') return e.c;
      if (e.k === 's') err('impossible de mettre un texte (String) dans une variable de type ' + KNAME[k] + ' : utilisez .toInt() ou .toFloat()');
      if (e.k === 'v') err('cette fonction ne renvoie pas de valeur (void)');
      if (e.k === 'o' || e.k === 'st') err('impossible de convertir un objet en ' + KNAME[k]);
      if (k === e.k && k !== 'f') return e.c;
      return wrap(k, e.c);
    }
    function binop(op, a, b) {
      if (op === '+' && (a.k === 's' || b.k === 's')) return E('(' + sv(a) + '+' + sv(b) + ')', 's');
      if (op === '==' || op === '!=' || op === '<' || op === '>' || op === '<=' || op === '>=') {
        if ((a.k === 's') !== (b.k === 's')) {
          if (a.k === 's' && b.k === 'c') return E('((' + a.c + ')' + jsop(op) + 'String.fromCharCode(' + b.c + ')?1:0)', 'b');
          if (b.k === 's' && a.k === 'c') return E('(String.fromCharCode(' + a.c + ')' + jsop(op) + '(' + b.c + ')?1:0)', 'b');
          if ((a.k === 's' && b.c === '0') || (b.k === 's' && a.c === '0')) return E('((' + (a.k === 's' ? a.c : b.c) + ').length' + (op === '==' ? '===0' : '>0') + '?1:0)', 'b');
          err('comparaison impossible entre un texte et un nombre');
        }
        if (a.k === 'f' || b.k === 'f' || a.k === 's') return E('((' + a.c + ')' + jsop(op) + '(' + b.c + ')?1:0)', 'b');
        // comparaison signé / non signé : conversion C
        var km = maxK(a.k, b.k), ac = a.c, bc = b.c;
        if (km === 'u32') { ac = '((' + a.c + ')>>>0)'; bc = '((' + b.c + ')>>>0)'; }
        return E('((' + ac + ')' + jsop(op) + '(' + bc + ')?1:0)', 'b');
      }
      if (op === '&&' || op === '||') return E('((' + truth(a) + ')' + op + '(' + truth(b) + ')?1:0)', 'b');
      asNum(a); asNum(b);
      var k = maxK(a.k, b.k);
      if (op === '+' || op === '-') return E(k === 'f' ? '(' + a.c + op + b.c + ')' : wrap(k, a.c + op + b.c), k);
      if (op === '*') {
        if (k === 'f') return E('(' + a.c + '*' + b.c + ')', 'f');
        if (k === 'i32' || k === 'u32') return E(wrap(k, 'Math.imul(' + a.c + ',' + b.c + ')'), k);
        return E(wrap(k, a.c + '*' + b.c), k);
      }
      if (op === '/') return k === 'f' ? E('(' + a.c + '/' + b.c + ')', 'f') : E(wrap(k, '__R.div(' + (k === 'u32' ? '(' + a.c + ')>>>0' : a.c) + ',' + (k === 'u32' ? '(' + b.c + ')>>>0' : b.c) + ')'), k);
      if (op === '%') return k === 'f' ? err('l’opérateur % (modulo) ne s’applique pas aux float : utilisez fmod()') : E(wrap(k, '__R.mod(' + (k === 'u32' ? '(' + a.c + ')>>>0' : a.c) + ',' + (k === 'u32' ? '(' + b.c + ')>>>0' : b.c) + ')'), k);
      if (k === 'f') err('l’opérateur ' + op + ' ne s’applique pas aux nombres à virgule (float)');
      if (op === '&' || op === '|' || op === '^') return E(wrap(k, a.c + op + b.c), k);
      if (op === '<<') { var ka = promote(a.k); return E(wrap(ka, '(' + a.c + ')<<(' + b.c + ')'), ka); }
      if (op === '>>') { var kb = promote(a.k); return E(wrap(kb, '(' + a.c + ')' + (kb === 'u32' ? '>>>' : '>>') + '(' + b.c + ')'), kb); }
      err('opérateur ' + op + ' inconnu');
    }
    function jsop(op) { return op === '==' ? '===' : op === '!=' ? '!==' : op; }
    function truth(e) { if (e.k === 'v') err('cette fonction ne renvoie pas de valeur (void)'); return e.k === 's' ? '(' + e.c + ').length' : (e.k === 'o' ? '__R.truthy(' + e.c + ')' : e.c); }
    function sv(e) { return e.k === 's' ? e.c : '__R.str(' + e.c + ',"' + e.k + '")'; }

    function assign(lv, valueCode) {
      if (lv.isConst) err('« ' + lv.name + ' » est une constante (const), on ne peut pas la modifier');
      if (lv.type === 'var') return '(' + lv.js + '=' + valueCode + ')';
      if (lv.type === 'idx') return '__R.aset(' + lv.arr + ',' + lv.idx + ',' + valueCode + ')';
      if (lv.type === 'sidx') return '(' + lv.js + '=__R.setChar(' + lv.js + ',' + lv.idx + ',' + valueCode + '),' + valueCode + ')';
      if (lv.type === 'fld') return '((' + lv.obj + ').' + lv.f + '=' + valueCode + ')';
      err('on ne peut pas affecter une valeur ici');
    }
    function freeze(lv) {
      if (lv.type === 'idx') {
        var ta = tmp(), ti = tmp();
        return { pre: ta + '=' + lv.arr + ',' + ti + '=' + lv.idx + ',', lv: { type: 'idx', arr: ta, idx: ti, k: lv.k, name: lv.name, isConst: lv.isConst }, read: '__R.aget(' + ta + ',' + ti + ')' };
      }
      if (lv.type === 'fld') { var to = tmp(); return { pre: to + '=' + lv.obj + ',', lv: { type: 'fld', obj: to, f: lv.f, k: lv.k, name: lv.name }, read: to + '.' + lv.f }; }
      if (lv.type === 'sidx') { var ts = tmp(); return { pre: ts + '=' + lv.idx + ',', lv: { type: 'sidx', js: lv.js, idx: ts, k: 'c', name: lv.name }, read: '__R.charAt(' + lv.js + ',' + ts + ')' }; }
      return { pre: '', lv: lv, read: lv.js };
    }

    function parseExpr() { var e = parseAssign(); while (is(',')) { next(); var e2 = parseAssign(); e = E('(' + e.c + ',' + e2.c + ')', e2.k); } return e; }
    var ASG = { '=': 1, '+=': '+', '-=': '-', '*=': '*', '/=': '/', '%=': '%', '&=': '&', '|=': '|', '^=': '^', '<<=': '<<', '>>=': '>>' };
    function parseAssign() {
      var lhs = parseTernary();
      if (peek().t === 'op' && ASG[peek().v]) {
        var opTok = next(), op = opTok.v;
        if (!lhs.lv) throw new CErr(opTok.line, 'on ne peut affecter une valeur qu’à une variable ou un élément de tableau' + (lhs.arr ? ' (pour copier un tableau, utilisez une boucle for)' : ''));
        if (is('{')) {
          if (lhs.lv.k !== 'st') err('les accolades { … } ne servent qu’à initialiser');
          var init = parseInitList(lhs.lv.k, 0, lhs.lv.st); return E(assign(lhs.lv, '__R.mkst(' + JSON.stringify(STRUCTS[lhs.lv.st]) + ',' + init + ')'), 'st');
        }
        var rhs = parseAssign();
        if (op === '=') { var ae = E(assign(lhs.lv, conv(rhs, lhs.lv.k)), lhs.lv.k); ae.isAssign = opTok.line; return ae; }
        var f = freeze(lhs.lv);
        var r = binop(ASG[op], E(f.read, lhs.lv.k), rhs);
        return E('(' + f.pre + assign(f.lv, conv(r, lhs.lv.k)) + ')', lhs.lv.k);
      }
      return lhs;
    }
    function parseTernary() {
      var c = parseBin(0);
      if (is('?')) {
        next(); var a = parseAssign(); expect(':'); var b = parseAssign();
        var k = (a.k === 's' || b.k === 's') ? 's' : (a.k === 'o' || b.k === 'o') ? 'o' : maxK(a.k, b.k);
        var ac = k === 's' ? sv(a) : a.c, bc = k === 's' ? sv(b) : b.c;
        return E('((' + truth(c) + ')?(' + ac + '):(' + bc + '))', k);
      }
      return c;
    }
    var PREC = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    function parseBin(lvl) {
      if (lvl >= PREC.length) return parseUnary();
      var a = parseBin(lvl + 1);
      while (peek().t === 'op' && PREC[lvl].indexOf(peek().v) >= 0) { var op = next().v; var b = parseBin(lvl + 1); a = binop(op, a, b); }
      return a;
    }
    function isCast() {
      if (!is('(')) return false;
      var o = 1; if (!startsType(o)) return false;
      while (peek(o).t === 'id' && (isTypeName(peek(o).v) || QUALS[peek(o).v] !== undefined)) o++;
      while (peek(o).t === 'op' && peek(o).v === '*') o++;
      return peek(o).t === 'op' && peek(o).v === ')';
    }
    function parseUnary() {
      var t = peek();
      if (t.t === 'op') {
        if (t.v === '-' || t.v === '+') { next(); var e = asNum(parseUnary()); if (e.k === 'f') return E('(' + t.v + e.c + ')', 'f'); var k = promote(e.k); if (/^\d+$/.test(e.c) && t.v === '-') return E('-' + e.c, k); return E(wrap(k, t.v + '(' + e.c + ')'), k); }
        if (t.v === '!') { next(); var e2 = parseUnary(); return E('((' + truth(e2) + ')?0:1)', 'b'); }
        if (t.v === '~') { next(); var e3 = asNum(parseUnary()); if (e3.k === 'f') err('~ ne s’applique pas aux float'); var k3 = promote(e3.k); return E(wrap(k3, '~(' + e3.c + ')'), k3); }
        if (t.v === '++' || t.v === '--') {
          next(); var e4 = parseUnary(); if (!e4.lv) err(t.v + ' s’applique à une variable');
          var f = freeze(e4.lv), r = binop(t.v[0], E(f.read, e4.lv.k), E('1', INTK));
          return E('(' + f.pre + assign(f.lv, conv(r, e4.lv.k)) + ')', e4.lv.k);
        }
        if (t.v === '&') { // adresse : seulement pour passer un objet (&oneWire) ou lire une table (pgm_read_byte(&t[i]))
          next(); var e5 = parseUnary();
          if (e5.k === 'o' || e5.arr || e5.lv) { var r5 = E(e5.c, e5.k); r5.addr = e5; r5.cls = e5.cls; r5.arr = e5.arr; return r5; }
          err('les pointeurs (&) ne sont pas pris en charge dans la simulation');
        }
        if (t.v === '*') err('les pointeurs (*) ne sont pas pris en charge dans la simulation');
        if (isCast()) {
          next(); var ty = parseType(); expect(')'); var e6 = parseUnary();
          if (ty.k === 's') return E(sv(e6), 's');
          if (ty.k === 'v') return E('(' + e6.c + ',0)', 'v');
          return E(conv(e6, ty.k), ty.k);
        }
      }
      return parsePostfix();
    }
    function parsePostfix() {
      var e = parsePrimary();
      while (true) {
        if (is('[')) {
          var bt = next(); var ix = asNum(parseExpr(), 'l’indice'); expect(']');
          if (e.k === 's' && !e.arr) {
            var se = E('__R.charAt(' + e.c + ',' + ix.c + ')', 'c');
            if (e.lv && e.lv.type === 'var') se.lv = { type: 'sidx', js: e.lv.js, idx: ix.c, k: 'c', name: e.lv.name, isConst: e.lv.isConst };
            e = se; continue;
          }
          if (!e.arr) throw new CErr(bt.line, '« ' + (e.name || 'cette valeur') + ' » n’est pas un tableau');
          var sub = { c: '__R.aget(' + e.c + ',' + ix.c + ')', k: e.k, lv: null, st: e.st, cls: e.cls };
          if (e.dims > 1) { sub.arr = true; sub.dims = e.dims - 1; sub.name = e.name; }
          else sub.lv = { type: 'idx', arr: e.c, idx: ix.c, k: e.k, name: e.name, isConst: e.isConst, st: e.st };
          e = sub; continue;
        }
        if (is('++') || is('--')) {
          var op = next().v; if (!e.lv) err(op + ' s’applique à une variable');
          var f = freeze(e.lv), old = tmp(), r = binop(op[0], E(old, e.lv.k), E('1', INTK));
          e = E('(' + f.pre + old + '=' + f.read + ',' + assign(f.lv, conv(r, e.lv.k)) + ',' + old + ')', e.lv.k); continue;
        }
        if (is('.') || is('->')) {
          next(); var mt = next(); if (mt.t !== 'id') err('nom de méthode attendu après « . »');
          e = member(e, mt); continue;
        }
        break;
      }
      return e;
    }
    function args() {
      expect('('); var a = [];
      if (!is(')')) { do { a.push(parseAssign()); } while (is(',') && next()); }
      expect(')', 'pour fermer la liste des paramètres'); return a;
    }
    function nargs(name, a, min, max, t) {
      if (a.length < min || a.length > max) throw new CErr(t.line, name + '() attend ' + (min === max ? min : min + ' à ' + max) + ' paramètre' + (max > 1 ? 's' : '') + ' (trouvé : ' + a.length + ')');
    }
    function pv(a) { return a[0].c + ',"' + a[0].k + '"' + (a[1] ? ',' + asNum(a[1]).c : ''); }
    function member(obj, mt) {
      var m = mt.v;
      if (obj.serial) return serialMethod(obj, mt);
      if (obj.k === 's' && !obj.arr) return stringMethod(obj, mt);
      if (obj.k === 'st') {
        var S = STRUCTS[obj.st], fk = S && S.f[m];
        if (!fk) throw new CErr(mt.line, 'la structure ' + obj.st + ' n’a pas de champ « ' + m + ' »');
        var fe = E('(' + obj.c + ').' + m, fk.k, { type: 'fld', obj: obj.c, f: m, k: fk.k, name: m, st: fk.st });
        if (fk.dims) { fe.arr = true; fe.dims = fk.dims; fe.lv = null; fe.name = m; }
        fe.st = fk.st; return fe;
      }
      if (obj.k === 'o') {
        var C = CLASSES[obj.cls];
        if (C && C.f && C.f[m] && !is('(')) return E('(' + obj.c + ').' + m, C.f[m]);
        if (!is('(')) throw new CErr(mt.line, '« ' + m + ' » : il manque les parenthèses de la méthode ' + m + '()');
        var a = args();
        if (!C) { if (m === 'toString' || m === 'c_str') return E('__R.str(' + obj.c + ',"o")', 's'); throw new CErr(mt.line, 'méthode .' + m + '() inconnue'); }
        var spec = C.m[m];
        if (!spec) throw new CErr(mt.line, 'la méthode ' + obj.cls + '.' + m + '() n’existe pas (ou n’est pas simulée)' + suggestIn(m, Object.keys(C.m)));
        nargs(obj.cls + '.' + m, a, spec[0], spec[1], mt);
        var fl = spec[3] || '', ac;
        if (fl.indexOf('p') >= 0) ac = !a.length ? '[]' : (a.length > 1 && a[0].k !== 's' ? '[__R.str(' + a[0].c + ',"' + a[0].k + '",' + asNum(a[1]).c + ')]' : '[' + sv(a[0]) + ']');
        else ac = '[' + a.map(function (x) { return x.k === 's' ? x.c : (x.k === 'c' ? x.c : x.c); }).join(',') + ']';
        var call = '__R.call(' + obj.c + ',"' + m + '",' + ac + ')';
        if (fl.indexOf('g') >= 0) call = '(yield* (' + obj.c + ').' + m + '.apply(' + obj.c + ',' + ac + '))';
        var res = E(call, spec[2] || 'v'); if (spec[2] === 'o') res.cls = spec[4] || null;
        return res;
      }
      throw new CErr(mt.line, '« .' + m + ' » : cette valeur n’a pas de méthode');
    }
    function serialMethod(obj, mt) {
      var m = mt.v, a = args(), map = {
        begin: [1, 4, function () { return E('__R.sbegin(' + a[0].c + ')', 'v'); }],
        end: [0, 0, function () { return E('0', 'v'); }],
        print: [1, 2, function () { return E('__R.sprint(' + pv(a) + ',0)', 'u16'); }],
        println: [0, 2, function () { return E('__R.sprint(' + (a.length ? pv(a) : '"",""') + ',1)', 'u16'); }],
        write: [1, 2, function () { return E('__R.swrite(' + a[0].c + ',"' + a[0].k + '")', 'u16'); }],
        printf: [1, 20, function () { if (!board.esp) err('Serial.printf() n’existe pas sur ' + board.name + ' (seulement sur ESP32) : utilisez Serial.print()', mt); return E('__R.emit(__R.sprintf(' + a.map(function (x) { return x.c; }).join(',') + '))', 'u16'); }],
        available: [0, 0, function () { return E('__R.savail()', INTK); }],
        availableForWrite: [0, 0, function () { return E('63', INTK); }],
        read: [0, 0, function () { return E('__R.sread()', INTK); }],
        peek: [0, 0, function () { return E('__R.speek()', INTK); }],
        flush: [0, 0, function () { return E('0', 'v'); }],
        setTimeout: [1, 1, function () { return E('__R.stimeout(' + a[0].c + ')', 'v'); }],
        parseInt: [0, 0, function () { return E('(yield* __R.sparse(0))', 'i32'); }],
        parseFloat: [0, 0, function () { return E('(yield* __R.sparse(1))', 'f'); }],
        readString: [0, 0, function () { return E('(yield* __R.sreadStr(-1))', 's'); }],
        readStringUntil: [1, 1, function () { return E('(yield* __R.sreadStr(' + a[0].c + '))', 's'); }]
      }[m];
      if (!map) throw new CErr(mt.line, 'Serial.' + m + '() n’existe pas ou n’est pas simulé' + suggestIn(m, ['begin', 'print', 'println', 'write', 'available', 'read', 'peek', 'parseInt', 'parseFloat', 'readString', 'readStringUntil', 'flush']));
      nargs('Serial.' + m, a, map[0], map[1], mt); return map[2]();
    }
    function stringMethod(obj, mt) {
      var m = mt.v, a2 = args(), c = obj.c;
      function mut(expr) { if (!obj.lv) throw new CErr(mt.line, '.' + m + '() modifie la chaîne : elle doit être une variable'); return E(assign(obj.lv, expr), 'v'); }
      var S = {
        length: [0, 0, function () { return E('(' + c + ').length', INTK === 'i32' ? 'u32' : 'u16'); }],
        toInt: [0, 0, function () { return E('__R.toInt(' + c + ')', 'i32'); }],
        toFloat: [0, 0, function () { return E('__R.toFloat(' + c + ')', 'f'); }],
        toDouble: [0, 0, function () { return E('__R.toFloat(' + c + ')', 'f'); }],
        indexOf: [1, 2, function () { return E('(' + c + ').indexOf(' + sv(a2[0]) + (a2[1] ? ',' + a2[1].c : '') + ')', INTK); }],
        lastIndexOf: [1, 1, function () { return E('(' + c + ').lastIndexOf(' + sv(a2[0]) + ')', INTK); }],
        substring: [1, 2, function () { return E('(' + c + ').substring(' + a2[0].c + (a2[1] ? ',' + a2[1].c : '') + ')', 's'); }],
        charAt: [1, 1, function () { return E('__R.charAt(' + c + ',' + a2[0].c + ')', 'c'); }],
        equals: [1, 1, function () { return E('((' + c + ')===' + sv(a2[0]) + '?1:0)', 'b'); }],
        equalsIgnoreCase: [1, 1, function () { return E('((' + c + ').toLowerCase()===' + sv(a2[0]) + '.toLowerCase()?1:0)', 'b'); }],
        startsWith: [1, 1, function () { return E('((' + c + ').indexOf(' + sv(a2[0]) + ')===0?1:0)', 'b'); }],
        endsWith: [1, 1, function () { return E('(__R.ends(' + c + ',' + sv(a2[0]) + ')?1:0)', 'b'); }],
        compareTo: [1, 1, function () { return E('__R.cmp(' + c + ',' + sv(a2[0]) + ')', INTK); }],
        c_str: [0, 0, function () { return E(c, 's'); }],
        isEmpty: [0, 0, function () { return E('((' + c + ').length?0:1)', 'b'); }],
        reserve: [1, 1, function () { return E('1', 'b'); }],
        toCharArray: [2, 2, function () { if (!a2[0].lv) err('toCharArray : le 1er paramètre doit être un tableau de char', mt); return E(assign(a2[0].lv, '(' + c + ').slice(0,Math.max(0,(' + a2[1].c + ')-1))'), 'v'); }],
        getBytes: [2, 2, function () { return E('0', 'v'); }],
        toUpperCase: [0, 0, function () { return mut('(' + c + ').toUpperCase()'); }],
        toLowerCase: [0, 0, function () { return mut('(' + c + ').toLowerCase()'); }],
        trim: [0, 0, function () { return mut('(' + c + ').trim()'); }],
        replace: [2, 2, function () { return mut('(' + c + ').split(' + sv(a2[0]) + ').join(' + sv(a2[1]) + ')'); }],
        concat: [1, 1, function () { return mut('(' + c + ')+' + sv(a2[0])); }],
        remove: [1, 2, function () { return mut('__R.remove(' + c + ',' + a2[0].c + (a2[1] ? ',' + a2[1].c : '') + ')'); }],
        setCharAt: [2, 2, function () { return mut('__R.setChar(' + c + ',' + a2[0].c + ',' + a2[1].c + ')'); }]
      }[m];
      if (!S) throw new CErr(mt.line, 'la méthode .' + m + '() des String n’existe pas ou n’est pas simulée');
      nargs('.' + m, a2, S[0], S[1], mt); return S[2]();
    }

    // fonctions de base (nom → [min, max, type renvoyé, générateur de code])
    var BI = {
      pinMode: [2, 2, 'v', function (a) { return '__R.pinMode(' + a[0].c + ',' + a[1].c + ')'; }],
      digitalWrite: [2, 2, 'v', function (a) { return '__R.dw(' + a[0].c + ',' + truth(a[1]) + ')'; }],
      digitalRead: [1, 1, INTK, function (a) { return '__R.dr(' + a[0].c + ')'; }],
      analogRead: [1, 1, INTK, function (a) { return '__R.ar(' + a[0].c + ')'; }],
      analogWrite: [2, 2, 'v', function (a) { return '__R.aw(' + a[0].c + ',' + a[1].c + ')'; }],
      analogReference: [1, 1, 'v', function () { return '0'; }],
      analogReadResolution: [1, 1, 'v', function (a) { return '__R.adcRes(' + a[0].c + ')'; }],
      analogWriteResolution: [1, 1, 'v', function (a) { return '__R.pwmRes(' + a[0].c + ')'; }],
      delay: [1, 1, 'v', function (a) { return '(yield __R.wait(' + a[0].c + ',1e-3))'; }],
      delayMicroseconds: [1, 1, 'v', function (a) { return '(yield __R.wait(' + a[0].c + ',1e-6))'; }],
      millis: [0, 0, 'u32', function () { return '__R.millis()'; }],
      micros: [0, 0, 'u32', function () { return '__R.micros()'; }],
      tone: [2, 3, 'v', function (a) { return '__R.tone(' + a[0].c + ',' + a[1].c + ',' + (a[2] ? a[2].c : 0) + ')'; }],
      noTone: [1, 1, 'v', function (a) { return '__R.noTone(' + a[0].c + ')'; }],
      pulseIn: [2, 3, 'u32', function (a) { return '(yield* __R.pulseIn(' + a[0].c + ',' + a[1].c + ',' + (a[2] ? a[2].c : 1000000) + '))'; }],
      map: [5, 5, 'i32', function (a) { return '__R.map(' + a.map(function (x) { return x.c; }).join(',') + ')'; }],
      random: [1, 2, 'i32', function (a) { return '__R.random(' + a[0].c + (a[1] ? ',' + a[1].c : '') + ')'; }],
      randomSeed: [1, 1, 'v', function (a) { return '__R.seed(' + a[0].c + ')'; }],
      sqrt: [1, 1, 'f', function (a) { return 'Math.sqrt(' + a[0].c + ')'; }],
      pow: [2, 2, 'f', function (a) { return 'Math.pow(' + a[0].c + ',' + a[1].c + ')'; }],
      sin: [1, 1, 'f', function (a) { return 'Math.sin(' + a[0].c + ')'; }],
      cos: [1, 1, 'f', function (a) { return 'Math.cos(' + a[0].c + ')'; }],
      tan: [1, 1, 'f', function (a) { return 'Math.tan(' + a[0].c + ')'; }],
      asin: [1, 1, 'f', function (a) { return 'Math.asin(' + a[0].c + ')'; }],
      acos: [1, 1, 'f', function (a) { return 'Math.acos(' + a[0].c + ')'; }],
      atan: [1, 1, 'f', function (a) { return 'Math.atan(' + a[0].c + ')'; }],
      atan2: [2, 2, 'f', function (a) { return 'Math.atan2(' + a[0].c + ',' + a[1].c + ')'; }],
      exp: [1, 1, 'f', function (a) { return 'Math.exp(' + a[0].c + ')'; }],
      log: [1, 1, 'f', function (a) { return 'Math.log(' + a[0].c + ')'; }],
      log10: [1, 1, 'f', function (a) { return 'Math.log10(' + a[0].c + ')'; }],
      floor: [1, 1, 'f', function (a) { return 'Math.floor(' + a[0].c + ')'; }],
      ceil: [1, 1, 'f', function (a) { return 'Math.ceil(' + a[0].c + ')'; }],
      round: [1, 1, 'i32', function (a) { return '__R.round(' + a[0].c + ')'; }],
      fabs: [1, 1, 'f', function (a) { return 'Math.abs(' + a[0].c + ')'; }],
      fmod: [2, 2, 'f', function (a) { return '((' + a[0].c + ')%(' + a[1].c + '))'; }],
      fmin: [2, 2, 'f', function (a) { return 'Math.min(' + a[0].c + ',' + a[1].c + ')'; }],
      fmax: [2, 2, 'f', function (a) { return 'Math.max(' + a[0].c + ',' + a[1].c + ')'; }],
      isnan: [1, 1, 'b', function (a) { return '(isNaN(' + a[0].c + ')?1:0)'; }],
      isinf: [1, 1, 'b', function (a) { return '(Math.abs(' + a[0].c + ')===Infinity?1:0)'; }],
      isDigit: [1, 1, 'b', function (a) { return '(__R.isDigit(' + a[0].c + ')?1:0)'; }],
      isAlpha: [1, 1, 'b', function (a) { return '(/[A-Za-z]/.test(String.fromCharCode(' + a[0].c + '))?1:0)'; }],
      isAlphaNumeric: [1, 1, 'b', function (a) { return '(/[A-Za-z0-9]/.test(String.fromCharCode(' + a[0].c + '))?1:0)'; }],
      isSpace: [1, 1, 'b', function (a) { return '(/\\s/.test(String.fromCharCode(' + a[0].c + '))?1:0)'; }],
      isUpperCase: [1, 1, 'b', function (a) { return '(/[A-Z]/.test(String.fromCharCode(' + a[0].c + '))?1:0)'; }],
      isLowerCase: [1, 1, 'b', function (a) { return '(/[a-z]/.test(String.fromCharCode(' + a[0].c + '))?1:0)'; }],
      toUpperCase: [1, 1, 'c', function (a) { return 'String.fromCharCode(' + a[0].c + ').toUpperCase().charCodeAt(0)'; }],
      toLowerCase: [1, 1, 'c', function (a) { return 'String.fromCharCode(' + a[0].c + ').toLowerCase().charCodeAt(0)'; }],
      bitRead: [2, 2, INTK, function (a) { return '(((' + a[0].c + ')>>>(' + a[1].c + '))&1)'; }],
      bit: [1, 1, 'u32', function (a) { return '((1<<(' + a[0].c + '))>>>0)'; }],
      lowByte: [1, 1, 'u8', function (a) { return '((' + a[0].c + ')&255)'; }],
      highByte: [1, 1, 'u8', function (a) { return '(((' + a[0].c + ')>>8)&255)'; }],
      word: [2, 2, 'u16', function (a) { return '((((' + a[0].c + ')&255)<<8)|((' + a[1].c + ')&255))'; }],
      shiftOut: [4, 4, 'v', function (a) { return '__R.shiftOut(' + a.map(function (x) { return x.c; }).join(',') + ')'; }],
      shiftIn: [3, 3, 'u8', function (a) { return '__R.shiftIn(' + a.map(function (x) { return x.c; }).join(',') + ')'; }],
      interrupts: [0, 0, 'v', function () { return '0'; }],
      noInterrupts: [0, 0, 'v', function () { return '0'; }],
      yield: [0, 0, 'v', function () { return '(yield 0)'; }],
      strlen: [1, 1, 'u16', function (a) { return '(' + sv(a[0]) + ').length'; }],
      strcmp: [2, 2, INTK, function (a) { return '__R.cmp(' + sv(a[0]) + ',' + sv(a[1]) + ')'; }],
      strncmp: [3, 3, INTK, function (a) { return '__R.cmp((' + sv(a[0]) + ').slice(0,' + a[2].c + '),(' + sv(a[1]) + ').slice(0,' + a[2].c + '))'; }],
      strstr: [2, 2, 'b', function (a) { return '((' + sv(a[0]) + ').indexOf(' + sv(a[1]) + ')>=0?1:0)'; }],
      atoi: [1, 1, INTK, function (a) { return '__R.toInt(' + sv(a[0]) + ')'; }],
      atol: [1, 1, 'i32', function (a) { return '__R.toInt(' + sv(a[0]) + ')'; }],
      atof: [1, 1, 'f', function (a) { return '__R.toFloat(' + sv(a[0]) + ')'; }],
      // ESP32
      ledcSetup: [3, 3, 'u32', function (a) { return '__R.ledcSetup(' + a[0].c + ',' + a[1].c + ',' + a[2].c + ')'; }, 'esp'],
      ledcAttachPin: [2, 2, 'v', function (a) { return '__R.ledcAttachPin(' + a[0].c + ',' + a[1].c + ')'; }, 'esp'],
      ledcAttach: [3, 3, 'b', function (a) { return '__R.ledcAttach(' + a[0].c + ',' + a[1].c + ',' + a[2].c + ')'; }, 'esp'],
      ledcAttachChannel: [4, 4, 'b', function (a) { return '__R.ledcAttach(' + a[0].c + ',' + a[1].c + ',' + a[2].c + ',' + a[3].c + ')'; }, 'esp'],
      ledcWrite: [2, 2, 'v', function (a) { return '__R.ledcWrite(' + a[0].c + ',' + a[1].c + ')'; }, 'esp'],
      ledcWriteTone: [2, 2, 'u32', function (a) { return '__R.ledcWriteTone(' + a[0].c + ',' + a[1].c + ')'; }, 'esp'],
      ledcDetachPin: [1, 1, 'v', function (a) { return '__R.ledcDetach(' + a[0].c + ')'; }, 'esp'],
      ledcDetach: [1, 1, 'b', function (a) { return '__R.ledcDetach(' + a[0].c + ')'; }, 'esp'],
      dacWrite: [2, 2, 'v', function (a) { return '__R.dacWrite(' + a[0].c + ',' + a[1].c + ')'; }, 'esp'],
      analogReadMilliVolts: [1, 1, 'u32', function (a) { return '__R.arMv(' + a[0].c + ')'; }, 'esp'],
      analogSetAttenuation: [1, 1, 'v', function () { return '0'; }, 'esp'],
      touchRead: [1, 1, 'u16', function () { return '60'; }, 'esp'],
      hallRead: [0, 0, 'i32', function () { return '0'; }, 'esp'],
      temperatureRead: [0, 0, 'f', function () { return '45.5'; }, 'esp'],
      esp_random: [0, 0, 'u32', function () { return '__R.random(0,2147483647)'; }, 'esp']
    };
    function parsePrimary() {
      var t = next();
      if (t.t === 'num') return E(String(t.v), t.k);
      if (t.t === 'str') return E(JSON.stringify(t.v), 's');
      if (t.t === 'op' && t.v === '(') { var e = parseExpr(); expect(')', 'pour fermer la parenthèse'); return e; }
      if (t.t === 'op' && t.v === '{') err('les listes { … } ne sont permises que pour initialiser un tableau ou une structure', t);
      if (t.t !== 'id') throw new CErr(t.line, 'expression attendue, trouvé « ' + (t.t === 'eof' ? 'fin du programme' : t.v) + ' »');
      var name = t.v;
      if (name === 'Serial') { var se = E('1', 'b'); se.serial = true; return se; }
      if ((name === 'Serial1' || name === 'Serial2') && board.esp) { var se2 = E('1', 'b'); se2.serial = true; return se2; }
      if (OBJS[name] && !lookup(name)) { var oe = E('__R.obj("' + name + '","' + OBJS[name] + '")', 'o'); oe.cls = OBJS[name]; return oe; }
      if (name === 'sizeof') {
        expect('('); var o;
        if (CLASSES[peek().v] && is(')', 1)) { next(); next(); return E('1', 'u16'); }
        if (startsType()) { var ty0 = parseType(); expect(')'); var SZ0 = { b: 1, c: 1, i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, f: board.esp ? 4 : 4, s: 6 }; return E(String(ty0.td && ty0.td.dims ? ty0.td.dims.reduce(function (x, y) { return x * y; }, 1) * (SZ0[ty0.k] || 1) : (SZ0[ty0.k] || 2)), 'u16'); }
        o = parseExpr(); expect(')');
        if (o.arr && o.k === 'o') return E('(' + o.c + ').length', 'u16');
        if (o.arr) return E('__R.sizeOf(' + o.c + ',"' + o.k + '")', 'u16');
        if (o.k === 's') return E('((' + o.c + ').length+1)', 'u16');
        var SZ = { b: 1, c: 1, i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, f: 4 };
        return E(String(SZ[o.k] || 2), 'u16');
      }
      if ((name === 'F' || name === 'PSTR') && is('(')) { expect('('); var fe = parseAssign(); expect(')'); return fe; }
      if (/^pgm_read_(byte|word|dword|float|ptr)(_near|_far)?$/.test(name) && is('(')) {
        expect('('); var pe = parseAssign(); expect(')');
        if (pe.addr) return E(pe.addr.c, pe.addr.k);
        if (pe.arr) return E('__R.aget(' + pe.c + ',0)', pe.k);
        return pe;
      }
      // conversions façon fonction : int(x), float(x), String(x), byte(x)…
      if (TYPEWORDS[name] && is('(')) {
        var conv0 = { 'int': INTK, 'long': 'i32', 'float': 'f', 'double': 'f', 'byte': 'u8', 'char': 'c', 'word': 'u16', 'bool': 'b', 'boolean': 'b', 'String': 's', 'uint8_t': 'u8', 'int16_t': 'i16', 'uint16_t': 'u16', 'int32_t': 'i32', 'uint32_t': 'u32', 'unsigned': INTK === 'i32' ? 'u32' : 'u16' }[name];
        var a0 = args();
        if (!conv0) err('conversion ' + name + '() non prise en charge', t);
        if (conv0 === 's') { nargs('String', a0, 0, 2, t); if (!a0.length) return E('""', 's'); return E('__R.str(' + a0[0].c + ',"' + a0[0].k + '"' + (a0[1] ? ',' + a0[1].c : '') + ')', 's'); }
        nargs(name, a0, 1, 1, t); return E(conv(a0[0], conv0), conv0);
      }
      if (CLASSES[name] && is('::')) { // fonction statique : OneWire::crc8(…)
        next(); var smt = next(), sa = args(), SS = CLASSES[name].s && CLASSES[name].s[smt.v];
        if (!SS) err(name + '::' + smt.v + '() n’existe pas ou n’est pas simulé', smt);
        nargs(name + '::' + smt.v, sa, SS[0], SS[1], smt);
        return E('__R.statik("' + name + '","' + smt.v + '",[' + sa.map(function (x) { return x.c; }).join(',') + '])', SS[2]);
      }
      if (CLASSES[name] && is('(')) { // objet temporaire : Classe(arguments)
        var ca = args(), oe2 = E('__R.mk("' + name + '",[' + ca.map(function (x) { return x.c; }).join(',') + '])', 'o'); oe2.cls = name; return oe2;
      }
      if (is('(')) {
        var a = args();
        if (name === 'min' || name === 'max') { nargs(name, a, 2, 2, t); var km = maxK(asNum(a[0]).k, asNum(a[1]).k); return E('Math.' + name + '(' + a[0].c + ',' + a[1].c + ')', km); }
        if (name === 'abs') { nargs(name, a, 1, 1, t); return E('Math.abs(' + asNum(a[0]).c + ')', promote(a[0].k)); }
        if (name === 'sq') { nargs(name, a, 1, 1, t); var kq = promote(asNum(a[0]).k); return E(kq === 'f' ? '((' + a[0].c + ')*(' + a[0].c + '))' : wrap(kq, '(' + a[0].c + ')*(' + a[0].c + ')'), kq); }
        if (name === 'constrain') { nargs(name, a, 3, 3, t); var kc = maxK(maxK(a[0].k, a[1].k), a[2].k); return E('Math.min(Math.max(' + a[0].c + ',' + a[1].c + '),' + a[2].c + ')', kc); }
        if (name === 'bitSet' || name === 'bitClear' || name === 'bitWrite') {
          nargs(name, a, name === 'bitWrite' ? 3 : 2, name === 'bitWrite' ? 3 : 2, t);
          if (!a[0].lv) err(name + '() modifie une variable : le 1er paramètre doit être une variable', t);
          var f = freeze(a[0].lv), v = name === 'bitSet' ? '(' + f.read + ')|(1<<(' + a[1].c + '))' : name === 'bitClear' ? '(' + f.read + ')&~(1<<(' + a[1].c + '))'
            : '((' + a[2].c + ')?((' + f.read + ')|(1<<(' + a[1].c + '))):((' + f.read + ')&~(1<<(' + a[1].c + '))))';
          return E('(' + f.pre + assign(f.lv, wrap(a[0].lv.k, v)) + ')', a[0].lv.k);
        }
        // fonctions qui écrivent dans un tableau de char
        function needStr(x, fn) { if (!x.lv || x.lv.k !== 's') err(fn + '() : le 1er paramètre doit être un tableau de char (char texte[20];)', t); return x.lv; }
        if (name === 'sprintf' || name === 'snprintf') {
          var off = name === 'snprintf' ? 2 : 1; if (a.length < off + 1) err(name + '() : paramètres manquants', t);
          var lvS = needStr(a[0], name), fmtArgs = a.slice(off).map(function (x) { return x.c; });
          var body = '__R.sprintf(' + fmtArgs.join(',') + ')'; if (name === 'snprintf') body = '(' + body + ').slice(0,Math.max(0,(' + a[1].c + ')-1))';
          return E('(' + assign(lvS, body) + ').length', INTK);
        }
        if (name === 'dtostrf') { nargs(name, a, 4, 4, t); var lvD = needStr(a[3], name); return E(assign(lvD, '__R.dtostrf(' + a[0].c + ',' + a[1].c + ',' + a[2].c + ')'), 's'); }
        if (name === 'itoa' || name === 'ltoa' || name === 'utoa' || name === 'ultoa') { nargs(name, a, 3, 3, t); var lvI = needStr(a[1], name); return E(assign(lvI, '__R.itoa(' + a[0].c + ',' + a[2].c + ')'), 's'); }
        if (name === 'strcpy' || name === 'strncpy' || name === 'strcpy_P') { var lvC = needStr(a[0], name); return E(assign(lvC, name === 'strncpy' ? '(' + sv(a[1]) + ').slice(0,' + a[2].c + ')' : sv(a[1])), 's'); }
        if (name === 'strcat' || name === 'strncat') { var lvA = needStr(a[0], name); return E(assign(lvA, '(' + a[0].c + ')+' + (name === 'strncat' ? '(' + sv(a[1]) + ').slice(0,' + a[2].c + ')' : sv(a[1]))), 's'); }
        if (name === 'memset') { if (a[0].arr) return E('__R.fill(' + a[0].c + ',' + a[1].c + ')', 'v'); if (a[0].lv && a[0].lv.k === 's') return E(assign(a[0].lv, '""'), 'v'); return E('0', 'v'); }
        if (name === 'attachInterrupt' || name === 'detachInterrupt') err('les interruptions (' + name + ') ne sont pas simulées : lisez la broche dans loop() avec digitalRead()', t);
        if (name === 'digitalPinToInterrupt') return E(a[0] ? a[0].c : '0', INTK);
        if (BI[name] && !funcs[name]) {
          var b = BI[name];
          if (b[4] === 'esp' && !board.esp) err(name + '() n’existe que sur ESP32 (' + board.name + ' : utilisez ' + (/ledc/.test(name) ? 'analogWrite' : /dac/.test(name) ? 'analogWrite (MLI)' : 'une autre fonction') + ')', t);
          nargs(name, a, b[0], b[1], t);
          if (name === 'delay' || name === 'delayMicroseconds') asNum(a[0], name + '()');
          return E(b[3](a), b[2]);
        }
        var fn = funcs[name];
        if (!fn) {
          if (lookup(name)) err('« ' + name + ' » est une variable, pas une fonction', t);
          err('fonction « ' + name + ' » inconnue' + suggest(name), t);
        }
        var minP = fn.params.filter(function (p) { return !p.def; }).length;
        if (a.length < minP || a.length > fn.params.length) err(name + '() attend ' + (minP === fn.params.length ? minP : minP + ' à ' + fn.params.length) + ' paramètre(s), trouvé ' + a.length, t);
        if (!curFn) err('on ne peut pas appeler la fonction ' + name + '() pour initialiser une variable globale : faites-le dans setup()', t);
        var pre = [], post = [];
        var cs = a.map(function (x, i) {
          var pp = fn.params[i];
          if (pp.arr) { if (!x.arr && !(x.k === 's' && pp.k === 's')) err('le paramètre ' + (i + 1) + ' de ' + name + '() doit être un tableau', t); return x.c; }
          if (pp.ref) {
            if (!x.lv) err('le paramètre ' + (i + 1) + ' de ' + name + '() est passé par référence (&) : il faut une variable', t);
            var tr = tmp(); pre.push(tr + '=__R.ref(' + x.c + ')'); post.push(assign(x.lv, tr + '.v')); return tr;
          }
          if (pp.k === 'st' || x.k === 'st') return '__R.clone(' + x.c + ')';
          return conv(x, pp.k);
        });
        var call = '(yield* ' + jsName(name) + '(' + cs.join(',') + '))';
        if (pre.length) { var trs = tmp(); call = '(' + pre.join(',') + ',' + trs + '=' + call + ',' + post.join(',') + ',' + trs + ')'; }
        return E(call, fn.k);
      }
      if (/^B[01]{1,8}$/.test(name) && !lookup(name)) return E(String(parseInt(name.slice(1), 2)), INTK);
      if (name === '__FILE__' || name === '__DATE__' || name === '__TIME__') return E(JSON.stringify(name === '__FILE__' ? 'croquis.ino' : name === '__DATE__' ? 'Dec  7 2026' : '12:00:00'), 's');
      if (name === '__LINE__') return E(String(t.line), INTK);
      if (CONSTS[name] && !lookup(name)) { var bc = CONSTS[name]; if (typeof bc[0] === 'string') return E(JSON.stringify(bc[0]), 's'); return E(isNaN(bc[0]) ? 'NaN' : (bc[0] === Infinity ? 'Infinity' : String(bc[0])), bc[1]); }
      var vr = lookup(name);
      if (!vr) {
        if (funcs[name]) err('« ' + name + ' » est une fonction : ajoutez des parenthèses ' + name + '()', t);
        if (CLASSES[name]) err('« ' + name + ' » est un type (classe) : déclarez un objet, par exemple « ' + name + ' monObjet(...); »', t);
        err('« ' + name + ' » n’est pas déclaré' + suggest(name), t);
      }
      var ex = E(vr.js, vr.k);
      if (vr.obj && !vr.arr) { ex.cls = vr.obj; return ex; }
      if (vr.obj) ex.cls = vr.obj;
      ex.st = vr.st;
      if (vr.arr) { ex.arr = true; ex.dims = vr.dims; ex.name = name; ex.isConst = vr.isConst; }
      else ex.lv = { type: 'var', js: vr.js, k: vr.k, name: name, isConst: vr.isConst, st: vr.st };
      return ex;
    }
    var refArgs = [];
    function suggestIn(name, cands) {
      var lo = name.toLowerCase(), best = null;
      cands.forEach(function (c) { if (c.toLowerCase() === lo && c !== name) best = c; });
      if (!best) cands.forEach(function (c) { if (!best && Math.abs(c.length - name.length) <= 2 && lev(c.toLowerCase(), lo) <= (name.length > 5 ? 2 : 1)) best = c; });
      return best ? ' (vouliez-vous écrire « ' + best + ' » ? Attention aux majuscules)' : '';
    }
    function suggest(name) {
      var cands = Object.keys(BI).concat(Object.keys(CONSTS), Object.keys(funcs), Object.keys(globals), ['Serial', 'String', 'setup', 'loop']);
      for (var i = scopes.length - 1; i >= 0; i--) cands = cands.concat(Object.keys(scopes[i]));
      var s = suggestIn(name, cands);
      if (!s && /^(lcd|display|dht|sensors|oled|servo|myservo|WiFi)$/i.test(name)) s = ' (avez-vous déclaré l’objet et inclus sa bibliothèque avec #include ?)';
      return s;
    }
    function lev(a, b) { var d = []; for (var i = 0; i <= a.length; i++) { d[i] = [i]; for (var j = 1; j <= b.length; j++) d[i][j] = i ? Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : j; } return d[a.length][b.length]; }

    // ---------- déclarations
    function zero(k, st) { return k === 's' ? '""' : (k === 'st' ? '__R.mkst(' + JSON.stringify(STRUCTS[st]) + ',[])' : (k === 'o' ? 'null' : '0')); }
    function parseInitList(k, depth, st) {
      expect('{'); var items = [];
      if (!is('}')) do {
        if (is('}')) break;
        if (is('{')) items.push(parseInitList(k, depth + 1, st));
        else if (k === 'st') { var ie = parseAssign(); items.push(ie.c); }
        else items.push(conv(parseAssign(), k));
      } while (is(',') && next());
      expect('}');
      return '[' + items.join(',') + ']';
    }
    function parseDeclarators(ty, isGlobal) {
      var code = [];
      do {
        var nt = next(); if (nt.t !== 'id') throw new CErr(nt.line, inFor ? 'for ( … ; … ; … ) : séparez les trois parties par des points-virgules « ; »' : 'nom de variable attendu');
        if (TYPEWORDS[nt.v] || QUALS[nt.v]) throw new CErr(nt.line, '« ' + nt.v + ' » est un mot réservé');
        if (inFor && scopes.length && scopes[scopes.length - 1][nt.v]) throw new CErr(nt.line, 'for ( … ; … ; … ) : séparez les trois parties par des points-virgules « ; », pas par des virgules');
        if (is('(') && !isGlobal && !ty.st) err('« ' + nt.v + ' » : on ne peut pas définir une fonction à l’intérieur d’une autre fonction (vérifiez les accolades { })', nt);
        var dims = ty.td && ty.td.dims ? ty.td.dims.slice() : [];
        while (is('[')) { next(); if (is(']')) { dims.push(null); next(); continue; } var de = parseExpr(); expect(']'); dims.push(de.c); }
        while (peek().t === 'id' && QUALS[peek().v] === 1) next(); // const char texte[] PROGMEM = …
        if (ty.ptr) err('les pointeurs (' + KNAME[ty.k] + ' *) ne sont pas pris en charge : utilisez un tableau', nt);
        var k = ty.k;
        var info = { k: k, isConst: ty.isConst, js: jsName(nt.v) + (isGlobal || !ty.isStatic ? '' : '_s' + (uid++)), arr: dims.length > 0, dims: dims.length, st: ty.st };
        if (info.arr && (k === 'c') && dims.length === 1) { info.k = 's'; info.arr = false; info.dims = 0; info.charArr = true; }
        var init;
        if (is('=')) {
          next();
          if (info.arr) { if (is('{')) init = '__R.arr([' + dims.join(',') + '],' + parseInitList(k, 0, ty.st) + ',' + (k === 'st' ? '()=>' + zero(k, ty.st) : zero(k)) + (k === 'st' ? ',' + JSON.stringify(STRUCTS[ty.st]) : '') + ')'; else if (peek().t === 'str' && (k === 'c' || k === 'u8')) init = '__R.arr([' + dims.join(',') + '],' + JSON.stringify(Array.from(next().v).map(function (c) { return c.charCodeAt(0); }).concat([0])) + ',0)'; else err('un tableau s’initialise avec { … }'); }
          else if (info.charArr) { if (is('{')) { var il = parseInitList('c', 0); init = '__R.charsToStr(' + il + ')'; } else { var ie = parseAssign(); if (ie.k !== 's') err('un tableau de char s’initialise avec un texte entre guillemets'); init = ie.c; } }
          else if (k === 'st') { if (is('{')) init = '__R.mkst(' + JSON.stringify(STRUCTS[ty.st]) + ',' + parseInitList(k, 0, ty.st) + ')'; else init = '__R.clone(' + parseAssign().c + ')'; }
          else { var ie2 = parseAssign(); if (k === 'auto') info.k = ie2.k === 'v' ? INTK : ie2.k; init = conv(ie2, info.k); if (ie2.k === 'o') { info.obj = ie2.cls; } }
        } else if (is('{') && !info.arr && k !== 'st') { // int x{5};
          var li = parseInitList(k, 0); init = '(' + li + ')[0]??0';
        } else {
          if (info.arr) { if (dims.some(function (d) { return d === null; })) err('taille du tableau manquante'); init = '__R.arr([' + dims.join(',') + '],[],' + (k === 'st' ? '()=>' + zero(k, ty.st) : zero(k)) + ')'; }
          else init = zero(info.k, ty.st);
        }
        if (k === 'auto' && info.k === 'auto') err('« auto » demande une valeur initiale', nt);
        declare(nt.v, info, nt);
        if (!isGlobal && ty.isStatic) { statics.push('let ' + info.js + '=' + init + ';'); }
        else code.push('let ' + info.js + '=' + init + ';');
      } while (is(',') && next());
      expect(';', 'après la déclaration');
      return code.join('');
    }
    var statics = [], inFor = false;
    function parseObjectDecl(isGlobal) { // Classe nom(args); Classe nom = Classe(args); Classe nom;
      var ct = next(), cls = ct.v, C = CLASSES[cls], code = [];
      if (is('*')) err('les pointeurs vers des objets ne sont pas pris en charge : déclarez directement « ' + cls + ' nom(...); »');
      do {
        var nt = next(); if (nt.t !== 'id') throw new CErr(nt.line, 'nom de l’objet attendu après ' + cls);
        var a = [];
        if (is('[')) { // tableau d'objets : OneWire bus[] = { 3, 7 };  Servo s[4];
          next(); var nd = is(']') ? null : parseExpr().c; expect(']'); var items = [];
          if (is('=')) { next(); expect('{'); if (!is('}')) do { var ie = parseAssign(); items.push('__R.mk("' + cls + '",[' + ie.c + '])'); } while (is(',') && next()); expect('}'); }
          declare(nt.v, { k: 'o', obj: cls, js: jsName(nt.v), arr: true, dims: 1 }, nt);
          code.push('let ' + jsName(nt.v) + '=__R.arr([' + (nd === null ? items.length : nd) + '],[' + items.join(',') + '],()=>__R.mk("' + cls + '",[]));');
          continue;
        }
        if (is('(')) a = args();
        else if (is('=')) { next(); if (isId(cls) && is('(', 1)) { next(); a = args(); } else { var e = parseAssign(); declare(nt.v, { k: 'o', obj: cls, js: jsName(nt.v) }, nt); code.push('let ' + jsName(nt.v) + '=' + e.c + ';'); continue; } }
        else if (is('{')) { next(); if (!is('}')) do { a.push(parseAssign()); } while (is(',') && next()); expect('}'); }
        if (C.ctor && (a.length < C.ctor[0] || a.length > C.ctor[1])) throw new CErr(nt.line, cls + ' ' + nt.v + '(…) attend ' + (C.ctor[0] === C.ctor[1] ? C.ctor[0] : C.ctor[0] + ' à ' + C.ctor[1]) + ' paramètre(s), trouvé ' + a.length + (C.ctorHelp ? ' — ' + C.ctorHelp : ''));
        declare(nt.v, { k: 'o', obj: cls, js: jsName(nt.v) }, nt);
        code.push('let ' + jsName(nt.v) + '=__R.mk("' + cls + '",[' + a.map(function (x) { return x.c; }).join(',') + ']);');
      } while (is(',') && next());
      expect(';', 'après la déclaration de l’objet');
      return code.join('');
    }
    function parseEnum() { // enum Nom { A, B = 5, C }; (éventuellement suivi de variables)
      next(); if (isId('class')) next();
      var name = isId() ? next().v : null, val = 0;
      if (is(':')) { next(); parseType(); }
      expect('{');
      while (!is('}')) {
        var it = next(); if (it.t !== 'id') err('nom attendu dans enum');
        if (is('=')) { next(); var e = parseTernary(); try { val = (new Function('__R', 'return ' + e.c))({}); } catch (x) { err('valeur d’enum non constante'); } }
        addConst(it.v, val, INTK); val++;
        if (is(',')) next(); else break;
      }
      expect('}');
      if (name) ENUMS[name] = 1;
      if (isId()) { pos--; pos--; /* revenir sur « } » puis nom ? */ pos += 2; return parseDeclarators({ k: INTK }, scopes.length === 0); }
      expect(';', 'après enum { … }');
      return '';
    }
    function parseStruct(isTypedef) { // struct Nom { type champ; … };
      next(); var name = isId() ? next().v : '__anon' + (uid++);
      if (STRUCTS[name] && STRUCTS[name].done && is('{')) { skipBalanced(); if (isId()) return parseDeclarators({ k: 'st', st: name }, scopes.length === 0); expect(';'); return ''; }
      if (!is('{')) { pos -= 2; return null; }
      next(); var S = { name: name, f: {}, order: [] };
      while (!is('}')) {
        if (peek().t === 'eof') err('il manque « } » pour fermer la structure');
        var ty = parseType();
        do {
          var fn = next(); if (fn.t !== 'id') err('nom de champ attendu');
          var dims = ty.td && ty.td.dims ? ty.td.dims.map(String) : []; while (is('[')) { next(); var de = parseExpr(); expect(']'); dims.push(de.c); }
          var fk = ty.k; if (dims.length === 1 && fk === 'c') { fk = 's'; dims = []; }
          S.f[fn.v] = { k: fk, st: ty.st, dims: dims.length, dimv: dims }; S.order.push(fn.v);
        } while (is(',') && next());
        expect(';', 'après le champ');
      }
      next();
      // valeurs par défaut des champs
      S.init = S.order.map(function (f) { var F = S.f[f]; return F.dims ? { arr: F.dimv.map(function (d) { try { return (new Function('return ' + d))(); } catch (e) { return 1; } }), z: F.k === 's' ? '' : 0 } : (F.k === 's' ? '' : F.k === 'st' ? { st: F.st } : 0); });
      STRUCTS[name] = S; S.done = true;
      if (isTypedef) { var alias = next().v; STRUCTS[alias] = S; expect(';'); return ''; }
      if (isId()) return parseDeclarators({ k: 'st', st: name }, scopes.length === 0);
      expect(';', 'après struct { … }');
      return '';
    }

    // ---------- instructions
    function block() {
      expect('{'); scopes.push({}); var c = [];
      while (!is('}')) { if (peek().t === 'eof') err('il manque une accolade fermante « } »'); c.push(statement()); }
      next(); scopes.pop(); return '{' + c.join('') + '}';
    }
    function tick() { return 'if(--__R.b<=0)yield 0;'; }
    function cond() { expect('(', 'après le mot-clé'); var e = parseExpr(); expect(')', 'pour fermer la condition'); if (e.isAssign) warnings.push({ line: e.isAssign, msg: 'condition avec « = » (affectation) : pour comparer, écrivez « == »' }); return truth(e); }
    function declStart() {
      var t = peek();
      if (t.t !== 'id') return null;
      if (t.v === 'enum') return 'enum';
      if (t.v === 'struct' && (is('{', 1) || (isId(undefined, 1) && is('{', 2)))) return 'struct';
      if (t.v === 'typedef') return 'typedef';
      if (CLASSES[t.v] && isId(undefined, 1)) return 'obj';
      if (startsType()) return 'var';
      return null;
    }
    function statement() {
      var t = peek();
      if (t.t === 'op') {
        if (t.v === '{') return block();
        if (t.v === ';') { next(); return ';'; }
      }
      if (t.t === 'id') {
        switch (t.v) {
          case 'if': next(); var c = cond(); if (is(';')) warnings.push({ line: t.line, msg: 'point-virgule juste après if (…) : l’instruction suivante est toujours exécutée' }); var th = sub(); var el = ''; if (isId('else')) { next(); el = 'else ' + sub(); } return 'if(' + c + ')' + th + el;
          case 'while': next(); var c2 = cond(); loopDepth++; var b2 = sub(); loopDepth--; return 'while(' + c2 + '){' + tick() + b2 + '}';
          case 'do': next(); loopDepth++; var b3 = sub(); loopDepth--; if (!isId('while')) err('« while » attendu après le bloc do { … }'); next(); var c3 = cond(); expect(';'); return 'do{' + tick() + b3 + '}while(' + c3 + ');';
          case 'for':
            next(); expect('(', 'après for'); scopes.push({});
            var init = '';
            if (startsType()) { var ty = parseType(); inFor = true; try { init = parseDeclarators(ty, false); } finally { inFor = false; } } else if (!is(';')) { init = parseExpr().c + ';'; expect(';', 'dans for ( … ; … ; … )'); } else next();
            var c4 = is(';') ? '1' : truth(parseExpr()); expect(';', 'dans for ( … ; … ; … )');
            var inc = is(')') ? '' : parseExpr().c; expect(')', 'pour fermer for ( … )');
            loopDepth++; var b4 = sub(); loopDepth--; scopes.pop();
            return '{' + init + 'for(;' + c4 + ';' + inc + '){' + tick() + b4 + '}}';
          case 'switch':
            next(); expect('('); var sv0 = parseExpr(); expect(')'); expect('{'); switchDepth++; scopes.push({});
            if (sv0.k === 's') err('switch ne fonctionne qu’avec des nombres ou des caractères, pas avec des String (utilisez if / else if)');
            var sc = 'switch(' + sv0.c + '){';
            while (!is('}')) {
              if (isId('case')) { next(); var ce = parseTernary(); if (is('...')) { err('les intervalles « case a ... b » ne sont pas pris en charge'); } expect(':'); sc += 'case ' + ce.c + ':'; }
              else if (isId('default')) { next(); expect(':'); sc += 'default:'; }
              else { if (peek().t === 'eof') err('il manque « } » pour fermer switch'); sc += statement(); }
            }
            next(); switchDepth--; scopes.pop(); return sc + '}';
          case 'break': next(); expect(';'); if (!loopDepth && !switchDepth) err('break en dehors d’une boucle ou d’un switch', t); return 'break;';
          case 'continue': next(); expect(';'); if (!loopDepth) err('continue en dehors d’une boucle', t); return 'continue;';
          case 'return':
            next(); if (is(';')) { next(); if (curFn.k !== 'v') err('la fonction ' + curFn.name + '() doit renvoyer une valeur', t); return 'return;'; }
            var re = parseExpr(); expect(';');
            if (curFn.k === 'v') err('la fonction ' + curFn.name + '() est void : elle ne renvoie pas de valeur', t);
            return 'return ' + conv(re, curFn.k) + ';';
          case 'goto': err('goto n’est pas pris en charge', t); break;
          case 'else': err('« else » sans « if » (vérifiez les accolades et les points-virgules)', t); break;
          case 'case': case 'default': err('« ' + t.v + ' » en dehors d’un switch', t); break;
          case 'void': if (isId(undefined, 1) && is('(', 2)) err('« ' + peek(1).v + '() » : on ne peut pas définir une fonction à l’intérieur d’une autre fonction (une accolade « } » manque probablement au-dessus)', t); break;
        }
        var ds = declStart();
        if (ds === 'enum') return parseEnum();
        if (ds === 'struct') { var sr = parseStruct(false); if (sr !== null) return sr; }
        if (ds === 'obj') return parseObjectDecl(false);
        if (ds === 'var' || (ds === 'struct')) { var ty2 = parseType(); if (ty2.k === 'v') err('une variable ne peut pas être de type void', t); return parseDeclarators(ty2, false); }
        if (isId(undefined) && isId(undefined, 1) && !TYPEWORDS[t.v] && (peek(2).t === 'op' && (peek(2).v === ';' || peek(2).v === '(' || peek(2).v === '=' || peek(2).v === ','))) {
          if (/^[A-Z]/.test(t.v)) err('le type « ' + t.v + ' » est inconnu : avez-vous oublié le #include de sa bibliothèque ?', t);
          err('type « ' + t.v + ' » inconnu' + suggestIn(t.v, Object.keys(TYPEWORDS)), t);
        }
      }
      var e = parseExpr(); expect(';');
      return e.c + ';';
    }
    function sub() { scopes.push({}); var s = statement(); scopes.pop(); return '{' + s + '}'; }

    // ---------- passe 1 : repérer les fonctions (appel avant définition) et les structures
    function skipBalanced() { var d = 0; do { if (is('{') || is('(') || is('[')) d++; else if (is('}') || is(')') || is(']')) d--; next(); } while (d > 0 && peek().t !== 'eof'); }
    (function scan() {
      var save = pos, depth = 0;
      while (peek().t !== 'eof') {
        if (depth === 0 && isId('struct') && (is('{', 1) || (isId(undefined, 1) && is('{', 2)))) { var sp = pos; try { parseStruct(false); } catch (e) { pos = sp; next(); } continue; }
        if (depth === 0 && isId('typedef') && isId('struct', 1)) { var sp2 = pos; try { next(); parseStruct(true); } catch (e) { pos = sp2; next(); } continue; }
        if (depth === 0 && isId('enum')) { var sp3 = pos; try { parseEnum(); } catch (e) { pos = sp3; next(); } continue; }
        if (is('{')) depth++; else if (is('}')) depth--;
        if (depth === 0 && startsType()) {
          var p0 = pos;
          try {
            var ty = parseType();
            if (peek().t === 'id' && is('(', 1)) {
              var nm = next(); next(); var params = [];
              if (!is(')')) {
                if (isId('void') && is(')', 1)) next();
                else do {
                  var pt = parseType(); var pn = peek().t === 'id' ? next().v : '_' + params.length; var arr = !!(pt.ptr || (pt.td && pt.td.dims));
                  while (is('[')) { next(); while (!is(']')) next(); next(); arr = true; }
                  var def = false; if (is('=')) { next(); var dstart = pos; parseAssign(); def = true; params.defs = params.defs || {}; params.defs[params.length] = [dstart, pos]; }
                  params.push({ k: pt.k, name: pn, arr: arr, ref: pt.ref, st: pt.st, def: def });
                } while (is(',') && next());
              }
              if (is(')')) {
                next();
                if (is('{') || is(';')) {
                  if (!funcs[nm.v] || is('{')) funcs[nm.v] = { name: nm.v, k: ty.k, params: params, line: nm.line, st: ty.st };
                }
              }
            }
          } catch (e) { /* erreurs signalées à la passe 2 */ }
          pos = Math.max(pos, p0 + 1); continue;
        }
        next();
      }
      pos = save;
    })();

    // ---------- passe 2 : génération
    var fnCode = [], globCode = [], defined = {};
    while (peek().t !== 'eof') {
      var t0 = peek();
      if (is(';')) { next(); continue; }
      if (isId('typedef')) {
        next();
        if (isId('struct')) { parseStruct(true); continue; }
        if (isId('enum')) { var sv = pos; parseEnum(); continue; }
        var tdt = parseType(); var tn = next(); var tdims = []; while (is('[')) { next(); var dd = parseExpr(); expect(']'); try { tdims.push((new Function('return ' + dd.c))()); } catch (e) { tdims.push(1); } }
        expect(';'); TYPEDEFS[tn.v] = { k: tdt.k, dims: tdims.length ? tdims : null }; continue;
      }
      if (isId('enum')) { globCode.push(parseEnum()); continue; }
      if (isId('struct') && (is('{', 1) || (isId(undefined, 1) && is('{', 2)))) { globCode.push(parseStruct(false) || ''); continue; }
      if (isId('class')) err('la création de classes (class) n’est pas prise en charge : utilisez des fonctions et des struct');
      if (isId('namespace') || isId('using')) err('« ' + t0.v + ' » n’est pas pris en charge');
      if (CLASSES[t0.v] && isId(undefined, 1)) { globCode.push(parseObjectDecl(true)); continue; }
      if (!startsType()) {
        if (t0.t === 'id' && isId(undefined, 1)) { if (/^[A-Z]/.test(t0.v)) err('le type « ' + t0.v + ' » est inconnu : avez-vous oublié le #include de sa bibliothèque ? (bibliothèques simulées : ' + Object.keys(A.LIBS || {}).filter(function (k) { var x = A.LIBS[k]; return !x.hidden && (!x.boards || x.boards.indexOf(board.id) >= 0); }).join(', ') + ')'); err('type « ' + t0.v + ' » inconnu' + suggestIn(t0.v, Object.keys(TYPEWORDS))); }
        if (t0.t === 'id' && is('(', 1)) err('il faut indiquer le type de retour de la fonction (void ' + t0.v + '() …) — ou cette instruction doit être placée dans setup() ou loop()');
        if (t0.t === 'op' && t0.v === '}') err('accolade « } » en trop (ou une accolade « { » manque plus haut)');
        err('déclaration attendue (variable globale ou fonction), trouvé « ' + (t0.t === 'eof' ? 'fin' : t0.v) + ' » — une instruction doit être placée dans setup() ou loop()');
      }
      var ty = parseType();
      if (peek().t === 'id' && is('(', 1)) {
        var nameTok = next(), fn = funcs[nameTok.v];
        next(); scopes.push({});
        var ps = [], pdef = [];
        if (!is(')')) {
          if (isId('void') && is(')', 1)) next();
          else do {
            var pty = parseType(); var pnt = peek().t === 'id' ? next() : null; var parr = (pty.td && pty.td.dims ? pty.td.dims.length : 0) + (pty.ptr ? 1 : 0);
            while (is('[')) { next(); while (!is(']')) next(); next(); parr++; }
            var dflt = null; if (is('=')) { next(); dflt = parseAssign(); }
            if (pnt) {
              var pk = pty.k; if (pk === 'c' && parr === 1) { pk = 's'; parr = 0; }
              declare(pnt.v, { k: pk, js: jsName(pnt.v), arr: parr > 0, dims: parr, st: pty.st, obj: pty.k === 'o' ? null : undefined }, pnt);
              ps.push(jsName(pnt.v)); if (dflt) pdef.push('if(' + jsName(pnt.v) + '===undefined)' + jsName(pnt.v) + '=' + conv(dflt, pk) + ';');
              if (pty.ref) pdef.push('let ' + jsName(pnt.v) + '__ref=' + jsName(pnt.v) + ';' + jsName(pnt.v) + '=' + jsName(pnt.v) + '__ref.v;');
              if (pty.ref) scopes[scopes.length - 1][pnt.v].ref = true;
            } else ps.push('__p' + ps.length);
          } while (is(',') && next());
        }
        expect(')');
        if (is(';')) { next(); scopes.pop(); continue; } // prototype
        if (defined[nameTok.v]) throw new CErr(nameTok.line, 'la fonction ' + nameTok.v + '() est définie deux fois');
        defined[nameTok.v] = true;
        curFn = { name: nameTok.v, k: ty.k, tmps: [] }; tmpN = 0;
        var fscope = scopes[scopes.length - 1], refNames = Object.keys(fscope).filter(function (k) { return fscope[k].ref; });
        var body = block();
        scopes.pop();
        var tmps = curFn.tmps.length ? 'let ' + curFn.tmps.join(',') + ';' : '';
        var fin = ty.k !== 'v' ? 'return ' + zero(ty.k, ty.st) + ';' : '';
        var bodyCode = body.slice(1, -1);
        if (refNames.length) { // paramètres par référence : recopier la valeur à la fin
          var wb = refNames.map(function (n) { return jsName(n) + '__ref.v=' + jsName(n) + ';'; }).join('');
          bodyCode = 'try{' + bodyCode + fin + '}finally{' + wb + '}'; fin = '';
        }
        fnCode.push('function* ' + jsName(nameTok.v) + '(' + ps.join(',') + '){' + tmps + pdef.join('') + tick() + bodyCode + fin + '}');
        curFn = null;
      } else {
        globCode.push(parseDeclarators(ty, true));
      }
    }
    if (!defined.setup) throw new CErr(1, 'il manque la fonction « void setup() { … } »');
    if (!defined.loop) throw new CErr(1, 'il manque la fonction « void loop() { … } »');
    if (funcs.setup.k !== 'v' || funcs.setup.params.length) throw new CErr(funcs.setup.line, 'setup() doit s’écrire « void setup() »');
    if (funcs.loop.k !== 'v' || funcs.loop.params.length) throw new CErr(funcs.loop.line, 'loop() doit s’écrire « void loop() »');
    var js = '"use strict";let __t' + (globTmps.length ? ',' + globTmps.join(',') : '') + ';' + globCode.join('\n') + '\n' + statics.join('\n') + '\n' + fnCode.join('\n') +
      '\nreturn function*(){yield* $setup();for(;;){yield* $loop();if(--__R.b<=0)yield 0;}};';
    var factory;
    try { factory = new Function('__R', js); }
    catch (e) { throw new CErr(1, 'erreur interne de traduction : ' + e.message); }
    return { factory: factory, js: js, warnings: warnings, funcs: Object.keys(defined), libs: usedLibs, board: board.id };
  }

  var cache = {};
  A.compile = function (src, board) {
    var key = (board || 'uno') + '\u0000' + src;
    if (cache[key]) return cache[key];
    var r;
    try { r = { ok: true, prog: compile(src, board || 'uno') }; }
    catch (e) { if (e instanceof CErr) r = { ok: false, line: e.line, error: e.message }; else r = { ok: false, line: 1, error: 'erreur interne : ' + (e && e.message) }; }
    var keys = Object.keys(cache); if (keys.length > 40) delete cache[keys[0]];
    cache[key] = r; return r;
  };

  // ------------------------------------------------------------ exécution
  var NP = 40;
  function Runtime(prog, board) {
    this.board = board || 'uno'; this.B = BOARDS[this.board] || BOARDS.uno;
    this.mode = []; this.out = []; this.pwm = []; this.pwmF = []; this.tone = []; this.v = []; this.dig = []; this.dac = []; this.servo = [];
    for (var i = 0; i < NP; i++) { this.mode[i] = 0; this.out[i] = 0; this.pwm[i] = null; this.pwmF[i] = 0; this.tone[i] = null; this.v[i] = 0; this.dig[i] = 0; this.dac[i] = null; this.servo[i] = null; }
    this.t = 0; this.b = 64; this.v5 = this.B.vcc;
    this.serial = ''; this.serialLen = 0; this.inBuf = ''; this.txT = -1; this.baud = 0; this.sTimeout = 1;
    this.err = null; this.halted = false; this.warned = {};
    this.pwmQ = []; this.rnd = 12345; this.adcBits = this.B.esp ? 12 : 10; this.pwmBits = 8; this.ledc = {}; this.objs = {};
    this.devices = []; this.pinNode = function () { return null; };
    this.gen = prog.factory(this)();
  }
  var R = Runtime.prototype;
  R.pinOk = function (p, what) {
    p = p | 0;
    if (this.B.pins.indexOf(p) < 0) { this.warnOnce('pin' + p + what, what + ' : la broche ' + p + ' n’existe pas sur ' + this.B.name + (this.B.esp ? ' (GPIO valides : ' + this.B.pins.join(', ') + ')' : '')); return -1; }
    return p;
  };
  R.warnOnce = function (k, m) { if (!this.warned[k]) { this.warned[k] = 1; (this.warnings = this.warnings || []).push(m); } };
  R.analogOnly = function (p) { return this.B.analogOnly && this.B.analogOnly.indexOf(p) >= 0; };
  R.pinMode = function (p, m) {
    p = this.pinOk(p, 'pinMode'); if (p < 0) return;
    if (this.analogOnly(p)) { this.warnOnce('ao' + p, 'A' + (p - 14) + ' du Nano est une entrée analogique seulement'); return; }
    if (this.B.inputOnly.indexOf(p) >= 0 && m === 1) { this.warnOnce('io' + p, 'GPIO' + p + ' de l’ESP32 est une entrée seulement (pas de sortie possible)'); return; }
    if (this.B.inputOnly.indexOf(p) >= 0 && m === 2) this.warnOnce('ipu' + p, 'GPIO' + p + ' de l’ESP32 n’a pas de résistance de tirage interne : ajoutez une résistance externe');
    this.mode[p] = m === 1 ? 1 : m === 2 ? 2 : m === 9 ? 3 : 0; if (m === 2) this.out[p] = 1; else if (m === 0) this.out[p] = 0; this.pwm[p] = null; this.dac[p] = null;
  };
  R.dw = function (p, v) {
    p = this.pinOk(p, 'digitalWrite'); if (p < 0 || this.analogOnly(p)) return; this.out[p] = v ? 1 : 0; this.pwm[p] = null; this.dac[p] = null;
    if (this.mode[p] !== 1) this.warnOnce('dw' + p, 'digitalWrite(' + p + ') sans pinMode(' + p + ', OUTPUT) : la broche reste une entrée' + (this.B.esp ? '' : ' (LED très faiblement allumée)'));
  };
  R.dr = function (p) { p = this.pinOk(p, 'digitalRead'); if (p < 0) return 0; return this.dig[p]; };
  R.ar = function (p) {
    p = p | 0; if (!this.B.esp && p >= 0 && p <= 7) p += 14;
    if (this.B.analog.indexOf(p) < 0) { this.warnOnce('ar' + p, 'analogRead(' + p + ') : cette broche n’est pas une entrée analogique de ' + this.B.name); return 0; }
    var max = (1 << this.adcBits) - 1, ref = this.B.esp ? 3.3 : Math.max(0.5, this.v5);
    var r = Math.round(this.v[p] / ref * max); if (this.B.esp && this.v[p] > 3.1) r = max; return r < 0 ? 0 : r > max ? max : r;
  };
  R.arMv = function (p) { return Math.round(Math.max(0, Math.min(3.3, this.v[p | 0])) * 1000); };
  R.adcRes = function (b) { this.adcBits = Math.max(9, Math.min(12, b | 0)); };
  R.pwmRes = function (b) { this.pwmBits = Math.max(1, Math.min(16, b | 0)); };
  R.aw = function (p, v) {
    p = this.pinOk(p, 'analogWrite'); if (p < 0) return; v = v | 0; var max = (1 << this.pwmBits) - 1; if (v < 0) v = 0; if (v > max) v = max;
    if (this.B.inputOnly.indexOf(p) >= 0) { this.warnOnce('io' + p, 'GPIO' + p + ' est une entrée seulement'); return; }
    this.mode[p] = 1; this.tone[p] = null; this.dac[p] = null;
    var f = this.B.esp ? this.B.pwmAll : (this.B.pwm || {})[p];
    if (v === 0 || v === max || !f) { if (!f && v > 0 && v < max) this.warnOnce('pwm' + p, 'analogWrite sur la broche ' + p + ' : pas de MLI sur cette broche (~3, 5, 6, 9, 10 ou 11 seulement)'); this.out[p] = v >= (max + 1) / 2 ? 1 : 0; this.pwm[p] = null; }
    else { this.pwm[p] = v / max; this.pwmF[p] = f; }
  };
  // ESP32 : LEDC
  R.ledcSetup = function (ch, f, res) { this.ledc['c' + ch] = { f: f, res: res }; return f; };
  R.ledcAttachPin = function (p, ch) { var c = this.ledc['c' + ch] || (this.ledc['c' + ch] = { f: 5000, res: 8 }); c.pins = c.pins || []; c.pins.push(p); this.ledc['p' + p] = c; this.mode[p] = 1; this.out[p] = 0; };
  R.ledcAttach = function (p, f, res, ch) { var c = { f: f, res: res, pins: [p] }; this.ledc['p' + p] = c; this.ledc['c' + (ch === undefined ? 'p' + p : ch)] = c; this.mode[p] = 1; return 1; };
  R.ledcWrite = function (chOrPin, duty) {
    var c = this.ledc['c' + chOrPin] || this.ledc['p' + chOrPin] || this.ledc['cp' + chOrPin]; if (!c) { this.warnOnce('ledc' + chOrPin, 'ledcWrite(' + chOrPin + ') : canal non configuré (ledcSetup + ledcAttachPin, ou ledcAttach)'); return; }
    var max = (1 << c.res) - 1, d = Math.max(0, Math.min(max, duty)) / max, self = this;
    (c.pins || []).forEach(function (p) { self.mode[p] = 1; self.tone[p] = null; if (d <= 0 || d >= 1) { self.pwm[p] = null; self.out[p] = d >= 1 ? 1 : 0; } else { self.pwm[p] = d; self.pwmF[p] = c.f; } });
  };
  R.ledcWriteTone = function (chOrPin, f) { var c = this.ledc['c' + chOrPin] || this.ledc['p' + chOrPin], self = this; if (!c) return 0; (c.pins || []).forEach(function (p) { if (f > 0) self.tone[p] = { f: f, end: Infinity }; else { self.tone[p] = null; self.out[p] = 0; } }); return f; };
  R.ledcDetach = function (p) { delete this.ledc['p' + p]; this.pwm[p] = null; this.out[p] = 0; return 1; };
  R.dacWrite = function (p, v) { if (p !== 25 && p !== 26) { this.warnOnce('dac' + p, 'dacWrite : seules les broches 25 et 26 ont un convertisseur numérique-analogique'); return; } this.mode[p] = 1; this.pwm[p] = null; this.dac[p] = Math.max(0, Math.min(255, v | 0)) / 255; };
  R.tone = function (p, f, d) { p = this.pinOk(p, 'tone'); if (p < 0) return; this.mode[p] = 1; this.pwm[p] = null; this.tone[p] = { f: Math.max(31, f), end: d > 0 ? this.t + d / 1000 : Infinity }; };
  R.noTone = function (p) { p = this.pinOk(p, 'noTone'); if (p < 0) return; this.tone[p] = null; this.out[p] = 0; };
  R.wait = function (n, unit) { n = +n; if (!(n > 0)) return 1e-7; return n * unit; };
  R.millis = function () { return Math.floor(this.t * 1000) >>> 0; };
  R.micros = function () { return (Math.floor(this.t * 1e6 / 4) * 4) >>> 0; };
  R.div = function (a, b) { if (b === 0) { this.warnOnce('div0', 'division par zéro'); return -1; } return Math.trunc(a / b); };
  R.mod = function (a, b) { if (b === 0) { this.warnOnce('div0', 'division par zéro'); return 0; } return a % b; };
  R.map = function (x, a, b, c, d) { if (b === a) { this.warnOnce('map', 'map() : les bornes d’entrée sont égales'); return c; } return (Math.trunc((x - a) * (d - c) / (b - a)) + c) | 0; };
  R.round = function (x) { return x < 0 ? -Math.round(-x) : Math.round(x); };
  R.random = function (a, b) { if (b === undefined) { b = a; a = 0; } if (b <= a) return a; this.rnd = (Math.imul(this.rnd, 1103515245) + 12345) >>> 0; return a + Math.floor((this.rnd / 4294967296) * (b - a)); };
  R.seed = function (s) { this.rnd = (s | 0) >>> 0 || 1; };
  R.isDigit = function (c) { return c >= 48 && c <= 57; };
  R.arr = function (dims, init, z, sdef) {
    function mk(level, src) { var n = dims[level] === null ? (src ? src.length : 0) : (dims[level] | 0), a = new Array(Math.max(0, n)); for (var i = 0; i < a.length; i++) a[i] = level < dims.length - 1 ? mk(level + 1, src && src[i]) : (src && src[i] !== undefined ? (sdef && Array.isArray(src[i]) ? R.mkst(sdef, src[i]) : src[i]) : (typeof z === 'function' ? z() : z)); return a; }
    return mk(0, init);
  };
  R.mkst = function (S, vals) {
    var o = {};
    S.order.forEach(function (f, i) {
      var d = S.init[i], v = vals && vals[i];
      if (d && d.arr) o[f] = Array.isArray(v) ? v.slice() : R.arr(d.arr, [], d.z);
      else o[f] = v !== undefined ? v : (d && d.st ? {} : d);
    });
    return o;
  };
  R.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  R.fill = function (a, v) { for (var i = 0; i < a.length; i++) if (!Array.isArray(a[i])) a[i] = v; };
  R.charsToStr = function (a) { var s = ''; for (var i = 0; i < a.length && a[i]; i++) s += String.fromCharCode(a[i]); return s; };
  R.ref = function (v) { return { v: v }; };
  R.aget = function (a, i) { if (i >= 0 && i < a.length) return a[i]; this.warnOnce('oob', 'lecture en dehors d’un tableau (indice ' + i + ', taille ' + a.length + ') : la valeur lue est fausse'); return 0; };
  R.aset = function (a, i, v) { if (i >= 0 && i < a.length) { a[i] = v; return v; } this.warnOnce('oobw', 'écriture en dehors d’un tableau (indice ' + i + ', taille ' + a.length + ') : sur un vrai Arduino cela corrompt la mémoire'); return v; };
  R.sizeOf = function (a, k) { var SZ = { b: 1, c: 1, i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, f: 4, s: 6 }; var n = 1, x = a; while (Array.isArray(x)) { n *= x.length; x = x[0]; } return n * (SZ[k] || 2); };
  R.truthy = function (o) { return o && typeof o.valueOf === 'function' ? (o.valueOf() ? 1 : 0) : (o ? 1 : 0); };
  R.str = function (v, k, f) {
    if (typeof v === 'string') return v;
    if (v && typeof v === 'object') return v.toString ? v.toString() : '';
    if (k === 'c') return String.fromCharCode(v & 255);
    if (k === 'f' || (typeof v === 'number' && v % 1 !== 0 && k !== 'i16' && k !== 'i32')) { if (!isFinite(v)) return isNaN(v) ? 'nan' : (v > 0 ? 'inf' : '-inf'); return v.toFixed(f === undefined ? 2 : Math.max(0, f | 0)); }
    if (f && f !== 10) return (v >>> 0).toString(f).toUpperCase();
    return String(v);
  };
  R.sprintf = function (fmt) {
    var args = Array.prototype.slice.call(arguments, 1), i = 0, self = this;
    return String(fmt).replace(/%([-+ 0#]*)(\d+|\*)?(?:\.(\d+))?(hh|h|ll|l|z)?([diuxXcsfFeEgGo%])/g, function (m, flags, w, prec, len, conv) {
      if (conv === '%') return '%';
      var v = args[i++], s;
      if (w === '*') { w = v; v = args[i++]; }
      switch (conv) {
        case 'd': case 'i': s = String(Math.trunc(+v || 0)); break;
        case 'u': s = String((+v || 0) >>> 0); break;
        case 'x': s = ((+v || 0) >>> 0).toString(16); break;
        case 'X': s = ((+v || 0) >>> 0).toString(16).toUpperCase(); break;
        case 'o': s = ((+v || 0) >>> 0).toString(8); break;
        case 'c': s = typeof v === 'string' ? v[0] || '' : String.fromCharCode(v & 255); break;
        case 's': s = String(v === undefined ? '' : v); if (prec) s = s.slice(0, +prec); break;
        case 'e': case 'E': s = (+v).toExponential(prec === undefined ? 6 : +prec); if (conv === 'E') s = s.toUpperCase(); break;
        case 'g': case 'G': s = String(+(+v).toPrecision(prec === undefined ? 6 : Math.max(1, +prec))); break;
        default:
          if (!self.B.esp) { self.warnOnce('pf', 'sprintf avec %f ne fonctionne pas sur Arduino AVR (affiche « ? ») : utilisez dtostrf() ou String(valeur, 2)'); s = '?'; }
          else s = (+v).toFixed(prec === undefined ? 6 : +prec);
      }
      if (/\+/.test(flags) && /[dif]/.test(conv) && +v >= 0) s = '+' + s;
      w = +w || 0;
      if (s.length < w) { if (/-/.test(flags)) s = s + ' '.repeat(w - s.length); else if (/0/.test(flags) && conv !== 's' && conv !== 'c') { var neg = s[0] === '-'; s = (neg ? '-' : '') + '0'.repeat(w - s.length) + (neg ? s.slice(1) : s); } else s = ' '.repeat(w - s.length) + s; }
      return s;
    });
  };
  R.dtostrf = function (v, w, p) { var s = (+v).toFixed(Math.max(0, p | 0)); while (s.length < Math.abs(w)) s = w < 0 ? s + ' ' : ' ' + s; return s; };
  R.itoa = function (v, base) { return (base === 10 || !base ? String(v | 0) : ((v | 0) < 0 && base === 10 ? String(v) : ((v >>> 0).toString(base)))); };
  R.charAt = function (s, i) { return i >= 0 && i < s.length ? s.charCodeAt(i) & 255 : 0; };
  R.toInt = function (s) { var m = String(s).trim().match(/^[-+]?\d+/); return m ? parseInt(m[0], 10) | 0 : 0; };
  R.toFloat = function (s) { var v = parseFloat(String(s).trim()); return isFinite(v) ? v : 0; };
  R.ends = function (s, x) { return s.length >= x.length && s.slice(s.length - x.length) === x; };
  R.cmp = function (a, b) { return a < b ? -1 : a > b ? 1 : 0; };
  R.remove = function (s, i, n) { return n === undefined ? s.slice(0, i) : s.slice(0, i) + s.slice(i + n); };
  R.setChar = function (s, i, c) { if (i < 0) return s; while (s.length < i) s += ' '; return s.slice(0, i) + String.fromCharCode(c & 255) + s.slice(i + 1); };
  // --- objets de bibliothèque
  R.mk = function (cls, args) { var C = A.CLASSES[cls]; if (!C || !C.make) throw new Error('classe ' + cls + ' non simulée'); var o = C.make(this, args); o.__cls = cls; return o; };
  R.statik = function (cls, m, a) { return A.CLASSES[cls].s[m][3].apply(null, a); };
  R.obj = function (name, cls) { return this.objs[name] || (this.objs[name] = this.mk(cls, [])); };
  R.call = function (o, m, a) { if (!o || typeof o[m] !== 'function') { this.warnOnce('nm' + m, 'méthode ' + m + '() non disponible'); return 0; } var r = o[m].apply(o, a); return r === undefined ? 0 : r; };
  R.findDev = function (pred) { for (var i = 0; i < this.devices.length; i++) if (pred(this.devices[i])) return this.devices[i]; return null; };
  R.i2cDev = function (addr, kinds) { var sda = this.pinNode(this.sdaPin === undefined ? this.B.sda : this.sdaPin), scl = this.pinNode(this.sclPin === undefined ? this.B.scl : this.sclPin); return this.findDev(function (d) { return d.i2c && (addr === undefined || d.addr() === addr) && (!kinds || kinds.indexOf(d.kind) >= 0) && d.node('sda') === sda && d.node('scl') === scl && sda !== null; }); };
  R.i2cAny = function (kinds) { var sda = this.pinNode(this.sdaPin === undefined ? this.B.sda : this.sdaPin); return this.findDev(function (d) { return d.i2c && kinds.indexOf(d.kind) >= 0 && d.node('sda') === sda; }); };
  R.pinDev = function (pin, kinds, role) { var n = this.pinNode(pin); if (n === null || n === undefined) return null; return this.findDev(function (d) { return kinds.indexOf(d.kind) >= 0 && d.node(role || 'data') === n; }); };
  R.pinDevs = function (pin, kinds, role) { var n = this.pinNode(pin), r = []; if (n === null || n === undefined) return r; this.devices.forEach(function (d) { if (kinds.indexOf(d.kind) >= 0 && d.node(role || 'data') === n) r.push(d); }); return r; };
  // --- liaison série
  R.sbegin = function (b) { this.baud = b; };
  R.stimeout = function (ms) { this.sTimeout = Math.max(0, ms) / 1000; };
  R.emit = function (s) {
    if (!this.baud) { this.warnOnce('baud', 'Serial.print sans Serial.begin(' + (this.B.esp ? '115200' : '9600') + ') dans setup() : rien ne sort sur la liaison série'); return 0; }
    this.serial += s; this.serialLen += s.length; if (this.serial.length > 40000) this.serial = this.serial.slice(-30000);
    this.txT = this.t; return s.length;
  };
  R.sprint = function (v, k, f, nl) { if (nl === undefined && (f === 0 || f === 1) && arguments.length === 3) { nl = f; f = undefined; } var s = v === '' && k === '' ? '' : this.str(v, k, f); return this.emit(s + (nl ? '\r\n' : '')); };
  R.swrite = function (v, k) { return this.emit(k === 's' ? v : String.fromCharCode(v & 255)); };
  R.savail = function () { return this.inBuf.length; };
  R.sread = function () { if (!this.inBuf.length) return -1; var c = this.inBuf.charCodeAt(0) & 255; this.inBuf = this.inBuf.slice(1); return c; };
  R.speek = function () { return this.inBuf.length ? this.inBuf.charCodeAt(0) & 255 : -1; };
  R.sparse = function* (isF) {
    var t0 = this.t;
    while (true) {
      var m = this.inBuf.match(isF ? /^[^-+0-9.]*([-+]?\d*\.?\d+)([^0-9.]|$)/ : /^[^-+0-9]*([-+]?\d+)([^0-9]|$)/);
      if (m && (m[2] !== '' || this.t - t0 > 0.05)) { this.inBuf = this.inBuf.slice(m[0].length - m[2].length); return isF ? parseFloat(m[1]) : parseInt(m[1], 10) | 0; }
      if (this.t - t0 > this.sTimeout) { this.inBuf = this.inBuf.replace(isF ? /^[^-+0-9.]*/ : /^[^-+0-9]*/, ''); return 0; }
      yield 0.001;
    }
  };
  R.sreadStr = function* (term) {
    var t0 = this.t, s = '';
    while (true) {
      if (this.inBuf.length) {
        var c = this.inBuf[0]; this.inBuf = this.inBuf.slice(1);
        if (term >= 0 && c.charCodeAt(0) === term) return s;
        s += c; t0 = this.t; continue;
      }
      if (this.t - t0 > this.sTimeout) return s;
      yield 0.001;
    }
  };
  R.pulseIn = function* (p, level, timeout) {
    var t0 = this.t, lim = timeout / 1e6; level = level ? 1 : 0;
    while (this.dig[p] === level) { if (this.t - t0 > lim) return 0; yield 5e-6; }
    while (this.dig[p] !== level) { if (this.t - t0 > lim) return 0; yield 5e-6; }
    var ts = this.t;
    while (this.dig[p] === level) { if (this.t - t0 > lim) return 0; yield 5e-6; }
    return Math.round((this.t - ts) * 1e6) >>> 0;
  };
  R.shiftOut = function (d, c, order, v) { for (var i = 0; i < 8; i++) { var bitv = order ? (v >> (7 - i)) & 1 : (v >> i) & 1; this.dw(d, bitv); this.dw(c, 1); this.dw(c, 0); } };
  R.shiftIn = function (d, c, order) { var v = 0; for (var i = 0; i < 8; i++) { this.dw(c, 1); var b = this.dig[d]; if (order) v |= b << (7 - i); else v |= b << i; this.dw(c, 0); } return v; };

  // niveau de sortie d'une broche à l'instant t (fraction de Vcc ; null = haute impédance)
  R.level = function (p, t) {
    if (this.mode[p] !== 1) return null;
    if (this.dac[p] !== null) return this.dac[p];
    var sv = this.servo[p];
    if (sv) return ((t % 0.02) < sv.us * 1e-6) ? 1 : 0;
    var tn = this.tone[p];
    if (tn) { if (t > tn.end) { this.tone[p] = null; return 0; } if (tn.f * (this.dt || 1e-4) > 0.26) return 0.5; return (Math.floor(t * tn.f * 2) & 1) ? 0 : 1; }
    var d = this.pwm[p];
    if (d !== null) {
      // fréquence MLI limitée à 1/(20 pas de calcul) pour rester précis et rapide (rapport cyclique exact)
      var f = Math.min(this.pwmF[p] || 490, 1 / (20 * (this.dt || 1e-4))), T = 1 / f;
      return ((t % T) / T) < d ? 1 : 0;
    }
    return this.out[p];
  };
  // fait avancer le programme jusqu'au temps simulé tNow
  R.run = function (tNow) {
    var guard = 0;
    while (this.t < tNow && !this.halted) {
      var r;
      try { r = this.gen.next(); }
      catch (e) {
        this.halted = true;
        this.err = e instanceof RangeError ? 'trop d’appels de fonctions imbriqués (récursion infinie ?) : le programme s’est arrêté' : 'erreur d’exécution : ' + (e && e.message);
        break;
      }
      if (r.done) { this.halted = true; break; }
      var w = r.value;
      this.t += w > 0 ? w : 8e-6;
      this.b = 64;
      if (++guard > 50000) break;
    }
  };
  A.Runtime = Runtime;
  A.PWM = AVRPWM;
  A.CErr = CErr;

  // ------------------------------------------------------------ croquis d'exemple
  A.SKETCHES = [
    { name: 'Blink : faire clignoter une LED', code:
'// Blink : la LED de la broche 13 (et la LED « L » de la carte)\n// s\'allume une seconde, puis s\'éteint une seconde.\n\nconst int LED = 13;\n\nvoid setup() {\n  pinMode(LED, OUTPUT);      // la broche 13 est une sortie\n}\n\nvoid loop() {\n  digitalWrite(LED, HIGH);   // allume la LED (5 V)\n  delay(1000);               // attend 1000 ms\n  digitalWrite(LED, LOW);    // éteint la LED (0 V)\n  delay(1000);\n}\n' },
    { name: 'Bouton-poussoir et LED', code:
'// Un bouton entre D2 et GND (résistance de tirage interne)\n// allume la LED de D13 tant qu\'il est appuyé.\n\nconst int BOUTON = 2;\nconst int LED = 13;\n\nvoid setup() {\n  pinMode(BOUTON, INPUT_PULLUP);  // repos = HIGH, appuyé = LOW\n  pinMode(LED, OUTPUT);\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int etat = digitalRead(BOUTON);\n  if (etat == LOW) {\n    digitalWrite(LED, HIGH);\n  } else {\n    digitalWrite(LED, LOW);\n  }\n}\n' },
    { name: 'Potentiomètre : luminosité d\'une LED (MLI)', code:
'// Le potentiomètre sur A0 règle la luminosité de la LED sur D9 (MLI).\n// La valeur lue est affichée dans le moniteur série.\n\nconst int POT = A0;\nconst int LED = 9;   // broche MLI (~)\n\nvoid setup() {\n  pinMode(LED, OUTPUT);\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int valeur = analogRead(POT);              // 0 … 1023\n  int lum = map(valeur, 0, 1023, 0, 255);    // 0 … 255\n  analogWrite(LED, lum);\n  float tension = valeur * 5.0 / 1023.0;\n  Serial.print("A0 = ");\n  Serial.print(valeur);\n  Serial.print("   U = ");\n  Serial.print(tension);\n  Serial.println(" V");\n  delay(200);\n}\n' },
    { name: 'Feux tricolores', code:
'// Feux tricolores : rouge D4, orange D3, vert D2.\n\nconst int ROUGE = 4;\nconst int ORANGE = 3;\nconst int VERT = 2;\n\nvoid feu(int r, int o, int v, unsigned long duree) {\n  digitalWrite(ROUGE, r);\n  digitalWrite(ORANGE, o);\n  digitalWrite(VERT, v);\n  delay(duree);\n}\n\nvoid setup() {\n  pinMode(ROUGE, OUTPUT);\n  pinMode(ORANGE, OUTPUT);\n  pinMode(VERT, OUTPUT);\n  Serial.begin(9600);\n  Serial.println("Feux tricolores");\n}\n\nvoid loop() {\n  Serial.println("VERT");\n  feu(LOW, LOW, HIGH, 3000);\n  Serial.println("ORANGE");\n  feu(LOW, HIGH, LOW, 1000);\n  Serial.println("ROUGE");\n  feu(HIGH, LOW, LOW, 3000);\n}\n' },
    { name: 'Chenillard 6 LED (tableau + for)', code:
'// Chenillard : 6 LED sur D2 … D7, allumées l\'une après l\'autre.\n\nint leds[] = {2, 3, 4, 5, 6, 7};\nconst int NB = 6;\n\nvoid setup() {\n  for (int i = 0; i < NB; i++) {\n    pinMode(leds[i], OUTPUT);\n  }\n}\n\nvoid loop() {\n  for (int i = 0; i < NB; i++) {        // aller\n    digitalWrite(leds[i], HIGH);\n    delay(120);\n    digitalWrite(leds[i], LOW);\n  }\n  for (int i = NB - 2; i > 0; i--) {    // retour\n    digitalWrite(leds[i], HIGH);\n    delay(120);\n    digitalWrite(leds[i], LOW);\n  }\n}\n' },
    { name: 'Compteur d\'appuis (anti-rebond, moniteur série)', code:
'// Compte les appuis sur le bouton D2 et affiche le total.\n\nconst int BOUTON = 2;\nint compteur = 0;\nint ancien = HIGH;\n\nvoid setup() {\n  pinMode(BOUTON, INPUT_PULLUP);\n  pinMode(LED_BUILTIN, OUTPUT);\n  Serial.begin(9600);\n  Serial.println("Appuyez sur le bouton...");\n}\n\nvoid loop() {\n  int etat = digitalRead(BOUTON);\n  if (ancien == HIGH && etat == LOW) {   // front descendant = appui\n    compteur++;\n    Serial.print("Appuis : ");\n    Serial.println(compteur);\n    digitalWrite(LED_BUILTIN, compteur % 2);\n    delay(30);                           // anti-rebond\n  }\n  ancien = etat;\n}\n' },
    { name: 'Thermomètre CTN (calcul en float)', code:
'// CTN 10 kΩ entre 5 V et A0, résistance de 10 kΩ entre A0 et GND.\n// Calcul de la température par la loi B (B = 3950).\n\nconst float B = 3950.0;\nconst float R0 = 10000.0;   // 10 kΩ à 25 °C\nconst float T0 = 298.15;    // 25 °C en kelvins\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int n = analogRead(A0);\n  float u = n * 5.0 / 1023.0;\n  float rCTN = 10000.0 * (5.0 - u) / u;\n  float tK = 1.0 / (1.0 / T0 + log(rCTN / R0) / B);\n  float tC = tK - 273.15;\n  Serial.print("Temperature : ");\n  Serial.print(tC, 1);\n  Serial.println(" C");\n  delay(500);\n}\n' },
    { name: 'Commande par le moniteur série', code:
'// Tapez 1 ou 0 dans le moniteur série pour allumer ou éteindre la LED D13.\n\nvoid setup() {\n  pinMode(13, OUTPUT);\n  Serial.begin(9600);\n  Serial.println("Envoyez 1 (allumer) ou 0 (eteindre)");\n}\n\nvoid loop() {\n  if (Serial.available() > 0) {\n    char c = Serial.read();\n    if (c == \'1\') {\n      digitalWrite(13, HIGH);\n      Serial.println("LED allumee");\n    } else if (c == \'0\') {\n      digitalWrite(13, LOW);\n      Serial.println("LED eteinte");\n    }\n  }\n}\n' }
    , { name: 'LCD I2C 16×2 : afficher un texte et un compteur', lib: 1, code:
'#include <Wire.h>\n#include <LiquidCrystal_I2C.h>\n\n// Écran LCD 16×2 avec module I2C (adresse 0x27 ou 0x3F)\n// Uno/Nano : SDA = A4, SCL = A5\nLiquidCrystal_I2C lcd(0x27, 16, 2);\n\nvoid setup() {\n  lcd.init();          // ou lcd.begin(16, 2) selon la version\n  lcd.backlight();\n  lcd.setCursor(0, 0);\n  lcd.print("Bonjour CIEL !");\n}\n\nvoid loop() {\n  lcd.setCursor(0, 1);\n  lcd.print("t = ");\n  lcd.print(millis() / 1000);\n  lcd.print(" s   ");\n  delay(200);\n}\n' }
    , { name: 'LCD parallèle (LiquidCrystal, 16 broches)', lib: 1, code:
'#include <LiquidCrystal.h>\n\n// RS = 12, E = 11, D4 = 5, D5 = 4, D6 = 3, D7 = 2\n// RW et VSS à la masse, VDD au 5 V, V0 au curseur d\'un potentiomètre 10 kΩ\n// (ou à la masse), A → 220 Ω → 5 V, K à la masse.\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);\n\nvoid setup() {\n  lcd.begin(16, 2);\n  lcd.print("hello, world!");\n}\n\nvoid loop() {\n  lcd.setCursor(0, 1);\n  lcd.print(millis() / 1000);\n}\n' }
    , { name: 'OLED SSD1306 : texte et dessin', lib: 1, code:
'#include <Wire.h>\n#include <Adafruit_GFX.h>\n#include <Adafruit_SSD1306.h>\n\n#define LARGEUR 128\n#define HAUTEUR 64\nAdafruit_SSD1306 display(LARGEUR, HAUTEUR, &Wire, -1);\n\nint compteur = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {\n    Serial.println("Ecran SSD1306 introuvable");\n    while (true);\n  }\n  display.clearDisplay();\n  display.display();\n}\n\nvoid loop() {\n  display.clearDisplay();\n  display.setTextSize(2);\n  display.setTextColor(SSD1306_WHITE);\n  display.setCursor(10, 0);\n  display.println("ProtoLab");\n  display.setTextSize(1);\n  display.setCursor(10, 24);\n  display.print("Compteur : ");\n  display.println(compteur);\n  display.drawRect(0, 40, 128, 20, SSD1306_WHITE);\n  display.fillRect(2, 42, (compteur % 63) * 2, 16, SSD1306_WHITE);\n  display.display();\n  compteur++;\n  delay(100);\n}\n' }
    , { name: 'DHT22 : température et humidité (moniteur série + LCD I2C)', lib: 1, code:
'#include <DHT.h>\n#include <LiquidCrystal_I2C.h>\n\n#define BROCHE_DHT 2\n#define TYPE_DHT DHT22\n\nDHT dht(BROCHE_DHT, TYPE_DHT);\nLiquidCrystal_I2C lcd(0x27, 16, 2);\n\nvoid setup() {\n  Serial.begin(9600);\n  dht.begin();\n  lcd.init();\n  lcd.backlight();\n  delay(2000);           // le DHT a besoin de 2 s au démarrage\n}\n\nvoid loop() {\n  float h = dht.readHumidity();\n  float t = dht.readTemperature();\n  if (isnan(h) || isnan(t)) {\n    Serial.println("Erreur de lecture du DHT");\n    lcd.setCursor(0, 0);\n    lcd.print("Erreur capteur  ");\n  } else {\n    Serial.print("T = ");\n    Serial.print(t, 1);\n    Serial.print(" C   H = ");\n    Serial.print(h, 0);\n    Serial.println(" %");\n    lcd.setCursor(0, 0);\n    lcd.print("Temp : ");\n    lcd.print(t, 1);\n    lcd.write(0xDF);      // symbole degré\n    lcd.print("C ");\n    lcd.setCursor(0, 1);\n    lcd.print("Humi : ");\n    lcd.print(h, 0);\n    lcd.print(" %   ");\n  }\n  delay(2000);\n}\n' }
    , { name: 'DS18B20 : thermomètre 1-Wire (DallasTemperature)', lib: 1, code:
'#include <OneWire.h>\n#include <DallasTemperature.h>\n\n// DQ sur la broche 4, résistance 4,7 kΩ entre DQ et +5 V\nOneWire oneWire(4);\nDallasTemperature capteurs(&oneWire);\n\nvoid setup() {\n  Serial.begin(9600);\n  capteurs.begin();\n  Serial.print("Sondes trouvees : ");\n  Serial.println(capteurs.getDeviceCount());\n}\n\nvoid loop() {\n  capteurs.requestTemperatures();          // conversion (750 ms en 12 bits)\n  float t = capteurs.getTempCByIndex(0);\n  if (t == DEVICE_DISCONNECTED_C) {\n    Serial.println("Sonde non connectee");\n  } else {\n    Serial.print("Temperature : ");\n    Serial.print(t);\n    Serial.println(" C");\n  }\n  delay(1000);\n}\n' }
    , { name: 'Servomoteur : balayage 0 → 180°', lib: 1, code:
'#include <Servo.h>\n\nServo monServo;\n\nvoid setup() {\n  monServo.attach(9);        // fil orange sur D9\n}\n\nvoid loop() {\n  for (int angle = 0; angle <= 180; angle += 2) {\n    monServo.write(angle);\n    delay(15);\n  }\n  for (int angle = 180; angle >= 0; angle -= 2) {\n    monServo.write(angle);\n    delay(15);\n  }\n}\n' }
    , { name: 'Servomoteur commandé par un potentiomètre', lib: 1, code:
'#include <Servo.h>\n\nServo monServo;\n\nvoid setup() {\n  monServo.attach(9);\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int val = analogRead(A0);              // 0 … 1023\n  int angle = map(val, 0, 1023, 0, 180);  // 0 … 180°\n  monServo.write(angle);\n  Serial.println(angle);\n  delay(50);\n}\n' }
    , { name: 'Scanner I2C (Wire) : trouver l\'adresse des modules', lib: 1, code:
'#include <Wire.h>\n\nvoid setup() {\n  Wire.begin();\n  Serial.begin(9600);\n  Serial.println("Recherche des modules I2C...");\n  int nb = 0;\n  for (byte adresse = 1; adresse < 127; adresse++) {\n    Wire.beginTransmission(adresse);\n    if (Wire.endTransmission() == 0) {\n      Serial.print("Module trouve a l\'adresse 0x");\n      if (adresse < 16) Serial.print("0");\n      Serial.println(adresse, HEX);\n      nb++;\n    }\n  }\n  Serial.print(nb);\n  Serial.println(" module(s) trouve(s)");\n}\n\nvoid loop() {\n}\n' }
    , { name: 'ESP32 : faire clignoter la LED bleue (GPIO2)', board: 'esp32', code:
'// ESP32 DevKit : la LED bleue de la carte est sur GPIO2.\n\nconst int LED = 2;\n\nvoid setup() {\n  pinMode(LED, OUTPUT);\n  Serial.begin(115200);\n  Serial.println("ESP32 pret !");\n}\n\nvoid loop() {\n  digitalWrite(LED, HIGH);\n  delay(500);\n  digitalWrite(LED, LOW);\n  delay(500);\n}\n' }
    , { name: 'ESP32 : potentiomètre (ADC 12 bits) et variateur MLI (ledc)', board: 'esp32', code:
'// Potentiomètre sur GPIO34 (entrée analogique 0 … 4095, 0 … 3,3 V)\n// LED + 220 Ω sur GPIO18, luminosité réglée par MLI (ledc).\n\nconst int POT = 34;\nconst int LED = 18;\n\nvoid setup() {\n  Serial.begin(115200);\n  ledcAttach(LED, 5000, 8);      // 5 kHz, 8 bits (0 … 255)\n}\n\nvoid loop() {\n  int val = analogRead(POT);\n  int lum = map(val, 0, 4095, 0, 255);\n  ledcWrite(LED, lum);\n  Serial.printf("ADC = %4d   U = %.2f V   MLI = %3d\\n", val, val * 3.3 / 4095, lum);\n  delay(200);\n}\n' }
    , { name: 'ESP32 : connexion WiFi (simulée)', board: 'esp32', code:
'#include <WiFi.h>\n\nconst char* ssid = "Lycee-CIEL";\nconst char* motDePasse = "motdepasse";\n\nvoid setup() {\n  Serial.begin(115200);\n  pinMode(2, OUTPUT);\n  Serial.print("Connexion a ");\n  Serial.println(ssid);\n  WiFi.begin(ssid, motDePasse);\n  while (WiFi.status() != WL_CONNECTED) {\n    delay(250);\n    Serial.print(".");\n  }\n  Serial.println();\n  Serial.print("Connecte ! Adresse IP : ");\n  Serial.println(WiFi.localIP());\n  Serial.print("Force du signal : ");\n  Serial.print(WiFi.RSSI());\n  Serial.println(" dBm");\n  digitalWrite(2, HIGH);\n}\n\nvoid loop() {\n}\n' }
  ];
  A.DEFAULT = A.SKETCHES[0].code;
  A.SKETCH_ESP = A.SKETCHES.filter(function (k) { return k.board === 'esp32'; })[0].code;
  return A;
})();
