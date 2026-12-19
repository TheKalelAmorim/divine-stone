// Keeps looking around (pan / zoom) separate from drawing. Runs after the tool's
// script and listens on #stage in the capture phase, so it sees every canvas
// event first and can keep navigation gestures away from the tool entirely.
//
//   one finger / mouse on empty canvas   Draw tool: draws.  Other tools: pans.
//   two fingers                          pan + pinch zoom. Never draws: anything
//                                        the first finger started is undone.
//   lifting fingers after a pinch        ignored briefly, so the last finger can't draw
//   a tap that barely moves              never creates a shape; on empty space it deselects
//   double-tap, hold and drag            one-handed zoom (like Maps): drag up zooms in, down
//                                        zooms out, around the tapped spot. Never draws.
//   tools folded away (iPhone dock down) MOVE MODE: one finger only pans; nothing is drawn,
//                                        selected or edited (pinch / double-tap zoom still work)
//   trackpad pinch (ctrl + wheel)        zoom.  Two-finger trackpad scroll: pan.
//   mouse wheel                          zoom toward the pointer
(function () {
  var stage = document.getElementById('stage');
  var TAP_SLOP = 8;          // px a tap may wander before it counts as a drag
  var AFTER_PINCH_MS = 250;  // ignore stray single-finger input after a pinch

  var touches = new Map();   // pointerId -> screen point, touch only
  var mode = null;           // null | 'pinch' | 'pan' | 'ignore'
  var last = null;           // previous pinch span
  var down = null;           // the single pointer currently down
  var snapshot = null;       // pieces as they were when that pointer went down
  var quietUntil = 0;
  var lastTap = null;        // {t, x, y}: the last quick one-finger tap, for double-tap-and-drag zoom
  var dz = null;             // the double-tap zoom in progress {id, anchor, ly}
  var DTAP_MS = 320, DTAP_PX = 40, DZ_RATE = 0.005;   // zoom per px of drag: 100px ≈ 1.65× (shared with Layout)
  window.DSC_DZ_RATE = DZ_RATE;

  /** Other modules check this so a pinch never moves or places anything. */
  window.DSC_GESTURE = { busy: function () { return mode === 'pinch' || mode === 'ignore' || mode === 'pan' || mode === 'dzoom'; } };

  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function swallow(e) { e.stopPropagation(); }
  function span() {
    var a = Array.from(touches.values());
    return { mid: { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }, dist: Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y) };
  }
  function panBy(dx, dy) { S.pan.x += dx; S.pan.y += dy; draw(); }

  /** Undo whatever the tool started for the first finger (a draft run, a move, a resize). */
  function abandonToolGesture() {
    if (drag && snapshot && (drag.pc || drag.resize || drag.rotate)) S.pieces = JSON.parse(snapshot);
    drag = null; S.snapHits = null; S.hover = null;
  }

  // Empty canvas where a one-finger drag can safely pan (the tool would do nothing there).
  function canPanFrom(p) {
    if (S.tool === 'rect') return false;
    var w = toWorld(p);
    // Curves: anywhere that isn't a corner / edge to curve moves the view, even over a piece
    if (S.tool === 'curve') return !(window.DSC_CURVES && DSC_CURVES.hits(w, 'touch'));
    if (pieceAt(w)) return false;
    if ((S.tool === 'edge' || S.tool === 'fillet') && edgeAt(w, 100)) return false;
    return S.tool === 'cutout' || S.tool === 'rotate' || S.tool === 'edge' || S.tool === 'fillet';
  }

  stage.addEventListener('pointerdown', function (e) {
    if (e.target !== cv) return;
    var p = pos(e);
    // Tapping away from an open dimension box keeps what was typed (it used to be dropped).
    if (dimCtx && !DSC_LOD.labelAt(S.labels, p, e.pointerType)) commitDimEditor();
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, p);
      if (touches.size >= 2) {
        if (mode !== 'pinch') { abandonToolGesture(); mode = 'pinch'; last = span(); down = null; draw(); }
        e.preventDefault(); swallow(e); return;
      }
      if (Date.now() < quietUntil) { mode = 'ignore'; swallow(e); return; }
      // second tap of a double-tap: hold and drag to zoom (not while drawing a polygon,
      // where a double-tap finishes the shape, nor while typing a dimension)
      var poly = S.tool === 'rect' && S.drawMode === 'poly';
      var onPin = (window.DSC_PREVIEW_HIT || []).some(function (fn) { try { return fn(p); } catch (_) { return false; } });   // a 2nd tap placing a pinned preview
      if (lastTap && !poly && !dimCtx && !onPin && Date.now() - lastTap.t < DTAP_MS && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < DTAP_PX) {
        lastTap = null; mode = 'dzoom'; dz = { id: e.pointerId, anchor: p, ly: p.y }; down = null;
        e.preventDefault(); swallow(e); return;
      }
    }
    if (e.button !== 0) return;
    if (window.DSC_DOCK && DSC_DOCK.moveOnly()) {   // move mode: this finger just moves the view
      mode = 'pan'; down = { id: e.pointerId, x: p.x, y: p.y, lx: p.x, ly: p.y, moved: false, moveOnly: true };
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (e.shiftKey) {   // Shift + drag anywhere just moves the view: no piece or edge is touched
      mode = 'pan'; down = { id: e.pointerId, x: p.x, y: p.y, lx: p.x, ly: p.y, moved: false };
      S.hover = null; cv.style.cursor = 'grabbing'; draw();
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    mode = null;
    snapshot = JSON.stringify(S.pieces);
    var w = toWorld(p);
    down = { id: e.pointerId, x: p.x, y: p.y, lx: p.x, ly: p.y, moved: false,
             pan: canPanFrom(p), empty: !pieceAt(w) && !DSC_LOD.labelAt(S.labels, p, e.pointerType) };
  }, true);

  stage.addEventListener('pointermove', function (e) {
    if (e.target !== cv && !touches.has(e.pointerId) && !(down && down.id === e.pointerId)) return;
    var p = pos(e);
    if (touches.has(e.pointerId)) touches.set(e.pointerId, p);

    if (mode === 'pinch') {
      swallow(e);
      if (touches.size >= 2) {
        var s = span();
        if (last.dist > 0) zoomAt(s.mid, s.dist / last.dist);
        panBy(s.mid.x - last.mid.x, s.mid.y - last.mid.y);
        last = s;
      }
      return;
    }
    if (mode === 'ignore') { swallow(e); return; }
    if (mode === 'dzoom') {
      swallow(e);
      if (dz && e.pointerId === dz.id) { zoomAt(dz.anchor, Math.exp(-(p.y - dz.ly) * DZ_RATE)); dz.ly = p.y; }
      return;
    }
    if (!down && e.shiftKey && e.target === cv) {   // Shift held: nothing lights up, it's a hand
      e.stopImmediatePropagation();
      if (S.hover) { S.hover = null; draw(); }
      cv.style.cursor = 'grab'; return;
    }
    if (!down && !e.shiftKey && cv.style.cursor === 'grab') cv.style.cursor = '';   // Shift let go

    if (!down || e.pointerId !== down.id) return;

    if (!down.moved && Math.hypot(p.x - down.x, p.y - down.y) > TAP_SLOP) down.moved = true;
    if (mode === 'pan') { swallow(e); panBy(p.x - down.lx, p.y - down.ly); }
    else if (down.pan && down.moved && !drag) { mode = 'pan'; cv.style.cursor = 'grabbing'; swallow(e); }
    down.lx = p.x; down.ly = p.y;
  }, true);

  function end(e) {
    var wasTouch = touches.delete(e.pointerId);
    if (mode === 'pinch' || mode === 'ignore') {
      swallow(e);
      if (touches.size === 0) { mode = null; down = null; quietUntil = Date.now() + AFTER_PINCH_MS; refresh(); }
      return;
    }
    if (mode === 'dzoom') { swallow(e); if (touches.size === 0) { mode = null; dz = null; draw(); } return; }   // a view change: nothing to undo
    if (mode === 'pan') {
      swallow(e);
      // in move mode a still tap can start a double-tap-and-drag zoom
      lastTap = down && down.moveOnly && !down.moved && wasTouch ? { t: Date.now(), x: down.x, y: down.y } : null;
      mode = null; down = null; cv.style.cursor = e.shiftKey ? 'grab' : ''; return;
    }
    if (e.type === 'pointercancel') { abandonToolGesture(); down = null; draw(); swallow(e); return; }
    if (down && e.pointerId === down.id) {
      lastTap = wasTouch && !down.moved && e.type === 'pointerup' ? { t: Date.now(), x: down.x, y: down.y } : null;
      if (!down.moved && drag && drag.rect) drag = null;            // a tap is not a shape
      if (!down.moved && down.empty && S.tool === 'rect') S.sel = null; // tap on empty space deselects
      down = null;
    }
    void wasTouch;
  }
  stage.addEventListener('pointerup', end, true);
  stage.addEventListener('pointercancel', end, true);

  // The tool's own two-finger handler only zooms (and can double up with ours).
  ['touchstart', 'touchmove', 'touchend'].forEach(function (type) {
    stage.addEventListener(type, function (e) {
      if (e.target !== cv) return;
      e.stopPropagation();
      // no page scroll, bounce or zoom from the canvas, ever
      if (type === 'touchmove' && e.cancelable) e.preventDefault();
      // Typing a dimension: give the box focus inside the tap so iPhone shows the keyboard.
      if (type === 'touchend') {
        var de = document.getElementById('dimEdit');
        if (de.style.display === 'block' && document.activeElement !== de) de.focus();
      }
    }, { capture: true, passive: false });
  });

  // Move mode: no clicks reach the tool either (nothing gets selected or opened).
  ['click', 'dblclick', 'contextmenu'].forEach(function (t) {
    stage.addEventListener(t, function (e) { if (e.target === cv && (e.shiftKey || (window.DSC_DOCK && DSC_DOCK.moveOnly()))) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  });
  // A tap on the canvas must not steal focus from an open dimension box.
  stage.addEventListener('mousedown', function (e) { if (e.target === cv) e.preventDefault(); }, true);

  // pressing / letting go of Shift over the canvas swaps to the hand and back
  function shiftCursor(e) {
    if (e.key !== 'Shift' || mode === 'pan') return;
    if (e.type === 'keydown') { cv.style.cursor = 'grab'; if (S.hover) { S.hover = null; draw(); } }
    else cv.style.cursor = '';
  }
  // (the outer page often has the keyboard focus, so listen there too)
  [document].concat((function () { try { return window.parent !== window ? [window.parent.document] : []; } catch (_) { return []; } })())
    .forEach(function (d) { d.addEventListener('keydown', shiftCursor, true); d.addEventListener('keyup', shiftCursor, true); });

  stage.addEventListener('wheel', function (e) {
    if (e.target !== cv) return;
    e.preventDefault(); swallow(e);
    var p = pos(e);
    var mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
    // zoom rates are half what they used to be (they felt too fast)
    var PINCH = 0.005, WHEEL = e.deltaMode === 1 ? 0.025 : 0.00075;
    if (e.ctrlKey) zoomAt(p, Math.exp(-e.deltaY * PINCH));            // trackpad pinch
    // plain scrolling zooms, whatever sends it (a wheel's big steps get the gentler wheel rate);
    // moving around is Shift + drag
    else zoomAt(p, Math.exp(-e.deltaY * (mouseWheel ? WHEEL : PINCH)));
  }, { capture: true, passive: false });
})();

// A finger on a thin piece (a 4" backsplash is only ~8 px wide zoomed out) used to land within the
// edge-grab distance of its long sides, so it resized the piece instead of moving it — and the drag
// followed the grid, never the magnet. Inside a piece, an edge is only grabbed when the finger is
// clearly nearer that side than the middle (within 35% of the piece's width there). From outside
// a piece, edges grab as before.
(function () {
  var prev = hoverEdgeAt;
  hoverEdgeAt = function (scr) {
    var hv = prev.apply(this, arguments);
    if (!hv) return hv;
    var pc = S.pieces.find(function (p) { return p.id === hv.pieceId; });
    var w = toWorld(scr);
    if (!pc || !pointIn(w, pc.pts)) return hv;
    var d = pc.pts.map(function (a, i) { return distToSeg(w, a, pc.pts[(i + 1) % pc.pts.length]); }).sort(function (a, b) { return a - b; });
    var mine = distToSeg(w, pc.pts[hv.edge], pc.pts[(hv.edge + 1) % pc.pts.length]);
    return mine <= 0.35 * (d[0] + d[1]) ? hv : null;
  };
})();

// Edge drags (resizing a piece by its edge) used to move in 3" grid steps with no magnet, so an
// edge never landed on its neighbour. Now an edge moves freely (1/16") and snaps to other pieces:
// to a corner lined up with its own end (corner to corner) first, otherwise flush with any edge
// or corner it's lined up with. Moving a whole piece keeps its corner/edge magnet, and when
// nothing is near it now moves freely too instead of jumping on the 3" grid.
(function () {
  function withFine(fn, self, args) {
    window.DSC_FINE = true;
    try { return fn.apply(self, args); } finally { window.DSC_FINE = false; }
  }
  var prevResize = applyResize;
  applyResize = function (pc, d, w) {
    S.snapHits = null;
    var w2 = w;
    if (!d.mag) {
      var P = pc.pts, a = P[d.edge], b = P[(d.edge + 1) % P.length];
      var L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      d.mag = { a: { x: a.x, y: a.y }, e: { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, L: L };
    }
    if (S.magnetMode !== 'off' && !d.chain) {
      var nm = d.nm, m = d.mag, tol = 14 / S.zoom;
      var raw = (w.x - d.start.x) * nm.x + (w.y - d.start.y) * nm.y;
      var best = null, bd = Infinity;
      S.pieces.forEach(function (o) {
        if (o.id === pc.id) return;
        o.pts.forEach(function (v) {
          var t = (v.x - m.a.x) * nm.x + (v.y - m.a.y) * nm.y;   // where the edge would sit to meet v
          var diff = Math.abs(t - raw); if (diff > tol) return;
          var u = (v.x - m.a.x) * m.e.x + (v.y - m.a.y) * m.e.y;
          var corner = Math.abs(u) < tol || Math.abs(u - m.L) < tol;   // lands on the edge's own end
          var score = corner ? diff * 0.4 : diff;
          if (score < bd) { bd = score; best = { t: t, v: v, corner: corner }; }
        });
      });
      if (best) {
        w2 = { x: w.x + nm.x * (best.t - raw), y: w.y + nm.y * (best.t - raw) };
        S.snapHits = best.corner ? { corner: best.v }
          : Math.abs(nm.x) > 0.9 ? { alignX: best.v }
          : Math.abs(nm.y) > 0.9 ? { alignY: best.v } : { vertex: best.v };
      }
    }
    window.DSC_EXACT = w2 !== w;   // snapped: land exactly on it, not the nearest 1/16"
    try { return withFine(prevResize, this, [pc, d, w2]); } finally { window.DSC_EXACT = false; }
  };
  var prevMove = movePieceTo;
  movePieceTo = function () { return withFine(prevMove, this, arguments); };
})();
