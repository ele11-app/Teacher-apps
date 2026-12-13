// Activity Kit: the interactive activity types shared by Classroom Quiz (students' phones,
// the teacher's review and the TV) and ILAW Planner (preview, paper version, answer key).
//
// ILAW only fills in the content of an activity (texts, positions, formulas, correct answers);
// this file draws and runs it, so every activity works the same way on every phone.
//
// An item ("full" item, kept by the teacher) is turned by prepare() into:
//   pub - what the students' phones receive (no answers inside)
//   key - the answer key as simple "slots" that the class server (Java) grades
// A student's answer to an interactive item is a JSON object { slotId: value }.
(function (root, factory) {
  var K = factory();
  if (typeof module === 'object' && module.exports) module.exports = K;
  if (root) root.ActivityKit = K;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var K = {};
  K.version = 1;

  // ---------- small helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function str(v, max) {
    var s = typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : '';
    s = s.replace(/\s+/g, ' ').trim();
    return max ? s.slice(0, max) : s;
  }
  function text(v, max) {
    // like str() but keeps line breaks
    var s = typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : '';
    s = s.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return max ? s.slice(0, max) : s;
  }
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.replace(/,/g, '')) : NaN;
    return isFinite(n) ? n : fallback;
  }
  function arr(v) {
    return Array.isArray(v) ? v : [];
  }
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }
  function round(v, d) {
    var f = Math.pow(10, d == null ? 2 : d);
    return Math.round(v * f) / f;
  }
  function norm(s) {
    return String(s == null ? '' : s).replace(/[\s   　]+/g, ' ').trim().toLowerCase();
  }
  var ID_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
  function uid(n) {
    var s = '';
    for (var i = 0; i < (n || 6); i++) s += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
    return s;
  }
  function hash(s) {
    var h = 2166136261;
    s = String(s);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  // a shuffle that gives the same order for the same seed (every group sees the same cards)
  function shuffled(list, seed) {
    var a = list.slice(), s = hash(seed) || 1;
    function rnd() {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    }
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    // never leave the cards already in the right order
    if (a.length > 2) {
      var same = true;
      for (var k = 0; k < a.length; k++) if (a[k] !== list[k]) { same = false; break; }
      if (same) a.push(a.shift());
    }
    return a;
  }
  function fmtNum(v, d) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    var r = round(v, d == null ? 2 : d);
    return String(r).replace(/^-0$/, '0');
  }
  function letter(i) {
    return String.fromCharCode(65 + i);
  }
  function cleanSymbol(s, fallback) {
    var c = String(s || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!c || /^[0-9]/.test(c)) c = fallback;
    return c;
  }
  /** The id an entry already has (an item checked before keeps its ids), or a new one. */
  function keepId(o, seen, n) {
    var id = o && typeof o === 'object' ? str(o.id, 24) : '';
    if (!id || seen[id]) id = uid(n || 6);
    seen[id] = 1;
    return id;
  }
  K.esc = esc;
  K.norm = norm;
  K.uid = uid;

  // ---------- formulas (slider labs and build readouts) ----------
  // + - * / ^ ( ) , numbers, names, and sqrt abs sin cos tan asin acos atan (degrees) log ln exp
  // min max round floor ceil pow; constants pi and e. The class server has the same rules (Java).
  var FUNCS = {
    sqrt: function (a) { return Math.sqrt(a); },
    abs: function (a) { return Math.abs(a); },
    sin: function (a) { return Math.sin(a * Math.PI / 180); },
    cos: function (a) { return Math.cos(a * Math.PI / 180); },
    tan: function (a) { return Math.tan(a * Math.PI / 180); },
    asin: function (a) { return Math.asin(a) * 180 / Math.PI; },
    acos: function (a) { return Math.acos(a) * 180 / Math.PI; },
    atan: function (a) { return Math.atan(a) * 180 / Math.PI; },
    log: function (a) { return Math.log(a) / Math.LN10; },
    ln: function (a) { return Math.log(a); },
    exp: function (a) { return Math.exp(a); },
    min: function () { return Math.min.apply(null, arguments); },
    max: function () { return Math.max.apply(null, arguments); },
    round: function (a, d) { return round(a, d || 0); },
    floor: function (a) { return Math.floor(a); },
    ceil: function (a) { return Math.ceil(a); },
    pow: function (a, b) { return Math.pow(a, b); }
  };
  function tidyFormula(src) {
    return String(src || '')
      .replace(/[×·∙]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-')
      .replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi').replace(/√\s*\(/g, 'sqrt(')
      .toLowerCase();
  }
  function tokenize(src) {
    var s = tidyFormula(src), out = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        var m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/);
        if (!m) throw new Error('Bad number');
        out.push({ t: 'n', v: parseFloat(m[0]) });
        i += m[0].length;
        continue;
      }
      if (/[a-z_]/.test(c)) {
        var w = s.slice(i).match(/^[a-z_][a-z0-9_]*/)[0];
        out.push({ t: 'id', v: w });
        i += w.length;
        continue;
      }
      if ('+-*/^(),%'.indexOf(c) >= 0) { out.push({ t: c }); i++; continue; }
      throw new Error('Unknown sign "' + c + '"');
    }
    return out;
  }
  function parseFormula(src) {
    var toks = tokenize(src), p = 0, names = {};
    function peek() { return toks[p] || { t: 'end' }; }
    function eat(t) {
      if (peek().t !== t) throw new Error('Expected ' + t);
      return toks[p++];
    }
    function add() {
      var n = mul();
      while (peek().t === '+' || peek().t === '-') { var o = toks[p++].t; n = { op: o, a: n, b: mul() }; }
      return n;
    }
    function mul() {
      var n = pow();
      while (peek().t === '*' || peek().t === '/' || peek().t === '%') { var o = toks[p++].t; n = { op: o, a: n, b: pow() }; }
      return n;
    }
    function pow() {
      var n = unary();
      if (peek().t === '^') { p++; n = { op: '^', a: n, b: pow() }; }
      return n;
    }
    function unary() {
      if (peek().t === '-') { p++; return { op: 'neg', a: unary() }; }
      if (peek().t === '+') { p++; return unary(); }
      return atom();
    }
    function atom() {
      var t = peek();
      if (t.t === 'n') { p++; return { n: t.v }; }
      if (t.t === '(') { p++; var e = add(); eat(')'); return e; }
      if (t.t === 'id') {
        p++;
        if (peek().t === '(') {
          if (!FUNCS[t.v]) throw new Error('Unknown function ' + t.v);
          p++;
          var args = [];
          if (peek().t !== ')') {
            args.push(add());
            while (peek().t === ',') { p++; args.push(add()); }
          }
          eat(')');
          return { f: t.v, args: args };
        }
        // pi and e are numbers unless the activity uses them as names (e = electrons)
        if (t.v !== 'pi' && t.v !== 'e') names[t.v] = true;
        return { v: t.v };
      }
      throw new Error('Formula is not complete');
    }
    var tree = add();
    if (p < toks.length) throw new Error('Formula has extra parts');
    return { tree: tree, names: Object.keys(names) };
  }
  function evalTree(n, vars) {
    if ('n' in n) return n.n;
    if ('v' in n) {
      var x = vars[n.v];
      if (typeof x !== 'number') {
        if (n.v === 'pi') return Math.PI;
        if (n.v === 'e') return Math.E;
        throw new Error('Unknown name ' + n.v);
      }
      return x;
    }
    if (n.f) return FUNCS[n.f].apply(null, n.args.map(function (a) { return evalTree(a, vars); }));
    var a = evalTree(n.a, vars);
    if (n.op === 'neg') return -a;
    var b = evalTree(n.b, vars);
    switch (n.op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return a / b;
      case '%': return a % b;
      case '^': return Math.pow(a, b);
    }
    return NaN;
  }
  /** Returns fn(vars) for a formula, or throws with a reason. Names are case-insensitive. */
  K.formula = function (src) {
    var parsed = parseFormula(src);
    var fn = function (vars) {
      var low = {};
      for (var k in vars) low[k.toLowerCase()] = vars[k];
      return evalTree(parsed.tree, low);
    };
    fn.names = parsed.names;
    return fn;
  };

  // ---------- the activity types ----------
  K.TYPES = {
    mc: { name: 'Multiple choice', icon: '🔘' },
    tf: { name: 'True or false', icon: '⚖️' },
    short: { name: 'Short answer', icon: '✏️' },
    essay: { name: 'Essay', icon: '📝' },
    order: { name: 'Put in order', icon: '🔢' },
    sort: { name: 'Sort into groups', icon: '🗂️' },
    match: { name: 'Match pairs', icon: '🔗' },
    place: { name: 'Label / move it', icon: '📍' },
    tap: { name: 'Tap it', icon: '👆' },
    slider: { name: 'Slider lab', icon: '🎚️' },
    build: { name: 'Build it', icon: '🧱' },
    plot: { name: 'Plot it', icon: '📈' }
  };
  var INTERACTIVE = { order: 1, sort: 1, match: 1, place: 1, tap: 1, slider: 1, build: 1, plot: 1 };
  K.isInteractive = function (type) {
    return !!INTERACTIVE[type];
  };

  // ---------- reading an item (from ILAW's AI, an imported file, or the editor) ----------
  function readMedia(m) {
    if (!m || typeof m !== 'object') return null;
    var src = str(m.src, 4000000);
    if (!src) return null;
    var kind = m.kind === 'video' || /\.(mp4|webm|3gp|m4v|mov)(\?|$)/i.test(src) || /^data:video/.test(src) ? 'video' : 'image';
    return { kind: kind, src: src, alt: str(m.alt, 200), caption: str(m.caption, 300), ratio: num(m.ratio, 0) || undefined };
  }
  function readTable(t) {
    if (!t || typeof t !== 'object') return null;
    var headers = arr(t.headers).map(function (h) { return str(h, 60); }).slice(0, 8);
    var rows = arr(t.rows).map(function (r) {
      var cells = Array.isArray(r) ? r : r && Array.isArray(r.cells) ? r.cells : [];
      return cells.map(function (c) { return str(c, 80); }).slice(0, 8);
    }).filter(function (r) { return r.some(Boolean); }).slice(0, 15);
    if (!headers.length && !rows.length) return null;
    return { headers: headers, rows: rows };
  }
  function readScene(s) {
    s = s && typeof s === 'object' ? s : {};
    var objects = arr(s.objects).map(function (o) {
      if (!o || typeof o !== 'object') return null;
      var kind = str(o.kind || o.shape || (o.emoji ? 'emoji' : o.text ? 'text' : ''), 12).toLowerCase();
      if (['emoji', 'text', 'circle', 'ring', 'rect', 'line', 'arrow'].indexOf(kind) < 0) return null;
      var x = clamp(num(o.x, 50), -20, 120), y = clamp(num(o.y, 50), -20, 120);
      var out = { kind: kind, x: x, y: y };
      if (kind === 'emoji') { out.emoji = str(o.emoji || o.text, 8); out.size = clamp(num(o.size, num(o.w, 10)), 2, 60); if (!out.emoji) return null; }
      if (kind === 'text') { out.text = str(o.text || o.label, 60); out.size = clamp(num(o.size, 4), 2, 12); if (!out.text) return null; }
      if (kind === 'circle' || kind === 'ring') out.r = clamp(num(o.r, num(o.size, 10)), 0.5, 80);
      if (kind === 'rect') { out.w = clamp(num(o.w, 20), 0.5, 140); out.h = clamp(num(o.h, 10), 0.5, 140); }
      if (kind === 'line' || kind === 'arrow') { out.x2 = clamp(num(o.x2, x + 10), -20, 120); out.y2 = clamp(num(o.y2, y), -20, 120); }
      var color = str(o.color, 24);
      if (/^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(color)) out.color = color;
      var label = str(o.label, 40);
      if (label && kind !== 'text') out.label = label;
      return out;
    }).filter(Boolean).slice(0, 40);
    var image = str(s.image, 4000000);
    var ratio = clamp(num(s.ratio, 0) || 16 / 10, 0.5, 2.5);
    var bg = str(s.bg, 24);
    var out = { image: image || undefined, ratio: ratio, bg: /^#[0-9a-f]{3,8}$/i.test(bg) ? bg : undefined, objects: objects };
    var credit = str(s.credit, 200);
    if (credit) out.credit = credit;
    return out;
  }
  function nameOf(list, v) {
    // finds an entry by its number (1 = first), id, or name
    if (typeof v === 'number') return list[v - 1] || null;
    var s = norm(v);
    if (!s) return null;
    for (var i = 0; i < list.length; i++) if (list[i].id === v || norm(list[i].name) === s) return list[i];
    var n = parseInt(s, 10);
    if (String(n) === s && list[n - 1]) return list[n - 1];
    for (var j = 0; j < list.length; j++) if (norm(list[j].name).indexOf(s) === 0 || s.indexOf(norm(list[j].name)) === 0) return list[j];
    return null;
  }
  function readVars(list, prefix) {
    var used = {};
    return arr(list).map(function (v, i) {
      if (!v || typeof v !== 'object') return null;
      var name = str(v.name, 40);
      if (!name) return null;
      var sym = cleanSymbol(v.symbol || v.id, prefix + (i + 1));
      if (used[sym] || FUNCS[sym] || sym === 'pi') sym = prefix + (i + 1);
      used[sym] = true;
      return { id: sym, name: name, unit: str(v.unit, 16), raw: v };
    }).filter(Boolean);
  }

  /** A clean item, or null when it cannot be used. problems[] collects what was wrong. */
  K.normalize = function (raw, problems) {
    problems = problems || [];
    if (!raw || typeof raw !== 'object') return null;
    var type = str(raw.type, 12).toLowerCase();
    if (type === 'label' || type === 'move') type = 'place';
    if (type === 'truefalse' || type === 'true/false') type = 'tf';
    if (!K.TYPES[type]) { problems.push('unknown type ' + type); return null; }
    var it = {
      id: str(raw.id, 24) || uid(8),
      type: type,
      text: text(raw.text || raw.prompt || raw.question, 1200),
      points: clamp(num(raw.points, 0), 0, 100)
    };
    var media = readMedia(raw.media);
    if (media) it.media = media;
    var table = readTable(raw.table);
    if (table) it.table = table;
    var hint = text(raw.hint, 400);
    if (hint) { it.hint = hint; it.hintCost = clamp(num(raw.hintCost, 0.5), 0, 50); }
    var explain = text(raw.explain || raw.explanation, 900);
    if (explain) it.explain = explain;
    if (!it.text && type !== 'essay') { problems.push('no question text'); return null; }
    var f = TYPE_READERS[type](raw, it, problems);
    if (!f) return null;
    if (!it.points && !(type === 'slider' && !it.goal)) it.points = defaultPoints(it);
    return it;
  };
  function defaultPoints(it) {
    if (it.type === 'mc' || it.type === 'tf' || it.type === 'short') return 1;
    if (it.type === 'essay') return 5;
    if (it.type === 'plot') return clamp(it.marks.length, 1, 10);
    if (it.type === 'slider') return it.goal ? 2 : 0;
    var key = K.prepare(it).key;
    return clamp(key && key.slots ? key.slots.length : 1, 1, 10);
  }
  var TYPE_READERS = {
    mc: function (raw, it, problems) {
      it.choices = arr(raw.choices).map(function (c) { return str(typeof c === 'object' && c ? c.text : c, 300); }).filter(Boolean).slice(0, 8);
      if (it.choices.length < 2) { problems.push('needs 2 choices'); return false; }
      // Choices written with their own letters ("A. ...", "B) ...") lose them: the app adds the letters.
      var lettered = it.choices.every(function (c, i) { var m = c.match(/^\s*\(?([a-h])[.)]\s+/i); return m && m[1].toUpperCase() === letter(i); });
      if (lettered) it.choices = it.choices.map(function (c) { return c.replace(/^\s*\(?[a-h][.)]\s+/i, ''); });
      var a = raw.answer, ai = -1;
      if (typeof a === 'number') ai = a >= 1 && a <= it.choices.length ? a - 1 : a;
      else {
        var s = str(a, 300);
        var m = s.match(/^([a-h])(?:[.)\s]|$)/i);
        if (m) ai = m[1].toUpperCase().charCodeAt(0) - 65;
        if (ai < 0 || ai >= it.choices.length) {
          for (var i = 0; i < it.choices.length; i++) if (norm(it.choices[i]) === norm(s)) ai = i;
        }
      }
      if (ai < 0 || ai >= it.choices.length) { problems.push('no correct choice'); return false; }
      it.answer = letter(ai);
      var why = arr(raw.choiceWhy || raw.why).map(function (w) { return str(w, 300); });
      if (why.some(Boolean)) it.choiceWhy = it.choices.map(function (_, i) { return why[i] || ''; });
      return true;
    },
    tf: function (raw, it) {
      it.answer = /^(true|t|tama|yes|1)$/i.test(str(raw.answer, 10)) || raw.answer === true ? 'True' : 'False';
      return true;
    },
    short: function (raw, it, problems) {
      var a = Array.isArray(raw.answer) ? raw.answer.join('|') : str(raw.answer, 300);
      a = a.split('|').map(function (x) { return x.trim(); }).filter(Boolean).join(' | ');
      if (!a) { problems.push('no accepted answer'); return false; }
      it.answer = a;
      return true;
    },
    essay: function (raw, it) {
      if (!it.text) it.text = 'Write your answer.';
      var g = text(raw.guide || raw.answer, 600);
      if (g) it.guide = g;
      return true;
    },
    order: function (raw, it, problems) {
      var seen = {};
      it.items = arr(raw.items || raw.steps).map(function (x) {
        var o = typeof x === 'object' && x ? x : { text: x };
        var t = str(o.text || o.name, 140);
        return t ? { id: keepId(o, seen), text: t, why: str(o.why, 300) } : null;
      }).filter(Boolean).slice(0, 10);
      if (it.items.length < 3) { problems.push('order needs 3 steps'); return false; }
      return true;
    },
    sort: function (raw, it, problems) {
      var seen = {};
      it.groups = arr(raw.groups || raw.categories).map(function (g) {
        var n = str(typeof g === 'object' && g ? g.name || g.text : g, 60);
        return n ? { id: keepId(g, seen, 5), name: n } : null;
      }).filter(Boolean).slice(0, 5);
      if (it.groups.length < 2) { problems.push('sort needs 2 groups'); return false; }
      it.cards = arr(raw.cards).map(function (c) {
        if (!c || typeof c !== 'object') return null;
        var t = str(c.text || c.name, 100);
        var g = nameOf(it.groups, c.group);
        if (!t) return null;
        if (!g) { problems.push('card "' + t + '" has no group'); return null; }
        return { id: keepId(c, seen), text: t, emoji: str(c.emoji, 8) || undefined, group: g.id, why: str(c.why, 300) };
      }).filter(Boolean).slice(0, 16);
      if (it.cards.length < 3) { problems.push('sort needs 3 cards'); return false; }
      return true;
    },
    match: function (raw, it, problems) {
      var seen = {};
      it.pairs = arr(raw.pairs).map(function (p) {
        if (!p || typeof p !== 'object') return null;
        var l = str(p.left, 120), r = str(p.right, 120);
        return l && r ? { id: keepId(p, seen), rid: keepId({ id: p.rid }, seen), left: l, right: r, why: str(p.why, 300) } : null;
      }).filter(Boolean).slice(0, 8);
      if (it.pairs.length < 2) { problems.push('match needs 2 pairs'); return false; }
      it.extras = arr(raw.extras || raw.extraRights).map(function (x) {
        var t = str(x && typeof x === 'object' ? x.text : x, 120);
        return t ? { id: keepId(x, seen), text: t } : null;
      }).filter(Boolean).slice(0, 3);
      return true;
    },
    place: function (raw, it, problems) {
      it.scene = readScene(raw.scene);
      if (raw.scene && raw.scene.image) it.scene.image = str(raw.scene.image, 4000000);
      it.multi = !!raw.multi;
      var seen = {};
      it.zones = arr(raw.zones).map(function (z, i) {
        if (!z || typeof z !== 'object') return null;
        return {
          id: keepId(z, seen, 5),
          name: str(z.name || z.label, 60) || 'Box ' + (i + 1),
          x: clamp(num(z.x, 50), 0, 100),
          y: clamp(num(z.y, 50), 0, 100),
          w: clamp(num(z.w, it.multi ? 26 : 22), 6, 100),
          h: clamp(num(z.h, it.multi ? 22 : 11), 5, 100),
          show: str(z.show, 30) || undefined,
          hint: str(z.hint, 160) || undefined
        };
      }).filter(Boolean).slice(0, 12);
      if (it.zones.length < 2) { problems.push('place needs 2 boxes'); return false; }
      it.tokens = arr(raw.tokens || raw.labels).map(function (t) {
        var o = typeof t === 'object' && t ? t : { text: t };
        var label = str(o.text || o.name, 60), emoji = str(o.emoji, 8);
        if (!label && !emoji) return null;
        var zs = (Array.isArray(o.zones) ? o.zones : o.zone == null || o.zone === '' ? [] : [o.zone])
          .map(function (z) { return nameOf(it.zones, z); }).filter(Boolean).map(function (z) { return z.id; });
        return { id: keepId(o, seen), text: label, emoji: emoji || undefined, zones: zs, why: str(o.why, 300) };
      }).filter(Boolean).slice(0, 14);
      var scored = it.tokens.filter(function (t) { return t.zones.length; });
      if (!scored.length) { problems.push('place needs a card with a box'); return false; }
      if (!it.multi) {
        // one label per box: a box may be the answer of only one label
        var seen = {};
        it.tokens.forEach(function (t) {
          t.zones = t.zones.filter(function (z) { if (seen[z]) return false; seen[z] = true; return true; });
        });
      }
      return true;
    },
    tap: function (raw, it, problems) {
      it.scene = readScene(raw.scene);
      if (raw.scene && raw.scene.image) it.scene.image = str(raw.scene.image, 4000000);
      it.targets = arr(raw.targets).map(function (t) {
        if (!t || typeof t !== 'object') return null;
        return { x: clamp(num(t.x, 50), 0, 100), y: clamp(num(t.y, 50), 0, 100), r: clamp(num(t.r, 8), 2, 40) };
      }).filter(Boolean).slice(0, 6);
      if (!it.targets.length) { problems.push('tap needs a target'); return false; }
      it.why = str(raw.why, 300);
      return true;
    },
    slider: function (raw, it, problems) {
      it.vars = readVars(raw.vars || raw.variables, 'v').map(function (v) {
        var r = v.raw, min = num(r.min, 0), max = num(r.max, 10);
        if (max <= min) max = min + 10;
        var step = num(r.step, 0);
        if (!(step > 0) || step > max - min) step = niceStep((max - min) / 20);
        var value = clamp(num(r.value, min), min, max);
        return { id: v.id, name: v.name, unit: v.unit, min: min, max: max, step: step, value: value };
      }).slice(0, 4);
      if (!it.vars.length) { problems.push('slider needs a variable'); return false; }
      var known = {};
      it.vars.forEach(function (v) { known[v.id] = 1; });
      it.outputs = readVars(raw.outputs, 'o').map(function (o) {
        var f = str(o.raw.formula || o.raw.expr, 200);
        try {
          var fn = K.formula(f);
          for (var i = 0; i < fn.names.length; i++) if (!known[fn.names[i]]) throw new Error('unknown name ' + fn.names[i]);
        } catch (e) {
          problems.push('formula "' + f + '": ' + e.message);
          return null;
        }
        known[o.id] = 1;
        return { id: o.id, name: o.name, unit: o.unit, formula: f, decimals: clamp(Math.round(num(o.raw.decimals, 2)), 0, 4) };
      }).filter(Boolean).slice(0, 4);
      if (!it.outputs.length) { problems.push('slider needs a result formula'); return false; }
      var g = raw.goal && typeof raw.goal === 'object' ? raw.goal : null;
      if (g) {
        var out = nameOf(it.outputs, g.output) || (it.outputs.length === 1 ? it.outputs[0] : null);
        var target = num(g.target, NaN);
        if (out && isFinite(target)) {
          it.goal = { output: out.id, target: target, tol: Math.abs(num(g.tol != null ? g.tol : g.tolerance, 0)) || Math.max(Math.abs(target) * 0.03, Math.pow(10, -out.decimals)), text: str(g.text, 200) };
          if (!it.goal.text) it.goal.text = 'Make ' + out.name + ' = ' + target + (out.unit ? ' ' + out.unit : '');
          if (!goalReachable(it)) {
            problems.push('the goal cannot be reached with the sliders');
            delete it.goal;
          }
        }
      }
      var view = raw.view && typeof raw.view === 'object' ? raw.view : null;
      if (view && str(view.emoji, 8)) {
        var vo = nameOf(it.outputs, view.output) || it.outputs[0];
        var mode = ['move', 'grow', 'fill'].indexOf(str(view.mode, 6)) >= 0 ? str(view.mode, 6) : 'move';
        it.view = { emoji: str(view.emoji, 8), output: vo.id, mode: mode };
      }
      if (!it.goal) it.points = 0; // exploring only: nothing to score
      return true;
    },
    build: function (raw, it, problems) {
      it.max = clamp(Math.round(num(raw.max, 20)), 1, 40);
      it.parts = readVars(raw.parts, 'p').map(function (p, i) {
        var r = p.raw;
        var color = str(r.color, 20);
        return {
          id: p.id,
          name: p.name,
          emoji: str(r.emoji, 8) || undefined,
          color: /^#[0-9a-f]{3,8}$/i.test(color) ? color : COLORS[i % COLORS.length],
          role: ['core', 'orbit', 'pile'].indexOf(str(r.role, 6)) >= 0 ? str(r.role, 6) : 'pile',
          target: clamp(Math.round(num(r.target, 0)), 0, it.max)
        };
      }).slice(0, 5);
      if (!it.parts.length) { problems.push('build needs parts'); return false; }
      var known = {};
      it.parts.forEach(function (p) { known[p.id] = 1; });
      it.readouts = readVars(raw.readouts, 'r').map(function (o) {
        var f = str(o.raw.formula || o.raw.expr, 200);
        try {
          var fn = K.formula(f);
          for (var i = 0; i < fn.names.length; i++) if (!known[fn.names[i]]) throw new Error('unknown name ' + fn.names[i]);
        } catch (e) {
          problems.push('formula "' + f + '": ' + e.message);
          return null;
        }
        var labels = arr(o.raw.labels).map(function (l) {
          return l && typeof l === 'object' && isFinite(num(l.value, NaN)) && str(l.text, 40) ? { value: num(l.value, 0), text: str(l.text, 40) } : null;
        }).filter(Boolean).slice(0, 40);
        return { id: o.id, name: o.name, unit: o.unit, formula: f, labels: labels.length ? labels : undefined };
      }).filter(Boolean).slice(0, 4);
      it.why = str(raw.why, 300);
      return true;
    },
    plot: function (raw, it, problems) {
      function axis(a, fallbackLabel) {
        a = a && typeof a === 'object' ? a : {};
        var min = num(a.min, 0), max = num(a.max, 10);
        if (max <= min) max = min + 10;
        var step = num(a.step, 0);
        if (!(step > 0) || (max - min) / step > 40) step = niceStep((max - min) / 10);
        return { label: str(a.label, 40) || fallbackLabel, unit: str(a.unit, 12), min: min, max: max, step: step };
      }
      it.x = axis(raw.x || raw.xAxis, 'x');
      var hasY = !(raw.numberLine || raw.y === null || raw.yAxis === null);
      it.y = hasY ? axis(raw.y || raw.yAxis, 'y') : null;
      it.marks = arr(raw.marks || raw.plotPoints || (Array.isArray(raw.points) ? raw.points : null)).map(function (p) {
        if (!p || typeof p !== 'object') return null;
        var x = num(p.x, NaN), y = it.y ? num(p.y, NaN) : 0;
        if (!isFinite(x) || !isFinite(y)) return null;
        if (x < it.x.min || x > it.x.max || (it.y && (y < it.y.min || y > it.y.max))) { problems.push('point outside the graph'); return null; }
        return { x: x, y: y, label: str(p.label, 30) || undefined };
      }).filter(Boolean).slice(0, 12);
      if (!it.marks.length) { problems.push('plot needs points'); return false; }
      var tol = raw.tol && typeof raw.tol === 'object' ? raw.tol : {};
      it.tol = { x: Math.abs(num(tol.x, it.x.step / 4)) || it.x.step / 4, y: it.y ? Math.abs(num(tol.y, it.y.step / 4)) || it.y.step / 4 : 0 };
      it.line = !!raw.line;
      // A map: longitude across, latitude up (°E/°N, or the axes named so). Points on whole degrees (e.g. the PAR
      // corners) must be on the exact crossing; points with decimals (e.g. a typhoon at 12.5°N) may be up to `near`
      // degrees away.
      var geoUnits = /°\s*[EW]/i.test(it.x.unit) && /°\s*[NS]/i.test(it.y ? it.y.unit : '');
      var geoNames = /long/i.test(it.x.label) && it.y && /lat/i.test(it.y.label);
      it.geo = !!it.y && (raw.map === 'geo' || raw.map === true || geoUnits || geoNames) && it.y.min >= -90 && it.y.max <= 90;
      if (it.geo) {
        var near = Math.abs(num(raw.near, num(tol.x, 0.5))) || 0.5;
        it.near = Math.min(2, near);
        it.marks.forEach(function (m) {
          var whole = Math.abs(m.x - Math.round(m.x)) < 1e-9 && Math.abs(m.y - Math.round(m.y)) < 1e-9;
          m.tol = whole ? 0 : it.near;
        });
        it.join = raw.join === 'closed' || raw.join === 'path' ? raw.join : it.line ? 'path' : 'none';
        it.line = false;
      }
      it.why = str(raw.why, 300);
      return true;
    }
  };
  var COLORS = ['#e4572e', '#2e86ab', '#76b041', '#f3a712', '#8e44ad', '#17bebb'];
  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }
  function sliderValues(it, vals) {
    var v = {};
    it.vars.forEach(function (x) { v[x.id] = clamp(num(vals && vals[x.id], x.value), x.min, x.max); });
    it.outputs.forEach(function (o) {
      try { v[o.id] = K.formula(o.formula)(v); } catch (e) { v[o.id] = NaN; }
    });
    return v;
  }
  function goalReachable(it) {
    var g = it.goal, vars = it.vars, total = 1;
    var lists = vars.map(function (v) {
      var n = Math.min(400, Math.floor((v.max - v.min) / v.step + 1e-9) + 1), list = [];
      for (var i = 0; i < n; i++) list.push(round(v.min + i * v.step, 6));
      if (list[list.length - 1] < v.max) list.push(v.max);
      total *= list.length;
      return list;
    });
    var tries = Math.min(total, 30000);
    for (var k = 0; k < tries; k++) {
      var vals = {}, idx = total <= 30000 ? k : Math.floor(Math.random() * total);
      for (var j = 0; j < vars.length; j++) {
        vals[vars[j].id] = lists[j][idx % lists[j].length];
        idx = Math.floor(idx / lists[j].length);
      }
      var all = sliderValues(it, vals);
      if (Math.abs(all[g.output] - g.target) <= g.tol) return true;
    }
    return false;
  }

  // ---------- pub (for students) and key (for grading) ----------
  K.prepare = function (it) {
    var pub = { id: it.id, type: it.type, text: it.text, points: it.points, ready: true };
    if (it.media) pub.media = it.media;
    if (it.table) pub.table = it.table;
    if (it.hint) { pub.hint = it.hint; pub.hintCost = it.hintCost; }
    var key = null;
    var t = it.type;
    if (t === 'mc') pub.choices = it.choices;
    if (t === 'order') {
      pub.layout = 'order';
      pub.chips = shuffled(it.items, it.id).map(function (x) { return { id: x.id, text: x.text }; });
      pub.slots = it.items.map(function (x, i) { return { id: 'p' + (i + 1), text: String(i + 1) }; });
      key = { slots: it.items.map(function (x, i) { return { id: x.id, kind: 'eq', accept: ['p' + (i + 1)] }; }) };
    }
    if (t === 'sort') {
      pub.layout = 'sort';
      pub.chips = shuffled(it.cards, it.id).map(function (c) { return { id: c.id, text: c.text, emoji: c.emoji }; });
      pub.slots = it.groups.map(function (g) { return { id: g.id, text: g.name, multi: true }; });
      key = { slots: it.cards.map(function (c) { return { id: c.id, kind: 'eq', accept: [c.group] }; }) };
    }
    if (t === 'match') {
      pub.layout = 'match';
      var rights = it.pairs.map(function (p) { return { id: p.rid, text: p.right }; }).concat(it.extras || []);
      pub.chips = shuffled(rights, it.id);
      pub.slots = it.pairs.map(function (p) { return { id: p.id, text: p.left }; });
      // graded by each right-hand card: it belongs next to its left-hand partner
      key = { slots: it.pairs.map(function (p) { return { id: p.rid, kind: 'eq', accept: [p.id] }; }) };
    }
    if (t === 'place') {
      pub.layout = 'place';
      pub.scene = it.scene;
      pub.multi = !!it.multi;
      pub.chips = shuffled(it.tokens, it.id).map(function (x) { return { id: x.id, text: x.text, emoji: x.emoji }; });
      pub.slots = it.zones.map(function (z, i) {
        return { id: z.id, text: z.show || String(i + 1), x: z.x, y: z.y, w: z.w, h: z.h, multi: !!it.multi, hint: z.hint || undefined };
      });
      key = { slots: it.tokens.filter(function (x) { return x.zones.length; }).map(function (x) { return { id: x.id, kind: 'eq', accept: x.zones.slice() }; }) };
    }
    if (t === 'tap') {
      pub.scene = it.scene;
      key = { slots: [{ id: 'p', kind: 'in', ratio: it.scene.ratio, regions: it.targets.map(function (r) { return [r.x, r.y, r.r]; }) }] };
    }
    if (t === 'slider') {
      pub.vars = it.vars;
      pub.outputs = it.outputs;
      if (it.view) pub.view = it.view;
      if (it.goal) {
        var out = it.outputs.filter(function (o) { return o.id === it.goal.output; })[0];
        pub.goal = { text: it.goal.text, output: it.goal.output, target: it.goal.target, tol: it.goal.tol };
        // the server needs one formula with only slider names: earlier results are put inside it
        key = { slots: [{ id: 'goal', kind: 'expr', expr: inlineFormula(it, out.id), target: it.goal.target, tol: it.goal.tol,
          vars: it.vars.map(function (v) { return [v.id, v.min, v.max, v.value]; }) }] };
      } else key = { slots: [] };
    }
    if (t === 'build') {
      pub.parts = it.parts.map(function (p) { return { id: p.id, name: p.name, emoji: p.emoji, color: p.color, role: p.role }; });
      pub.readouts = it.readouts;
      pub.max = it.max;
      key = { slots: it.parts.map(function (p) { return { id: p.id, kind: 'num', target: p.target, tol: 0 }; }) };
    }
    if (t === 'plot') {
      pub.x = it.x;
      pub.y = it.y;
      pub.count = it.marks.length;
      pub.line = it.line;
      if (it.geo) {
        pub.geo = true;
        pub.join = it.join;
        pub.labels = it.marks.map(function (p) { return p.label || ''; });
      }
      key = { slots: [{ id: 'pts', kind: 'pts', tx: it.tol.x, ty: it.tol.y, pts: it.marks.map(function (p) { return it.geo ? [p.x, p.y, p.tol, p.tol] : [p.x, p.y]; }) }] };
      // A shape or track on a map: the group connects the points themselves with the Connect button.
      if (it.geo && (it.join === 'closed' || it.join === 'path')) key.slots.push({ id: 'join', kind: 'eq', accept: ['yes'] });
    }
    return { pub: pub, key: key };
  };
  function inlineFormula(it, outId) {
    var outs = {};
    it.outputs.forEach(function (o) { outs[o.id] = o.formula; });
    function expand(f, depth) {
      if (depth > 6) return f;
      return tidyFormula(f).replace(/[a-z_][a-z0-9_]*/g, function (name, at, whole) {
        if (outs[name] && whole[at + name.length] !== '(') return '(' + expand(outs[name], depth + 1) + ')';
        return name;
      });
    }
    return expand(outs[outId], 0);
  }

  // ---------- grading (the class server does the same in Java) ----------
  function slotScore(s, v) {
    if (s.kind === 'eq') {
      var nv = norm(v);
      return nv !== '' && s.accept.some(function (a) { return norm(a) === nv; }) ? 1 : 0;
    }
    if (s.kind === 'num') {
      var n = num(v, NaN);
      return isFinite(n) && Math.abs(n - s.target) <= (s.tol || 0) + 1e-9 ? 1 : 0;
    }
    if (s.kind === 'in') {
      var m = String(v == null ? '' : v).split(','), x = num(m[0], NaN), y = num(m[1], NaN);
      if (!isFinite(x) || !isFinite(y)) return 0;
      var ratio = s.ratio || 1;
      return s.regions.some(function (r) {
        var dx = x - r[0], dy = (y - r[1]) / ratio;
        return Math.sqrt(dx * dx + dy * dy) <= r[2] + 1e-9;
      }) ? 1 : 0;
    }
    if (s.kind === 'expr') {
      if (!v || typeof v !== 'object') return 0;
      var vars = {};
      s.vars.forEach(function (d) { vars[d[0]] = clamp(num(v[d[0]], d[3]), d[1], d[2]); });
      var val;
      try { val = K.formula(s.expr)(vars); } catch (e) { return 0; }
      return isFinite(val) && Math.abs(val - s.target) <= s.tol + 1e-9 ? 1 : 0;
    }
    if (s.kind === 'pts') {
      var given = arr(v).map(function (p) { return [num(p && p[0], NaN), num(p && p[1], 0)]; }).filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); });
      var used = {}, hits = 0;
      s.pts.forEach(function (e) {
        // A point may carry its own tolerance (map tasks: 0 on whole-degree crossings).
        var tx = e.length > 2 ? num(e[2], s.tx) : s.tx, ty = e.length > 3 ? num(e[3], s.ty) : s.ty;
        for (var i = 0; i < given.length; i++) {
          if (used[i]) continue;
          if (Math.abs(given[i][0] - e[0]) <= tx + 1e-6 && Math.abs(given[i][1] - e[1]) <= ty + 1e-6) { used[i] = 1; hits++; break; }
        }
      });
      return s.pts.length ? hits / Math.max(s.pts.length, given.length) : 0;
    }
    return 0;
  }
  K.slotScore = slotScore;
  /** Score of one answer: { earned, correct, parts } (same rules as the class server). */
  K.gradeKey = function (key, points, value) {
    var parts = {}, sum = 0, slots = key && key.slots ? key.slots : [];
    var v = value;
    if (typeof v === 'string') { try { v = JSON.parse(v || '{}'); } catch (e) { v = {}; } }
    v = v && typeof v === 'object' ? v : {};
    slots.forEach(function (s) {
      var sc = slotScore(s, v[s.id]);
      parts[s.id] = sc;
      sum += sc;
    });
    if (!slots.length) return { earned: 0, correct: null, parts: parts };
    var frac = sum / slots.length;
    return { earned: round(points * frac, 2), correct: frac >= 1 - 1e-9, parts: parts };
  };
  /** Grades any item (classic or interactive) for previews; the class server's result is the one that counts. */
  K.grade = function (it, value, usedHint) {
    var res;
    if (K.isInteractive(it.type)) res = K.gradeKey(K.prepare(it).key, it.points, value);
    else if (it.type === 'essay') res = { earned: 0, correct: null, parts: {} };
    else {
      var ok;
      if (it.type === 'short') ok = String(it.answer).split('|').some(function (a) { return norm(a) && norm(a) === norm(value); });
      else ok = norm(value) === norm(it.answer);
      res = { earned: ok ? it.points : 0, correct: ok, parts: {} };
    }
    if (usedHint && it.hint) res.earned = Math.max(0, round(res.earned - (it.hintCost || 0), 2));
    return res;
  };
  K.slotCount = function (it) {
    if (!K.isInteractive(it.type)) return 1;
    var key = K.prepare(it).key;
    return key && key.slots ? key.slots.length : 0;
  };


  // ---------- drawing a scene (picture or shapes the AI placed) ----------
  function sceneSvg(scene) {
    var H = Math.round(1000 / (scene.ratio || 1.6));
    var Y = function (y) { return round(y * H / 100, 1); };
    var X = function (x) { return round(x * 10, 1); };
    var out = '<svg class="ak-svg" viewBox="0 0 1000 ' + H + '" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">';
    out += '<defs><marker id="ak-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="context-stroke"/></marker></defs>';
    out += '<rect width="1000" height="' + H + '" fill="' + (scene.bg || (scene.image ? '#ffffff' : '#f4f7fb')) + '"/>';
    if (scene.image) out += '<image href="' + esc(scene.image) + '" x="0" y="0" width="1000" height="' + H + '" preserveAspectRatio="xMidYMid meet"/>';
    (scene.objects || []).forEach(function (o) {
      var c = o.color || '#33475b';
      if (o.kind === 'circle') out += '<circle cx="' + X(o.x) + '" cy="' + Y(o.y) + '" r="' + X(o.r) + '" fill="' + esc(o.color || '#9fc5e8') + '" stroke="#33475b" stroke-width="2"/>';
      if (o.kind === 'ring') out += '<circle cx="' + X(o.x) + '" cy="' + Y(o.y) + '" r="' + X(o.r) + '" fill="none" stroke="' + esc(c) + '" stroke-width="4" stroke-dasharray="10 8"/>';
      if (o.kind === 'rect') out += '<rect x="' + X(o.x - o.w / 2) + '" y="' + Y(o.y - o.h / 2) + '" width="' + X(o.w) + '" height="' + Y(o.h) + '" rx="10" fill="' + esc(o.color || '#d9ead3') + '" stroke="#33475b" stroke-width="2"/>';
      if (o.kind === 'line' || o.kind === 'arrow') out += '<line x1="' + X(o.x) + '" y1="' + Y(o.y) + '" x2="' + X(o.x2) + '" y2="' + Y(o.y2) + '" stroke="' + esc(c) + '" stroke-width="6" stroke-linecap="round"' + (o.kind === 'arrow' ? ' marker-end="url(#ak-arr)"' : '') + '/>';
      if (o.kind === 'emoji') out += '<text x="' + X(o.x) + '" y="' + Y(o.y) + '" font-size="' + X(o.size) + '" text-anchor="middle" dominant-baseline="central">' + esc(o.emoji) + '</text>';
      if (o.kind === 'text') out += '<text x="' + X(o.x) + '" y="' + Y(o.y) + '" font-size="' + X(o.size) + '" text-anchor="middle" dominant-baseline="central" fill="' + esc(c) + '" font-weight="700" font-family="system-ui,sans-serif" paint-order="stroke" stroke="#fff" stroke-width="6">' + esc(o.text) + '</text>';
      if (o.label && o.kind !== 'text') {
        var ly = o.kind === 'circle' || o.kind === 'ring' ? o.y + (o.r * (scene.ratio || 1.6)) + 4 : o.kind === 'rect' ? o.y + o.h / 2 + 4 : o.kind === 'emoji' ? o.y + o.size * (scene.ratio || 1.6) / 2 + 3 : (o.y + o.y2) / 2 - 4;
        var lx = o.kind === 'line' || o.kind === 'arrow' ? (o.x + o.x2) / 2 : o.x;
        out += '<text x="' + X(lx) + '" y="' + Y(Math.min(97, ly)) + '" font-size="32" text-anchor="middle" dominant-baseline="central" fill="#1f2a37" font-weight="600" font-family="system-ui,sans-serif" paint-order="stroke" stroke="#fff" stroke-width="6">' + esc(o.label) + '</text>';
      }
    });
    return out + '</svg>';
  }
  function boxStyle(z) {
    return 'left:' + round(z.x - z.w / 2, 2) + '%;top:' + round(z.y - z.h / 2, 2) + '%;width:' + z.w + '%;height:' + z.h + '%';
  }
  /** A scene with boxes; contents: {boxId: html}. */
  function sceneBox(scene, slots, contents, extra) {
    var h = '<div class="ak-scene' + (scene.image ? ' photo' : '') + '" style="padding-top:' + round(100 / (scene.ratio || 1.6), 3) + '%">' + sceneSvg(scene);
    (slots || []).forEach(function (z, i) {
      var inside = (contents && contents[z.id]) || '';
      // small boxes are made bigger around their center, so they are easy to hit with a finger
      var box = z.multi ? z : { x: z.x, y: z.y, w: Math.max(z.w, 24), h: Math.max(z.h, 15) };
      box = { x: clamp(box.x, box.w / 2, 100 - box.w / 2), y: clamp(box.y, box.h / 2, 100 - box.h / 2), w: box.w, h: box.h };
      h += '<div class="ak-zone' + (z.multi ? ' multi' : '') + (inside ? ' filled' : '') + '" data-slot="' + esc(z.id) + '" style="' + boxStyle(box) + '"><span class="ak-zone-n">' + esc(z.text || String(i + 1)) + '</span>' + inside + '</div>';
    });
    h += (extra || '') + '</div>' + (scene.credit ? '<div class="ak-cap">' + esc(scene.credit) + '</div>' : '');
    // the clues of the boxes, large enough to read, in a numbered list under the picture
    var clues = (slots || []).filter(function (z) { return z.hint; });
    if (clues.length) {
      h += '<div class="ak-clues' + (scene.image ? ' photo' : '') + '"><b>Clues · the number is the box</b>' + (slots || []).map(function (z, i) {
        if (!z.hint) return '';
        // the name already put in that box, so clue and answer are read together
        var inside = contents && contents[z.id] ? String(contents[z.id]).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';
        var mark = contents && contents[z.id] ? (/ak-chip[^"]*\bgood\b/.test(contents[z.id]) ? ' good' : /ak-chip[^"]*\bbad\b/.test(contents[z.id]) ? ' bad' : '') : '';
        return '<div class="ak-clue' + (inside ? ' set' : '') + '"><span class="ak-clue-n">' + esc(z.text || String(i + 1)) + '</span><span class="ak-clue-t">' + esc(z.hint) +
          (inside ? '<span class="ak-clue-a' + mark + '">→ ' + esc(inside) + '</span>' : '') + '</span></div>';
      }).join('') + '</div>';
    }
    return h;
  }
  K.sceneSvg = sceneSvg;

  // ---------- CSS ----------
  K.css = [
    '.ak-item{--ak-brand:#2f6f4f;--ak-soft:#e9f3ed;--ak-line:#d9d4c9;--ak-good:#1d7a46;--ak-bad:#b42318;--ak-warn:#b54708;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2328}',
    '.ak-q{font-size:17px;margin:0 0 10px}.ak-q .ak-n{font-weight:800;color:var(--ak-brand)}',
    '.ak-pts{display:inline-block;font-size:12px;padding:2px 8px;border-radius:6px;background:#f1eeea;margin-left:4px;vertical-align:middle}',
    '.ak-type{display:inline-block;font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--ak-soft);color:var(--ak-brand);margin-bottom:6px}',
    '.ak-media{margin:8px 0}.ak-media img,.ak-media video{display:block;max-width:100%;max-height:60vh;margin:0 auto;border-radius:12px;background:#000}.ak-media img{background:#fff}',
    '.ak-cap{font-size:13px;color:#6b6f76;text-align:center;margin-top:4px}',
    '.ak-table{border-collapse:collapse;margin:8px 0;font-size:14px;width:auto;max-width:100%}.ak-table th,.ak-table td{border:1px solid #cfcac0;padding:5px 9px;text-align:center}.ak-table th{background:#faf8f4}',
    '.ak-help{font-size:14px;color:#5b6068;margin:6px 0}',
    '.ak-choice{display:flex;gap:10px;align-items:flex-start;padding:12px;border:1.5px solid var(--ak-line);border-radius:12px;margin:8px 0;cursor:pointer;background:#fff}',
    '.ak-choice input{width:auto;margin-top:3px}.ak-choice.sel{border-color:var(--ak-brand);background:var(--ak-soft)}',
    '.ak-input{width:100%;font:inherit;padding:10px 12px;border:1px solid #cfcac0;border-radius:10px;background:#fff;box-sizing:border-box}textarea.ak-input{min-height:90px}',
    '.ak-bank{display:flex;flex-wrap:wrap;gap:8px;min-height:52px;padding:10px;border:2px dashed #cfcac0;border-radius:14px;background:#fbfaf7;margin:8px 0}',
    '.ak-bank:empty::before{content:"All cards are placed.";color:#9a9a9a;font-size:13px;align-self:center}',
    '.ak-chip{font:600 16px/1.25 system-ui,sans-serif;border:2px solid #b9c7d8;background:#fff;color:#1f2a37;border-radius:12px;padding:9px 12px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 2px 0 rgba(0,0,0,.08);max-width:100%;text-align:left}',
    '.ak-chip.sel{border-color:var(--ak-brand);background:#fff6d6;box-shadow:0 0 0 3px #f3c623}',
    '.ak-chip.ghost{position:fixed;z-index:9999;pointer-events:none;opacity:.92;transform:scale(1.06);box-shadow:0 8px 24px rgba(0,0,0,.25)}',
    '.ak-chip.lifted{opacity:.3}',
    '.ak-chip.flying{position:relative;z-index:5;box-shadow:0 6px 18px rgba(0,0,0,.25)}',
    '.ak-chip.good{border-color:var(--ak-good);background:#e3f5ea}.ak-chip.bad{border-color:var(--ak-bad);background:#fde8e6}',
    '.ak-slot{min-height:50px;border:2px dashed #9fb4c9;border-radius:12px;padding:6px;background:#f4f8fc;display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
    '.ak-zone.hot,.ak-bank.hot,.ak-group.hot,.ak-row.hot .ak-slot{background:#fff1b8;border-color:#e0a800;box-shadow:0 0 0 3px rgba(243,198,35,.45)}',
    '.ak-row[data-slot],.ak-group[data-slot]{cursor:pointer}',
    '.ak-rows{display:grid;gap:8px;margin-top:8px}',
    '.ak-row{display:grid;grid-template-columns:auto 1fr;gap:8px;align-items:center}',
    '.ak-row.match{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}',
    '.ak-num{width:34px;height:34px;border-radius:50%;background:var(--ak-brand);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center}',
    '.ak-left{font-weight:600;background:#f1eeea;border-radius:12px;padding:10px}',
    '.ak-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:8px}',
    '.ak-group{border:2px solid #9fb4c9;border-radius:14px;background:#f4f8fc;padding:8px;min-height:110px}',
    '.ak-group h4{margin:0 0 6px;font-size:15px;text-align:center;color:#24456e}',
    '.ak-group .ak-drop{display:flex;flex-wrap:wrap;gap:6px;min-height:70px;align-content:flex-start}',
    '.ak-scene{position:relative;width:100%;border-radius:14px;overflow:hidden;border:1px solid var(--ak-line);background:#fff;margin:6px 0}',
    '.ak-svg{position:absolute;left:0;top:0;width:100%;height:100%}',
    '.ak-zone{position:absolute;border:2.5px dashed #2e86ab;border-radius:10px;background:rgba(255,255,255,.72);display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3px;padding:3px;box-sizing:border-box}',
    '.ak-zone.filled{border-style:solid;border-color:#1f6f9f;background:rgba(255,255,255,.9)}',
    '.ak-zone:not(.multi){flex-wrap:nowrap}',
    '.ak-scene .ak-zone.filled:not(.multi):not(.hot){border-color:transparent;background:transparent;box-shadow:none}',
    '.ak-clues{margin:8px 0;padding:8px 10px;background:#f4f8fc;border:1px solid #d5e1ee;border-radius:12px;font-size:16px;line-height:1.35}',
    '.ak-clues b{display:block;font-size:13px;color:#24456e;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px}',
    '.ak-clue{display:flex;gap:8px;align-items:flex-start;margin:5px 0}',
    '.ak-clue-t{flex:1;min-width:0}',
    '.ak-clue-a{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:8px;background:#fff6c8;border:1.5px solid #d9a400;font-weight:800;font-size:15px;line-height:1.35}',
    '.ak-clue-a.good{background:#d3f9d8;border-color:#2b8a3e}.ak-clue-a.bad{background:#ffe3e3;border-color:#c92a2a}',
    '.ak-clue-n{flex:0 0 auto;min-width:22px;height:22px;line-height:22px;text-align:center;border-radius:11px;background:#2e86ab;color:#fff;font:800 13px system-ui,sans-serif}',
    '.ak-clues.photo .ak-clue-n{color:#000;background:#ffd43b;border-radius:5px;box-shadow:0 0 0 1.5px rgba(0,0,0,.45)}',
    '.ak-zone.multi{background:rgba(255,255,255,.45)}',
    '.ak-scene.photo .ak-zone{background:rgba(255,255,255,.35);border-color:#ffd43b;border-style:solid;box-shadow:0 0 0 1.5px rgba(0,0,0,.45)}',
    '.ak-scene.photo .ak-zone-n{color:#000;background:#ffd43b;border-radius:4px;padding:0 3px}',
    '.ak-zone-n{position:absolute;left:-7px;top:-9px;min-width:16px;height:16px;line-height:16px;text-align:center;font:800 11px system-ui,sans-serif;color:#fff;background:#2e86ab;border-radius:8px;padding:0 3px;z-index:4;pointer-events:none;box-shadow:0 0 0 1.5px #fff}',
    '.ak-zone:not(.multi) .ak-chip:not(.emo){position:relative;z-index:3;flex:0 0 auto;box-sizing:border-box;width:max-content;max-width:180px;text-align:center;font:800 15px/1.15 system-ui,sans-serif;padding:4px 8px;border-radius:8px;border:2px solid #d9a400;background:#fff6c8;color:#111;box-shadow:0 2px 6px rgba(0,0,0,.28)}',
    '.ak-zone:not(.multi) .ak-chip.sel{background:#ffe066;box-shadow:0 0 0 3px #f3c623}',
    '.ak-zone:not(.multi) .ak-chip.good{background:#d3f9d8;border-color:#2b8a3e}.ak-zone:not(.multi) .ak-chip.bad{background:#ffe3e3;border-color:#c92a2a}',
    '.ak-zone.multi .ak-chip{font-size:12px;line-height:1.1;padding:2px 6px;border-radius:7px;box-shadow:none}',
    '.ak-zone .ak-chip.emo{font-size:22px;padding:0 2px;border:0;background:transparent}',
    '.ak-tap{position:absolute;inset:0;cursor:crosshair}',
    '.ak-pin{position:absolute;transform:translate(-50%,-100%);font-size:30px;pointer-events:none;filter:drop-shadow(0 2px 2px rgba(0,0,0,.4))}',
    '.ak-ring{position:absolute;border:4px solid var(--ak-good);border-radius:50%;transform:translate(-50%,-50%);box-sizing:content-box;height:0;pointer-events:none}',
    '.ak-var{margin:10px 0}.ak-var label{display:flex;justify-content:space-between;font-weight:700;font-size:15px;margin:0 0 2px}',
    '.ak-var input[type=range]{width:100%;height:34px;accent-color:var(--ak-brand)}',
    '.ak-outs{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:10px 0}',
    '.ak-out{background:#1f2a37;color:#fff;border-radius:12px;padding:10px}.ak-out b{display:block;font-size:24px}.ak-out span{font-size:13px;opacity:.85}',
    '.ak-bar{height:8px;background:rgba(255,255,255,.2);border-radius:4px;margin-top:6px;overflow:hidden}.ak-bar i{display:block;height:100%;background:#f3c623;border-radius:4px}',
    '.ak-goal{border:2px solid #f3c623;background:#fffbe8;border-radius:12px;padding:10px;font-weight:700;margin:8px 0}.ak-goal.ok{border-color:var(--ak-good);background:#e3f5ea;color:var(--ak-good)}',
    '.ak-track{position:relative;height:64px;background:linear-gradient(#cfe8ff,#eaf5ff);border-radius:12px;overflow:hidden;margin:8px 0}',
    '.ak-track .ak-mover{position:absolute;top:50%;font-size:40px;transform:translate(-50%,-50%) scaleX(-1)}',
    '.ak-track.grow,.ak-track.fill{height:120px;display:flex;align-items:flex-end;justify-content:center}',
    '.ak-fill{position:absolute;left:0;right:0;bottom:0;background:#5aa9e6}',
    '.ak-parts{display:grid;gap:8px;margin:8px 0}',
    '.ak-part{display:flex;align-items:center;gap:8px;background:#fff;border:1.5px solid var(--ak-line);border-radius:12px;padding:6px 8px}',
    '.ak-part .nm{flex:1;font-weight:700}.ak-part button{width:44px;height:44px;border-radius:50%;border:0;font:800 22px system-ui;background:var(--ak-soft);color:var(--ak-brand);cursor:pointer}',
    '.ak-part .ct{min-width:34px;text-align:center;font:800 20px system-ui}',
    '.ak-dot{display:inline-block;width:14px;height:14px;border-radius:50%;vertical-align:middle}',
    '.ak-pile{display:flex;flex-wrap:wrap;gap:4px;min-height:44px;padding:8px;border-radius:12px;background:#f4f8fc;margin:8px 0;font-size:22px}',
    '.ak-atom{display:block;width:100%;max-width:340px;margin:8px auto}',
    '.ak-reads{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}.ak-read{background:#1f2a37;color:#fff;border-radius:10px;padding:6px 10px;font-size:14px}.ak-read b{font-size:17px}',
    '.ak-plot{display:block;width:100%;max-width:520px;margin:6px auto;background:#fff;border:1px solid var(--ak-line);border-radius:12px;touch-action:manipulation;cursor:crosshair}',
    '.ak-plot.ak-geo{max-width:760px}',
    '.ak-geo-wrap{position:relative;margin:6px auto;max-width:760px}',
    '.ak-geo-live{display:block;width:100%;height:auto;background:#cfe5f3;border:1px solid var(--ak-line);border-radius:12px;touch-action:none;cursor:crosshair;user-select:none;-webkit-user-select:none}',
    '.ak-geo-btns{position:absolute;right:8px;bottom:8px;display:flex;flex-direction:column;gap:6px}',
    '.ak-geo-btns button{width:44px;height:44px;border-radius:10px;border:1px solid #9aa7b8;background:#fff;font-size:22px;font-weight:700;color:#14213d;box-shadow:0 1px 3px rgba(0,0,0,.2)}',
    '.ak-geo-read{min-height:1.4em;text-align:center}',
    '.ak-geo-join{text-align:center;margin:6px 0}',
    '.ak-geo-join button{min-height:48px;padding:10px 16px;border-radius:12px;border:2px solid #2e86ab;background:#fff;color:#1b4f72;font-size:16px;font-weight:700}',
    '.ak-geo-join button.ak-geo-joined{background:#2e86ab;color:#fff}',
    '.ak-geo-join button:disabled{opacity:.45}',
    '.ak-hint{margin-top:10px}.ak-hint button{font:600 14px system-ui;border:1px dashed var(--ak-warn);background:#fff7ed;color:var(--ak-warn);border-radius:10px;padding:8px 12px;cursor:pointer}',
    '.ak-hint .txt{background:#fff7ed;border-left:4px solid var(--ak-warn);padding:8px 10px;border-radius:8px;font-size:15px}',
    '.ak-mark{font-weight:800}.ak-mark.good{color:var(--ak-good)}.ak-mark.bad{color:var(--ak-bad)}',
    '.ak-fb{margin:6px 0;padding:8px 10px;border-radius:10px;font-size:14.5px}.ak-fb.good{background:#e3f5ea}.ak-fb.bad{background:#fde8e6}.ak-fb.info{background:#eef3fb}',
    '.ak-why{font-size:13.5px;color:#444;margin:2px 0 0 4px}.ak-why::before{content:"Why: ";font-weight:700}',
    '.ak-right{font-size:14px;color:var(--ak-good);font-weight:600;margin:2px 0 0 4px}',
    '.ak-mark.part{color:var(--ak-warn)}.ak-fb.part{background:#fff4e0}',
    '.ak-list{margin:6px 0;padding-left:0;list-style:none}.ak-list li{margin:6px 0;padding:6px 8px;border-radius:10px;background:#faf8f4}',
    '.ak-print .ak-line{border-bottom:1.5px solid #444;min-height:26px;margin:6px 0}',
    '.ak-print .ak-boxes td{height:30px}',
    '@media print{.ak-chip{box-shadow:none}.ak-hint{display:none}}'
  ].join('\n');
  K.injectCss = function (doc) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc || doc.getElementById('ak-css')) return;
    var st = doc.createElement('style');
    st.id = 'ak-css';
    st.textContent = K.css;
    (doc.head || doc.documentElement).appendChild(st);
  };

  // ---------- parts shared by all views ----------
  function headHtml(it, opts) {
    var h = '';
    if (opts.showType && K.isInteractive(it.type)) h += '<div class="ak-type">' + K.TYPES[it.type].icon + ' ' + esc(K.TYPES[it.type].name) + '</div>';
    h += '<div class="ak-q">' + (opts.number ? '<span class="ak-n">' + esc(opts.number) + '.</span> ' : '') + esc(it.text).replace(/\n/g, '<br>') +
      (opts.noPoints || !it.points ? '' : ' <span class="ak-pts">' + fmtNum(it.points) + ' pt' + (it.points === 1 ? '' : 's') + '</span>') + '</div>';
    if (it.media) {
      h += '<div class="ak-media">' + (it.media.kind === 'video'
        ? '<video src="' + esc(it.media.src) + '" controls playsinline preload="metadata"></video>'
        : '<img src="' + esc(it.media.src) + '" alt="' + esc(it.media.alt || it.media.caption || '') + '">') +
        (it.media.caption ? '<div class="ak-cap">' + esc(it.media.caption) + '</div>' : '') + '</div>';
    }
    if (it.table) h += tableHtml(it.table);
    return h;
  }
  function tableHtml(t) {
    return '<table class="ak-table">' + (t.headers.length ? '<tr>' + t.headers.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr>' : '') +
      t.rows.map(function (r) { return '<tr>' + r.map(function (x) { return '<td>' + esc(x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
  }
  function chipHtml(c, cls, small) {
    if (small && c.emoji) return '<button type="button" class="ak-chip emo' + (cls ? ' ' + cls : '') + '" data-chip="' + esc(c.id) + '" title="' + esc(c.text) + '">' + esc(c.emoji) + '</button>';
    return '<button type="button" class="ak-chip' + (cls ? ' ' + cls : '') + '" data-chip="' + esc(c.id) + '">' + (c.emoji ? esc(c.emoji) + ' ' : '') + esc(c.text) + '</button>';
  }
  function parseValue(v) {
    if (v && typeof v === 'object') return v;
    if (typeof v === 'string' && v.charAt(0) === '{') { try { return JSON.parse(v); } catch (e) { return {}; } }
    return {};
  }
  K.parseValue = parseValue;
  function outRange(pub, outId) {
    // smallest and largest result over the slider ends (for bars and animations)
    var lo = Infinity, hi = -Infinity, n = pub.vars.length;
    for (var mask = 0; mask < (1 << n); mask++) {
      var vals = {};
      pub.vars.forEach(function (v, i) { vals[v.id] = mask & (1 << i) ? v.max : v.min; });
      var all = sliderValues(pub, vals), x = all[outId];
      if (isFinite(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    }
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (lo > 0) lo = 0;
    if (hi <= lo) hi = lo + 1;
    return [lo, hi];
  }

  // ---------- the interactive view (students' phones, previews) ----------
  /**
   * Draws an item in el. pub is K.prepare(item).pub (or a full item for previews).
   * opts: number, value, onChange(value), onHint(id), hintUsed, disabled
   * Returns { value(), answered(), destroy() }.
   */
  K.render = function (el, pub, opts) {
    opts = opts || {};
    var doc = el.ownerDocument;
    K.injectCss(doc);
    // a full item (previews): show it the way students get it
    if (K.isInteractive(pub.type) && !pub.ready) pub = K.prepare(pub).pub;
    var alive = true;
    var root = doc.createElement('div');
    root.className = 'ak-item';
    root.innerHTML = headHtml(pub, opts);
    el.innerHTML = '';
    el.appendChild(root);
    var body = doc.createElement('div');
    root.appendChild(body);
    function emit(v) { if (opts.onChange) opts.onChange(v); }
    var view;
    var t = pub.type;
    if (t === 'mc' || t === 'tf') view = renderChoices(body, pub, opts, emit);
    else if (t === 'short' || t === 'essay') view = renderText(body, pub, opts, emit);
    else if (pub.layout) view = renderBank(body, pub, opts, emit);
    else if (t === 'tap') view = renderTap(body, pub, opts, emit);
    else if (t === 'slider') view = renderSlider(body, pub, opts, emit, function () { return alive && root.isConnected; });
    else if (t === 'build') view = renderBuild(body, pub, opts, emit);
    else if (t === 'plot') view = pub.geo ? renderGeo(body, pub, opts, emit) : renderPlot(body, pub, opts, emit);
    else view = { value: function () { return ''; }, answered: function () { return false; } };
    if (pub.hint) {
      var hb = doc.createElement('div');
      hb.className = 'ak-hint';
      var showHint = function () { hb.innerHTML = '<div class="txt">💡 ' + esc(pub.hint) + '</div>'; };
      if (opts.hintUsed) showHint();
      else {
        var cost = pub.hintCost ? ' (−' + fmtNum(pub.hintCost) + ' pt)' : '';
        hb.innerHTML = '<button type="button">💡 Show a hint' + esc(cost) + '</button>';
        var btn = hb.querySelector('button'), armed = false;
        btn.onclick = function () {
          if (opts.disabled) return;
          if (!armed && pub.hintCost) { armed = true; btn.textContent = 'Tap again to see the hint' + cost; return; }
          showHint();
          if (opts.onHint) opts.onHint(pub.id);
        };
      }
      root.appendChild(hb);
    }
    return {
      value: view.value,
      answered: view.answered,
      destroy: function () { alive = false; if (view.destroy) view.destroy(); el.innerHTML = ''; }
    };
  };

  function renderChoices(body, pub, opts, emit) {
    var choices = pub.type === 'tf' ? ['True', 'False'] : pub.choices || [];
    var val = typeof opts.value === 'string' ? opts.value : '';
    var name = 'ak' + uid(6);
    body.innerHTML = choices.map(function (c, j) {
      var v = pub.type === 'tf' ? c : letter(j);
      return '<label class="ak-choice' + (val === v ? ' sel' : '') + '"><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (val === v ? ' checked' : '') + (opts.disabled ? ' disabled' : '') + '><span>' + (pub.type === 'mc' ? '<b>' + v + '.</b> ' : '') + esc(c) + '</span></label>';
    }).join('');
    body.querySelectorAll('input').forEach(function (r) {
      r.onchange = function () {
        val = r.value;
        body.querySelectorAll('.ak-choice').forEach(function (c) { c.classList.toggle('sel', c.contains(r)); });
        emit(val);
      };
    });
    return { value: function () { return val; }, answered: function () { return !!val; } };
  }
  function renderText(body, pub, opts, emit) {
    var val = typeof opts.value === 'string' ? opts.value : '';
    body.innerHTML = pub.type === 'short'
      ? '<input class="ak-input" placeholder="Your answer" value="' + esc(val) + '"' + (opts.disabled ? ' disabled' : '') + '>'
      : '<textarea class="ak-input" placeholder="Write your answer"' + (opts.disabled ? ' disabled' : '') + '>' + esc(val) + '</textarea>';
    var inp = body.querySelector('.ak-input');
    inp.oninput = function () { val = inp.value; emit(val); };
    return { value: function () { return val; }, answered: function () { return !!val.trim(); } };
  }

  // Cards that go into boxes: put in order, sort, match, label or move.
  // A dragged card goes into the box it overlaps most (the whole group, row or box counts, not just one spot);
  // a box that holds one card swaps its card with the one dropped on it, and moved cards slide to their new place.
  function renderBank(body, pub, opts, emit) {
    var doc = body.ownerDocument;
    var assign = {};
    var start = parseValue(opts.value);
    var slotIds = {};
    pub.slots.forEach(function (s) { slotIds[s.id] = s; });
    pub.chips.forEach(function (c) { if (start[c.id] && slotIds[start[c.id]]) assign[c.id] = start[c.id]; });
    var sel = null;
    var help = { order: 'Drag each card to its place (1 = first), or tap a card and then its place. Drop a card on a filled place to swap them.',
      sort: 'Drag each card into its group, or tap a card and then the group.',
      match: 'Drag each card next to its partner, or tap a card and then the box. Drop a card on a filled box to swap them.',
      place: 'Drag each card onto its box, or tap a card and then the box. Drop a card on a filled box to swap them.' }[pub.layout];
    function inSlot(id) {
      return pub.chips.filter(function (c) { return assign[c.id] === id; }).map(function (c) { return chipHtml(c, sel === c.id ? 'sel' : '', pub.layout === 'place'); }).join('');
    }
    function draw(flyFrom) {
      // where every card is now, so the ones that move can slide to their new place
      var before = {};
      body.querySelectorAll('[data-chip]').forEach(function (el) { before[el.dataset.chip] = el.getBoundingClientRect(); });
      if (flyFrom) for (var k in flyFrom) before[k] = flyFrom[k];
      var bank = '<div class="ak-bank" data-slot="">' + pub.chips.filter(function (c) { return !assign[c.id]; }).map(function (c) { return chipHtml(c, sel === c.id ? 'sel' : ''); }).join('') + '</div>';
      var h = '<div class="ak-help">' + esc(help) + '</div>';
      if (pub.layout === 'place') {
        var contents = {};
        pub.slots.forEach(function (s) { contents[s.id] = inSlot(s.id); });
        h += sceneBox(pub.scene, pub.slots, contents) + bank;
      } else if (pub.layout === 'sort') {
        h += bank + '<div class="ak-groups">' + pub.slots.map(function (s) {
          return '<div class="ak-group" data-slot="' + esc(s.id) + '"><h4>' + esc(s.text) + '</h4><div class="ak-drop">' + inSlot(s.id) + '</div></div>';
        }).join('') + '</div>';
      } else if (pub.layout === 'match') {
        h += bank + '<div class="ak-rows">' + pub.slots.map(function (s) {
          return '<div class="ak-row match" data-slot="' + esc(s.id) + '"><div class="ak-left">' + esc(s.text) + '</div><div class="ak-slot">' + inSlot(s.id) + '</div></div>';
        }).join('') + '</div>';
      } else {
        h += bank + '<div class="ak-rows">' + pub.slots.map(function (s) {
          return '<div class="ak-row" data-slot="' + esc(s.id) + '"><div class="ak-num">' + esc(s.text) + '</div><div class="ak-slot">' + inSlot(s.id) + '</div></div>';
        }).join('') + '</div>';
      }
      body.innerHTML = h;
      K.fit(body);
      body.querySelectorAll('[data-chip]').forEach(function (el) {
        var b = before[el.dataset.chip];
        if (!b) return;
        var a = el.getBoundingClientRect(), dx = b.left - a.left, dy = b.top - a.top;
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
        el.style.transition = 'none';
        el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        void el.offsetWidth;
        el.style.transition = 'transform .32s cubic-bezier(.2,.8,.3,1)';
        el.style.transform = '';
        el.classList.add('flying');
        setTimeout(function () { el.style.transition = ''; el.classList.remove('flying'); }, 360);
      });
    }
    function value() {
      var v = {};
      for (var k in assign) v[k] = assign[k];
      return v;
    }
    function place(chipId, slotId, flyFrom) {
      var from = assign[chipId] || '';
      if (slotId === from) { sel = null; draw(flyFrom); return; }
      if (slotId) {
        var s = slotIds[slotId];
        if (!s) return;
        if (!s.multi) {
          // the card already there trades places with the one dropped on it
          pub.chips.forEach(function (c) {
            if (c.id !== chipId && assign[c.id] === slotId) {
              if (from) assign[c.id] = from; else delete assign[c.id];
            }
          });
        }
        assign[chipId] = slotId;
      } else delete assign[chipId];
      sel = null;
      draw(flyFrom);
      emit(value());
    }
    draw();
    if (opts.disabled) return { value: value, answered: function () { return Object.keys(assign).length > 0; } };
    // tap to choose, tap to place
    var lastDrag = 0;
    body.addEventListener('click', function (e) {
      if (Date.now() - lastDrag < 350) return;
      var chip = e.target.closest('[data-chip]');
      var slot = e.target.closest('[data-slot]');
      if (chip && (!sel || sel === chip.dataset.chip)) {
        sel = sel === chip.dataset.chip ? null : chip.dataset.chip;
        draw();
        return;
      }
      if (sel && slot) place(sel, slot.dataset.slot);
    });
    // drag and drop with a finger or a mouse
    var drag = null, scroller = 0, lastX = 0, lastY = 0;
    body.addEventListener('pointerdown', function (e) {
      var chip = e.target.closest('[data-chip]');
      if (!chip || (e.pointerType === 'mouse' && e.button !== 0)) return;
      drag = { id: chip.dataset.chip, x: e.clientX, y: e.clientY, el: chip, ghost: null, pid: e.pointerId };
    });
    /** The box under the finger; when the finger is over no box, the box the dragged card overlaps most. */
    function targetFor(rect, x, y) {
      var best = null, bestArea = 0, under = null;
      var all = body.querySelectorAll('[data-slot]');
      all.forEach(function (el) {
        var r = el.getBoundingClientRect();
        // boxes on a picture sit on top of the picture: the smallest box under the finger wins
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && (!under || r.width * r.height < under.a)) under = { el: el, a: r.width * r.height };
      });
      if (under) return under.el;
      all.forEach(function (el) {
        var r = el.getBoundingClientRect();
        var w = Math.min(rect.right, r.right) - Math.max(rect.left, r.left);
        var h = Math.min(rect.bottom, r.bottom) - Math.max(rect.top, r.top);
        if (w <= 0 || h <= 0) return;
        // a card fully over a small box counts as fully in it
        var area = w * h / Math.min(rect.width * rect.height, r.width * r.height);
        if (area > bestArea) { bestArea = area; best = el; }
      });
      return best;
    }
    function hot(el) {
      body.querySelectorAll('.hot').forEach(function (h) { if (h !== el) h.classList.remove('hot'); });
      if (el) el.classList.add('hot');
    }
    function follow(x, y) {
      drag.ghost.style.left = (x - drag.ox) + 'px';
      drag.ghost.style.top = (y - drag.oy) + 'px';
      hot(targetFor(drag.ghost.getBoundingClientRect(), x, y));
    }
    // near the top or bottom of the screen the page scrolls, so far boxes can be reached
    function autoScroll() {
      if (!drag || !drag.ghost) { scroller = 0; return; }
      var win = doc.defaultView, edge = 70, v = 0;
      if (lastY < edge) v = -Math.ceil((edge - lastY) / 5);
      else if (lastY > win.innerHeight - edge) v = Math.ceil((lastY - (win.innerHeight - edge)) / 5);
      if (v) { win.scrollBy(0, v); follow(lastX, lastY); }
      scroller = win.requestAnimationFrame(autoScroll);
    }
    doc.addEventListener('pointermove', move, { passive: false });
    doc.addEventListener('pointerup', up);
    doc.addEventListener('pointercancel', cancel);
    function move(e) {
      if (!drag || e.pointerId !== drag.pid) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.ghost) {
        if (Math.sqrt(dx * dx + dy * dy) < 8) return;
        var r = drag.el.getBoundingClientRect();
        drag.ghost = drag.el.cloneNode(true);
        drag.ghost.classList.add('ghost');
        drag.ghost.classList.remove('sel');
        // a long card is carried narrower, so it does not cover the boxes around the one it is going to
        var gw = Math.max(60, Math.min(r.width, 220));
        drag.ghost.style.width = gw + 'px';
        drag.ox = Math.min(drag.x - r.left, gw - 12);
        drag.oy = drag.y - r.top;
        doc.body.appendChild(drag.ghost);
        drag.el.classList.add('lifted');
        sel = null;
        if (!scroller) scroller = doc.defaultView.requestAnimationFrame(autoScroll);
      }
      e.preventDefault();
      lastX = e.clientX;
      lastY = e.clientY;
      follow(e.clientX, e.clientY);
    }
    function up(e) {
      if (!drag || e.pointerId !== drag.pid) return;
      var d = drag;
      drag = null;
      if (!d.ghost) return;
      var gr = d.ghost.getBoundingClientRect();
      var slot = targetFor(gr, e.clientX, e.clientY);
      d.ghost.remove();
      lastDrag = Date.now();
      hot(null);
      var fly = {};
      fly[d.id] = gr;
      if (slot) place(d.id, slot.dataset.slot, fly);
      else draw(fly);
    }
    function cancel() {
      if (drag && drag.ghost) drag.ghost.remove();
      drag = null;
      hot(null);
      draw();
    }
    return {
      value: value,
      answered: function () { return Object.keys(assign).length > 0; },
      destroy: function () {
        if (scroller) doc.defaultView.cancelAnimationFrame(scroller);
        doc.removeEventListener('pointermove', move);
        doc.removeEventListener('pointerup', up);
        doc.removeEventListener('pointercancel', cancel);
      }
    };
  }

  /**
   * Makes the cards placed in small boxes on a picture readable: each card's text is made as large as fits its box.
   * Pages that show the kit's answer or feedback views call it after putting them on the screen.
   */
  K.fit = function (root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.ak-scene').forEach(function (sc) {
      var W = sc.clientWidth, H = sc.clientHeight;
      if (!W) return;
      var font = W < 300 ? 14 : W < 420 ? 15 : 17;
      // layout positions (not screen positions), so a label still flying into its box is measured where it lands
      var zones = [].slice.call(sc.querySelectorAll('.ak-zone')).map(function (z) {
        return { el: z, x: z.offsetLeft, y: z.offsetTop, cx: z.offsetLeft + z.offsetWidth / 2, cy: z.offsetTop + z.offsetHeight / 2, w: z.offsetWidth, h: z.offsetHeight,
          filled: !z.classList.contains('multi') && !!z.querySelector('.ak-chip:not(.emo)') };
      });
      zones.forEach(function (Z) {
        if (!Z.filled) return;
        var c = Z.el.querySelector('.ak-chip:not(.emo)');
        // as wide as the space up to the boxes beside it allows, so labels never cover each other
        var half = Math.min(W * 0.46, 230) / 2;
        zones.forEach(function (O) {
          if (O === Z) return;
          var dy = Math.abs(O.cy - Z.cy), dx = Math.abs(O.cx - Z.cx);
          // boxes side by side, or near each other on a slant: their labels must not meet
          if (dy > (Z.h + O.h) / 2 + 24 || dx < 1) return;
          half = Math.min(half, O.filled ? dx / 2 - 3 : dx - O.w / 2 - 4);
        });
        c.style.fontSize = font + 'px';
        c.style.maxWidth = Math.round(Math.max(Z.w - 4, 2 * half, 64)) + 'px';
        // a long word that does not fit gets a little smaller, never below 13 px
        for (var f = font; f > 13 && c.scrollWidth > c.clientWidth + 1; f -= 0.5) c.style.fontSize = (f - 0.5) + 'px';
        // a label near the edge of the picture is moved in, so none of it is cut off
        c.style.left = '0px';
        c.style.top = '0px';
        var l = Z.x + c.offsetLeft, t = Z.y + c.offsetTop, dx = 0, dy = 0;
        if (l < 3) dx = 3 - l; else if (l + c.offsetWidth > W - 3) dx = W - 3 - l - c.offsetWidth;
        if (t < 3) dy = 3 - t; else if (t + c.offsetHeight > H - 3) dy = H - 3 - t - c.offsetHeight;
        c.style.left = Math.round(dx) + 'px';
        c.style.top = Math.round(dy) + 'px';
        // the box's number sits on the label's corner
        var n = Z.el.querySelector('.ak-zone-n');
        if (n) {
          n.style.left = Math.round(c.offsetLeft - 8) + 'px';
          n.style.top = Math.round(c.offsetTop - 11) + 'px';
        }
      });
    });
  };

  function renderTap(body, pub, opts, emit) {
    var v = parseValue(opts.value).p || '';
    function draw() {
      var pin = '';
      if (v) {
        var m = v.split(',');
        pin = '<div class="ak-pin" style="left:' + m[0] + '%;top:' + m[1] + '%">📍</div>';
      }
      body.innerHTML = '<div class="ak-help">Tap the picture to answer. Tap again to move your pin.</div>' +
        sceneBox(pub.scene, [], null, pin + '<div class="ak-tap"></div>');
    }
    draw();
    if (!opts.disabled) {
      body.addEventListener('click', function (e) {
        var t = e.target.closest('.ak-tap');
        if (!t) return;
        var r = t.getBoundingClientRect();
        var x = round(clamp((e.clientX - r.left) / r.width * 100, 0, 100), 1);
        var y = round(clamp((e.clientY - r.top) / r.height * 100, 0, 100), 1);
        v = x + ',' + y;
        draw();
        emit({ p: v });
      });
    }
    return { value: function () { return v ? { p: v } : {}; }, answered: function () { return !!v; } };
  }

  function renderSlider(body, pub, opts, emit, isAlive) {
    var doc = body.ownerDocument;
    var start = parseValue(opts.value).goal || parseValue(opts.value).vars || {};
    var vals = {};
    pub.vars.forEach(function (v) { vals[v.id] = clamp(num(start[v.id], v.value), v.min, v.max); });
    var touched = Object.keys(start).length > 0;
    var ranges = {};
    pub.outputs.forEach(function (o) { ranges[o.id] = outRange(pub, o.id); });
    var h = '';
    if (pub.goal) h += '<div class="ak-goal" data-goal>🎯 ' + esc(pub.goal.text) + '</div>';
    h += pub.vars.map(function (v) {
      return '<div class="ak-var"><label><span>' + esc(v.name) + '</span><span data-vv="' + esc(v.id) + '"></span></label>' +
        '<input type="range" min="' + v.min + '" max="' + v.max + '" step="' + v.step + '" value="' + vals[v.id] + '" data-var="' + esc(v.id) + '"' + (opts.disabled ? ' disabled' : '') + '></div>';
    }).join('');
    if (pub.view) h += '<div class="ak-track ' + esc(pub.view.mode) + '" data-track>' + (pub.view.mode === 'fill' ? '<div class="ak-fill" data-fill></div>' : '') + '<div class="ak-mover" data-mover>' + esc(pub.view.emoji) + '</div></div>';
    h += '<div class="ak-outs">' + pub.outputs.map(function (o) {
      return '<div class="ak-out"><span>' + esc(o.name) + '</span><b data-ov="' + esc(o.id) + '"></b><div class="ak-bar"><i data-ob="' + esc(o.id) + '"></i></div></div>';
    }).join('') + '</div>';
    body.innerHTML = h;
    var current = {};
    function update() {
      current = sliderValues(pub, vals);
      pub.vars.forEach(function (v) { body.querySelector('[data-vv="' + v.id + '"]').textContent = fmtNum(vals[v.id], 4) + (v.unit ? ' ' + v.unit : ''); });
      pub.outputs.forEach(function (o) {
        var x = current[o.id], r = ranges[o.id];
        body.querySelector('[data-ov="' + o.id + '"]').textContent = (isFinite(x) ? fmtNum(x, o.decimals) : '—') + (o.unit ? ' ' + o.unit : '');
        body.querySelector('[data-ob="' + o.id + '"]').style.width = (isFinite(x) ? clamp((x - r[0]) / (r[1] - r[0]), 0, 1) * 100 : 0) + '%';
      });
      if (pub.goal) {
        var ok = Math.abs(current[pub.goal.output] - pub.goal.target) <= pub.goal.tol + 1e-9;
        var g = body.querySelector('[data-goal]');
        g.classList.toggle('ok', ok && touched);
        g.textContent = (ok && touched ? '✅ Goal reached! ' : '🎯 ') + pub.goal.text;
      }
    }
    body.querySelectorAll('input[data-var]').forEach(function (inp) {
      inp.oninput = function () {
        vals[inp.dataset.var] = num(inp.value, 0);
        touched = true;
        update();
        emit(value());
      };
    });
    function value() {
      if (!touched) return {};
      var copy = {};
      for (var k in vals) copy[k] = vals[k];
      return pub.goal ? { goal: copy } : { vars: copy };
    }
    update();
    // the moving picture (speed, size or fill level follows a result)
    var raf = 0, pos = 0, last = 0;
    if (pub.view && typeof requestAnimationFrame === 'function') {
      var mover = body.querySelector('[data-mover]'), fill = body.querySelector('[data-fill]');
      var tick = function (ts) {
        if (!isAlive()) return;
        var r = ranges[pub.view.output], x = current[pub.view.output];
        var frac = isFinite(x) ? clamp((x - r[0]) / (r[1] - r[0]), 0, 1) : 0;
        if (pub.view.mode === 'move') {
          var dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
          pos = (pos + dt * frac * 60) % 110;
          mover.style.left = (pos - 5) + '%';
        } else if (pub.view.mode === 'grow') {
          mover.style.position = 'static';
          mover.style.transform = 'scale(' + (0.4 + frac * 1.8) + ')';
          mover.style.transformOrigin = 'bottom center';
        } else {
          mover.style.position = 'absolute';
          mover.style.left = '50%';
          mover.style.top = (100 - frac * 85) + '%';
          fill.style.height = (frac * 85) + '%';
        }
        last = ts;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    void doc;
    return { value: value, answered: function () { return touched; }, destroy: function () { if (raf) cancelAnimationFrame(raf); } };
  }

  function readoutValues(pub, counts) {
    var out = {};
    (pub.readouts || []).forEach(function (r) {
      var x;
      try { x = K.formula(r.formula)(counts); } catch (e) { x = NaN; }
      var label = '';
      (r.labels || []).forEach(function (l) { if (Math.abs(l.value - x) < 1e-9) label = l.text; });
      out[r.id] = { x: x, label: label };
    });
    return out;
  }
  function atomSvg(parts, counts) {
    var core = [], orbit = [];
    parts.forEach(function (p) {
      for (var i = 0; i < (counts[p.id] || 0); i++) (p.role === 'orbit' ? orbit : core).push(p);
    });
    var s = '<svg class="ak-atom" viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">';
    var caps = [2, 8, 8, 18], radii = [62, 92, 120, 142], left = orbit.length;
    for (var k = 0; k < 4; k++) {
      if (k > 0 && left <= 0) break;
      s += '<circle cx="150" cy="150" r="' + radii[k] + '" fill="none" stroke="#9fb4c9" stroke-width="2" stroke-dasharray="5 5"/>';
      left -= caps[k];
    }
    // nucleus: a spiral of particles
    core.forEach(function (p, i) {
      var a = i * 2.4, d = 5.5 * Math.sqrt(i);
      s += '<circle cx="' + round(150 + d * Math.cos(a), 1) + '" cy="' + round(150 + d * Math.sin(a), 1) + '" r="8" fill="' + esc(p.color) + '" stroke="#fff" stroke-width="1.5"/>';
    });
    var n = 0;
    for (var ring = 0; ring < 4 && n < orbit.length; ring++) {
      var take = Math.min(caps[ring], orbit.length - n);
      for (var j = 0; j < take; j++) {
        var ang = (j / take) * Math.PI * 2 - Math.PI / 2;
        s += '<circle cx="' + round(150 + radii[ring] * Math.cos(ang), 1) + '" cy="' + round(150 + radii[ring] * Math.sin(ang), 1) + '" r="7" fill="' + esc(orbit[n + j].color) + '" stroke="#fff" stroke-width="1.5"/>';
      }
      n += take;
    }
    return s + '</svg>';
  }
  function buildPicture(pub, counts) {
    if (pub.parts.some(function (p) { return p.role === 'core' || p.role === 'orbit'; })) return atomSvg(pub.parts, counts);
    return '<div class="ak-pile">' + pub.parts.map(function (p) {
      var one = p.emoji ? esc(p.emoji) : '<span class="ak-dot" style="background:' + esc(p.color) + '"></span>';
      var many = '';
      for (var i = 0; i < (counts[p.id] || 0); i++) many += one;
      return many;
    }).join('') + '</div>';
  }
  function readsHtml(pub, counts) {
    var rv = readoutValues(pub, counts);
    return (pub.readouts || []).length ? '<div class="ak-reads">' + pub.readouts.map(function (r) {
      var x = rv[r.id];
      return '<div class="ak-read">' + esc(r.name) + ': <b>' + (x.label ? esc(x.label) : fmtNum(x.x, 2) + (r.unit ? ' ' + esc(r.unit) : '')) + '</b></div>';
    }).join('') + '</div>' : '';
  }
  function renderBuild(body, pub, opts, emit) {
    var start = parseValue(opts.value), counts = {}, touched = false;
    pub.parts.forEach(function (p) { counts[p.id] = clamp(Math.round(num(start[p.id], 0)), 0, pub.max); if (start[p.id] != null) touched = true; });
    function draw() {
      body.innerHTML = '<div class="ak-help">Use + and − to build it.</div>' + buildPicture(pub, counts) + readsHtml(pub, counts) +
        '<div class="ak-parts">' + pub.parts.map(function (p) {
          return '<div class="ak-part">' + (p.emoji ? '<span style="font-size:24px">' + esc(p.emoji) + '</span>' : '<span class="ak-dot" style="background:' + esc(p.color) + ';width:20px;height:20px"></span>') +
            '<span class="nm">' + esc(p.name) + '</span><button type="button" data-minus="' + esc(p.id) + '"' + (opts.disabled ? ' disabled' : '') + '>−</button><span class="ct">' + counts[p.id] + '</span><button type="button" data-plus="' + esc(p.id) + '"' + (opts.disabled ? ' disabled' : '') + '>+</button></div>';
        }).join('') + '</div>';
    }
    draw();
    body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-plus],[data-minus]');
      if (!b || opts.disabled) return;
      var id = b.dataset.plus || b.dataset.minus;
      counts[id] = clamp(counts[id] + (b.dataset.plus ? 1 : -1), 0, pub.max);
      touched = true;
      draw();
      emit(value());
    });
    function value() {
      var v = {};
      for (var k in counts) v[k] = counts[k];
      return touched ? v : {};
    }
    return { value: value, answered: function () { return touched; } };
  }

  // graph paper for plotting (and its printed and review versions)
  function plotFrame(pub) {
    var line = !pub.y;
    var W = 400, H = line ? 110 : 300, L = line ? 20 : 50, R = 16, T = line ? 20 : 14, B = line ? 50 : 40;
    var sx = function (x) { return L + (x - pub.x.min) / (pub.x.max - pub.x.min) * (W - L - R); };
    var sy = line ? function () { return H - B; } : function (y) { return T + (1 - (y - pub.y.min) / (pub.y.max - pub.y.min)) * (H - T - B); };
    var s = '<svg class="ak-plot" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" data-plot>';
    var xs = [], ys = [], i;
    var xn = Math.round((pub.x.max - pub.x.min) / pub.x.step);
    for (i = 0; i <= xn; i++) xs.push(round(pub.x.min + i * pub.x.step, 6));
    var every = xn > 12 ? Math.ceil(xn / 12) : 1;
    if (line) {
      s += '<line x1="' + sx(pub.x.min) + '" y1="' + (H - B) + '" x2="' + sx(pub.x.max) + '" y2="' + (H - B) + '" stroke="#1f2a37" stroke-width="2.5"/>';
      xs.forEach(function (x, k) {
        s += '<line x1="' + sx(x) + '" y1="' + (H - B - 7) + '" x2="' + sx(x) + '" y2="' + (H - B + 7) + '" stroke="#1f2a37" stroke-width="1.5"/>';
        if (k % every === 0) s += '<text x="' + sx(x) + '" y="' + (H - B + 22) + '" font-size="12" text-anchor="middle" fill="#333">' + fmtNum(x, 4) + '</text>';
      });
      s += '<text x="' + (W / 2) + '" y="' + (H - 6) + '" font-size="12" text-anchor="middle" fill="#555" font-weight="700">' + esc(pub.x.label + (pub.x.unit ? ' (' + pub.x.unit + ')' : '')) + '</text>';
    } else {
      var yn = Math.round((pub.y.max - pub.y.min) / pub.y.step);
      for (i = 0; i <= yn; i++) ys.push(round(pub.y.min + i * pub.y.step, 6));
      var yevery = yn > 10 ? Math.ceil(yn / 10) : 1;
      xs.forEach(function (x, k) {
        s += '<line x1="' + sx(x) + '" y1="' + T + '" x2="' + sx(x) + '" y2="' + (H - B) + '" stroke="#e3e8ef" stroke-width="1"/>';
        if (k % every === 0) s += '<text x="' + sx(x) + '" y="' + (H - B + 15) + '" font-size="11" text-anchor="middle" fill="#333">' + fmtNum(x, 4) + '</text>';
      });
      ys.forEach(function (y, k) {
        s += '<line x1="' + L + '" y1="' + sy(y) + '" x2="' + (W - R) + '" y2="' + sy(y) + '" stroke="#e3e8ef" stroke-width="1"/>';
        if (k % yevery === 0) s += '<text x="' + (L - 5) + '" y="' + (sy(y) + 4) + '" font-size="11" text-anchor="end" fill="#333">' + fmtNum(y, 4) + '</text>';
      });
      s += '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '" stroke="#1f2a37" stroke-width="2"/>';
      s += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '" stroke="#1f2a37" stroke-width="2"/>';
      s += '<text x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" font-size="12" text-anchor="middle" fill="#555" font-weight="700">' + esc(pub.x.label + (pub.x.unit ? ' (' + pub.x.unit + ')' : '')) + '</text>';
      s += '<text x="12" y="' + ((T + H - B) / 2) + '" font-size="12" text-anchor="middle" fill="#555" font-weight="700" transform="rotate(-90 12 ' + ((T + H - B) / 2) + ')">' + esc(pub.y.label + (pub.y.unit ? ' (' + pub.y.unit + ')' : '')) + '</text>';
    }
    return { open: s, sx: sx, sy: sy, W: W, H: H, L: L, R: R, T: T, B: B, line: line };
  }
  function plotPoints(f, pts, color, hollow, joined, labels) {
    var s = '';
    if ((joined === 'path' || joined === 'closed') && pts.length > 1) {
      // A map path or shape: joined in the order the points were plotted.
      s += '<' + (joined === 'closed' ? 'polygon' : 'polyline') + ' points="' + pts.map(function (p) { return round(f.sx(p[0]), 1) + ',' + round(f.sy(p[1]), 1); }).join(' ') + '" fill="' + (joined === 'closed' ? color : 'none') + '" fill-opacity="0.08" stroke="' + color + '" stroke-width="3" stroke-dasharray="' + (hollow ? '8 5' : '') + '" stroke-linejoin="round"/>';
    } else if (joined === true && pts.length > 1) {
      var sorted = pts.slice().sort(function (a, b) { return a[0] - b[0]; });
      s += '<polyline points="' + sorted.map(function (p) { return round(f.sx(p[0]), 1) + ',' + round(f.sy(p[1]), 1); }).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2.5"/>';
    }
    pts.forEach(function (p, i) {
      s += '<circle cx="' + round(f.sx(p[0]), 1) + '" cy="' + round(f.sy(p[1]), 1) + '" r="' + (hollow ? 9 : 6.5) + '" fill="' + (hollow ? 'none' : color) + '" stroke="' + color + '" stroke-width="' + (hollow ? 2.5 : 1.5) + '"/>';
      var lb = labels && labels[i];
      if (lb) s += '<text x="' + round(f.sx(p[0]) + 11, 1) + '" y="' + round(f.sy(p[1]) - 9, 1) + '" font-size="15" font-weight="700" fill="' + color + '" stroke="#fff" stroke-width="4" paint-order="stroke">' + esc(lb) + '</text>';
    });
    return s;
  }
  function renderPlot(body, pub, opts, emit) {
    var pts = (parseValue(opts.value).pts || []).filter(function (p) { return Array.isArray(p); }).map(function (p) { return [num(p[0], 0), num(p[1], 0)]; });
    var f = plotFrame(pub);
    var snapX = pub.x.step / 2, snapY = pub.y ? pub.y.step / 2 : 1;
    function draw() {
      body.innerHTML = '<div class="ak-help">' + (pub.y ? 'Tap the graph to plot a point. Tap a point again to remove it.' : 'Tap the number line to mark a point. Tap it again to remove it.') +
        ' Points: <b>' + pts.length + '</b> of ' + pub.count + '</div>' + f.open + plotPoints(f, pts, '#2e86ab', false, pub.line) + '</svg>';
    }
    draw();
    if (!opts.disabled) {
      body.addEventListener('click', function (e) {
        var svg = e.target.closest('[data-plot]');
        if (!svg) return;
        var r = svg.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width * f.W, py = (e.clientY - r.top) / r.height * f.H;
        for (var i = 0; i < pts.length; i++) {
          var dx = f.sx(pts[i][0]) - px, dy = f.sy(pts[i][1]) - py;
          if (Math.sqrt(dx * dx + dy * dy) < 14) { pts.splice(i, 1); draw(); emit({ pts: pts.slice() }); return; }
        }
        var x = pub.x.min + (px - f.L) / (f.W - f.L - f.R) * (pub.x.max - pub.x.min);
        var y = pub.y ? pub.y.min + (1 - (py - f.T) / (f.H - f.T - f.B)) * (pub.y.max - pub.y.min) : 0;
        x = round(clamp(Math.round(x / snapX) * snapX, pub.x.min, pub.x.max), 6);
        if (pub.y) y = round(clamp(Math.round(y / snapY) * snapY, pub.y.min, pub.y.max), 6);
        if (pts.length >= pub.count + 3) return;
        pts.push([x, y]);
        draw();
        emit({ pts: pts.slice() });
      });
    }
    return { value: function () { return pts.length ? { pts: pts.slice() } : {}; }, answered: function () { return pts.length > 0; } };
  }

  // ---------- maps: "Plot it" on latitude and longitude, with real coastlines ----------
  function lonText(v) {
    var l = ((((v + 180) % 360) + 360) % 360) - 180;
    if (Math.abs(l + 180) < 1e-9 && v > 0) l = 180;
    var r = round(Math.abs(l), 2);
    return r === 0 || r === 180 ? r + '°' : r + '°' + (l > 0 ? 'E' : 'W');
  }
  function latText(v) {
    var r = round(Math.abs(v), 2);
    return r === 0 ? '0°' : r + '°' + (v > 0 ? 'N' : 'S');
  }
  K.geoText = function (x, y) { return latText(y) + ', ' + lonText(x); };
  function geoSteps(span) {
    var major = span <= 12 ? 2 : span <= 40 ? 5 : span <= 90 ? 10 : 30;
    var minor = major <= 5 ? 1 : major / 5;
    return { major: major, minor: minor };
  }
  var GEO_PLACES = [
    ['Luzon', 121.35, 16.75, 'g'], ['Visayas', 123.2, 11.35, 'g'], ['Mindanao', 124.95, 7.75, 'g'], ['Palawan', 117.3, 9.9, 'g'],
    ['West Philippine Sea', 116.6, 14.6, 's'], ['Philippine Sea', 129, 13.2, 's'], ['Sulu Sea', 120.4, 8.6, 's'], ['Celebes Sea', 122.6, 4.4, 's'],
    ['TAIWAN', 121, 23.75, 'c'], ['MALAYSIA', 116.9, 5.3, 'c'], ['Pacific Ocean', 137.5, 9, 's']
  ];
  /** The map of a plot task, in map units: sea, land, the Philippines, the grid and place names (no labels at the edges). */
  function geoMap(pub, sx, sy, W0, H0, x0, y0) {
    var G = (typeof window !== 'undefined' ? window : globalThis).ActivityKitGeo;
    var xa = pub.x.min, xb = pub.x.max, ya = pub.y.min, yb = pub.y.max, span = xb - xa;
    var local = span <= 50 && yb - ya <= 50 && xa >= 95 && xb <= 155 && ya >= -7 && yb <= 37;
    function rings(list, unit) {
      var d = '';
      (list || []).forEach(function (r) {
        var a = Infinity, b = -Infinity, c = Infinity, e = -Infinity, i;
        for (i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); b = Math.max(b, r[i]); c = Math.min(c, r[i + 1]); e = Math.max(e, r[i + 1]); }
        if (e / unit < ya - 1 || c / unit > yb + 1) return;
        [-360, 0, 360].forEach(function (sh) {
          if (b / unit + sh < xa - 1 || a / unit + sh > xb + 1) return;
          for (i = 0; i < r.length; i += 2) d += (i ? 'L' : 'M') + round(sx(r[i] / unit + sh), 1) + ' ' + round(sy(r[i + 1] / unit), 1);
          d += 'Z';
        });
      });
      return d;
    }
    var s = '<rect x="' + x0 + '" y="' + y0 + '" width="' + W0 + '" height="' + H0 + '" fill="#cfe5f3"/>';
    if (G) {
      s += '<path d="' + (local ? rings(G.region, 100) : rings(G.world, 10)) + '" fill="#e6e3da" stroke="#9d998c" stroke-width="1" vector-effect="non-scaling-stroke"/>';
      s += '<path d="' + rings(G.ph, 100) + '" fill="#f2dfa7" stroke="#7a5b1e" stroke-width="1.2" vector-effect="non-scaling-stroke"/>';
    }
    var st = geoSteps(span), g1 = '', g2 = '', v;
    for (v = Math.ceil(xa / st.minor) * st.minor; v <= xb + 1e-9; v += st.minor) (Math.abs(v / st.major - Math.round(v / st.major)) < 1e-9 ? function (d) { g2 += d; } : function (d) { g1 += d; })('M' + round(sx(v), 1) + ' ' + y0 + 'V' + (y0 + H0));
    for (v = Math.ceil(ya / st.minor) * st.minor; v <= yb + 1e-9; v += st.minor) (Math.abs(v / st.major - Math.round(v / st.major)) < 1e-9 ? function (d) { g2 += d; } : function (d) { g1 += d; })('M' + x0 + ' ' + round(sy(v), 1) + 'H' + (x0 + W0));
    s += '<path d="' + g1 + '" stroke="#1c4068" stroke-opacity="0.25" stroke-width="1" fill="none" vector-effect="non-scaling-stroke"/>';
    s += '<path d="' + g2 + '" stroke="#1c4068" stroke-opacity="0.65" stroke-width="1.6" fill="none" vector-effect="non-scaling-stroke"/>';
    if (ya < 0 && yb > 0) s += '<path d="M' + x0 + ' ' + round(sy(0), 1) + 'H' + (x0 + W0) + '" stroke="#b23a2b" stroke-width="1.6" stroke-dasharray="8 5" fill="none" vector-effect="non-scaling-stroke"/>';
    if (local) {
      var k = W0 / span;
      GEO_PLACES.forEach(function (p) {
        if (p[1] < xa + 1 || p[1] > xb - 1 || p[2] < ya + 0.5 || p[2] > yb - 0.5) return;
        var fs = round(k * (p[3] === 's' ? 0.5 : 0.45), 1);
        s += '<text x="' + round(sx(p[1]), 1) + '" y="' + round(sy(p[2]), 1) + '" font-size="' + fs + '" text-anchor="middle" dominant-baseline="middle"' +
          (p[3] === 's' ? ' font-style="italic" fill="#2b6a92"' : p[3] === 'g' ? ' font-weight="700" fill="#5c4413"' : ' font-weight="700" fill="#77736a" letter-spacing="2"') +
          ' stroke="#fff" stroke-opacity="0.7" stroke-width="' + round(fs / 5, 1) + '" paint-order="stroke">' + esc(p[0]) + '</text>';
      });
    }
    s += '<rect x="' + x0 + '" y="' + y0 + '" width="' + W0 + '" height="' + H0 + '" fill="none" stroke="#14213d" stroke-width="2" vector-effect="non-scaling-stroke"/>';
    return s;
  }
  /** The printed and review version: the whole map with degree labels on the edges (same interface as plotFrame). */
  function geoFrame(pub) {
    var span = pub.x.max - pub.x.min, k = 900 / span;
    var L = 58, T = 14, R = 14, B = 40, W0 = 900, H0 = (pub.y.max - pub.y.min) * k;
    var W = L + W0 + R, H = T + H0 + B;
    var sx = function (x) { return L + (x - pub.x.min) * k; };
    var sy = function (y) { return T + (pub.y.max - y) * k; };
    var s = '<svg class="ak-plot ak-geo" viewBox="0 0 ' + round(W, 1) + ' ' + round(H, 1) + '" xmlns="http://www.w3.org/2000/svg" data-plot>' + geoMap(pub, sx, sy, W0, H0, L, T);
    var st = geoSteps(span), v;
    for (v = Math.ceil(pub.x.min / st.major) * st.major; v <= pub.x.max + 1e-9; v += st.major) s += '<text x="' + round(sx(v), 1) + '" y="' + round(T + H0 + 20, 1) + '" font-size="15" font-weight="700" text-anchor="middle" fill="#14213d">' + lonText(v) + '</text>';
    for (v = Math.ceil(pub.y.min / st.major) * st.major; v <= pub.y.max + 1e-9; v += st.major) s += '<text x="' + (L - 6) + '" y="' + round(sy(v) + 5, 1) + '" font-size="15" font-weight="700" text-anchor="end" fill="#14213d">' + latText(v) + '</text>';
    s += '<text x="' + round(L + W0 / 2, 1) + '" y="' + round(H - 4, 1) + '" font-size="13" text-anchor="middle" fill="#555">Each small square is ' + st.minor + '° × ' + st.minor + '°</text>';
    return { open: s, sx: sx, sy: sy, W: W, H: H, L: L, R: R, T: T, B: B, line: false };
  }
  /** The map on the phone: pinch or the buttons to zoom, drag to move, tap to plot (tap a dot again to remove it). */
  function renderGeo(body, pub, opts, emit) {
    var v0 = parseValue(opts.value);
    var pts = (v0.pts || []).filter(function (p) { return Array.isArray(p); }).map(function (p) { return [num(p[0], 0), num(p[1], 0)]; });
    // Dots are never joined by themselves: the Connect button joins them in the order plotted (and closes a shape).
    var canJoin = pub.join === 'closed' || pub.join === 'path';
    var joined = canJoin && v0.join === 'yes';
    var span = pub.x.max - pub.x.min, k = 1000 / span;
    var W = 1000, H = (pub.y.max - pub.y.min) * k;
    var sx = function (x) { return (x - pub.x.min) * k; };
    var sy = function (y) { return (pub.y.max - y) * k; };
    var view = { x: 0, y: 0, w: W, h: H };
    var labels = pub.labels || [];
    var last = '';
    body.innerHTML =
      '<div class="ak-help" data-geo-help></div>' +
      '<div class="ak-geo-wrap"><svg class="ak-geo-live" viewBox="0 0 ' + W + ' ' + round(H, 1) + '" style="aspect-ratio:' + W + ' / ' + round(H, 1) + '" xmlns="http://www.w3.org/2000/svg">' +
      '<g>' + geoMap(pub, sx, sy, W, H, 0, 0) + '</g><g data-geo-labels></g><g data-geo-pts></g></svg>' +
      '<div class="ak-geo-btns"><button type="button" data-z="in" aria-label="Zoom in">＋</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="fit" aria-label="Show the whole map">⤢</button></div></div>' +
      '<div class="ak-help ak-geo-read" data-geo-read></div>' +
      (canJoin ? '<p class="ak-geo-join"><button type="button" data-geo-join></button></p>' : '');
    var svg = body.querySelector('svg'), gl = body.querySelector('[data-geo-labels]'), gp = body.querySelector('[data-geo-pts]');
    function upp() { var r = svg.getBoundingClientRect(); return r.width ? view.w / r.width : 1; }
    function setView() {
      view.w = clamp(view.w, W / 16, W);
      view.h = view.w * H / W;
      view.x = clamp(view.x, 0, W - view.w);
      view.y = clamp(view.y, 0, H - view.h);
      svg.setAttribute('viewBox', round(view.x, 2) + ' ' + round(view.y, 2) + ' ' + round(view.w, 2) + ' ' + round(view.h, 2));
      drawLabels();
      drawPts();
    }
    function drawLabels() {
      // Degree labels along the top and left edges of what is on screen, every 1, 2, 5 or 10 degrees.
      var u = upp(), deg = view.w / k, step = [0.5, 1, 2, 5, 10, 30].filter(function (n) { return deg / n <= 7; })[0] || 30;
      var fs = 12 * u, s = '', v, a = pub.x.min + view.x / k, b = a + view.w / k, top = pub.y.max - view.y / k, bot = top - view.h / k;
      for (v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) s += '<text x="' + round(sx(v), 2) + '" y="' + round(view.y + 15 * u, 2) + '" font-size="' + round(fs, 2) + '" text-anchor="middle" font-weight="700" fill="#14213d" stroke="#fff" stroke-width="' + round(3 * u, 2) + '" paint-order="stroke">' + lonText(round(v, 4)) + '</text>';
      for (v = Math.ceil(bot / step) * step; v <= top + 1e-9; v += step) s += '<text x="' + round(view.x + 5 * u, 2) + '" y="' + round(sy(v) + 4 * u, 2) + '" font-size="' + round(fs, 2) + '" font-weight="700" fill="#14213d" stroke="#fff" stroke-width="' + round(3 * u, 2) + '" paint-order="stroke">' + latText(round(v, 4)) + '</text>';
      gl.innerHTML = s;
    }
    function drawPts() {
      var u = upp(), s = '';
      if (joined && pts.length > 1)
        s += '<' + (pub.join === 'closed' ? 'polygon' : 'polyline') + ' points="' + pts.map(function (p) { return round(sx(p[0]), 2) + ',' + round(sy(p[1]), 2); }).join(' ') + '" fill="' + (pub.join === 'closed' ? '#2e86ab' : 'none') + '" fill-opacity="0.12" stroke="#2e86ab" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
      pts.forEach(function (p, i) {
        s += '<circle cx="' + round(sx(p[0]), 2) + '" cy="' + round(sy(p[1]), 2) + '" r="' + round(7 * u, 2) + '" fill="#2e86ab" stroke="#fff" stroke-width="' + round(2 * u, 2) + '"/>';
        var lb = labels[i] || String(i + 1);
        s += '<text x="' + round(sx(p[0]) + 10 * u, 2) + '" y="' + round(sy(p[1]) - 9 * u, 2) + '" font-size="' + round(14 * u, 2) + '" font-weight="700" fill="#1b4f72" stroke="#fff" stroke-width="' + round(3.5 * u, 2) + '" paint-order="stroke">' + esc(lb) + '</text>';
      });
      gp.innerHTML = s;
      var next = pts.length < pub.count ? (labels[pts.length] ? 'Next: <b>' + esc(labels[pts.length]) + '</b>. ' : '') : '';
      body.querySelector('[data-geo-help]').innerHTML = 'Pinch or use ＋ − to zoom, drag to move. Tap where a point goes; tap a dot to remove it. ' + next + 'Points: <b>' + pts.length + '</b> of ' + pub.count;
      body.querySelector('[data-geo-read]').innerHTML = last;
      var jb = body.querySelector('[data-geo-join]');
      if (jb) {
        jb.disabled = !!opts.disabled || pts.length < 2;
        jb.textContent = joined ? '✂️ Disconnect the points' : pub.join === 'closed' ? '🔗 Connect the points (first to last, then close the shape)' : '🔗 Connect the points (first to last)';
        jb.className = joined ? 'ak-geo-joined' : '';
      }
    }
    function value() { var v = pts.length ? { pts: pts.slice() } : {}; if (joined && pts.length > 1) v.join = 'yes'; return v; }
    function toMap(cx, cy) {
      var r = svg.getBoundingClientRect();
      return { x: view.x + (cx - r.left) / r.width * view.w, y: view.y + (cy - r.top) / r.height * view.h };
    }
    function zoomAt(f, mx, my) {
      var nw = clamp(view.w / f, W / 16, W);
      var g = nw / view.w;
      view.x = mx - (mx - view.x) * g;
      view.y = my - (my - view.y) * g;
      view.w = nw;
      setView();
    }
    function tap(cx, cy) {
      var m = toMap(cx, cy), u = upp(), i;
      for (i = 0; i < pts.length; i++) {
        var dx = sx(pts[i][0]) - m.x, dy = sy(pts[i][1]) - m.y;
        if (Math.sqrt(dx * dx + dy * dy) < 16 * u) { pts.splice(i, 1); joined = false; last = ''; drawPts(); emit(value()); return; }
      }
      if (pts.length >= pub.count + 3) return;
      var lon = pub.x.min + m.x / k, lat = pub.y.max - m.y / k;
      // Close to a grid crossing (on screen): exactly on it. Otherwise to the nearest tenth of a degree.
      var cl = Math.round(lon), ca = Math.round(lat);
      var ex = sx(cl) - m.x, ey = sy(ca) - m.y;
      if (Math.sqrt(ex * ex + ey * ey) < 14 * u) { lon = cl; lat = ca; }
      else { lon = round(Math.round(lon * 10) / 10, 1); lat = round(Math.round(lat * 10) / 10, 1); }
      lon = clamp(lon, pub.x.min, pub.x.max);
      lat = clamp(lat, pub.y.min, pub.y.max);
      pts.push([lon, lat]);
      joined = false;
      last = 'You plotted <b>' + esc(labels[pts.length - 1] || 'point ' + pts.length) + '</b> at <b>' + latText(lat) + ', ' + lonText(lon) + '</b>';
      drawPts();
      emit(value());
    }
    setView();
    // Size-dependent labels: draw again once the map has its size on screen.
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(function () { setView(); });
    body.addEventListener('click', function (e) {
      if (e.target.closest('[data-geo-join]')) {
        if (opts.disabled || pts.length < 2) return;
        joined = !joined;
        drawPts();
        emit(value());
        return;
      }
      var b = e.target.closest('[data-z]');
      if (!b) return;
      var c = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
      if (b.getAttribute('data-z') === 'fit') { view.x = 0; view.y = 0; view.w = W; setView(); }
      else zoomAt(b.getAttribute('data-z') === 'in' ? 2 : 0.5, c.x, c.y);
    });
    var down = {}, start = null, pinch = null;
    svg.addEventListener('pointerdown', function (e) {
      down[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { svg.setPointerCapture(e.pointerId); } catch (er) { /* older browsers */ }
      var ids = Object.keys(down);
      if (ids.length === 1) start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, t: Date.now(), moved: false };
      else if (ids.length === 2) {
        var a = down[ids[0]], b = down[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, w: view.w };
        if (start) start.moved = true;
      }
    });
    svg.addEventListener('pointermove', function (e) {
      if (!down[e.pointerId]) return;
      down[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(down);
      if (ids.length >= 2 && pinch) {
        var a = down[ids[0]], b = down[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        var mid = toMap((a.x + b.x) / 2, (a.y + b.y) / 2);
        zoomAt(view.w / (pinch.w * pinch.d / d), mid.x, mid.y);
      } else if (start) {
        var dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (!start.moved && Math.hypot(dx, dy) > 8) start.moved = true;
        if (start.moved) {
          var u = upp();
          view.x = start.vx - dx * u;
          view.y = start.vy - dy * u;
          setView();
        }
      }
    });
    function up(e) {
      var was = down[e.pointerId];
      delete down[e.pointerId];
      var left = Object.keys(down).length;
      if (left < 2) pinch = null;
      if (left === 0 && start && was) {
        var s0 = start;
        start = null;
        if (!s0.moved && Date.now() - s0.t < 700 && !opts.disabled) tap(was.x, was.y);
      } else if (left === 1) {
        var id = Object.keys(down)[0];
        start = { x: down[id].x, y: down[id].y, vx: view.x, vy: view.y, t: 0, moved: true };
      }
    }
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', function (e) { delete down[e.pointerId]; pinch = null; start = null; });
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var m = toMap(e.clientX, e.clientY);
      zoomAt(e.deltaY < 0 ? 1.25 : 0.8, m.x, m.y);
    }, { passive: false });
    return { value: value, answered: function () { return pts.length > 0; } };
  }



  // ---------- answers, feedback and paper versions (plain HTML) ----------
  function mark(ok) {
    return ok === true ? '<span class="ak-mark good">✅</span>' : ok === false ? '<span class="ak-mark bad">❌</span>' : '<span class="ak-mark">📝</span>';
  }
  function whyHtml(w) {
    return w ? '<div class="ak-why">' + esc(w) + '</div>' : '';
  }
  function zoneName(it, id) {
    for (var i = 0; i < it.zones.length; i++) if (it.zones[i].id === id) return it.zones[i].show ? it.zones[i].show : 'Box ' + (i + 1);
    return '';
  }
  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  /** One way to reach a slider goal (for the answer view). */
  function goalExample(it) {
    if (!it.goal) return null;
    var best = null;
    var lists = it.vars.map(function (v) {
      var n = Math.min(200, Math.floor((v.max - v.min) / v.step + 1e-9) + 1), list = [];
      for (var i = 0; i < n; i++) list.push(round(v.min + i * v.step, 6));
      return list;
    });
    var total = lists.reduce(function (a, l) { return a * l.length; }, 1);
    for (var k = 0; k < Math.min(total, 40000); k++) {
      var idx = total <= 40000 ? k : Math.floor(Math.random() * total), vals = {};
      for (var j = 0; j < it.vars.length; j++) { vals[it.vars[j].id] = lists[j][idx % lists[j].length]; idx = Math.floor(idx / lists[j].length); }
      var all = sliderValues(it, vals), d = Math.abs(all[it.goal.output] - it.goal.target);
      if (d <= it.goal.tol + 1e-9) {
        // prefer round, middle-of-the-range settings
        var score = it.vars.reduce(function (a, v) { return a + Math.abs(vals[v.id] - (v.min + v.max) / 2) / (v.max - v.min); }, 0);
        if (!best || score < best.score) best = { vals: vals, score: score };
      }
    }
    return best ? best.vals : null;
  }
  function varsText(it, vals) {
    return it.vars.map(function (v) { return v.name + ' = ' + fmtNum(vals[v.id], 4) + (v.unit ? ' ' + v.unit : ''); }).join(', ');
  }
  function formulasText(it, list) {
    var names = {};
    it.vars.concat(it.outputs || []).concat(it.parts || []).forEach(function (v) { names[v.id] = v.name; });
    return list.map(function (o) {
      var f = tidyFormula(o.formula).replace(/[a-z_][a-z0-9_]*/g, function (w, at, whole) {
        return names[w] && whole[at + w.length] !== '(' ? names[w] : w;
      }).replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/\s+/g, ' ');
      return o.name + ' = ' + f;
    });
  }
  function counts(it, key) {
    var c = {};
    it.parts.forEach(function (p) { c[p.id] = key ? p.target : 0; });
    return c;
  }

  /** The item with its correct answer (TV report-out, answer keys, the teacher's preview). */
  K.answerHtml = function (it, opts) {
    opts = opts || {};
    var h = '<div class="ak-item">' + headHtml(it, opts), t = it.type;
    if (t === 'mc') {
      h += '<ol class="ak-list" type="A">' + it.choices.map(function (c, i) {
        var ok = letter(i) === it.answer;
        return '<li' + (ok ? ' style="background:#e3f5ea;font-weight:700"' : '') + '>' + (ok ? '✅ ' : '') + '<b>' + letter(i) + '.</b> ' + esc(c) + (it.choiceWhy && it.choiceWhy[i] ? whyHtml(it.choiceWhy[i]) : '') + '</li>';
      }).join('') + '</ol>';
    } else if (t === 'tf') h += '<div class="ak-fb good">Answer: <b>' + esc(it.answer) + '</b></div>';
    else if (t === 'short') h += '<div class="ak-fb good">Answer: <b>' + esc(it.answer.split('|').map(function (x) { return x.trim(); }).join(' or ')) + '</b></div>';
    else if (t === 'essay') h += it.guide ? '<div class="ak-fb info"><b>What a good answer has:</b> ' + esc(it.guide) + '</div>' : '';
    else if (t === 'order') h += '<ol class="ak-list">' + it.items.map(function (x, i) { return '<li><b>' + (i + 1) + '.</b> ' + esc(x.text) + whyHtml(x.why) + '</li>'; }).join('') + '</ol>';
    else if (t === 'sort') {
      h += '<div class="ak-groups">' + it.groups.map(function (g) {
        return '<div class="ak-group"><h4>' + esc(g.name) + '</h4>' + it.cards.filter(function (c) { return c.group === g.id; }).map(function (c) {
          return '<div style="margin:4px 0">' + chipHtml(c, 'good') + whyHtml(c.why) + '</div>';
        }).join('') + '</div>';
      }).join('') + '</div>';
    } else if (t === 'match') {
      h += '<div class="ak-rows">' + it.pairs.map(function (p) {
        return '<div class="ak-row match"><div class="ak-left">' + esc(p.left) + '</div><div>' + chipHtml({ id: p.rid, text: p.right }, 'good') + whyHtml(p.why) + '</div></div>';
      }).join('') + '</div>' + (it.extras && it.extras.length ? '<div class="ak-help">Extra cards that match nothing: ' + it.extras.map(function (x) { return esc(x.text); }).join(', ') + '</div>' : '');
    } else if (t === 'place') {
      var contents = {};
      it.tokens.forEach(function (x) { if (x.zones[0]) contents[x.zones[0]] = (contents[x.zones[0]] || '') + chipHtml(x, 'good', true); });
      h += sceneBox(it.scene, K.prepare(it).pub.slots, contents);
      h += '<ul class="ak-list">' + it.tokens.filter(function (x) { return x.zones.length; }).map(function (x) {
        return '<li>' + esc(zoneName(it, x.zones[0])) + ': <b>' + (x.emoji ? esc(x.emoji) + ' ' : '') + esc(x.text) + '</b>' + whyHtml(x.why) + '</li>';
      }).join('') + '</ul>';
      var extra = it.tokens.filter(function (x) { return !x.zones.length; });
      if (extra.length) h += '<div class="ak-help">Extra cards that go nowhere: ' + extra.map(function (x) { return esc(x.text); }).join(', ') + '</div>';
    } else if (t === 'tap') {
      var rings = it.targets.map(function (r) {
        return '<div class="ak-ring" style="left:' + r.x + '%;top:' + r.y + '%;width:' + (r.r * 2) + '%;padding-top:' + (r.r * 2) + '%"></div>';
      }).join('');
      h += sceneBox(it.scene, [], null, rings) + whyHtml(it.why);
    } else if (t === 'slider') {
      h += '<div class="ak-fb info">' + formulasText(it, it.outputs).map(esc).join('<br>') + '</div>';
      if (it.goal) {
        var ex = goalExample(it);
        h += '<div class="ak-fb good">🎯 ' + esc(it.goal.text) + (ex ? '<br>One way: <b>' + esc(varsText(it, ex)) + '</b>' : '') + '</div>';
      }
    } else if (t === 'build') {
      var c = counts(it, true);
      h += buildPicture(it, c) + readsHtml(it, c) + '<ul class="ak-list">' + it.parts.map(function (p) { return '<li>' + (p.emoji ? esc(p.emoji) + ' ' : '') + esc(p.name) + ': <b>' + p.target + '</b></li>'; }).join('') + '</ul>' + whyHtml(it.why);
    } else if (t === 'plot') {
      var f = it.geo ? geoFrame(it) : plotFrame(it);
      h += f.open + plotPoints(f, it.marks.map(function (p) { return [p.x, p.y]; }), '#1d7a46', false, it.geo ? it.join : it.line, it.geo ? it.marks.map(function (p) { return p.label || ''; }) : null) + '</svg>';
      h += '<div class="ak-help">Points: ' + it.marks.map(function (p) { return it.geo ? (p.label ? esc(p.label) + ': ' : '') + K.geoText(p.x, p.y) : '(' + fmtNum(p.x, 4) + (it.y ? ', ' + fmtNum(p.y, 4) : '') + ')' + (p.label ? ' ' + esc(p.label) : ''); }).join(it.geo ? ' · ' : '  ') + '</div>' + whyHtml(it.why);
    }
    if (it.explain) h += '<div class="ak-fb info">💬 ' + esc(it.explain) + '</div>';
    return h + '</div>';
  };

  /**
   * A student's or a group's work with feedback: what was right, what was wrong, the correct answer and why.
   * detail is the class server's grading of this item ({earned, correct, parts}); without it the kit grades.
   */
  K.reviewHtml = function (it, value, detail, opts) {
    opts = opts || {};
    var g = detail && typeof detail.earned === 'number' ? detail : K.grade(it, value, opts.hintUsed);
    var parts = (detail && detail.parts) || K.grade(it, value).parts || {};
    var v = K.isInteractive(it.type) ? parseValue(value) : typeof value === 'string' ? value : '';
    var t = it.type;
    var h = '<div class="ak-item">' + headHtml(it, { number: opts.number, noPoints: true, showType: opts.showType });
    var blank = K.isInteractive(t) ? Object.keys(v).length === 0 : !String(v).trim();
    var partial = g.correct === false && g.earned > 0;
    h += '<div class="ak-fb ' + (g.correct === true ? 'good' : partial ? 'part' : g.correct === false ? 'bad' : 'info') + '">' + (partial ? '<span class="ak-mark part">◐</span>' : mark(g.correct)) + ' <b>' + fmtNum(g.earned) + ' / ' + fmtNum(it.points) + ' point' + (it.points === 1 ? '' : 's') + '</b>' +
      (blank ? ' — no answer' : '') + (opts.hintUsed && it.hint ? ' · used the hint' : '') + '</div>';
    if (t === 'mc') {
      var mine = String(v || ''), mi = mine ? mine.charCodeAt(0) - 65 : -1, ci = it.answer.charCodeAt(0) - 65;
      if (mine) h += '<div>Answer given: <b>' + esc(mine + '. ' + (it.choices[mi] || '')) + '</b> ' + mark(mine === it.answer) + '</div>';
      if (mine && mine !== it.answer && it.choiceWhy && it.choiceWhy[mi]) h += '<div class="ak-why" style="color:#b42318">' + esc(it.choiceWhy[mi]) + '</div>';
      if (mine !== it.answer) h += '<div style="margin-top:6px">Correct answer: <b>' + esc(it.answer + '. ' + it.choices[ci]) + '</b></div>' + (it.choiceWhy && it.choiceWhy[ci] ? whyHtml(it.choiceWhy[ci]) : '');
    } else if (t === 'tf' || t === 'short') {
      if (!blank) h += '<div>Answer given: <b>' + esc(v) + '</b> ' + mark(g.correct) + '</div>';
      if (!g.correct) h += '<div style="margin-top:6px">Correct answer: <b>' + esc(String(it.answer).split('|').map(function (x) { return x.trim(); }).join(' or ')) + '</b></div>';
    } else if (t === 'essay') {
      h += '<div style="white-space:pre-wrap;background:#faf8f4;border-radius:10px;padding:8px">' + (blank ? '<i>(blank)</i>' : esc(v)) + '</div>' + (it.guide ? '<div class="ak-fb info"><b>What a good answer has:</b> ' + esc(it.guide) + '</div>' : '');
    } else if (t === 'order') {
      var at = {};
      for (var k in v) at[v[k]] = k;
      h += '<ul class="ak-list">' + it.items.map(function (x, i) {
        var put = byId(it.items, at['p' + (i + 1)]);
        var ok = put && put.id === x.id;
        return '<li>' + mark(!!ok) + ' <b>' + (i + 1) + '.</b> ' + (put ? esc(put.text) : '<i>(empty)</i>') + (ok ? '' : '<div class="ak-right">Correct: ' + esc(x.text) + '</div>' + whyHtml(x.why)) + '</li>';
      }).join('') + '</ul>';
    } else if (t === 'sort') {
      h += '<ul class="ak-list">' + it.cards.map(function (c) {
        var put = byId(it.groups, v[c.id]), right = byId(it.groups, c.group), ok = parts[c.id] === 1;
        return '<li>' + mark(ok) + ' <b>' + (c.emoji ? esc(c.emoji) + ' ' : '') + esc(c.text) + '</b> → ' + (put ? esc(put.name) : '<i>(not sorted)</i>') +
          (ok ? '' : '<div class="ak-right">Belongs in: ' + esc(right ? right.name : '') + '</div>' + whyHtml(c.why)) + '</li>';
      }).join('') + '</ul>';
    } else if (t === 'match') {
      h += '<ul class="ak-list">' + it.pairs.map(function (p) {
        var givenId = null;
        for (var key in v) if (v[key] === p.id) givenId = key;
        var given = givenId ? byId(it.pairs.map(function (x) { return { id: x.rid, text: x.right }; }).concat(it.extras || []), givenId) : null;
        var ok = given && given.id === p.rid;
        return '<li>' + mark(!!ok) + ' <b>' + esc(p.left) + '</b> ↔ ' + (given ? esc(given.text) : '<i>(empty)</i>') + (ok ? '' : '<div class="ak-right">Correct: ' + esc(p.right) + '</div>' + whyHtml(p.why)) + '</li>';
      }).join('') + '</ul>';
    } else if (t === 'place') {
      var contents = {};
      it.tokens.forEach(function (x) {
        if (!v[x.id]) return;
        var ok = x.zones.length ? parts[x.id] === 1 : false;
        contents[v[x.id]] = (contents[v[x.id]] || '') + chipHtml(x, ok ? 'good' : 'bad', true);
      });
      h += sceneBox(it.scene, K.prepare(it).pub.slots, contents);
      h += '<ul class="ak-list">' + it.tokens.filter(function (x) { return x.zones.length || v[x.id]; }).map(function (x) {
        var ok = x.zones.length ? parts[x.id] === 1 : !v[x.id];
        var where = v[x.id] ? zoneName(it, v[x.id]) : '(not placed)';
        return '<li>' + mark(ok) + ' <b>' + (x.emoji ? esc(x.emoji) + ' ' : '') + esc(x.text) + '</b> → ' + esc(where) +
          (ok ? '' : '<div class="ak-right">Correct: ' + esc(x.zones.length ? x.zones.map(function (z) { return zoneName(it, z); }).join(' or ') : 'this card goes nowhere') + '</div>' + whyHtml(x.why)) + '</li>';
      }).join('') + '</ul>';
    } else if (t === 'tap') {
      var pin = '';
      if (v.p) { var m = String(v.p).split(','); pin = '<div class="ak-pin" style="left:' + m[0] + '%;top:' + m[1] + '%">📍</div>'; }
      var rings = it.targets.map(function (r) { return '<div class="ak-ring" style="left:' + r.x + '%;top:' + r.y + '%;width:' + (r.r * 2) + '%;padding-top:' + (r.r * 2) + '%"></div>'; }).join('');
      h += sceneBox(it.scene, [], null, rings + pin) + '<div class="ak-help">📍 = the answer given · green circle = the correct place</div>' + (g.correct ? '' : whyHtml(it.why));
    } else if (t === 'slider') {
      var set = v.goal || v.vars;
      if (it.goal) {
        if (set) {
          var all = sliderValues(it, set), out = byId(it.outputs, it.goal.output);
          h += '<div>Settings used: <b>' + esc(varsText(it, all)) + '</b></div><div>Result: <b>' + esc(out.name + ' = ' + fmtNum(all[out.id], out.decimals) + (out.unit ? ' ' + out.unit : '')) + '</b> ' + mark(g.correct) + '</div>';
        }
        h += '<div class="ak-fb info">🎯 ' + esc(it.goal.text) + '<br>' + formulasText(it, it.outputs).map(esc).join('<br>');
        var ex = goalExample(it);
        if (!g.correct && ex) h += '<br>One way: <b>' + esc(varsText(it, ex)) + '</b>';
        h += '</div>';
      } else h += '<div class="ak-help">Exploration only (not scored).</div>';
    } else if (t === 'build') {
      var c = {};
      it.parts.forEach(function (p) { c[p.id] = Math.round(num(v[p.id], 0)); });
      h += buildPicture(it, c) + readsHtml(it, c);
      h += '<ul class="ak-list">' + it.parts.map(function (p) {
        var ok = c[p.id] === p.target;
        return '<li>' + mark(ok) + ' ' + (p.emoji ? esc(p.emoji) + ' ' : '') + esc(p.name) + ': <b>' + c[p.id] + '</b>' + (ok ? '' : ' <span style="color:#1d7a46">(correct: ' + p.target + ')</span>') + '</li>';
      }).join('') + '</ul>' + (g.correct ? '' : whyHtml(it.why));
    } else if (t === 'plot') {
      var f = it.geo ? geoFrame(it) : plotFrame(it), mine2 = (v.pts || []).map(function (p) { return [num(p[0], 0), num(p[1], 0)]; });
      var rlabels = it.geo ? it.marks.map(function (p) { return p.label || ''; }) : null;
      h += f.open + plotPoints(f, it.marks.map(function (p) { return [p.x, p.y]; }), '#1d7a46', true, it.geo ? it.join : false, rlabels) + plotPoints(f, mine2, '#2e86ab', false, it.geo ? (v.join === 'yes' ? it.join : false) : it.line) + '</svg>';
      h += '<div class="ak-help">Blue dots = the answer given · green circles = the correct points: ' + it.marks.map(function (p) { return it.geo ? (p.label ? esc(p.label) + ' ' : '') + K.geoText(p.x, p.y) : '(' + fmtNum(p.x, 4) + (it.y ? ', ' + fmtNum(p.y, 4) : '') + ')'; }).join(it.geo ? ' · ' : ' ') + '</div>' + (g.correct ? '' : whyHtml(it.why));
    }
    if (it.explain) h += '<div class="ak-fb info">💬 ' + esc(it.explain) + '</div>';
    return h + '</div>';
  };

  /** The paper version of an item, for printing when a phone or the hotspot fails. */
  K.printHtml = function (it, opts) {
    opts = opts || {};
    var t = it.type;
    var media = it.media && it.media.kind === 'video' ? null : it.media;
    var h = '<div class="ak-item ak-print">' + headHtml({ text: it.text, points: it.points, media: media, table: it.table, type: t }, { number: opts.number, noPoints: opts.noPoints });
    if (it.media && it.media.kind === 'video') h += '<div class="ak-help">(Watch the video your teacher shows.)</div>';
    var lines = function (n) { var s = ''; for (var i = 0; i < n; i++) s += '<div class="ak-line"></div>'; return s; };
    if (t === 'mc') h += '<ol class="ak-list" type="A">' + it.choices.map(function (c, i) { return '<li>◯ <b>' + letter(i) + '.</b> ' + esc(c) + '</li>'; }).join('') + '</ol>';
    else if (t === 'tf') h += '<div>◯ True &nbsp;&nbsp; ◯ False</div>';
    else if (t === 'short') h += lines(1);
    else if (t === 'essay') h += lines(4);
    else if (t === 'order') {
      var pubO = K.prepare(it).pub;
      h += '<div class="ak-help">Write 1 for the first, 2 for the next, and so on.</div><ul class="ak-list">' + pubO.chips.map(function (c) { return '<li>[&nbsp;&nbsp;&nbsp;&nbsp;] ' + esc(c.text) + '</li>'; }).join('') + '</ul>';
    } else if (t === 'sort') {
      var pubS = K.prepare(it).pub, rows = Math.ceil(it.cards.length / it.groups.length) + 1;
      h += '<div class="ak-help">Word bank: ' + pubS.chips.map(function (c) { return '<b>' + esc(c.text) + '</b>'; }).join(' · ') + '</div>';
      h += '<table class="ak-table ak-boxes" style="width:100%"><tr>' + it.groups.map(function (g) { return '<th>' + esc(g.name) + '</th>'; }).join('') + '</tr>';
      for (var r = 0; r < rows; r++) h += '<tr>' + it.groups.map(function () { return '<td></td>'; }).join('') + '</tr>';
      h += '</table>';
    } else if (t === 'match') {
      var pubM = K.prepare(it).pub;
      h += '<div class="ak-help">Write the letter of the matching answer.</div><table class="ak-table" style="width:100%">' +
        Array.apply(null, { length: Math.max(it.pairs.length, pubM.chips.length) }).map(function (_, i) {
          var l = it.pairs[i], rgt = pubM.chips[i];
          return '<tr><td style="text-align:left">' + (l ? (i + 1) + '. ' + esc(l.left) + ' ____' : '') + '</td><td style="text-align:left">' + (rgt ? letter(i) + '. ' + esc(rgt.text) : '') + '</td></tr>';
        }).join('') + '</table>';
    } else if (t === 'place') {
      var pubP = K.prepare(it).pub;
      h += sceneBox(it.scene, pubP.slots, {}) + '<div class="ak-help">Word bank: ' + pubP.chips.map(function (c) { return '<b>' + (c.emoji ? esc(c.emoji) + ' ' : '') + esc(c.text) + '</b>'; }).join(' · ') + '</div>';
      h += pubP.slots.map(function (s) { return '<div>' + esc(s.text) + '. ______________________</div>'; }).join('');
    } else if (t === 'tap') h += sceneBox(it.scene, [], null, '') + '<div class="ak-help">Draw a circle around your answer.</div>';
    else if (t === 'slider') {
      h += '<div class="ak-fb info">Use: ' + formulasText(it, it.outputs).map(esc).join('<br>') + '</div>';
      var rowsS = [0.2, 0.5, 0.8].map(function (f) {
        var vals = {};
        it.vars.forEach(function (v) { vals[v.id] = round(Math.round((v.min + (v.max - v.min) * f) / v.step) * v.step, 6); });
        return vals;
      });
      h += '<table class="ak-table ak-boxes"><tr>' + it.vars.map(function (v) { return '<th>' + esc(v.name + (v.unit ? ' (' + v.unit + ')' : '')) + '</th>'; }).join('') +
        it.outputs.map(function (o) { return '<th>' + esc(o.name + (o.unit ? ' (' + o.unit + ')' : '')) + '</th>'; }).join('') + '</tr>' +
        rowsS.map(function (vals) { return '<tr>' + it.vars.map(function (v) { return '<td>' + fmtNum(vals[v.id], 4) + '</td>'; }).join('') + it.outputs.map(function () { return '<td style="min-width:90px"></td>'; }).join('') + '</tr>'; }).join('') + '</table>';
      if (it.goal) h += '<div>🎯 ' + esc(it.goal.text) + ' — which values work? ' + lines(1) + '</div>';
    } else if (t === 'build') {
      h += '<table class="ak-table ak-boxes"><tr><th>Part</th><th>How many?</th></tr>' + it.parts.map(function (p) { return '<tr><td>' + (p.emoji ? esc(p.emoji) + ' ' : '') + esc(p.name) + '</td><td style="min-width:90px"></td></tr>'; }).join('') + '</table>';
    } else if (t === 'plot') {
      var f = it.geo ? geoFrame(it) : plotFrame(it);
      h += f.open + '</svg><div class="ak-help">Plot ' + it.marks.length + ' point' + (it.marks.length === 1 ? '' : 's') + (it.geo && it.join === 'closed' ? ' and join them in order to close the shape' : it.geo && it.join === 'path' ? ' and join them in order' : '') + '.</div>';
    }
    return h + '</div>';
  };

  /** The correct answer as plain text (answer keys in documents). */
  K.answerText = function (it) {
    var t = it.type, s = '';
    if (t === 'mc') s = it.answer + '. ' + it.choices[it.answer.charCodeAt(0) - 65];
    else if (t === 'tf') s = it.answer;
    else if (t === 'short') s = it.answer.split('|').map(function (x) { return x.trim(); }).join(' or ');
    else if (t === 'essay') s = it.guide || 'Scored by the teacher.';
    else if (t === 'order') s = it.items.map(function (x, i) { return (i + 1) + ') ' + x.text; }).join('; ');
    else if (t === 'sort') s = it.groups.map(function (g) { return g.name + ': ' + it.cards.filter(function (c) { return c.group === g.id; }).map(function (c) { return c.text; }).join(', '); }).join(' | ');
    else if (t === 'match') s = it.pairs.map(function (p) { return p.left + ' – ' + p.right; }).join('; ');
    else if (t === 'place') s = it.tokens.filter(function (x) { return x.zones.length; }).map(function (x) { return zoneName(it, x.zones[0]) + ': ' + x.text; }).join('; ');
    else if (t === 'tap') s = it.why || 'The marked part of the picture.';
    else if (t === 'slider') {
      var ex = goalExample(it);
      s = formulasText(it, it.outputs).join('; ') + (it.goal ? '. Goal: ' + it.goal.text + (ex ? ' (e.g., ' + varsText(it, ex) + ')' : '') : '');
    } else if (t === 'build') s = it.parts.map(function (p) { return p.name + ' ' + p.target; }).join(', ');
    else if (t === 'plot') s = it.geo ? it.marks.map(function (p) { return (p.label ? p.label + ': ' : '') + K.geoText(p.x, p.y); }).join('; ') : it.marks.map(function (p) { return '(' + fmtNum(p.x, 4) + (it.y ? ', ' + fmtNum(p.y, 4) : '') + ')'; }).join(' ');
    return s;
  };

  return K;
});
