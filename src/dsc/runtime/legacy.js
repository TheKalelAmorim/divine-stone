// Older pieces (the sample jobs, and anything saved as a plain rectangle) have
// no centreline "run", so the tool can't resize them by typing a length. Turn
// each straight rectangle into a one-leg run with the same outline, keeping its
// edge profiles, cutouts and name, so its dimension boxes become editable.
(function () {
  var changed = false;
  S.pieces.forEach(function (pc) {
    if (pc.path || !pc.pts || pc.pts.length !== 4) return;
    var xs = pc.pts.map(function (p) { return p.x; }), ys = pc.pts.map(function (p) { return p.y; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    // only axis-aligned rectangles
    var square = pc.pts.every(function (p) { return (p.x === x0 || p.x === x1) && (p.y === y0 || p.y === y1); });
    if (!square || x1 - x0 < 1 || y1 - y0 < 1) return;
    var horiz = x1 - x0 >= y1 - y0;
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    var path = horiz ? [{ x: x0, y: cy }, { x: x1, y: cy }] : [{ x: cx, y: y0 }, { x: cx, y: y1 }];
    var run = buildRun(path, null, horiz ? y1 - y0 : x1 - x0, 1);
    if (!run || run.ok === false) return;

    // carry each edge's profile over by matching edge midpoints
    function mids(pts) { return pts.map(function (p, i) { var q = pts[(i + 1) % pts.length]; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }); }
    var oldMid = mids(pc.pts), newMid = mids(run.pts);
    pc.edged = newMid.map(function (m) {
      var bi = 0, bd = Infinity;
      oldMid.forEach(function (o, i) { var d = Math.hypot(o.x - m.x, o.y - m.y); if (d < bd) { bd = d; bi = i; } });
      return pc.edged ? pc.edged[bi] : false;
    });
    pc.pts = run.pts; pc.path = path; pc.widths = run.widths.slice(); pc.side = run.side; pc.legOf = run.legOf;
    if (run.hA) pc.hA = run.hA.slice();
    if (run.hB) pc.hB = run.hB.slice();
    changed = true;
  });
  if (changed) {
    // start undo history from the converted pieces, not the old shape
    historyStack = []; historyIdx = -1;
    refresh();
  }
})();
