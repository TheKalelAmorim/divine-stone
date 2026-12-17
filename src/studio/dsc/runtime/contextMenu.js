// Right-click a piece on the drawing: a small menu at the pointer with Rename, Rotate and Delete
// piece. Rename turns the menu's title into a name box: Enter saves (Undo puts the old name back),
// Escape cancels.
// Rotate swaps the menu for a rotation dial (below). Works the same in every drawing phase (Counters, Details, Verticals, Edges, Cutouts):
// it listens on window in the capture phase, ahead of every tool's own handlers. The Rotate
// tool's right-click on its handle still opens the rotate dial.
(function () {
  var TRASH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  var css = document.createElement('style');
  css.textContent =
    '#pcMenu{position:fixed;z-index:60;min-width:200px;background:#fff;border:1px solid #E2E8F0;border-radius:12px;' +
    'box-shadow:0 10px 30px rgba(15,23,42,.16);padding:6px;font:14px Inter,system-ui,sans-serif;color:#0F172A}' +
    '#pcMenu .pcmHead{display:flex;justify-content:space-between;gap:12px;padding:6px 10px 8px;border-bottom:1px solid #F1F5F9;margin-bottom:4px}' +
    '#pcMenu .pcmName{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px}' +
    '#pcMenu .pcmArea{color:#64748B;white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '#pcMenu button{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:0 10px;border:0;border-radius:8px;' +
    'background:transparent;color:#B91C1C;font:inherit;font-weight:500;cursor:pointer;text-align:left}' +
    '#pcMenu button:hover,#pcMenu button:focus-visible{background:#FEF2F2;outline:none}';
  document.head.appendChild(css);

  var ROTATE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>';
  css.textContent += '#pcMenu button.pcmPlain{color:#0F172A}#pcMenu button.pcmPlain:hover,#pcMenu button.pcmPlain:focus-visible{background:#ECFDF5}';
  var PEN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  css.textContent += '#pcMenu .pcmInput{flex:1 1 auto;min-width:0;min-height:40px;font:inherit;font-weight:600;color:#0F172A;border:1px solid #10B981;border-radius:8px;padding:4px 8px;outline:none;box-shadow:0 0 0 3px #ECFDF5}';
  css.textContent +=
    '.dsDial{position:fixed;z-index:60;width:232px;background:#fff;border:1px solid #E2E8F0;border-radius:16px;' +
    'box-shadow:0 10px 30px rgba(15,23,42,.16);padding:10px;font:14px Inter,system-ui,sans-serif;color:#0F172A;user-select:none;-webkit-user-select:none}' +
    '.dsDial svg{display:block;width:210px;height:210px;margin:0 auto;touch-action:none;cursor:pointer}' +
    '.dsDial .pdRow{display:flex;gap:4px;margin-top:6px;padding:3px;background:#F1F5F9;border-radius:12px}' +
    '.dsDial .pdRow button{flex:1 1 0;border:0;background:transparent}' +
    '.dsDial .pdName{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 4px 4px}' +
    '.dsDial button{min-height:44px;padding:0 12px;border-radius:10px;border:1px solid #E2E8F0;background:#fff;color:#475569;font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}' +
    '.dsDial button[aria-pressed="true"]{background:#ECFDF5;border-color:#A7F3D0;color:#047857}';

  // ---------- rotation dial ----------
  // A circle with a leg every 15°, read clockwise from the top. The legs every 45° are faintly
  // highlighted; the leg the piece is turned to (its total rotation, 0 for a new piece) is
  // highlighted. Pick the snap step under the dial: 15° (the default) or 22.5° draws a faintly
  // highlighted leg at each stop; Free draws plain legs every 15° and none highlighted. Click a leg
  // to turn the piece to it, or drag the highlighted leg round: the piece turns live about its
  // middle, snapping to the step, or following the pointer to 0.1° in Free. Each click / drag is one Undo step. Escape or a click outside closes it.
  var NS = 'http://www.w3.org/2000/svg', R = 92, C = 105;
  var dial = null, dctx = null, step = 15;          // snap step in degrees: 15, 22.5, or 0 = free
  var MODES = [[15, '15°'], [22.5, '22.5°'], [0, 'Free']];
  function norm(d) { d = ((d % 360) + 360) % 360; return Math.abs(d - 360) < 1e-6 ? 0 : d; }
  function closeDial() { if (dial) { dial.remove(); dial = null; dctx = null; } }
  function openDial(pc, x, y) {
    closeDial();
    toolAt = S.tool;
    var orig = { pts: pc.pts.map(function (p) { return { x: p.x, y: p.y }; }),
      path: pc.path ? pc.path.map(function (p) { return { x: p.x, y: p.y }; }) : null,
      cutouts: pc.cutouts ? pc.cutouts.map(function (c) { return Object.assign({}, c); }) : null, rot: pc.rot || 0 };
    var start = norm((pc.rot || 0) * 180 / Math.PI);
    dctx = { pc: pc, orig: orig, start: start, ang: Math.round(start * 10) / 10, pivot: centroidOf(orig.pts), drag: false, moved: false };
    dial = document.createElement('div'); dial.id = 'pcDial'; dial.className = 'dsDial'; dial.setAttribute('role', 'dialog'); dial.setAttribute('aria-label', 'Rotate ' + (pc.name || 'piece'));
    var svg = '<svg viewBox="0 0 210 210" aria-hidden="true"><circle cx="' + C + '" cy="' + C + '" r="' + R + '" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5"/>';
    svg += '<g id="pdLegs"></g>';
    svg += '<line id="pdLeg" x1="' + C + '" y1="' + C + '" stroke="#059669" stroke-width="4" stroke-linecap="round"/><circle id="pdKnob" r="9" fill="#10B981" stroke="#fff" stroke-width="2.5"/>'
      + '<circle cx="' + C + '" cy="' + C + '" r="24" fill="#fff" stroke="#E2E8F0"/><text id="pdDeg" x="' + C + '" y="' + (C + 5) + '" text-anchor="middle" font-size="14" font-weight="600" fill="#0F172A"></text></svg>';
    dial.innerHTML = '<div class="pdName">' + esc(pc.name || 'Piece') + '</div>' + svg + '<div class="pdRow" role="group" aria-label="Snap">'
      + MODES.map(function (m) { return '<button type="button" data-step="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>';
    document.body.appendChild(dial);
    var r = dial.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    dial.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + 'px';
    dial.style.top = Math.max(4, Math.min(y, H - r.height - 4)) + 'px';
    legs(); paint();
    var sv = dial.querySelector('svg');
    function angleAt(e) {
      var b = sv.getBoundingClientRect(), k = 210 / b.width;
      var dx = (e.clientX - b.left) * k - C, dy = (e.clientY - b.top) * k - C;
      return norm(Math.atan2(dx, -dy) * 180 / Math.PI);
    }
    function nearest(a, st) { return norm(Math.round(a / st) * st); }
    function diff(a, b) { var d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); }
    sv.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      var a = angleAt(e);
      dctx.drag = true; dctx.moved = false;
      try { sv.setPointerCapture(e.pointerId); } catch (_) {}
      if (diff(a, dctx.ang) > 10) set(nearest(a, step || 15));   // a click on another leg: turn to it
    });
    sv.addEventListener('pointermove', function (e) {
      if (!dctx || !dctx.drag) return;
      var a = angleAt(e);
      set(step ? nearest(a, step) : norm(Math.round(a * 10) / 10));
    });
    function end() { if (!dctx || !dctx.drag) return; dctx.drag = false; if (dctx.moved) { dctx.moved = false; refresh(); } }
    sv.addEventListener('pointerup', end);
    sv.addEventListener('pointercancel', end);
    dial.querySelector('.pdRow').addEventListener('click', function (e) {
      var bt = e.target.closest('button[data-step]'); if (!bt) return;
      step = +bt.dataset.step; legs();
    });
    dial.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    dial.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  /** Turn the piece so its total rotation is `a` degrees (clockwise from where it was drawn). */
  function set(a) {
    if (!dctx || a === dctx.ang) return;
    dctx.ang = a; dctx.moved = true;
    rotatePieceTo(dctx.pc, dctx.pivot, (a - dctx.start) * Math.PI / 180, dctx.orig);
    paint(); draw();
  }
  /** The legs for the snap step: a faint green leg at each stop; Free: plain legs every 15°. */
  function legs() {
    if (!dial) return;
    var g = '', st = step || 15, hi = !!step;
    for (var i = 0; i * st < 360 - 1e-9; i++) {
      var t = i * st * Math.PI / 180, ex = C + R * Math.sin(t), ey = C - R * Math.cos(t);
      g += '<line x1="' + C + '" y1="' + C + '" x2="' + ex.toFixed(2) + '" y2="' + ey.toFixed(2) + '" stroke="' + (hi ? '#6EE7B7' : '#E2E8F0') + '" stroke-width="' + (hi ? 2 : 1.5) + '" stroke-linecap="round"/>';
    }
    dial.querySelector('#pdLegs').innerHTML = g;
    dial.querySelectorAll('.pdRow button').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.step === step)); });
  }
  function paint() {
    if (!dial) return;
    var t = dctx.ang * Math.PI / 180, ex = C + R * Math.sin(t), ey = C - R * Math.cos(t);
    var leg = dial.querySelector('#pdLeg'), knob = dial.querySelector('#pdKnob');
    leg.setAttribute('x2', ex.toFixed(2)); leg.setAttribute('y2', ey.toFixed(2));
    knob.setAttribute('cx', ex.toFixed(2)); knob.setAttribute('cy', ey.toFixed(2));
    dial.querySelector('#pdDeg').textContent = (Math.round(dctx.ang * 10) / 10) + '°';
  }

  var menu = null, toolAt = null;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function close() { if (menu) { menu.remove(); menu = null; } }

  function open(pc, x, y) {
    close();
    toolAt = S.tool;
    menu = document.createElement('div');
    menu.id = 'pcMenu'; menu.setAttribute('role', 'menu');
    var area = (areaSqIn(pc.pts) / 144).toFixed(2);
    menu.innerHTML = '<div class="pcmHead"><span class="pcmName">' + esc(pc.name || 'Piece') + '</span><span class="pcmArea">' + area + ' sq ft</span></div>' +
      '<button type="button" role="menuitem" id="pcmRename" class="pcmPlain">' + PEN + 'Rename</button>' +
      '<button type="button" role="menuitem" id="pcmRotate" class="pcmPlain">' + ROTATE + 'Rotate</button>' +
      '<button type="button" role="menuitem" id="pcmDelete">' + TRASH + 'Delete piece</button>';
    document.body.appendChild(menu);
    // keep it on screen
    var r = menu.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    menu.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, H - r.height - 4)) + 'px';
    menu.querySelector('#pcmRename').addEventListener('click', function () {
      var head = menu.querySelector('.pcmName');
      var inp = document.createElement('input');
      inp.className = 'pcmInput'; inp.id = 'pcmName'; inp.value = pc.name || ''; inp.setAttribute('aria-label', 'Piece name'); inp.autocomplete = 'off';
      head.replaceWith(inp);
      menu.querySelector('#pcmRename').remove();
      inp.focus(); inp.select();
      inp.addEventListener('keydown', function (e) {
        e.stopPropagation();                            // the drawing's shortcuts (Delete, Ctrl+Z…) stay out
        if (e.key === 'Enter') {
          e.preventDefault();
          var v = inp.value.trim();
          close();
          if (v && v !== pc.name) { pc.name = v; refresh(); } else draw();   // refresh records undo history
        }
      });
    });
    menu.querySelector('#pcmRotate').addEventListener('click', function () {
      var at = menu.getBoundingClientRect();
      close();
      try { if (window.DSC_CUTOUTS && DSC_CUTOUTS.close) DSC_CUTOUTS.close(); } catch (_) {}
      openDial(pc, at.left, at.top);                    // the dial takes the menu's place
    });
    menu.querySelector('#pcmDelete').addEventListener('click', function () {
      close();
      try { if (window.DSC_CUTOUTS && DSC_CUTOUTS.close) DSC_CUTOUTS.close(); } catch (_) {}
      S.pieces = S.pieces.filter(function (x) { return x !== pc; });
      S.sel = null; refresh();                        // records undo history: Undo brings it back
    });
    menu.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    menu.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    menu.querySelector('#pcmRename').focus({ preventScroll: true });
  }

  // ---------- bump menu: right-click a bump to type its Length and Height ----------
  // (Its place along the edge is set with the gap boxes on the edge, in Details › Bumps.)
  // Each field applies on Enter or when you leave it (one Undo step each); the menu stays open
  // and shows the new numbers.
  css.textContent +=
    '#bumpMenu{min-width:240px}#bumpMenu .bmRow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 10px;min-height:44px}' +
    '#bumpMenu .bmRow span{color:#64748B;font-weight:500;font-size:13px}' +
    '#bumpMenu .bmRow input{width:84px;min-height:40px;font:inherit;font-weight:600;color:#0F172A;border:1px solid #E2E8F0;border-radius:8px;padding:4px 8px;text-align:right;outline:none}' +
    '#bumpMenu .bmRow input:focus{border-color:#10B981;box-shadow:0 0 0 3px #ECFDF5}' +
    '#bumpMenu .bmMsg{color:#B91C1C;font-size:12.5px;padding:0 10px;min-height:0}#bumpMenu .bmMsg:empty{display:none}';
  function bumpAt(scr) {
    var w = toWorld(scr), hit = null;
    (S.bumpLabels || []).some(function (b) {
      if (scr.x >= b.x - 4 && scr.x <= b.x + b.w + 4 && scr.y >= b.y - 4 && scr.y <= b.y + b.h + 4) { hit = b; return true; }
    });
    if (hit) { var pc0 = S.pieces.find(function (p) { return p.id === hit.pieceId; }); return pc0 ? { pc: pc0, id: hit.bumpId } : null; }
    var found = null;
    S.pieces.some(function (pc) {
      if (!pc.path || !pc.bumps || !pc.bumps.length) return false;
      var run = buildRun(pc.path, null, pieceHalves(pc), pc.side); if (!run) return false;
      var L = bumpEdgeLines(run, pc.bumps, pc.path);
      return pc.bumps.some(function (b) {
        var l = L[b.id]; if (!l) return false;
        var poly = [l.w1.a, l.w1.b, l.w2.a, l.w2.b];
        if (ptInPoly(w, poly)) { found = { pc: pc, id: b.id }; return true; }
        return false;
      });
    });
    return found;
  }
  function ptInPoly(p, P) {
    var c = false;
    for (var i = 0, j = P.length - 1; i < P.length; j = i++)
      if ((P[i].y > p.y) !== (P[j].y > p.y) && p.x < (P[j].x - P[i].x) * (p.y - P[i].y) / (P[j].y - P[i].y) + P[i].x) c = !c;
    return c;
  }
  function f2(v) { return String(Math.round(v * 100) / 100); }
  /** What the bump's two sides are called on screen, and its gaps. */
  function bumpInfo(pc, id) {
    var b = (pc.bumps || []).find(function (x) { return x.id === id; }); if (!b) return null;
    var g = bumpGapGeom(pc, b); if (!g) return null;
    var s0 = toScreen(g.a), s1 = toScreen({ x: g.a.x + g.u.x * g.L, y: g.a.y + g.u.y * g.L });
    var horiz = Math.abs(s1.x - s0.x) >= Math.abs(s1.y - s0.y);
    var loFirst = horiz ? s0.x <= s1.x : s0.y <= s1.y;          // is the t=0 end the left (top) one?
    var names = horiz ? ['left', 'right'] : ['top', 'bottom'];
    var lo = { side: 'lo', gap: Math.max(0, g.center - g.half - g.lo), toBump: g.lo > 1e-3, name: loFirst ? names[0] : names[1] };
    var hi = { side: 'hi', gap: Math.max(0, g.hi - g.center - g.half), toBump: g.hi < g.L - 1e-3, name: loFirst ? names[1] : names[0] };
    return { b: b, g: g, sides: loFirst ? [lo, hi] : [hi, lo] };
  }
  function setBumpSize(pc, id, width, depth) {
    var b = pc.bumps.find(function (x) { return x.id === id; }), g = bumpGapGeom(pc, b);
    var half = bumpHalf(width, g.L);
    if (g.center - half < g.lo - 1e-6 || g.center + half > g.hi + 1e-6) return 'That length runs into the ' + (g.lo > 1e-3 || g.hi < g.L - 1e-3 ? 'next bump or the end' : 'end') + ' of the edge.';
    var trial = pc.bumps.map(function (x) { return x.id === id ? Object.assign({}, x, { width: width, depth: depth }) : x; });
    var run = buildRun(pc.path, null, pieceHalves(pc), pc.side); if (!run) return "Couldn't change that bump.";
    var test = applyBumpsToRun(run.pts, run.legOf, run.pts.map(function () { return false; }), trial, run.legs, pc.path);
    if (selfIntersects(test.pts)) return "That size doesn't fit there.";
    pc.bumps = trial; applyRun(pc, run); refresh();
    return '';
  }
  function openBump(pc, id, x, y) {
    close(); closeDial();
    var info = bumpInfo(pc, id); if (!info) return;
    toolAt = S.tool;
    menu = document.createElement('div');
    menu.id = 'pcMenu'; menu.className = 'bumpMenu'; menu.setAttribute('role', 'dialog');
    var wrap = document.createElement('div'); wrap.id = 'bumpMenu';
    menu.appendChild(wrap);
    document.body.appendChild(menu);
    function row(label, key, val) {
      return '<label class="bmRow"><span>' + label + '</span><input type="text" inputmode="decimal" data-k="' + key + '" value="' + f2(val) + '"></label>';
    }
    function render(msg) {
      info = bumpInfo(pc, id); if (!info) { close(); return; }
      var b = info.b, out = b.depth >= 0;
      wrap.innerHTML = '<div class="pcmHead"><span class="pcmName">' + (out ? 'Bump out' : 'Bump in') + '</span><span class="pcmArea">' + esc(pc.name || 'Piece') + '</span></div>' +
        row('Length', 'width', b.width) + row('Height', 'depth', Math.abs(b.depth)) +
        '<div class="bmMsg" role="status">' + (msg ? esc(msg) : '') + '</div>' +
        '<button type="button" role="menuitem" id="bmRemove">' + TRASH + 'Remove bump</button>';
      wrap.querySelectorAll('input').forEach(function (inp) {
        var start = inp.value;
        function apply() {
          if (inp.value === start) return;
          var v = parseLen(inp.value), k = inp.dataset.k, err = '';
          if (!isFinite(v) || v < 0 || ((k === 'width' || k === 'depth') && !(v > 0))) err = 'Type a size in inches.';
          else if (k === 'lo' || k === 'hi') {
            var sd = info.sides.filter(function (s) { return s.side === k; })[0];
            var max = sd.gap + info.sides.filter(function (s) { return s.side !== k; })[0].gap;
            if (v > max + 1e-6) err = 'The most that side can be is ' + f2(max) + '".';
            else setBumpGap(pc, id, k, v);
          } else {
            var b = info.b, sign = b.depth < 0 ? -1 : 1;
            err = setBumpSize(pc, id, k === 'width' ? v : b.width, k === 'depth' ? sign * v : b.depth);
          }
          var focusKey = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k;
          render(err);
          var nf = focusKey && wrap.querySelector('input[data-k="' + focusKey + '"]'); if (nf) { nf.focus(); nf.select(); }
        }
        inp.addEventListener('keydown', function (e) {
          e.stopPropagation();                          // keep the drawing's shortcuts out
          if (e.key === 'Enter') { e.preventDefault(); apply(); }
          if (e.key === 'Escape') { e.preventDefault(); closeAll(); }
        });
        inp.addEventListener('change', apply);
      });
      wrap.querySelector('#bmRemove').addEventListener('click', function () { close(); removeBump(pc, id); });
    }
    render('');
    var r = menu.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    menu.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, H - r.height - 4)) + 'px';
    menu.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    menu.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    var first = wrap.querySelector('input'); if (first) { first.focus({ preventScroll: true }); first.select(); }
  }

  // ---------- curve menu: right-click a radius, diagonal or arch to type its size ----------
  css.textContent += '#bumpMenu .cmSeg{display:flex;gap:4px;margin:2px 10px 4px;padding:3px;background:#F1F5F9;border-radius:10px}' +
    '#bumpMenu .cmSeg button{flex:1 1 0;justify-content:center;min-height:40px;color:#475569;font-weight:600;border-radius:8px}' +
    '#bumpMenu .cmSeg button.on{background:#fff;color:#047857;box-shadow:0 1px 2px rgba(15,23,42,.12)}#bumpMenu .cmSeg button:hover{background:#ECFDF5}';
  var CURVE_NAME = { corner: 'Corner radius', diag: 'Diagonal corner', arch: 'Arched edge' };
  function openCurve(m, x, y) {
    close(); closeDial();
    toolAt = S.tool;
    menu = document.createElement('div');
    menu.id = 'pcMenu'; menu.setAttribute('role', 'dialog');
    var wrap = document.createElement('div'); wrap.id = 'bumpMenu'; wrap.className = 'curveMenu';
    menu.appendChild(wrap); document.body.appendChild(menu);
    function now() { return DSC_CURVES.markers().filter(function (k) { return k.kind === m.kind && k.pc === m.pc && k.id === m.id; })[0]; }
    function field(label, key, val) { return '<label class="bmRow"><span>' + label + '</span><input type="text" inputmode="decimal" data-k="' + key + '" value="' + f2(val) + '"></label>'; }
    function render(msg) {
      var mk = now(); if (!mk) { close(); return; }
      var rows = mk.kind === 'corner' ? field('Radius', 'r', mk.r)
        : mk.kind === 'diag' ? field('Length', 'len', mk.len)
        : field('Height', 'h', Math.abs(mk.h)) +
          '<div class="cmSeg" role="group" aria-label="Direction"><button type="button" data-dir="1"' + (mk.h > 0 ? ' class="on"' : '') + '>Arch out</button><button type="button" data-dir="-1"' + (mk.h < 0 ? ' class="on"' : '') + '>Arch in</button></div>' +
          field('Apex at % along edge', 't', Math.round(mk.t * 100));
      wrap.innerHTML = '<div class="pcmHead"><span class="pcmName">' + CURVE_NAME[mk.kind] + '</span><span class="pcmArea">' + esc(m.pc.name || 'Piece') + '</span></div>' + rows +
        '<div class="bmMsg" role="status">' + (msg ? esc(msg) : '') + '</div>' +
        '<button type="button" role="menuitem" id="cmRemove">' + TRASH + 'Remove ' + (mk.kind === 'corner' ? 'radius' : mk.kind === 'diag' ? 'diagonal' : 'arch') + '</button>';
      function apply(k, v) {
        var cur = now(), err;
        if (k === 'r') err = DSC_CURVES.setRadius(m.pc, m.id, v);
        else if (k === 'len') err = DSC_CURVES.setDiag(m.pc, m.id, v);
        else if (k === 'h') err = DSC_CURVES.setArch(m.pc, m.id, (cur.h < 0 ? -1 : 1) * v, cur.t);
        else if (k === 't') err = DSC_CURVES.setArch(m.pc, m.id, cur.h, v / 100);
        else if (k === 'dir') err = DSC_CURVES.setArch(m.pc, m.id, Math.abs(cur.h) * v, cur.t);
        var focusKey = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k;
        render(err);
        var nf = focusKey && wrap.querySelector('input[data-k="' + focusKey + '"]'); if (nf) { nf.focus(); nf.select(); }
      }
      wrap.querySelectorAll('input').forEach(function (inp) {
        var start = inp.value;
        function go() {
          if (inp.value === start) return;
          var k = inp.dataset.k, v = k === 't' ? parseFloat(inp.value) : parseLen(inp.value);
          if (!isFinite(v) || !(v > 0)) { render(k === 't' ? 'Type a percent from 10 to 90.' : 'Type a size in inches.'); return; }
          apply(k, v);
        }
        inp.addEventListener('keydown', function (e) {
          e.stopPropagation();
          if (e.key === 'Enter') { e.preventDefault(); go(); }
          if (e.key === 'Escape') { e.preventDefault(); closeAll(); }
        });
        inp.addEventListener('change', go);
      });
      wrap.querySelectorAll('.cmSeg button').forEach(function (b) {
        b.addEventListener('click', function () { if (!b.classList.contains('on')) apply('dir', +b.dataset.dir); });
      });
      wrap.querySelector('#cmRemove').addEventListener('click', function () { var mk2 = now(); close(); if (mk2) DSC_CURVES.removeCurve(mk2); });
    }
    render('');
    var r = menu.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    menu.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, H - r.height - 4)) + 'px';
    menu.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    menu.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    var first = wrap.querySelector('input'); if (first) { first.focus({ preventScroll: true }); first.select(); }
  }

  window.addEventListener('contextmenu', function (e) {
    if (e.target !== cv) return;
    e.preventDefault();                                 // never the browser's own menu on the drawing
    var r = cv.getBoundingClientRect(), scr = { x: e.clientX - r.left, y: e.clientY - r.top };
    var bh = bumpAt(scr);
    if (bh) { e.stopImmediatePropagation(); openBump(bh.pc, bh.id, e.clientX, e.clientY); return; }
    var cm = window.DSC_CURVES && DSC_CURVES.curveAt && DSC_CURVES.curveAt(scr);
    if (cm) { e.stopImmediatePropagation(); openCurve(cm, e.clientX, e.clientY); return; }
    // Rotate tool: a right-click on its handle opens the rotate dial, as before.
    var rb = S.rotateHandleBox;
    if (S.tool === 'rotate' && rb && scr.x >= rb.x && scr.x <= rb.x + rb.w && scr.y >= rb.y && scr.y <= rb.y + rb.h) { close(); return; }
    var pc = pieceAt(toWorld(scr));
    if (!pc) { close(); return; }
    e.stopImmediatePropagation();
    S.sel = pc.id; draw();
    closeDial();
    open(pc, e.clientX, e.clientY);
  }, true);

  function closeAll() { close(); closeDial(); }
  window.addEventListener('pointerdown', function (e) {
    if (menu && !menu.contains(e.target)) close();
    if (dial && !dial.contains(e.target)) closeDial();
  }, true);
  window.addEventListener('keydown', function (e) { if ((menu || dial) && e.key === 'Escape') { e.stopPropagation(); closeAll(); } }, true);
  window.addEventListener('wheel', closeAll, { capture: true, passive: true });
  window.addEventListener('resize', closeAll);
  window.addEventListener('blur', function () { if (dctx && dctx.drag) return; closeAll(); });
  // a tool change, or the app switching to Layout, closes it
  window.addEventListener('message', function (e) { if (e.data && e.data.type === 'dsc-cmd' && e.data.cmd === 'view') closeAll(); });
  var redraw = draw;
  draw = function () { redraw.apply(this, arguments); if ((menu || dial) && S.tool !== toolAt) closeAll(); };

  window.DSC_PIECE_MENU = { openBump: openBump, bumpAt: bumpAt, open: open, close: closeAll, isOpen: function () { return !!menu; }, dialOpen: function () { return !!dial; } };
})();
