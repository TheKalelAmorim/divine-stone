// Curves tool: its own tool next to Bumps (Bumps is just bumps now).
//
//   Corner radius (default)  Every corner a radius can go on shows a ring. Type the radius in
//                            the options row, then hover a corner (mouse) or press and slide onto
//                            one (finger): a dotted preview shows the curve. Click / lift to cut it
//                            in. Works on outside and inside corners. Uses the tool's own rounded
//                            fillet (filletRoundCore / doFillet), so it is stored on the piece and
//                            survives resizes, angle changes and new bumps.
//   Arch edge                Bow a straight edge: a set height at the apex, tapering to nothing at
//                            both ends. Hover / slide along an edge for a live preview with a dotted
//                            apex line; outside the piece arches out, inside arches in. Click / lift
//                            to set it. The apex sits at the centre; "Apex: off centre" (secondary)
//                            lets you put it elsewhere, as a % along the edge.
//
// Arches are stored on the piece as pc.arches [{id, leg, face, h, t}] (h > 0 = out, t = apex
// 0..1 along the edge) and replayed after bumps and fillets on every rebuild (see patches.ts).
// Pieces without a run (free polygons) get a one-time edit instead, like the Fillet tool does.
window.DSC_CURVES = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage');
  var ARCH = 'arch';               // legOf tag for points an arch inserts
  var nextArchId = 1;

  // ---------- geometry ----------
  function ptIn(p, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var a = pts[i], b = pts[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }
  function segDist(p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
    return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
  }
  /** Unit normal of edge p->q pointing out of the piece. */
  function outward(pts, p, q) {
    var L = Math.hypot(q.x - p.x, q.y - p.y), n = { x: -(q.y - p.y) / L, y: (q.x - p.x) / L };
    var m = { x: (p.x + q.x) / 2 + n.x * 0.25, y: (p.y + q.y) / 2 + n.y * 0.25 };
    return ptIn(m, pts) ? { x: -n.x, y: -n.y } : n;
  }
  /** Points strictly between p and q along an arch of height h (along n) peaking at t (0..1).
   *  Centred: a true circular arc. Off centre: two smooth halves meeting flat at the apex. */
  function archInner(p, q, h, t, n) {
    var c = Math.hypot(q.x - p.x, q.y - p.y), steps = Math.max(12, Math.min(48, Math.round(c / 1.5))), out = [];
    var centred = Math.abs(t - 0.5) < 1e-3, ah = Math.abs(h), R = (c * c / 4 + ah * ah) / (2 * ah);
    for (var k = 1; k < steps; k++) {
      var u = k / steps, off;
      if (centred) { var x = (u - 0.5) * c; off = Math.sqrt(Math.max(0, R * R - x * x)) - (R - ah); }
      else off = ah * (u < t ? 1 - Math.pow((t - u) / t, 2) : 1 - Math.pow((u - t) / (1 - t), 2));
      off *= h < 0 ? -1 : 1;
      out.push({ x: p.x + (q.x - p.x) * u + n.x * off, y: p.y + (q.y - p.y) * u + n.y * off });
    }
    return out;
  }
  /** Replace edge i with an arch. Returns new arrays, or {error}. The first stretch keeps the
   *  edge's own identity (so caps and later rebuilds still find it); new points are tagged 'arch'. */
  function archEdge(pts, legOf, edged, i, h, t) {
    var n = pts.length, p = pts[i], q = pts[(i + 1) % n], c = Math.hypot(q.x - p.x, q.y - p.y);
    if (!(Math.abs(h) > 0.01)) return { error: 'Set an arch height above 0.' };
    if (Math.abs(h) > c / 2) return { error: 'That arch is taller than half the edge — try a smaller height.' };
    var inner = archInner(p, q, h, t, outward(pts, p, q));
    var P = pts.slice(0, i + 1).concat(inner, pts.slice(i + 1));
    var Lg = legOf.slice(0, i + 1).concat(inner.map(function () { return ARCH; }), legOf.slice(i + 1));
    var E = edged.slice(0, i + 1).concat(inner.map(function () { return edged[i]; }), edged.slice(i + 1));
    if (selfIntersects(P)) return { error: "That arch runs into the piece's other edges — try a smaller height." };
    return { pts: P, legOf: Lg, edged: E };
  }
  function isArched(legOf, i) { return legOf[(i + 1) % legOf.length] === ARCH; }
  function curvedEdge(legOf, i) { return legOf[i] === ARCH || legOf[i] === 'fillet' || isArched(legOf, i); }
  /** Replays stored arches on a freshly built outline (called from the tool's applyRun / addFillet). */
  function applyArches(pts, legOf, edged, arches) {
    var cur = { pts: pts, legOf: legOf, edged: edged };
    (arches || []).forEach(function (a) {
      var i = findEdgeByFace(cur.legOf, a.leg, a.face);
      if (i < 0 || isArched(cur.legOf, i)) return;
      var r = archEdge(cur.pts, cur.legOf, cur.edged, i, a.h, a.t);
      if (!r.error) cur = r;
    });
    return cur;
  }

  // ---------- targets ----------
  function radius() { return Math.max(0, parseLen($('curveRadius').value) || 0); }
  function height() { return Math.max(0, parseLen($('archHeight').value) || 0); }
  function apexT() {
    if (!apexOn) return 0.5;
    var v = parseFloat($('archApex').value); if (!isFinite(v)) v = 50;
    return Math.max(10, Math.min(90, v)) / 100;
  }
  /** Corners a radius can go on: two straight edges meeting at a real angle. */
  function corners(pc) {
    var P = pc.pts, n = P.length, out = [];
    for (var i = 0; i < n; i++) {
      var h = (i - 1 + n) % n, a = P[h], b = P[i], c = P[(i + 1) % n];
      if (curvedEdge(pc.legOf || [], h) || curvedEdge(pc.legOf || [], i)) continue;
      var u = { x: a.x - b.x, y: a.y - b.y }, v = { x: c.x - b.x, y: c.y - b.y }, lu = Math.hypot(u.x, u.y), lv = Math.hypot(v.x, v.y);
      if (lu < 0.5 || lv < 0.5) continue;
      var cos = (u.x * v.x + u.y * v.y) / (lu * lv);
      if (cos < -0.996) continue;                      // straight through, not a corner
      out.push({ pc: pc, i: i, prev: h, p: b });
    }
    return out;
  }
  function tol(pt) { return (pt === 'touch' ? 26 : 16) / S.zoom; }
  function cornerAt(w, pt) {
    var best = null, bd = tol(pt);
    S.pieces.forEach(function (pc) { corners(pc).forEach(function (c) { var d = Math.hypot(c.p.x - w.x, c.p.y - w.y); if (d < bd) { bd = d; best = c; } }); });
    return best;
  }
  function edgeTarget(w, pt) {
    var best = null, bd = tol(pt) * 1.2;
    S.pieces.forEach(function (pc) {
      var P = pc.pts, n = P.length, lg = pc.legOf || [];
      for (var i = 0; i < n; i++) {
        if (curvedEdge(lg, i)) continue;
        var a = P[i], b = P[(i + 1) % n]; if (Math.hypot(b.x - a.x, b.y - a.y) < 2) continue;
        var d = segDist(w, a, b); if (d < bd) { bd = d; best = { pc: pc, i: i, inside: ptIn(w, P) }; }
      }
    });
    return best;
  }
  function target(w, pt) { return S.curveMode === 'arch' ? edgeTarget(w, pt) : cornerAt(w, pt); }

  // ---------- preview ----------
  var pv = null;   // {kind:'corner'|'arch', pc, i, prev, pts (curve, world), apex, base, error}
  function makePreview(t) {
    if (!t) return null;
    var pc = t.pc;
    if (S.curveMode !== 'arch') {
      var r = radius(); if (!(r > 0)) return { kind: 'corner', pc: pc, i: t.i, prev: t.prev, error: 'Set a radius above 0.' };
      var res = filletRoundCore(pc.pts, pc.legOf || pc.pts.map(function () { return 0; }), pc.edged || [], t.prev, t.i, r);
      if (!res || res.error) return { kind: 'corner', pc: pc, i: t.i, prev: t.prev, error: (res && res.error) || "That radius doesn't fit there." };
      return { kind: 'corner', pc: pc, i: t.i, prev: t.prev, r: r, pts: res.pts.slice(pc.pts.length - 1), at: pc.pts[t.i] };
    }
    var h = height() * (t.inside ? -1 : 1), tt = apexT(), P = pc.pts, p = P[t.i], q = P[(t.i + 1) % P.length];
    var n = outward(P, p, q), c = Math.hypot(q.x - p.x, q.y - p.y);
    var bad = !(height() > 0) ? 'Set an arch height above 0.' : (Math.abs(h) > c / 2 ? 'Too tall for this edge — max ' + fmtIn(c / 2) : null);
    var base = { x: p.x + (q.x - p.x) * tt, y: p.y + (q.y - p.y) * tt };
    var hs = bad ? 0 : h;
    var curve = bad ? [p, q] : [p].concat(archInner(p, q, hs, tt, n), [q]);
    var apex = { x: base.x + n.x * hs, y: base.y + n.y * hs };
    if (!bad) { var trial = archEdge(P, pc.legOf || P.map(function () { return 0; }), pc.edged || [], t.i, h, tt); if (trial.error) bad = trial.error; }
    return { kind: 'arch', pc: pc, i: t.i, h: h, t: tt, pts: curve, base: base, apex: apex, error: bad };
  }
  function drawPreview() {
    if (!pv) return;
    var col = pv.error ? '#DC2626' : '#059669';
    ctx.save(); ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.setLineDash([6, 5]);
    if (pv.pts) { ctx.beginPath(); pv.pts.forEach(function (q, k) { var s = toScreen(q); k ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.stroke(); }
    var tag, at;
    if (pv.kind === 'arch') {
      if (!pv.error) {   // dotted apex line, chord to apex
        var b = toScreen(pv.base), a = toScreen(pv.apex);
        ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke();
        ctx.setLineDash([]); ctx.beginPath(); ctx.arc(a.x, a.y, 3.5, 0, 7); ctx.fillStyle = col; ctx.fill();
      }
      tag = pv.error || ((pv.h > 0 ? 'Arch out ' : 'Arch in ') + fmtIn(Math.abs(pv.h)) + (Math.abs(pv.t - 0.5) > 1e-3 ? ' · apex ' + Math.round(pv.t * 100) + '%' : ''));
      at = toScreen(pv.error ? pv.pc.pts[pv.i] : pv.apex);
    } else {
      tag = pv.error || ('R ' + fmtIn(pv.r)); at = toScreen(pv.at || pv.pc.pts[pv.i]);
    }
    ctx.setLineDash([]); ctx.font = '600 12px Inter, system-ui, sans-serif';
    var tw = ctx.measureText(tag).width + 14, x = Math.max(4, Math.min(cv.clientWidth - tw - 4, at.x - tw / 2)), y = Math.max(4, at.y - 34);
    ctx.fillStyle = pv.error ? '#7F1D1D' : '#0F172A'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, tw, 22, 11) : ctx.rect(x, y, tw, 22); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tag, x + tw / 2, y + 11);
    ctx.restore();
  }
  /** Rings on every corner a radius can go on (Corner radius mode). */
  function drawCorners() {
    ctx.save();
    S.pieces.forEach(function (pc) {
      corners(pc).forEach(function (c) {
        var s = toScreen(c.p), on = pv && pv.kind === 'corner' && pv.pc === pc && pv.i === c.i;
        ctx.beginPath(); ctx.arc(s.x, s.y, on ? 9 : 7, 0, 7);
        ctx.fillStyle = on ? '#10B981' : 'rgba(255,255,255,.95)'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#059669'; ctx.stroke();
      });
    });
    ctx.restore();
  }
  var prevDraw = draw;
  draw = function () {
    prevDraw.apply(this, arguments);
    if (S.tool !== 'curve') return;
    if (S.curveMode !== 'arch') drawCorners();
    drawPreview();
  };

  // ---------- commit ----------
  /** Edge types per edge of a fresh run, carried over by each edge's identity (so rebuilding a
   *  piece that already has bumps / fillets / arches doesn't reset its finished edges). */
  function carryEdged(pc, run) {
    var cap = capEndIndexOf(run.legOf), cur = pc.legOf || [];
    return run.legOf.map(function (_, k) {
      var fe = faceForEdge(run.legOf, k, cap); if (!fe) return false;
      var j = findEdgeByFace(cur, fe.leg, fe.face);
      return j >= 0 && pc.edged ? pc.edged[j] : false;
    });
  }
  function commitArch(p) {
    var pc = p.pc, lg = pc.legOf, fe = lg && faceForEdge(lg, p.i, capEndIndexOf(lg));
    if (fe && pc.path) {   // stored: replays on every rebuild
      var before = { pts: pc.pts, legOf: pc.legOf, edged: pc.edged, arches: pc.arches };
      var run = buildRun(pc.path, null, pieceHalves(pc), pc.side);
      if (!run) { flashHint("Couldn't arch that edge."); return; }
      var edged = carryEdged(pc, run);
      pc.arches = (pc.arches || []).concat([{ id: nextArchId++, leg: fe.leg, face: fe.face, h: p.h, t: p.t }]);
      pc.edged = edged; applyRun(pc, run);
      var landed = (pc.legOf || []).indexOf(ARCH) >= 0 && pc.pts.length > before.pts.length;
      if (!landed || selfIntersects(pc.pts)) { Object.assign(pc, before); flashHint("That arch doesn't fit there — try a smaller height."); draw(); return; }
    } else {                // free polygon: a one-time edit
      var r = archEdge(pc.pts, pc.legOf || pc.pts.map(function () { return 0; }), pc.edged || pc.pts.map(function () { return false; }), p.i, p.h, p.t);
      if (r.error) { flashHint(r.error); return; }
      pc.pts = r.pts; pc.legOf = r.legOf; pc.edged = r.edged;
    }
    refresh();
  }
  function commit(p) {
    if (!p) return;
    if (p.error) { flashHint(p.error); return; }
    if (p.kind === 'corner') { doFillet(p.pc, p.prev, p.i, p.r); return; }
    commitArch(p);
  }

  // ---------- toolbar button + options row ----------
  var btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'tCurve'; btn.textContent = 'Curves'; btn.title = 'Round corners and arch edges';
  $('tBump').insertAdjacentElement('afterend', btn);
  var bar = document.createElement('div');
  bar.className = 'toolbar'; bar.id = 'curveSubBar';
  bar.innerHTML = '<span class="subOf">Curves ›</span>'
    + '<button type="button" id="mCurveCorner">Corner radius</button><button type="button" id="mCurveArch">Arch edge</button>'
    + '<label class="subField crvCorner"><span class="dimLabel">Radius (in)</span><input id="curveRadius" type="text" inputmode="decimal" value="3" style="width:60px"></label>'
    + '<label class="subField crvArch"><span class="dimLabel">Height (in)</span><input id="archHeight" type="text" inputmode="decimal" value="2" style="width:60px"></label>'
    + '<button type="button" id="mApex" class="crvArch crvSecondary">Apex: centre</button>'
    + '<label class="subField crvApex"><span class="dimLabel">Apex at %</span><input id="archApex" type="text" inputmode="decimal" value="50" style="width:52px"></label>';
  $('bumpSubBar').insertAdjacentElement('afterend', bar);
  var apexOn = false;
  if (S.curveMode !== 'arch') S.curveMode = 'corner';

  function setMode(m) { S.curveMode = m; pv = null; syncToolUI(); draw(); }
  $('mCurveCorner').onclick = function () { setMode('corner'); };
  $('mCurveArch').onclick = function () { setMode('arch'); };
  $('mApex').onclick = function () { apexOn = !apexOn; if (!apexOn) $('archApex').value = '50'; syncToolUI(); };
  ['curveRadius', 'archHeight', 'archApex'].forEach(function (id) {
    $(id).addEventListener('input', function () { if (pv) { pv = makePreview(pv.kind === 'arch' ? { pc: pv.pc, i: pv.i, inside: pv.h < 0 } : { pc: pv.pc, i: pv.i, prev: pv.prev }); draw(); } });
    $(id).addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') this.blur(); });
  });

  btn.onclick = function () {
    S.tool = S.tool === 'curve' ? 'rect' : 'curve';
    S.draft = null; pv = null;
    if (S.tool === 'curve') S.sel = null;   // no angle dial / piece chip over the corner rings
    try { if (dimCtx) closeDimEditor(); if (angleCtx) closeAngleEditor(false); closeCutoutPicker(); clearBumpPreview(); closeRotateDial(); } catch (_) {}
    S.parallelFirst = null; S.alignFirst = null; S.rotateHoverEdge = null; S.filletFirst = null; S.filletHoverEdge = null;
    S.rakePreview = null; S.miterPreview = null;
    syncToolUI(); draw();
  };
  HINTS.curve = 'Corner radius: type the radius, then tap a ringed corner (outside or inside). Arch edge: set the height, slide along an edge — outside arches out, inside arches in — and lift to set it.';
  var prevSync = syncToolUI;
  syncToolUI = function () {
    prevSync.apply(this, arguments);
    var on = S.tool === 'curve', arch = S.curveMode === 'arch';
    btn.classList.toggle('on', on);
    bar.classList.toggle('show', on);
    $('mCurveCorner').classList.toggle('on', !arch); $('mCurveArch').classList.toggle('on', arch);
    bar.classList.toggle('arch', arch); bar.classList.toggle('apex', arch && apexOn);
    $('mApex').textContent = apexOn ? 'Apex: off centre' : 'Apex: centre';
    $('mApex').classList.toggle('on', apexOn);
    if (on) $('hint').textContent = HINTS.curve;
  };
  // leaving via any other tool button drops the preview
  document.querySelectorAll('.toolStack .toolbar:first-child button').forEach(function (b) { if (b !== btn) b.addEventListener('click', function () { pv = null; }); });

  // ---------- canvas input (capture: the tool's own handlers never see Curves taps) ----------
  var act = null;   // the pointer that's previewing {id, type}
  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function busy() { return window.DSC_GESTURE && DSC_GESTURE.busy(); }
  function mine(e) { return S.tool === 'curve' && e.target === cv; }
  stage.addEventListener('pointerdown', function (e) {
    if (!mine(e)) return;
    e.stopPropagation();               // never reaches the drawing tool (it would draw / move)
    if (busy() || e.button !== 0) { pv = null; act = null; draw(); return; }
    var t = target(toWorld(pos(e)), e.pointerType);
    if (!t) { if (e.pointerType !== 'mouse') { pv = null; draw(); } return; }   // empty: gestures.js pans
    act = { id: e.pointerId, type: e.pointerType };
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    pv = makePreview(t); draw();
  }, true);
  stage.addEventListener('pointermove', function (e) {
    if (S.tool !== 'curve' || (e.target !== cv && !(act && act.id === e.pointerId))) return;
    e.stopPropagation();
    if (busy()) { if (pv || act) { pv = null; act = null; draw(); } return; }
    if (act && act.id !== e.pointerId) return;
    if (!act && e.pointerType !== 'mouse') return;
    var t = target(toWorld(pos(e)), e.pointerType);   // slide (finger) or hover (mouse)
    var np = makePreview(t);
    if (!np && !pv) return;
    pv = np; cv.style.cursor = pv ? 'pointer' : ''; draw();
  }, true);
  function end(e) {
    if (S.tool !== 'curve') return;
    if (act && act.id === e.pointerId) {
      e.stopPropagation(); act = null;
      if (e.type === 'pointerup' && !busy()) { var p = pv; pv = e.pointerType === 'mouse' ? pv : null; commit(p); if (e.pointerType === 'mouse') pv = null; }
      else pv = null;
      draw(); return;
    }
    if (e.target === cv) e.stopPropagation();
  }
  stage.addEventListener('pointerup', end, true);
  stage.addEventListener('pointercancel', end, true);
  stage.addEventListener('pointerleave', function (e) { if (S.tool === 'curve' && e.pointerType === 'mouse' && !act && pv) { pv = null; draw(); } }, true);

  return {
    applyArches: applyArches,
    /** Is there something to curve under this world point? (gestures.js: don't pan from it) */
    hits: function (w, pointerType) { return !!target(w, pointerType); },
    corners: corners, archEdge: archEdge,
  };
})();
