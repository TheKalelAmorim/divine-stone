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
//
// Editing: every stored radius and arch shows a small ✎ marker while Curves is on. Tap one to
// change its size (an arch also its direction and apex) or remove it; the piece is rebuilt
// from its stored curves, and a change that doesn't fit is refused and rolled back.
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
  /** A bump splits a side into several edges with the same (leg, face). `u` (0..1) says where
   *  along that side an arch sits, so it goes back on the right piece of the side, not the first.
   *  Projections run along the side's first edge; the side's span is its edges' overall extent. */
  function sideSpan(pts, legOf, leg, face) {
    var cap = capEndIndexOf(legOf), n = pts.length, c = [];
    for (var i = 0; i < n; i++) { var fe = faceForEdge(legOf, i, cap); if (fe && fe.leg === leg && fe.face === face) c.push(i); }
    if (!c.length) return null;
    var a = pts[c[0]], b = pts[(c[0] + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y) || 1, d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    var pr = function (r) { return (r.x - a.x) * d.x + (r.y - a.y) * d.y; }, lo = Infinity, hi = -Infinity;
    c.forEach(function (i) { [pts[i], pts[(i + 1) % n]].forEach(function (r) { var v = pr(r); lo = Math.min(lo, v); hi = Math.max(hi, v); }); });
    return { c: c, pr: pr, lo: lo, hi: hi };
  }
  function sideU(pts, legOf, i, fe) {
    var sp = sideSpan(pts, legOf, fe.leg, fe.face); if (!sp || sp.hi - sp.lo < 1e-6) return 0.5;
    var n = pts.length, m = (sp.pr(pts[i]) + sp.pr(pts[(i + 1) % n])) / 2;
    return (m - sp.lo) / (sp.hi - sp.lo);
  }
  /** The edge of side (leg, face) at u. With `arched`, only edges already carrying an arch
   *  (their span then runs to the end of the arch). Old arches without u: the first edge. */
  function edgeAtU(pts, legOf, a, arched) {
    if (a.u == null) return findEdgeByFace(legOf, a.leg, a.face);
    var sp = sideSpan(pts, legOf, a.leg, a.face); if (!sp) return -1;
    var n = pts.length, at = sp.lo + a.u * (sp.hi - sp.lo), best = -1, bd = Infinity;
    sp.c.forEach(function (i) {
      if (arched && !isArched(legOf, i)) return;
      var j = i + 1; if (arched) while (legOf[j % n] === ARCH) j++;
      var x = sp.pr(pts[i]), y = sp.pr(pts[j % n]), lo = Math.min(x, y), hi = Math.max(x, y);
      var d = at < lo ? lo - at : at > hi ? at - hi : 0;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  /** Replays stored arches on a freshly built outline (called from the tool's applyRun / addFillet). */
  function applyArches(pts, legOf, edged, arches) {
    var cur = { pts: pts, legOf: legOf, edged: edged };
    (arches || []).forEach(function (a) {
      var i = edgeAtU(cur.pts, cur.legOf, a, false);
      if (i < 0 || isArched(cur.legOf, i)) return;
      var r = archEdge(cur.pts, cur.legOf, cur.edged, i, a.h, a.t);
      if (!r.error) cur = r;
    });
    return cur;
  }

  // ---------- targets ----------
  function radius() { return Math.max(0, parseLen($('curveRadius').value) || 0); }
  function diagLen() { return Math.max(0, parseLen($('diagLen').value) || 0); }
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
  // Same reach as the Bump tool (findBumpTarget): measured on the drawing, not
  // the screen, so it stays the same at any zoom.
  function bumpReach() { var w = Math.max(0.5, parseLen(($('bumpWidthIn') || {}).value) || 3); return Math.max(24, w + 12); }
  function tol(pt) { return bumpReach(); }
  function markerTol(pt) { return (pt === 'touch' ? 26 : 16) / S.zoom; }
  function cornerAt(w, pt) {
    var best = null, bd = tol(pt);
    S.pieces.forEach(function (pc) { corners(pc).forEach(function (c) { var d = Math.hypot(c.p.x - w.x, c.p.y - w.y); if (d < bd) { bd = d; best = c; } }); });
    return best;
  }
  function edgeTarget(w, pt) {
    var best = null, bd = tol(pt);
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
    var p = makePreviewRaw(t); if (p) p.ptsRef = p.pc.pts; return p;
  }
  function makePreviewRaw(t) {
    if (!t) return null;
    var pc = t.pc;
    if (S.curveMode === 'diag') {   // Diagonals: clip an outside corner / fill an inside one
      var L = diagLen(); if (!(L > 0)) return { kind: 'diag', pc: pc, i: t.i, prev: t.prev, error: 'Set a length above 0.' };
      var rd = filletChamferCore(pc.pts, pc.legOf || pc.pts.map(function () { return 0; }), pc.edged || [], t.prev, t.i, L);
      if (!rd || rd.error) return { kind: 'diag', pc: pc, i: t.i, prev: t.prev, error: (rd && rd.error) || "That diagonal doesn't fit there." };
      return { kind: 'diag', pc: pc, i: t.i, prev: t.prev, len: L, pts: rd.pts.slice(pc.pts.length - 1), at: pc.pts[t.i] };
    }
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
    // a pinned preview whose piece has changed since (resized, rebuilt, undone, deleted) is stale: drop it
    if (S.pieces.indexOf(pv.pc) < 0 || pv.pc.pts !== pv.ptsRef) { pv = null; return; }
    ctx.save();
    try { drawPreviewIn(); } finally { ctx.restore(); }   // never leave the dash (or anything) switched on
  }
  function drawPreviewIn() {
    var col = pv.error ? '#DC2626' : '#059669';
    ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.setLineDash([6, 5]);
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
      tag = pv.error || (pv.kind === 'diag' ? 'Diagonal ' + fmtIn(pv.len) : 'R ' + fmtIn(pv.r)); at = toScreen(pv.at || pv.pc.pts[pv.i]);
    }
    ctx.setLineDash([]); ctx.font = '600 12px Inter, system-ui, sans-serif';
    var tw = ctx.measureText(tag).width + 14, x = Math.max(4, Math.min(cv.clientWidth - tw - 4, at.x - tw / 2)), y = Math.max(4, at.y - 34);
    ctx.fillStyle = pv.error ? '#7F1D1D' : '#0F172A'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, tw, 22, 11) : ctx.rect(x, y, tw, 22); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tag, x + tw / 2, y + 11);
  }
  /** Rings on every corner a radius can go on (Corner radius mode). */
  function drawCorners() {
    ctx.save();
    S.pieces.forEach(function (pc) {
      corners(pc).forEach(function (c) {
        var s = toScreen(c.p), on = pv && pv.kind !== 'arch' && pv.pc === pc && pv.i === c.i;
        ctx.beginPath(); ctx.arc(s.x, s.y, on ? 9 : 7, 0, 7);
        ctx.fillStyle = on ? '#10B981' : 'rgba(255,255,255,.95)'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#059669'; ctx.stroke();
      });
    });
    ctx.restore();
  }
  /** "R 3\"" beside every rounded corner, in every tool (the edges themselves show full length). */
  function drawRadiusNotes() {
    ctx.save(); ctx.font = DSC_LOD ? DSC_LOD.font(600, 11) : '600 11px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    S.pieces.forEach(function (pc) {
      filletMarkers(pc).forEach(function (m) {
        if (S.tool === 'curve' || m.kind !== 'corner') return;            // a diagonal's cut shows its own length                                   // Curves shows its ✎ markers instead
        var c = pc.pts.reduce(function (t, q) { return { x: t.x + q.x / pc.pts.length, y: t.y + q.y / pc.pts.length }; }, { x: 0, y: 0 });
        var dx = m.at.x - c.x, dy = m.at.y - c.y, d = Math.hypot(dx, dy) || 1;
        var s = toScreen(m.at), tx = s.x + dx / d * 16, ty = s.y + dy / d * 16, txt = 'R ' + fmtIn(m.r);
        var w = ctx.measureText(txt).width + 8;
        ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(tx - w / 2, ty - 8, w, 16);
        ctx.fillStyle = '#047857'; ctx.fillText(txt, tx, ty);
      });
    });
    ctx.restore();
  }
  var prevDraw = draw;
  draw = function () {
    prevDraw.apply(this, arguments);
    drawRadiusNotes();
    if (S.tool !== 'curve') { if (editing) closeEdit(); return; }
    if (S.curveMode !== 'arch') drawCorners();
    drawMarkers();
    drawPreview();
    placeEditPanel();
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
      pc.arches = (pc.arches || []).concat([{ id: nextArchId++, leg: fe.leg, face: fe.face, u: sideU(pc.pts, lg, p.i, fe), h: p.h, t: p.t }]);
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
    if (p.kind === 'diag') { doFillet(p.pc, p.prev, p.i, 0, p.len); return; }
    commitArch(p);
  }

  // ---------- dimensions: full edge length through rounded corners ----------
  function lineHit(a, u, b, v) {   // intersection of lines a + s·u and b + t·v
    var d = u.x * v.y - u.y * v.x; if (Math.abs(d) < 1e-9) return null;
    var s = ((b.x - a.x) * v.y - (b.y - a.y) * v.x) / d;
    return { x: a.x + u.x * s, y: a.y + u.y * s };
  }
  /** Length of edge k measured to where its corners would be if they were square: a rounded
   *  corner's arc ('fillet' points) is looked through to the edge on its other side. Shop
   *  drawings give the full edge (84") and note the radius separately. */
  window.edgeFullLen = function (pts, legOf, k) {
    var n = pts.length, p = pts[k], q = pts[(k + 1) % n], L = Math.hypot(q.x - p.x, q.y - p.y);
    if (!legOf || L < 1e-9) return L;
    var u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L }, a = p, b = q, m, guard;
    if (legOf[(k - 1 + n) % n] === 'fillet') {             // an arc ends at p: find where it started
      m = (k - 1 + n) % n; guard = 0;
      while (legOf[(m - 1 + n) % n] === 'fillet' && guard++ < n) m = (m - 1 + n) % n;
      var e0 = pts[(m - 1 + n) % n], e1 = pts[m], c0 = lineHit(p, u, e0, { x: e1.x - e0.x, y: e1.y - e0.y });
      if (c0) a = c0;
    }
    if (legOf[(k + 1) % n] === 'fillet') {                 // an arc starts at q: find where it ends
      m = (k + 1) % n; guard = 0;
      while (legOf[m] === 'fillet' && guard++ < n) m = (m + 1) % n;
      var f0 = pts[m], f1 = pts[(m + 1) % n], c1 = lineHit(p, u, f0, { x: f1.x - f0.x, y: f1.y - f0.y });
      if (c1) b = c1;
    }
    return Math.hypot(b.x - a.x, b.y - a.y);
  };

  // ---------- existing curves: markers + edit panel ----------
  /** Where each stored radius sits (replays the piece's build to find each fillet's arc). */
  var fmCache = {};
  function filletMarkers(pc) {
    if (!pc.path || !(pc.fillets || []).some(function (f) { return f.radius > 0 || f.chamfer > 0; })) return [];
    var key = JSON.stringify([pc.path, pc.fillets, pc.bumps, pc.side, pc.widths, pc.hA, pc.hB]);
    var hit = fmCache[pc.id];
    if (hit && hit.key === key) return hit.out.map(function (m) { return Object.assign({}, m, { pc: pc }); });
    var out = filletMarkersRaw(pc); fmCache[pc.id] = { key: key, out: out }; return out;
  }
  function filletMarkersRaw(pc) {
    var run = buildRun(pc.path, null, pieceHalves(pc), pc.side); if (!run) return [];
    var e0 = run.pts.map(function () { return false; }), cur = { pts: run.pts, legOf: run.legOf, edged: e0 }, out = [];
    if (pc.bumps && pc.bumps.length) { var bb = applyBumpsToRun(run.pts, run.legOf, e0, pc.bumps, run.legs, pc.path); cur = { pts: bb.pts, legOf: bb.legOf, edged: bb.edged }; }
    pc.fillets.forEach(function (f) {
      var fp = f.geo ? findGeoPair(cur.pts, f.geo) : findFacePair(cur.legOf, f.leg1, f.face1, f.leg2, f.face2), i1 = fp[0], i2 = fp[1];
      if (i1 < 0 || i2 < 0 || i1 === i2) return;
      var res = filletCore(cur.pts, cur.legOf, cur.edged, i1, i2, f.radius, f.chamfer);
      if (!res || res.error) return;
      var arc = null;
      if (f.radius > 0 || f.chamfer > 0) {   // the arc (or the diagonal cut) is the run of 'fillet' points spliced in at the end, plus TB
        var k = res.legOf.length - 1; while (k > 0 && res.legOf[k - 1] === 'fillet') k--;
        arc = res.pts.slice(k);
      }
      var cl = cleanupFlushBump(res.pts, res.legOf, res.edged);
      if (cl.pts.length < 3 || selfIntersects(cl.pts)) return;
      cur = normalizeRingStart(cl.pts, cl.legOf, cl.edged);
      if (arc && arc.length && f.chamfer > 0) out.push({ kind: 'diag', pc: pc, id: f.id, len: f.chamfer, at: { x: (arc[0].x + arc[arc.length - 1].x) / 2, y: (arc[0].y + arc[arc.length - 1].y) / 2 } });
      else if (arc && arc.length) out.push({ kind: 'corner', pc: pc, id: f.id, r: f.radius, at: arc[Math.floor(arc.length / 2)] });
    });
    return out;
  }
  /** Where each stored arch sits: its apex (the arch point farthest from the straight edge). */
  function archMarkers(pc) {
    var out = [], lg = pc.legOf || [], P = pc.pts;
    (pc.arches || []).forEach(function (a) {
      var i = edgeAtU(P, lg, a, true); if (i < 0 || !isArched(lg, i)) return;
      var j = i + 1; while (lg[j % lg.length] === ARCH) j++;
      var p = P[i], q = P[j % P.length], L = Math.hypot(q.x - p.x, q.y - p.y) || 1, best = null, bd = -1;
      for (var k = i + 1; k < j; k++) { var r = P[k % P.length], d = Math.abs((q.x - p.x) * (p.y - r.y) - (p.x - r.x) * (q.y - p.y)) / L; if (d > bd) { bd = d; best = r; } }
      if (best) out.push({ kind: 'arch', pc: pc, id: a.id, h: a.h, t: a.t, at: best });
    });
    return out;
  }
  function markers() {
    var out = [];
    S.pieces.forEach(function (pc) { out = out.concat(filletMarkers(pc), archMarkers(pc)); });
    return out;
  }
  function markerAt(w, pt) {
    var best = null, bd = markerTol(pt) * 1.1;
    markers().forEach(function (m) { var d = Math.hypot(m.at.x - w.x, m.at.y - w.y); if (d < bd) { bd = d; best = m; } });
    return best;
  }
  // A curve (radius, diagonal, arch) has no marker sitting on it: hovering near one (30px) shows
  // a red X that removes it, like a bump's; a tap there removes it on touch too. Right-click it
  // to change its size (contextMenu.js).
  var hoverMk = null;
  function curveAt(scr) {
    var best = null, bd = 30;
    markers().forEach(function (m) { var s = toScreen(m.at), d = Math.hypot(s.x - scr.x, s.y - scr.y); if (d < bd) { bd = d; best = m; } });
    return best;
  }
  function sameMk(a, b) { return a && b && a.pc === b.pc && a.id === b.id && a.kind === b.kind; }
  function removeCurve(m) {
    return m.kind === 'arch'
      ? change(m.pc, function () { m.pc.arches = m.pc.arches.filter(function (a) { return a.id !== m.id; }); }, null, "Couldn't remove that arch.")
      : change(m.pc, function () { m.pc.fillets = m.pc.fillets.filter(function (f) { return f.id !== m.id; }); }, null, "Couldn't remove that corner.");
  }
  function removeRadius(pc, id) { return removeCurve({ kind: 'corner', pc: pc, id: id }); }
  function stillFillet(pc, id) { return function () { return filletMarkers(pc).some(function (m) { return m.id === id; }); }; }
  function setRadius(pc, id, r) {
    if (!(r > 0)) return 'Type a radius above 0.';
    var why = "That radius doesn't fit there — try a smaller one.";
    return change(pc, function () { pc.fillets.forEach(function (f) { if (f.id === id) f.radius = r; }); }, stillFillet(pc, id), why) ? '' : why;
  }
  function setDiag(pc, id, L) {
    if (!(L > 0)) return 'Type a length above 0.';
    var why = "That diagonal doesn't fit there — try a shorter one.";
    return change(pc, function () { pc.fillets.forEach(function (f) { if (f.id === id) f.chamfer = L; }); }, stillFillet(pc, id), why) ? '' : why;
  }
  /** h > 0 arches out, < 0 in; t = apex 0.1..0.9 along the edge. */
  function setArch(pc, id, h, t) {
    if (!(Math.abs(h) > 0)) return 'Type a height above 0.';
    t = Math.max(0.1, Math.min(0.9, t));
    var why = "That arch doesn't fit there — try a smaller height.";
    return change(pc, function () { pc.arches.forEach(function (a) { if (a.id === id) { a.h = h; a.t = t; } }); },
      function () { return archMarkers(pc).some(function (m) { return m.id === id; }); }, why) ? '' : why;
  }
  function drawMarkers() {
    ctx.save(); ctx.font = '700 11px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    markers().forEach(function (m) {       // only the hovered curve shows its X
      if (!sameMk(hoverMk, m)) return;
      var x = toScreen(m.at);
      ctx.beginPath(); ctx.arc(x.x, x.y, 11, 0, 7); ctx.fillStyle = css('--danger'); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x.x - 4, x.y - 4); ctx.lineTo(x.x + 4, x.y + 4); ctx.moveTo(x.x + 4, x.y - 4); ctx.lineTo(x.x - 4, x.y + 4);
      ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
    });
    ctx.restore();
  }

  var panel = document.createElement('div'); panel.id = 'crvPanel'; stage.appendChild(panel);
  var editing = null;   // {kind, pc, id}
  function openEdit(m) {
    editing = { kind: m.kind, pc: m.pc, id: m.id }; pv = null;
    var f = function (id, label, val) { return '<label class="crvF"><span>' + label + '</span><input id="' + id + '" type="text" inputmode="decimal" autocomplete="off" value="' + val + '"></label>'; };
    if (m.kind === 'diag') {
      panel.innerHTML = '<div class="crvHead"><b>Diagonal corner</b><button type="button" class="crvX" aria-label="Close">✕</button></div>'
        + f('crvL', 'Length (in)', +m.len.toFixed(3))
        + '<p class="crvMsg" id="crvMsg"></p><div class="crvActions"><button type="button" id="crvDel" class="danger">Remove diagonal</button><button type="button" id="crvSave" class="primary">Save</button></div>';
    } else if (m.kind === 'corner') {
      panel.innerHTML = '<div class="crvHead"><b>Corner radius</b><button type="button" class="crvX" aria-label="Close">✕</button></div>'
        + f('crvR', 'Radius (in)', +m.r.toFixed(3))
        + '<p class="crvMsg" id="crvMsg"></p><div class="crvActions"><button type="button" id="crvDel" class="danger">Remove radius</button><button type="button" id="crvSave" class="primary">Save</button></div>';
    } else {
      panel.innerHTML = '<div class="crvHead"><b>Arched edge</b><button type="button" class="crvX" aria-label="Close">✕</button></div>'
        + f('crvH', 'Height (in)', +Math.abs(m.h).toFixed(3))
        + '<div class="crvSeg" role="group" aria-label="Direction"><button type="button" data-dir="1"' + (m.h > 0 ? ' class="on"' : '') + '>Arch out</button><button type="button" data-dir="-1"' + (m.h < 0 ? ' class="on"' : '') + '>Arch in</button></div>'
        + f('crvT', 'Apex at % along the edge (50 = centre)', Math.round(m.t * 100))
        + '<p class="crvMsg" id="crvMsg"></p><div class="crvActions"><button type="button" id="crvDel" class="danger">Remove arch</button><button type="button" id="crvSave" class="primary">Save</button></div>';
    }
    panel.classList.add('on'); placeEditPanel(); draw();
  }
  function closeEdit() { editing = null; panel.classList.remove('on'); panel.innerHTML = ''; draw(); }
  function placeEditPanel() {
    if (!editing || !panel.classList.contains('on') || cv.clientWidth < 700) { panel.style.left = ''; panel.style.top = ''; return; }
    var m = markers().find(function (x) { return x.pc === editing.pc && x.id === editing.id && x.kind === editing.kind; }); if (!m) return;
    var s = toScreen(m.at), W = cv.clientWidth, H = cv.clientHeight, pw = panel.offsetWidth, ph = panel.offsetHeight;
    panel.style.left = Math.max(8, Math.min(W - pw - 8, s.x + 18)) + 'px';
    panel.style.top = Math.max(8, Math.min(H - ph - 8, s.y - ph / 2)) + 'px';
  }
  /** Change a piece's stored curves and rebuild it; roll back (and say why) if it doesn't fit. */
  function change(pc, mutate, stillThere, why) {
    var before = { pts: pc.pts, legOf: pc.legOf, edged: pc.edged, fillets: JSON.parse(JSON.stringify(pc.fillets || [])), arches: JSON.parse(JSON.stringify(pc.arches || [])) };
    mutate();
    var run = buildRun(pc.path, null, pieceHalves(pc), pc.side);
    if (run) applyRun(pc, run);
    if (!run || selfIntersects(pc.pts) || (stillThere && !stillThere())) {
      pc.pts = before.pts; pc.legOf = before.legOf; pc.edged = before.edged; pc.fillets = before.fillets; pc.arches = before.arches;
      var msg = $('crvMsg'); if (msg) msg.textContent = why; flashHint(why); draw(); return false;
    }
    refresh(); return true;   // refresh records an undo step
  }
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !editing) return;
    var pc = editing.pc, id = editing.id;
    if (b.classList.contains('crvX')) return closeEdit();
    if (b.dataset.dir) { panel.querySelectorAll('.crvSeg button').forEach(function (x) { x.classList.toggle('on', x === b); }); return; }
    if (b.id === 'crvDel') {
      if (editing.kind === 'corner' || editing.kind === 'diag') change(pc, function () { pc.fillets = pc.fillets.filter(function (f) { return f.id !== id; }); }, null, "Couldn't remove that corner.");
      else change(pc, function () { pc.arches = pc.arches.filter(function (a) { return a.id !== id; }); }, null, "Couldn't remove that arch.");
      return closeEdit();
    }
    if (b.id === 'crvSave') {
      var ok;
      if (editing.kind === 'diag') {
        var L = parseLen($('crvL').value);
        if (!(L > 0)) { $('crvMsg').textContent = 'Type a length above 0 (or tap Remove diagonal).'; return; }
        ok = change(pc, function () { pc.fillets.forEach(function (f) { if (f.id === id) f.chamfer = L; }); },
          function () { return filletMarkers(pc).some(function (m) { return m.id === id; }); }, "That diagonal doesn't fit there — try a shorter one.");
      } else if (editing.kind === 'corner') {
        var r = parseLen($('crvR').value);
        if (!(r > 0)) { $('crvMsg').textContent = 'Type a radius above 0 (or tap Remove radius).'; return; }
        ok = change(pc, function () { pc.fillets.forEach(function (f) { if (f.id === id) f.radius = r; }); },
          function () { return filletMarkers(pc).some(function (m) { return m.id === id; }); }, "That radius doesn't fit there — try a smaller one.");
      } else {
        var h = parseLen($('crvH').value), dir = +(panel.querySelector('.crvSeg button.on') || { dataset: { dir: 1 } }).dataset.dir;
        var t = Math.max(10, Math.min(90, parseFloat($('crvT').value) || 50)) / 100;
        if (!(h > 0)) { $('crvMsg').textContent = 'Type a height above 0 (or tap Remove arch).'; return; }
        ok = change(pc, function () { pc.arches.forEach(function (a) { if (a.id === id) { a.h = h * dir; a.t = t; } }); },
          function () { return archMarkers(pc).some(function (m) { return m.id === id; }); }, "That arch doesn't fit there — try a smaller height.");
      }
      if (ok) closeEdit();
    }
  });
  panel.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { var s = $('crvSave'); if (s) s.click(); } if (e.key === 'Escape') closeEdit(); });

  // ---------- toolbar button + options row ----------
  var btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'tCurve'; btn.textContent = 'Curves'; btn.title = 'Round corners and arch edges';
  $('tBump').insertAdjacentElement('afterend', btn);
  var bar = document.createElement('div');
  bar.className = 'toolbar'; bar.id = 'curveSubBar';
  bar.innerHTML = '<button type="button" id="mCurveCorner">Corner radius</button><button type="button" id="mCurveArch">Arch edge</button>'
    + '<label class="subField crvCorner"><span class="dimLabel">Radius (in)</span><input id="curveRadius" type="text" inputmode="decimal" value="10" style="width:60px"></label>'
    + '<label class="subField crvDiag"><span class="dimLabel">Length (in)</span><input id="diagLen" type="text" inputmode="decimal" value="10" style="width:60px"></label>'
    + '<label class="subField crvArch"><span class="dimLabel">Height (in)</span><input id="archHeight" type="text" inputmode="decimal" value="5" style="width:60px"></label>'
    + '<button type="button" id="mApex" class="crvArch crvSecondary">Apex: centre</button>'
    + '<label class="subField crvApex"><span class="dimLabel">Apex at %</span><input id="archApex" type="text" inputmode="decimal" value="50" style="width:52px"></label>';
  $('bumpSubBar').insertAdjacentElement('afterend', bar);
  var apexOn = false;
  if (S.curveMode !== 'arch' && S.curveMode !== 'diag') S.curveMode = 'corner';

  function setMode(m) { S.curveMode = m; pv = null; syncToolUI(); draw(); }
  $('mCurveCorner').onclick = function () { setMode('corner'); };
  $('mCurveArch').onclick = function () { setMode('arch'); };
  $('mApex').onclick = function () { apexOn = !apexOn; if (!apexOn) $('archApex').value = '50'; syncToolUI(); };
  ['curveRadius', 'archHeight', 'archApex', 'diagLen'].forEach(function (id) {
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
    var on = S.tool === 'curve', arch = S.curveMode === 'arch', diag = S.curveMode === 'diag';
    btn.classList.toggle('on', on);
    bar.classList.toggle('show', on);
    $('mCurveCorner').classList.toggle('on', !arch && !diag); $('mCurveArch').classList.toggle('on', arch);
    bar.classList.toggle('arch', arch); bar.classList.toggle('diag', diag); bar.classList.toggle('apex', arch && apexOn);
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
  // Two steps, like Verticals: 1) click (tap) a corner / edge: the dotted preview appears there and
  // stays — nothing follows the mouse. 2) Click it again: it's cut in. Clicking another corner / edge
  // moves the preview; empty space or Escape clears it. For an arch, which side of the edge the first
  // click lands on picks out / in; clicking the other side flips it. The X on a placed curve (hover,
  // or tap it) still removes it, and its right-click menu still edits it.
  function samePlace(t, p) {
    if (!t || !p || t.pc !== p.pc || t.i !== p.i) return false;
    return p.kind !== 'arch' || (t.inside ? -1 : 1) === (p.h < 0 ? -1 : 1);
  }
  function nearPreview(scr, p, touch) {
    if (!p || !p.pts) return false;
    var tol = touch ? 22 : 12, s = p.pts.map(toScreen);
    for (var k = 0; k + 1 < s.length; k++) if (segDist(scr, s[k], s[k + 1]) < tol) return true;
    return false;
  }
  window.DSC_PREVIEW_HIT = window.DSC_PREVIEW_HIT || [];   // gestures.js: a tap on the pinned preview isn't a double-tap zoom
  DSC_PREVIEW_HIT.push(function (scr) { return S.tool === 'curve' && !!pv && (samePlace(target(toWorld(scr), 'touch'), pv) || nearPreview(scr, pv, true)); });
  stage.addEventListener('pointerdown', function (e) {
    if (!mine(e)) return;
    e.stopPropagation();               // never reaches the drawing tool (it would draw / move)
    if (busy() || e.button !== 0) { act = null; return; }
    var scr = pos(e), w0 = toWorld(scr), touch = e.pointerType !== 'mouse';
    var mk = (!touch && hoverMk) || markerAt(w0, e.pointerType);
    if (mk) { hoverMk = null; if (editing) closeEdit(); removeCurve(mk); return; }   // the X (or a tap on it) removes that curve
    if (editing) closeEdit();
    if (pv && (S.pieces.indexOf(pv.pc) < 0 || pv.pc.pts !== pv.ptsRef)) pv = null;   // stale: its piece changed
    var t = target(w0, e.pointerType);
    if (pv && (samePlace(t, pv) || nearPreview(scr, pv, touch))) {   // 2nd click: cut it in (one that doesn't fit stays, with its reason)
      if (pv.error) { flashHint(pv.error); return; }
      var p = pv; pv = null; commit(p); draw(); return;
    }
    pv = t ? makePreview(t) : null;    // 1st click: pin the preview (empty space clears it; a finger then pans)
    cv.style.cursor = pv ? 'pointer' : '';
    draw();
  }, true);
  stage.addEventListener('pointermove', function (e) {
    if (S.tool !== 'curve' || e.target !== cv) return;
    e.stopPropagation();
    if (busy() || e.pointerType !== 'mouse') return;
    var hm = curveAt(pos(e)), had = hoverMk;          // hovering near a placed curve: show its X
    hoverMk = hm;
    if (hm) { cv.style.cursor = 'pointer'; draw(); return; }
    if (had) draw();
    var w = toWorld(pos(e));
    cv.style.cursor = (pv && nearPreview(pos(e), pv, false)) || target(w, e.pointerType) ? 'pointer' : '';
  }, true);
  function end(e) {
    if (S.tool !== 'curve') return;
    if (e.target === cv) e.stopPropagation();
  }
  stage.addEventListener('pointerup', end, true);
  stage.addEventListener('pointercancel', end, true);
  stage.addEventListener('pointerleave', function (e) { if (S.tool === 'curve' && e.pointerType === 'mouse' && hoverMk) { hoverMk = null; draw(); } }, true);
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.tool === 'curve' && pv) { pv = null; draw(); } });

  return {
    applyArches: applyArches,
    /** Is there something to curve under this world point? (gestures.js: don't pan from it) */
    hits: function (w, pointerType) { return !!(markerAt(w, pointerType) || target(w, pointerType)); },
    markers: markers,
    /** Right-click support (contextMenu.js): the radius near a screen point, and changing it. */
    curveAt: curveAt, radiusAt: curveAt, setRadius: setRadius, setDiag: setDiag, setArch: setArch, removeCurve: removeCurve, removeRadius: removeRadius,
    corners: corners, archEdge: archEdge,
    /** the pinned preview, if any (tests) */
    preview: function () { return pv; },
    /** 'corner' (radius) | 'arch' | 'diag' — the Details list picks it */
    setMode: function (m) { S.curveMode = m; pv = null; if (editing) closeEdit(); syncToolUI(); draw(); },
  };
})();
