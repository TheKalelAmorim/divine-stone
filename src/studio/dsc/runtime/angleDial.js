// Corner angle dial (Counters): tap a corner's angle badge and a half-circle dial opens beside it.
//
//   0° leg      points back along the leg coming into the corner: at the first corner, toward the
//               start of the run; at every later corner, toward the corner before it
//   legs        0° to 180°, on the side the corner turns to. A faint green leg at each snap stop
//               (15° or 22.5°); Free shows plain legs every 15°, none highlighted
//   highlighted the leg going out of the corner = its current angle (180° is straight)
//   labels      a square corner is 90; the numbers fall to 0 at both ends: opening it up
//               (obtuse) 90 to 0 at straight, closing it in (acute) 90 to 0 (cornerLabel).
//   click a leg to set the angle, or drag the highlighted leg; snaps to the step, or 0.1° in Free
//   Outside / Inside  which corner stays put while the angle changes (setCornerAngle's anchor)
//
// Limits, so no impossible shapes: outward it stops at 180° (straight). Inward it stops where the
// inside corner reaches the end of a leg (an inside edge would shrink to nothing and fold back) or
// where the outline would cross itself (a leg swinging into another) — both depend on each leg's
// width. Legs past the limit are drawn dashed, without a highlight, and can't be picked. The limit
// is worked out for the pivot chosen.
//
// Replaces the old angle box: openAngleEditor / closeAngleEditor keep their names and meaning, so
// the drawing's own code still opens it from the badge, keeps the angle on a click away and on a
// tool change, and puts it back on Escape. Closing records one Undo step.
(function () {
  var C = 105, R = 80, LR = 94;                    // LR: where the rim labels sit
  var css = document.createElement('style');
  css.textContent = '#cnDial:focus{outline:none}';
  document.head.appendChild(css);
  var dial = null, step = 15, anchor = 'outside';
  var MODES = [[15, '15°'], [22.5, '22.5°'], [0, 'Free']];

  function pieceById(id) { return S.pieces.find(function (p) { return p.id === id; }) || null; }
  function rad(d) { return d * Math.PI / 180; }

  // ---------- does the outline cross itself? ----------
  function cross(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
  function hits(a, b, c, d) {
    var d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d), e = 1e-9;
    return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e));
  }
  function simple(pts) {
    var n = pts.length;
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      for (var j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;      // neighbours share a corner
        if (hits(a, b, pts[j], pts[(j + 1) % n])) return false;
      }
    }
    return true;
  }
  /** Every edge keeps its direction and at least MIN_EDGE inches (none folds back or vanishes). */
  var MIN_EDGE = 0.5;
  function unfolded(a, b) {
    if (a.length !== b.length) return true;            // can't pair them up: rely on the crossing test
    for (var i = 0; i < a.length; i++) {
      var p = a[i], q = a[(i + 1) % a.length], r = b[i], t = b[(i + 1) % b.length];
      var ux = q.x - p.x, uy = q.y - p.y, vx = t.x - r.x, vy = t.y - r.y;
      var lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      if (lu < 1e-6) continue;                         // was already nothing: not this corner's doing
      if (lv < MIN_EDGE || (ux * vx + uy * vy) / (lu * lv) < 0.5) return false;   // gone, or turned > 60°
    }
    return true;
  }
  /** The outline with this corner at `deg` (worked out on a copy), or null if it can't be built. */
  function shapeAt(ctx, deg, anc) {
    var pc = pieceById(ctx.pieceId); if (!pc) return null;
    var copy = JSON.parse(JSON.stringify(pc));
    return setCornerAngle(copy, ctx.idx, deg, ctx.orig, false, anc) ? copy.pts : null;
  }
  /** How far the corner can turn from where it is, toward `end` (1 or 180): step half a degree at
   *  a time and stop at the first step that crosses the outline or folds / loses an edge, then
   *  narrow that last step down. */
  function sweep(ctx, anc, end) {
    var dir = end > ctx.start ? 1 : -1, good = ctx.start, prev = shapeAt(ctx, good, anc);
    if (!prev || !simple(prev)) return end;            // already odd: don't trap it
    function ok(d, from) { var p = shapeAt(ctx, d, anc); return p && simple(p) && unfolded(from, p) ? p : null; }
    while (good !== end) {
      var d = dir > 0 ? Math.min(end, good + 0.5) : Math.max(end, good - 0.5), cur = ok(d, prev);
      if (cur) { good = d; prev = cur; continue; }
      var lo = good, hi = d;                            // lo is fine, hi isn't
      for (var i = 0; i < 12; i++) { var m = (lo + hi) / 2, mp = ok(m, prev); if (mp) { lo = m; prev = mp; } else hi = m; }
      return dir > 0 ? Math.floor(lo * 10) / 10 : Math.ceil(lo * 10) / 10;
    }
    return end;
  }
  function limits(ctx, anc) { return { min: sweep(ctx, anc, 1), max: sweep(ctx, anc, 180) }; }

  // ---------- the dial ----------
  function legsSvg(ctx) {
    var st = step || 15, hi = !!step, g = '';
    for (var i = 0; i * st <= 180 + 1e-9; i++) {
      var t = i * st, ok = t >= ctx.lim.min - 1e-6 && t <= ctx.lim.max + 1e-6;
      var f = ctx.beta + ctx.sign * rad(t), ex = C + R * Math.cos(f), ey = C + R * Math.sin(f);
      var col = i === 0 ? '#94A3B8' : hi && ok ? '#6EE7B7' : '#E2E8F0';
      g += '<line x1="' + C + '" y1="' + C + '" x2="' + ex.toFixed(2) + '" y2="' + ey.toFixed(2) + '" stroke="' + col + '" stroke-width="' + (i === 0 ? 2.5 : hi && ok ? 2 : 1.5) + '" stroke-linecap="round"' + (ok || i === 0 ? '' : ' stroke-dasharray="2 4"') + '/>';
    }
    return g;
  }
  function rimLabels(ctx) {
    return [0, 45, 90, 135, 180].map(function (t) {
      var f = ctx.beta + ctx.sign * rad(t), x = C + LR * Math.cos(f), y = C + LR * Math.sin(f) + 4;
      return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#64748B">' + cornerLabel(t) + '</text>';
    }).join('');
  }
  function render() {
    var ctx = angleCtx; if (!dial || !ctx) return;
    var s0 = { x: C + R * Math.cos(ctx.beta), y: C + R * Math.sin(ctx.beta) };
    var e0 = { x: C + R * Math.cos(ctx.beta + ctx.sign * Math.PI), y: C + R * Math.sin(ctx.beta + ctx.sign * Math.PI) };
    dial.querySelector('#cdHalf').setAttribute('d', 'M' + C + ',' + C + ' L' + s0.x.toFixed(2) + ',' + s0.y.toFixed(2) + ' A' + R + ',' + R + ' 0 0 ' + (ctx.sign > 0 ? 1 : 0) + ' ' + e0.x.toFixed(2) + ',' + e0.y.toFixed(2) + ' Z');
    dial.querySelector('#cdLegs').innerHTML = legsSvg(ctx) + rimLabels(ctx);
    var f = ctx.beta + ctx.sign * rad(ctx.deg), ex = C + R * Math.cos(f), ey = C + R * Math.sin(f);
    var leg = dial.querySelector('#cdLeg'), knob = dial.querySelector('#cdKnob');
    leg.setAttribute('x2', ex.toFixed(2)); leg.setAttribute('y2', ey.toFixed(2));
    knob.setAttribute('cx', ex.toFixed(2)); knob.setAttribute('cy', ey.toFixed(2));
    dial.querySelector('#cdDeg').textContent = cornerLabel(ctx.deg) + '°';
    dial.querySelectorAll('[data-step]').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.step === step)); });
    dial.querySelectorAll('[data-anchor]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.anchor === anchor)); });
  }
  function apply(deg) {
    var ctx = angleCtx; if (!ctx) return;
    deg = Math.max(ctx.lim.min, Math.min(ctx.lim.max, deg));
    var pc = pieceById(ctx.pieceId); if (!pc) return;
    if (deg === ctx.deg && ctx.applied === anchor) return;
    if (setCornerAngle(pc, ctx.idx, deg, ctx.orig, false, anchor)) { ctx.deg = deg; ctx.applied = anchor; draw(); try { renderQuote(); } catch (_) {} }
    render();
  }

  /** Where the dial goes: of a ring of spots around the corner (and just outside the piece on each
   *  side), the one that covers the least of the piece, counting where the piece will be across the
   *  whole range the corner can turn (so a swinging leg doesn't pass under it); other pieces count
   *  a little. Ties go to the spot nearest the corner. Kept on screen. */
  function placeDial(ctx, box, dr) {
    var r = cv.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, w = dr.width, h = dr.height;
    var cx = r.left + box.cx, cy = r.top + box.cy, M = 4;
    var clampX = function (x) { return Math.max(M, Math.min(x, W - w - M)); }, clampY = function (y) { return Math.max(M, Math.min(y, H - h - M)); };
    var toPage = function (p) { var s = toScreen(p); return { x: r.left + s.x, y: r.top + s.y }; };
    // the piece now, plus where it can swing to (weighted less), and the other pieces
    var shapes = [], lim = ctx.lim || { min: ctx.start, max: ctx.start };
    var pc = pieceById(ctx.pieceId);
    if (pc) shapes.push({ pts: pc.pts.map(toPage), k: 3 });
    [lim.min, (lim.min + ctx.start) / 2, (ctx.start + lim.max) / 2, lim.max].forEach(function (d) {
      var p = shapeAt(ctx, d, anchor); if (p) shapes.push({ pts: p.map(toPage), k: 1 });
    });
    S.pieces.forEach(function (p) { if (p.id !== ctx.pieceId) shapes.push({ pts: p.pts.map(toPage), k: 0.4 }); });
    var all = shapes.reduce(function (a, s) { return a.concat(s.pts); }, []);
    var bb = all.reduce(function (b, p) { return { l: Math.min(b.l, p.x), r: Math.max(b.r, p.x), t: Math.min(b.t, p.y), b: Math.max(b.b, p.y) }; }, { l: cx, r: cx, t: cy, b: cy });
    var G = 24, cands = [];
    [40, 90, 150].forEach(function (d) {
      for (var a = 0; a < 16; a++) {
        var t = a * Math.PI / 8, px = cx + Math.cos(t) * (d + w / 2) - w / 2, py = cy + Math.sin(t) * (d + h / 2) - h / 2;
        cands.push({ x: px, y: py });
      }
    });
    cands.push({ x: bb.r + G, y: cy - h / 2 }, { x: bb.l - G - w, y: cy - h / 2 }, { x: cx - w / 2, y: bb.t - G - h }, { x: cx - w / 2, y: bb.b + G });
    var best = null;
    cands.forEach(function (c) {
      var x = clampX(c.x), y = clampY(c.y), cover = 0;
      for (var i = 0; i < 7; i++) for (var j = 0; j < 7; j++) {
        var q = { x: x + w * (i + 0.5) / 7, y: y + h * (j + 0.5) / 7 };
        shapes.forEach(function (s) { if (pointIn(q, s.pts)) cover += s.k; });
      }
      // the dial must not sit on the corner badge itself
      if (cx > x - 18 && cx < x + w + 18 && cy > y - 18 && cy < y + h + 18) cover += 1000;
      var dist = Math.hypot(x + w / 2 - cx, y + h / 2 - cy), score = cover * 1000 + dist;
      if (!best || score < best.s) best = { x: x, y: y, s: score };
    });
    return best || { x: clampX(cx + 40), y: clampY(cy - h / 2) };
  }

  openAngleEditor = function (box, pieceId, idx) {
    if (angleCtx) closeAngleEditor(false);
    var pc = pieceById(pieceId);
    if (!pc || !pc.path) return;
    if (dimCtx) closeDimEditor();
    var t = cornerTurn(pc.path, idx); if (!t) return;
    var h = pieceHalves(pc);
    angleCtx = { pieceId: pieceId, idx: idx, start: t.deg, deg: t.deg, flip: false, anchor: anchor, applied: null,
      orig: { path: pc.path.map(function (p) { return { x: p.x, y: p.y }; }), hA: h.hA, hB: h.hB, side: pc.side, legOf: pc.legOf.slice() },
      beta: t.inA + Math.PI, sign: t.sign };
    angleCtx.lim = limits(angleCtx, anchor);
    S.sel = pc.id;

    dial = document.createElement('div'); dial.id = 'cnDial'; dial.className = 'dsDial'; dial.tabIndex = -1;
    dial.setAttribute('role', 'dialog'); dial.setAttribute('aria-label', 'Corner angle');
    dial.innerHTML = '<svg viewBox="0 0 210 210" aria-hidden="true"><circle cx="' + C + '" cy="' + C + '" r="' + R + '" fill="none" stroke="#F1F5F9" stroke-width="1.5"/>'
      + '<path id="cdHalf" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5"/><g id="cdLegs"></g>'
      + '<line id="cdLeg" x1="' + C + '" y1="' + C + '" stroke="#059669" stroke-width="4" stroke-linecap="round"/><circle id="cdKnob" r="9" fill="#10B981" stroke="#fff" stroke-width="2.5"/>'
      + '<circle cx="' + C + '" cy="' + C + '" r="24" fill="#fff" stroke="#E2E8F0"/><text id="cdDeg" x="' + C + '" y="' + (C + 5) + '" text-anchor="middle" font-size="14" font-weight="600" fill="#0F172A"></text></svg>'
      + '<div class="pdRow" role="group" aria-label="Snap">' + MODES.map(function (m) { return '<button type="button" data-step="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>'
      + '<div class="pdRow" role="group" aria-label="Pivot"><button type="button" data-anchor="outside" title="Keep the outside corner where it is">Outside</button><button type="button" data-anchor="inside" title="Keep the inside corner where it is">Inside</button></div>';
    document.body.appendChild(dial);
    // near the corner but off the piece, so the piece can be seen moving (placeDial)
    var pos = placeDial(angleCtx, box, dial.getBoundingClientRect());
    dial.style.left = pos.x + 'px'; dial.style.top = pos.y + 'px';
    render(); draw();
    dial.focus({ preventScroll: true });              // so Escape reaches the drawing (puts the angle back)

    var sv = dial.querySelector('svg'), drag = false;
    function relAt(e) {
      var b = sv.getBoundingClientRect(), k = 210 / b.width;
      var f = Math.atan2((e.clientY - b.top) * k - C, (e.clientX - b.left) * k - C);
      var d = ((f - angleCtx.beta) * angleCtx.sign) * 180 / Math.PI;
      while (d <= -180) d += 360; while (d > 180) d -= 360;
      return d < 0 ? (d > -90 ? 0 : 180) : d;          // the other side: whichever end is nearer
    }
    function snap(d, st) { return Math.min(180, Math.round(d / st) * st); }
    sv.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || !angleCtx) return;
      e.preventDefault(); drag = true;
      try { sv.setPointerCapture(e.pointerId); } catch (_) {}
      var d = relAt(e);
      if (Math.abs(d - angleCtx.deg) > 10) apply(snap(d, step || 15));   // a click on another leg
    });
    sv.addEventListener('pointermove', function (e) {
      if (!drag || !angleCtx) return;
      var d = relAt(e);
      apply(step ? snap(d, step) : Math.round(d * 10) / 10);
    });
    sv.addEventListener('pointerup', function () { drag = false; });
    sv.addEventListener('pointercancel', function () { drag = false; });
    dial.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !angleCtx) return;
      if (b.dataset.step != null) { step = +b.dataset.step; render(); }
      if (b.dataset.anchor) {
        anchor = b.dataset.anchor; angleCtx.anchor = anchor;
        angleCtx.lim = limits(angleCtx, anchor);
        apply(angleCtx.deg);                           // same angle, the other corner held
      }
    });
    dial.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    dial.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    dial.addEventListener('keydown', function (e) { if (e.key !== 'Escape') e.stopPropagation(); });
  };

  closeAngleEditor = function (revert) {
    var ctx = angleCtx; if (!ctx) return;
    angleCtx = null;
    if (dial) { dial.remove(); dial = null; }
    var pc = pieceById(ctx.pieceId);
    if (pc) {
      if (revert) setCornerAngle(pc, ctx.idx, ctx.start, ctx.orig, false, ctx.applied || anchor);
      else recenterLegs(pc);
    }
    refresh();                                         // one Undo step (none if nothing changed)
  };

  // a click anywhere else keeps the angle (on the drawing, its own handler already does this)
  window.addEventListener('pointerdown', function (e) {
    if (dial && !dial.contains(e.target) && e.target !== cv) closeAngleEditor(false);
  }, true);
  window.addEventListener('wheel', function (e) { if (dial && !dial.contains(e.target)) closeAngleEditor(false); }, { capture: true, passive: true });

  window.DSC_ANGLE_DIAL = { isOpen: function () { return !!dial; }, limits: function () { return angleCtx && angleCtx.lim; } };
})();
