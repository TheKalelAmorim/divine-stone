// Seam tool for the Slab & Layout workspace.
//
//   90° (default)  Hover (or press and slide a finger) over a piece: a ghost seam shows,
//                  square to the edge nearest the pointer, with the two lengths it leaves.
//                  Click / lift to place it.
//   Corner snap    On L- and U-shapes, near an inside or outside corner of the bend the
//                  ghost snaps corner-to-corner across the joint.
//   Free           Drag a line at any angle (for curved or odd-shaped pieces).
//   Move a seam    Drag an existing seam (shown with a handle) to slide it along the piece;
//                  pieces keep their spots on the slabs.
//   Remove a seam  Tap it: it's picked, and the workspace shows a Remove seam button by it.
//   Sink centres   A 90° seam near a cutout's centre snaps through it (cutouts show as holes).
//
// The workspace (view.js) passes `api`: parts(), sheetPts(part), absPlacement(part), toS, toW,
// zoom(), hitPart(w), render(), toast(t), pieceOf(part).
window.DSC_SEAM_TOOL = (function () {
  var M = DSC_LAYOUT, G = DSC_GEOM;
  var sub = 'square';            // 'square' (90° + corner snap) | 'free'
  var ghost = null;              // {part, a, b (drawing coords), kind, note}
  var act = null;                // active gesture
  var picked = null;             // {pcId, i}: the seam tapped last (to remove it)
  var FAR = 2000;

  function toSheet(api, part, p) { var pl = api.absPlacement(part); return G.place(p, part.c, pl.ang, pl); }
  function toPart(api, part, q) { var pl = api.absPlacement(part); return G.unplace(q, part.c, pl.ang, pl); }
  function inches(v) { return (Math.round(v * 4) / 4) + '"'; }
  function signedArea(P) { var a = 0; for (var i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j].x - P[i].x) * (P[j].y + P[i].y); return a; }
  function isReflex(P, i, orient) {
    var a = P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length];
    var cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    return orient > 0 ? cr > 1e-9 : cr < -1e-9;
  }
  /** v -> w runs through the inside of P (a clean cut, not along an edge). */
  function visible(P, i, j) {
    var n = P.length; if (Math.abs(i - j) === 1 || Math.abs(i - j) === n - 1 || i === j) return false;
    var a = P[i], b = P[j], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (!G.pointIn(m, P)) return false;
    var r = G.splitByLine(P, a, b);
    return !!r;
  }

  // ---------- the ghost ----------
  function cornerGhost(api, part, p) {
    var P = part.pts, tol = 22 / api.zoom(), orient = signedArea(P), reflex = P.map(function (_, i) { return isReflex(P, i, orient); });
    if (!reflex.some(Boolean)) return null;          // plain rectangles: square seams only
    var best = -1, bd = tol;
    P.forEach(function (v, i) { var d = Math.hypot(v.x - p.x, v.y - p.y); if (d < bd) { bd = d; best = i; } });
    if (best < 0) return null;
    // inside corner -> nearest outside corner across the joint; outside corner -> nearest inside corner
    var target = -1, td = Infinity;
    P.forEach(function (w, j) {
      if (reflex[j] === reflex[best] || !visible(P, best, j)) return;
      var d = Math.hypot(w.x - P[best].x, w.y - P[best].y); if (d < td) { td = d; target = j; }
    });
    if (target < 0) return null;
    var r = G.splitByLine(P, P[best], P[target]);
    return r && { part: part, a: r.bridge[0], b: r.bridge[1], kind: 'corner', note: 'Corner to corner · ' + inches(td) };
  }
  function squareGhost(api, part, p) {
    var P = part.pts, best = null;
    G.edges(P).forEach(function (e, i) {
      var ex = e.b.x - e.a.x, ey = e.b.y - e.a.y, L = Math.hypot(ex, ey); if (L < 1) return;
      var t = Math.max(0, Math.min(L, ((p.x - e.a.x) * ex + (p.y - e.a.y) * ey) / L));
      var f = { x: e.a.x + ex / L * t, y: e.a.y + ey / L * t }, d = Math.hypot(p.x - f.x, p.y - f.y);
      if (!best || d < best.d) best = { d: d, e: e, L: L, t: t, u: { x: ex / L, y: ey / L } };
    });
    if (!best) return null;
    var t = Math.round(best.t * 4) / 4;              // ¼" steps along the edge
    // snap through the centre of a sink / cutout when close (within ~16 px on screen)
    var pc = api.pieceOf(part), thru = null, tol = 16 / api.zoom();
    ((pc && pc.cutouts) || []).forEach(function (co) {
      var tc = (co.x - best.e.a.x) * best.u.x + (co.y - best.e.a.y) * best.u.y;
      if (Math.abs(tc - best.t) < tol && tc > 0.5 && tc < best.L - 0.5 && (!thru || Math.abs(tc - best.t) < Math.abs(thru - best.t))) thru = tc;
    });
    if (thru != null) t = thru;
    t = Math.max(0.5, Math.min(best.L - 0.5, t));
    var f = { x: best.e.a.x + best.u.x * t, y: best.e.a.y + best.u.y * t }, n = { x: -best.u.y, y: best.u.x };
    if (!G.pointIn({ x: f.x + n.x * 0.5, y: f.y + n.y * 0.5 }, P)) n = { x: -n.x, y: -n.y }; // point inward
    var m = { x: f.x + n.x * 0.5, y: f.y + n.y * 0.5 };
    var r = G.splitByLine(P, { x: m.x - n.x * FAR, y: m.y - n.y * FAR }, { x: m.x + n.x * FAR, y: m.y + n.y * FAR });
    return r && { part: part, a: r.bridge[0], b: r.bridge[1], kind: 'square', note: (thru != null ? 'Through cutout centre · ' : '') + inches(t) + ' | ' + inches(best.L - t) };
  }
  function makeGhost(api, w) {
    var part = api.hitPart(w); if (!part) return null;
    var p = toPart(api, part, w);
    return cornerGhost(api, part, p) || squareGhost(api, part, p);
  }

  // ---------- existing seams on the sheet ----------
  function onBoundary(P, q) { return G.edges(P).some(function (e) { return distSeg(q, e.a, e.b) < 0.05; }); }
  function distSeg(p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
    return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
  }
  /** Every seam, drawn on each part it borders: {pc, i, part, A, B (sheet), a, b (drawing)}. */
  function seamsOnSheet(api) {
    var out = [], all = api.parts();
    S.pieces.forEach(function (pc) {
      M.seamLines(pc).forEach(function (l) {
        all.forEach(function (part) {
          if (part.pieceId !== pc.id || !M.placement(part)) return;
          if (!onBoundary(part.pts, l.a) || !onBoundary(part.pts, l.b)) return;
          out.push({ pc: pc, i: l.i, part: part, a: l.a, b: l.b, A: toSheet(api, part, l.a), B: toSheet(api, part, l.b) });
        });
      });
    });
    return out;
  }
  function seamAt(api, s) {
    var best = null, bd = 14;
    seamsOnSheet(api).forEach(function (sm) {
      if (sm.i < 0) return;   // carried down from its top: move or remove it there
      var d = distSeg(s, api.toS(sm.A), api.toS(sm.B)); if (d < bd) { bd = d; best = sm; }
    });
    return best;
  }

  // ---------- gestures (called by view.js) ----------
  function down(api, w, s) {
    var sm = seamAt(api, s);
    picked = null;
    if (sm) {                                        // slide an existing seam
      var dir = { x: sm.b.x - sm.a.x, y: sm.b.y - sm.a.y }, L = Math.hypot(dir.x, dir.y);
      dir = { x: dir.x / L, y: dir.y / L };
      act = { kind: 'move', pc: sm.pc, i: sm.i, part: sm.part, pl: api.absPlacement(sm.part), c: sm.part.c, start: toPart(api, sm.part, w),
              mid: { x: (sm.a.x + sm.b.x) / 2, y: (sm.a.y + sm.b.y) / 2 }, dir: dir, n: { x: -dir.y, y: dir.x }, before: M.snapshot(sm.pc.id) };
      ghost = null; return true;
    }
    var part = api.hitPart(w);
    if (sub === 'free') { act = { kind: 'free', a: w, b: w }; return true; }
    if (!part) return false;                         // empty space: let the view pan
    act = { kind: 'place' }; ghost = makeGhost(api, w); api.render(); return true;
  }
  function move(api, w) {
    if (!act) return;
    if (act.kind === 'free') { act.b = w; return api.render(); }
    if (act.kind === 'place') { ghost = makeGhost(api, w); return api.render(); }
    if (act.kind === 'move') {
      var p = G.unplace(w, act.c, act.pl.ang, act.pl);  // same frame as when the drag began
      var d = Math.round(((p.x - act.start.x) * act.n.x + (p.y - act.start.y) * act.n.y) * 4) / 4;
      var m = { x: act.mid.x + act.n.x * d, y: act.mid.y + act.n.y * d };
      var ok = M.moveSeam(act.pc, act.i, { x: m.x - act.dir.x * FAR, y: m.y - act.dir.y * FAR }, { x: m.x + act.dir.x * FAR, y: m.y + act.dir.y * FAR }, act.before);
      if (ok) act.moved = true;
      api.render();
    }
  }
  function up(api, w, s) {
    var a = act; act = null; if (!a) return;
    if (a.kind === 'move') {
      if (a.moved) { M.changed(); api.toast('Seam moved'); } else picked = { pcId: a.pc.id, i: a.i };   // a tap picks it
      return api.render();
    }
    if (a.kind === 'free') {
      var len = Math.hypot((a.b.x - a.a.x) * api.zoom(), (a.b.y - a.a.y) * api.zoom());
      if (len < 14) return api.render();
      var part = strokePart(api, a.a, a.b);
      if (!part) { api.toast('Draw the seam line across a piece'); return api.render(); }
      var A = toPart(api, part, a.a), B = toPart(api, part, a.b), m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, L = Math.hypot(B.x - A.x, B.y - A.y);
      var u = { x: (B.x - A.x) / L, y: (B.y - A.y) / L };
      return place(api, part, { x: m.x - u.x * FAR, y: m.y - u.y * FAR }, { x: m.x + u.x * FAR, y: m.y + u.y * FAR });
    }
    var g = ghost; ghost = null;
    if (g && api.hitPart(w) && api.hitPart(w).key === g.part.key) return place(api, g.part, g.a, g.b);
    api.render();
  }
  function place(api, part, a, b) {
    var pc = api.pieceOf(part);
    var ok = pc && M.addSeam(pc, a, b);
    api.toast(ok ? 'Seam added — drag it to adjust' : "That line doesn't cut across the piece");
    if (ok && typeof window.draw === "function") window.draw();   // seam lines on the drawing too
    api.render();
  }
  function strokePart(api, a, b) {
    for (var k = 0; k <= 20; k++) {
      var t = 0.5 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.025;
      var hit = api.hitPart({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      if (hit) return hit;
    }
    return null;
  }
  function hover(api, w) { if (act || sub === 'free') return; var g = makeGhost(api, w); if (!!g !== !!ghost || g) { ghost = g; api.render(); } }

  // ---------- drawing (called from view.js render) ----------
  function draw(ctx, api, active) {
    seamsOnSheet(api).forEach(function (sm) {
      var A = api.toS(sm.A), B = api.toS(sm.B);
      var isPicked = active && picked && picked.pcId === sm.pc.id && picked.i === sm.i;
      ctx.save(); ctx.lineCap = 'round';
      if (isPicked) { ctx.strokeStyle = 'rgba(220,38,38,.25)'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); }
      ctx.strokeStyle = '#B91C1C'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
      if (active) { // grab handle in the middle
        var m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
        ctx.fillStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(m.x, m.y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    });
    if (!active) return;
    if (ghost) {
      var A = api.toS(toSheet(api, ghost.part, ghost.a)), B = api.toS(toSheet(api, ghost.part, ghost.b));
      ctx.save(); ctx.strokeStyle = ghost.kind === 'corner' ? '#7C3AED' : '#059669'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 5]);
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); ctx.setLineDash([]);
      var m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      var tw = ctx.measureText(ghost.note).width + 14;
      ctx.fillStyle = '#0F172A'; ctx.fillRect(m.x - tw / 2, m.y - 30, tw, 22);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ghost.note, m.x, m.y - 19);
      ctx.restore();
    }
    if (act && act.kind === 'free') {
      var a = api.toS(act.a), b = api.toS(act.b);
      ctx.save(); ctx.strokeStyle = '#DC2626'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
    }
  }

  return {
    down: down, move: move, up: up, hover: hover, draw: draw,
    active: function () { return !!act; },
    cancel: function () { act = null; ghost = null; picked = null; },
    /** The picked seam as it sits on the sheet ({pc, i, A, B, …}), or null. */
    picked: function (api) {
      if (!picked) return null;
      var hit = seamsOnSheet(api).find(function (sm) { return sm.pc.id === picked.pcId && sm.i === picked.i; });
      if (!hit) picked = null;
      return hit || null;
    },
    clearPicked: function () { picked = null; },
    clearGhost: function () { ghost = null; },
    setSub: function (v) { sub = v; ghost = null; }, sub: function () { return sub; },
  };
})();
