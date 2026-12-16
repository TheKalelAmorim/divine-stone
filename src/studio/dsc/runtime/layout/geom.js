// Polygon helpers for the Slab & Layout workspace. Pure functions, no drawing.
// Points are {x, y} in inches; angles in radians.
window.DSC_GEOM = (function () {
  var EPS = 1e-7;

  function area(pts) {
    var a = 0;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
    return Math.abs(a / 2);
  }
  function centroid(pts) {
    var a = 0, cx = 0, cy = 0;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var f = pts[j].x * pts[i].y - pts[i].x * pts[j].y;
      a += f; cx += (pts[j].x + pts[i].x) * f; cy += (pts[j].y + pts[i].y) * f;
    }
    if (Math.abs(a) < EPS) { // degenerate: plain average
      return { x: pts.reduce(function (s, p) { return s + p.x; }, 0) / pts.length, y: pts.reduce(function (s, p) { return s + p.y; }, 0) / pts.length };
    }
    return { x: cx / (3 * a), y: cy / (3 * a) };
  }
  function bbox(pts) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(function (p) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
    return { x0: x0, y0: y0, x1: x1, y1: y1, w: x1 - x0, h: y1 - y0 };
  }
  function rot(p, a) { var c = Math.cos(a), s = Math.sin(a); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; }
  /** Place a point: rotate about c by ang, then move c to pos. */
  function place(p, c, ang, pos) { var r = rot({ x: p.x - c.x, y: p.y - c.y }, ang); return { x: r.x + pos.x, y: r.y + pos.y }; }
  /** Undo place(). */
  function unplace(q, c, ang, pos) { var r = rot({ x: q.x - pos.x, y: q.y - pos.y }, -ang); return { x: r.x + c.x, y: r.y + c.y }; }

  function pointIn(p, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var a = pts[i], b = pts[j];
      if (((a.y > p.y) !== (b.y > p.y)) && (p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x)) inside = !inside;
    }
    return inside;
  }
  function cross(ax, ay, bx, by) { return ax * by - ay * bx; }
  /** Segments cross properly (not just touching / lying along each other). */
  function segCross(a, b, c, d) {
    var d1 = cross(b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y), d2 = cross(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y);
    var d3 = cross(d.x - c.x, d.y - c.y, a.x - c.x, a.y - c.y), d4 = cross(d.x - c.x, d.y - c.y, b.x - c.x, b.y - c.y);
    var t = 1e-6;
    return ((d1 > t && d2 < -t) || (d1 < -t && d2 > t)) && ((d3 > t && d4 < -t) || (d3 < -t && d4 > t));
  }
  /** Two polygons overlap (flush, touching edges do not count). */
  function overlaps(A, B) {
    var a = bbox(A), b = bbox(B);
    if (a.x1 <= b.x0 + 0.01 || b.x1 <= a.x0 + 0.01 || a.y1 <= b.y0 + 0.01 || b.y1 <= a.y0 + 0.01) return false;
    for (var i = 0; i < A.length; i++) for (var j = 0; j < B.length; j++) {
      if (segCross(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) return true;
    }
    // one inside the other: test a point pulled slightly inward
    function inner(P) { var c = centroid(P), p = P[0]; return { x: p.x + (c.x - p.x) * 0.02, y: p.y + (c.y - p.y) * 0.02 }; }
    return pointIn(centroid(A), B) || pointIn(centroid(B), A) || pointIn(inner(A), B) || pointIn(inner(B), A);
  }
  /** Polygon lies inside the rectangle [0,w]×[0,h] (small tolerance). */
  function insideRect(pts, w, h) {
    return pts.every(function (p) { return p.x >= -0.02 && p.y >= -0.02 && p.x <= w + 0.02 && p.y <= h + 0.02; });
  }

  /**
   * Split a polygon with a seam line through a→b. Works for L- and U-shapes: the line
   * may cross the outline several times, and the stretch that contains the midpoint of
   * a→b is the one cut. Returns {parts:[P1,P2], bridge:[c1,c2]} or null if it doesn't cut.
   */
  function splitByLine(pts, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len < 1e-6) return null;
    var ux = dx / len, uy = dy / len, hits = [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      var sp = cross(ux, uy, p.x - a.x, p.y - a.y), sq = cross(ux, uy, q.x - a.x, q.y - a.y);
      if (Math.abs(sp) < 1e-9) sp = 1e-9; // nudge vertices that sit exactly on the line
      if (Math.abs(sq) < 1e-9) sq = 1e-9;
      if ((sp > 0) === (sq > 0)) continue;
      var t = sp / (sp - sq), x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t;
      hits.push({ edge: i, pt: { x: x, y: y }, s: (x - a.x) * ux + (y - a.y) * uy });
    }
    if (hits.length < 2) return null;
    hits.sort(function (h1, h2) { return h1.s - h2.s; });
    var mid = len / 2, pick = null, best = Infinity;
    for (var k = 0; k + 1 < hits.length; k += 2) { // inside stretches are [0,1], [2,3], …
      var lo = hits[k].s, hi = hits[k + 1].s, d = mid < lo ? lo - mid : mid > hi ? mid - hi : 0;
      if (d < best) { best = d; pick = [hits[k], hits[k + 1]]; }
    }
    if (!pick) return null;
    var h1 = pick[0], h2 = pick[1];
    if (h1.edge > h2.edge) { var tmp = h1; h1 = h2; h2 = tmp; }
    var P1 = [h1.pt], P2 = [h2.pt], n = pts.length, k2;
    for (k2 = h1.edge + 1; k2 <= h2.edge; k2++) P1.push(pts[k2]);
    P1.push(h2.pt);
    for (k2 = h2.edge + 1; k2 <= h1.edge + n; k2++) P2.push(pts[k2 % n]);
    P2.push(h1.pt);
    if (area(P1) < 0.5 || area(P2) < 0.5) return null; // sliver: not a real cut
    return { parts: [P1, P2], bridge: [h1.pt, h2.pt] };
  }

  function edges(pts) {
    return pts.map(function (p, i) { var q = pts[(i + 1) % pts.length]; return { a: p, b: q }; });
  }
  /**
   * Best small move that makes one of `moving`'s edges flush with a parallel target edge
   * (another piece, or a slab side). Returns {dx, dy, n} or null. tol in inches.
   */
  function edgeSnap(moving, targets, tol, skipNormal) {
    var best = null;
    edges(moving).forEach(function (e) {
      var ex = e.b.x - e.a.x, ey = e.b.y - e.a.y, el = Math.hypot(ex, ey); if (el < 0.5) return;
      ex /= el; ey /= el;
      targets.forEach(function (t) {
        var tx = t.b.x - t.a.x, ty = t.b.y - t.a.y, tl = Math.hypot(tx, ty); if (tl < 0.5) return;
        tx /= tl; ty /= tl;
        if (Math.abs(cross(ex, ey, tx, ty)) > 0.035) return;          // not parallel (~2°)
        var nx = -ty, ny = tx;                                          // target normal
        if (skipNormal && Math.abs(nx * skipNormal.x + ny * skipNormal.y) > 0.9) return;
        var dist = (t.a.x - e.a.x) * nx + (t.a.y - e.a.y) * ny;         // signed gap along normal
        if (Math.abs(dist) > tol) return;
        // edges must overlap along their length
        var s0 = (e.a.x - t.a.x) * tx + (e.a.y - t.a.y) * ty, s1 = (e.b.x - t.a.x) * tx + (e.b.y - t.a.y) * ty;
        if (Math.max(s0, s1) < 0.25 || Math.min(s0, s1) > tl - 0.25) return;
        if (!best || Math.abs(dist) < Math.abs(best.d)) best = { d: dist, dx: nx * dist, dy: ny * dist, n: { x: nx, y: ny } };
      });
    });
    return best;
  }
  /** Angle (mod 90°) of the polygon's longest edge — rotating by -this squares it up. */
  // --- perspective (slab photos) ---------------------------------------------------------
  /** Projective map from the unit square onto quad q = [TL, TR, BR, BL]: f(u, v) -> {x, y}.
   *  Corner (0,0) lands on TL, (1,0) on TR, (1,1) on BR, (0,1) on BL (Heckbert's closed form). */
  function squareToQuad(q) {
    var x0 = q[0].x, y0 = q[0].y, x1 = q[1].x, y1 = q[1].y, x2 = q[2].x, y2 = q[2].y, x3 = q[3].x, y3 = q[3].y;
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var a, b, c = x0, d, e, f = y0, g = 0, h = 0;
    if (Math.abs(dx3) < EPS && Math.abs(dy3) < EPS) { a = x1 - x0; b = x2 - x1; d = y1 - y0; e = y2 - y1; }
    else {
      var den = dx1 * dy2 - dx2 * dy1;
      g = (dx3 * dy2 - dx2 * dy3) / den; h = (dx1 * dy3 - dx3 * dy1) / den;
      a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3;
    }
    var m = [a, b, c, d, e, f, g, h];
    var fn = function (u, v) { var w = g * u + h * v + 1; return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w }; };
    fn.m = m; return fn;
  }
  /** True when TL, TR, BR, BL go round clockwise on screen (y down) without crossing:
   *  the only shape that flattens into a proper, unmirrored rectangle. */
  function quadOk(q) {
    for (var i = 0; i < 4; i++) {
      var a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
      if (cross(b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y) <= EPS) return false;
    }
    return true;
  }

  function mainAngle(pts) {
    var bestL = 0, ang = 0;
    edges(pts).forEach(function (e) { var l = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y); if (l > bestL) { bestL = l; ang = Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x); } });
    return ang;
  }

  return { area: area, centroid: centroid, bbox: bbox, rot: rot, place: place, unplace: unplace, pointIn: pointIn,
    overlaps: overlaps, insideRect: insideRect, splitByLine: splitByLine, edges: edges, edgeSnap: edgeSnap, mainAngle: mainAngle,
    squareToQuad: squareToQuad, quadOk: quadOk };
})();
