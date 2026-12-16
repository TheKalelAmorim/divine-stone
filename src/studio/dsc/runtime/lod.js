// Level of detail for the drawing. Loaded before the tool's own script; the
// tool calls these from the spots changed in patches.ts. Everything reads the
// tool's globals (S, ctx, css) at draw time.
//
//   zoomed in  -> full-size labels on every edge, piece name + area
//   zoomed out -> smaller labels, only on edges long enough to hold one, and
//                 piece text only when it fits inside the piece
window.DSC_LOD = (function () {
  var FAMILY = 'Inter, system-ui, sans-serif';
  var FULL_ZOOM = 1.6; // px per inch at which labels are full size

  function k() { return Math.max(0.72, Math.min(1, S.zoom / FULL_ZOOM)); }
  function font(weight, px) { return weight + ' ' + (Math.round(px * k() * 10) / 10) + 'px ' + FAMILY; }
  function box(px) { return Math.round(px * k()); }

  return {
    k: k, font: font, box: box,

    /** Edges shorter than this (screen px) get no dimension label. */
    minEdgePx: function () {
      var t = Math.max(0, Math.min(1, (FULL_ZOOM - S.zoom) / 0.9));
      return 26 + 40 * t;
    },

    /** A dimension label shows only if its edge is comfortably longer than the label. */
    edgeHasRoom: function (lenIn, labelPx) { return lenIn * S.zoom >= labelPx * 1.6; },

    /** Width arrows (drawn inside the band) need the band to be ~3 labels thick. */
    minBandPx: function () { return Math.max(34, 3 * box(19)); },

    /** Only Bumps keeps piece sizes locked (it has its own gap editor). */
    sizesLocked: function () { return S.tool === 'bump'; },

    /** Dimension box under a tap. Fingers get a few px of slack around the box. */
    labelAt: function (labels, scr, pointerType) {
      var pad = pointerType === 'touch' ? 8 : 0, best = null, bd = Infinity;
      labels.forEach(function (b) {
        if (scr.x < b.x - pad || scr.x > b.x + b.w + pad || scr.y < b.y - pad || scr.y > b.y + b.h + pad) return;
        var d = Math.hypot(scr.x - (b.x + b.w / 2), scr.y - (b.y + b.h / 2));
        if (d < bd) { bd = d; best = b; }
      });
      return best;
    },

    /** Piece name and area, drawn only if they fit inside the piece's outline box. */
    pieceLabel: function (name, area, pts, cx, cy, marks) {
      var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
      var w = Math.max.apply(null, xs) - Math.min.apply(null, xs);
      var h = Math.max.apply(null, ys) - Math.min.apply(null, ys);
      if (Math.min(w, h) < 16) return;
      var kk = k();
      ctx.font = font(600, 13); var nw = ctx.measureText(name).width;
      ctx.font = font(500, 12); var aw = ctx.measureText(area).width;
      // lay text along the piece's long side
      var vertical = h > w * 1.4 && nw > w * 0.9;
      var along = vertical ? h : w, across = vertical ? w : h;
      var showName = nw < along * 0.9 && across >= 16 * kk;
      var showArea = showName && aw < along * 0.9 && across >= 38 * kk;
      if (!showName) return;
      var gap = showArea ? 8 * kk : 0;
      // Step the text off any cutout marker (sink, cooktop...) it would cover.
      var tw = Math.max(nw, showArea ? aw : 0) / 2 + 12 * kk, th = (showArea ? 22 : 10) * kk + 12 * kk;
      // Candidate spots: centre, then across the piece, then sliding along it.
      var acrossRoom = Math.max(0, (across - th) / 2), alongRoom = Math.max(0, along / 2 - tw);
      var cands = [[0, 0], [0, th + 4], [0, -(th + 4)], [tw + 16, 0], [-(tw + 16), 0], [along / 4, 0], [-along / 4, 0]]
        .filter(function (c) { return Math.abs(c[1]) <= acrossRoom && Math.abs(c[0]) <= alongRoom; });
      function at(c) { return vertical ? { x: cx + c[1], y: cy - c[0] } : { x: cx + c[0], y: cy + c[1] }; }
      function clear(c) {
        var o = at(c);
        return !(marks || []).some(function (m) {
          var dx = Math.abs(m.x - o.x), dy = Math.abs(m.y - o.y), hw = m.hw || 0, hh = m.hh || 0;
          return vertical ? (dx < th / 2 + hw && dy < tw + hh) : (dx < tw + hw && dy < th / 2 + hh);
        });
      }
      var spot = cands.find(clear);
      if (!spot && showArea) { showArea = false; gap = 0; th = 22 * kk; spot = cands.find(clear); }
      if (!spot) return; // no clear spot at this zoom: the marker wins, the name returns when zoomed in
      var o = at(spot);
      ctx.save();
      ctx.translate(o.x, o.y);
      if (vertical) ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = font(600, 13); ctx.fillStyle = css('--ink'); ctx.fillText(name, 0, -gap);
      if (showArea) { ctx.font = font(500, 12); ctx.fillStyle = css('--muted'); ctx.fillText(area, 0, gap + 1); }
      ctx.restore();
    },
  };
})();
