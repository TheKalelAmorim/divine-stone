// Slab & Layout data. Saved inside the job's drawing (data.layout, see DSC_BRIDGE).
//
//   slabs   [{id, name, w, h, material, thick, img, crop, src, quad, rot, tone, flipX, flipY}]
//                                          inches; material = Quartz / Quartzite / Marble / Granite /
//                                          Porcelain; thick = thickness in mm (6, 12, 20, 30);
//                                          img = key into images (shared by duplicates);
//                                          flipX / flipY mirror the photo (for bookmatching).
//                                          From the Slab Squarer (squarer.js): img is the squared-up,
//                                          toned photo; src the original, quad its corners on it,
//                                          rot which side is the top, tone the adjustments.
//   toneRef  slab id                       the slab others match their tone to (null = the one before)
//                                          A straightened photo keeps its original as src and the
//                                          slab's four corners on it as quad (see crop.js); img is
//                                          then the flattened, straight-on copy.
//   images  {key: dataURL}                slab photos, shrunk to ≤1600px before storing
//   seams   {pieceId: [{a, b}]}            seam strokes in the piece's own frame (see frame())
//   place   {partKey: {slab, x, y, ang}}  where each part sits: slab id (missing / null = not placed yet), centre, angle
//
// A "part" is a piece, or one side of a seam. Seams live here, in the layout: the drawing
// and its square footage are unchanged; seamed pieces are simply nested as separate parts.
window.DSC_LAYOUT = (function () {
  var G = DSC_GEOM, uid = 0;
  var L = normalize(window.DSC_INIT && window.DSC_INIT.layout);
  var listeners = [];

  function normalize(raw) {
    var l = raw && typeof raw === 'object' ? raw : {};
    l.slabs = Array.isArray(l.slabs) ? l.slabs : [];
    l.images = l.images && typeof l.images === 'object' ? l.images : {};
    l.seams = l.seams && typeof l.seams === 'object' ? l.seams : {};
    l.place = l.place && typeof l.place === 'object' ? l.place : {};
    l.toneRef = l.toneRef || null;
    l.slabs.forEach(function (s) { var n = +String(s.id).replace(/\D/g, ''); if (n >= uid) uid = n + 1; });
    return l;
  }
  function id(prefix) { return prefix + (uid++); }
  function changed(persist) { if (persist !== false) record(); listeners.forEach(function (f) { f(); }); if (persist !== false) save(); }

  // --- undo / redo -----------------------------------------------------------------------
  // Each saved change (not every frame of a drag) is one step. Photos are shared by key and
  // never edited in place, so steps only hold slabs, seams and placements.
  var past = [], future = [], last = snap();
  function snap() { return JSON.stringify({ slabs: L.slabs, seams: L.seams, place: L.place }); }
  function record() {
    var now = snap(); if (now === last) return;
    past.push(last); if (past.length > 100) past.shift();
    future = []; last = now;
  }
  function restore(json) {
    var d = JSON.parse(json); L.slabs = d.slabs; L.seams = d.seams; L.place = d.place; last = json;
    listeners.forEach(function (f) { f(); }); save();
  }
  function undo() { if (!past.length) return false; future.push(last); restore(past.pop()); return true; }
  function redo() { if (!future.length) return false; past.push(last); restore(future.pop()); return true; }

  // --- pieces -> parts ---------------------------------------------------------------
  /** A piece's own frame: its centroid and rotation, so seams follow when it moves or turns. */
  function frame(pc) { return { c: G.centroid(pc.pts), rot: pc.rot || 0 }; }
  function toPiece(pc, p) { var f = frame(pc); return G.rot({ x: p.x - f.c.x, y: p.y - f.c.y }, -f.rot); }
  function fromPiece(pc, p) { var f = frame(pc), r = G.rot(p, f.rot); return { x: r.x + f.c.x, y: r.y + f.c.y }; }

  /**
   * Seams a mitered piece (an apron, or a waterfall) gets from its top: where a seam on the top
   * crosses the edge the piece hangs from, the piece is cut at that same spot, straight across
   * (perpendicular to the edge), so the seam runs on down its face. Worked out every time, so
   * they follow the top's seams as they're moved or removed. Backsplashes aren't mitered: none.
   */
  function inheritedSeams(pc) {
    var mo = pc.miterOf; if (!mo || pc.role === 'backsplash') return [];
    var top = S.pieces.find(function (p) { return p.id === mo.pieceId; }); if (!top || !top.pts[mo.edge]) return [];
    var A = top.pts[mo.edge], B = top.pts[(mo.edge + 1) % top.pts.length], ex = B.x - A.x, ey = B.y - A.y, EL = Math.hypot(ex, ey);
    if (EL < 0.01) return [];
    var out = [];
    cut(top).lines.forEach(function (l) {
      // where the seam's line meets the edge (within the edge, not at its very ends)
      var dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, den = ex * dy - ey * dx;
      if (Math.abs(den) < 1e-9) return;
      var t = ((l.a.x - A.x) * dy - (l.a.y - A.y) * dx) / den, u = ((l.a.x - A.x) * ey - (l.a.y - A.y) * ex) / den;
      if (t <= 0.01 || t >= 0.99 || u < -0.02 || u > 1.02) return;
      var X = { x: A.x + ex * t, y: A.y + ey * t }, n = { x: -ey / EL, y: ex / EL }, FAR = 400;
      out.push({ a: { x: X.x - n.x * FAR, y: X.y - n.y * FAR }, b: { x: X.x + n.x * FAR, y: X.y + n.y * FAR } });
    });
    return out;
  }
  /** Split a piece by its seams (its own, then any it gets from its top). Returns polygons
   *  (drawing coords) + seam segments; inherited ones have i < 0 (they can't be moved here). */
  function cut(pc) {
    var polys = [pc.pts.map(function (p) { return { x: p.x, y: p.y }; })], lines = [];
    var own = (L.seams[pc.id] || []).map(function (sm, idx) { return { a: fromPiece(pc, sm.a), b: fromPiece(pc, sm.b), i: idx }; });
    var got = inheritedSeams(pc).map(function (sm, k) { return { a: sm.a, b: sm.b, i: -1 - k }; });
    own.concat(got).forEach(function (sm) {
      var idx = sm.i, a = sm.a, b = sm.b, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      var i = polys.findIndex(function (P) { return G.pointIn(m, P); });
      if (i < 0) i = 0;
      var r = G.splitByLine(polys[i], a, b);
      if (!r) return;
      polys.splice(i, 1, r.parts[0], r.parts[1]);
      lines.push({ i: idx, a: r.bridge[0], b: r.bridge[1] });
    });
    return { polys: polys, lines: lines };
  }
  function parts() {
    var out = [];
    S.pieces.forEach(function (pc) {
      var polys = cut(pc).polys;
      // stable order: along the piece's own x, then y
      var keyed = polys.map(function (P) { var c = G.centroid(P); return { P: P, c: c, l: toPiece(pc, c) }; });
      keyed.sort(function (a, b) { return Math.abs(a.l.x - b.l.x) > 0.5 ? a.l.x - b.l.x : a.l.y - b.l.y; });
      keyed.forEach(function (k, i) {
        out.push({ key: pc.id + ':' + i + '/' + keyed.length, pieceId: pc.id, name: pc.name + (keyed.length > 1 ? ' · ' + (i + 1) + '/' + keyed.length : ''),
          pts: k.P, c: k.c, area: G.area(k.P) });
      });
    });
    return out;
  }

  // --- placement -----------------------------------------------------------------------
  function slab(id) { return L.slabs.find(function (s) { return s.id === id; }) || null; }
  function placement(part) { return L.place[part.key] || null; }
  function setPlacement(key, pl) { L.place[key] = pl; changed(); }
  /** The part's outline in slab coordinates (or sheet coordinates while being dragged). */
  function placedPts(part, pl) {
    pl = pl || placement(part);
    if (!pl) return null;
    return part.pts.map(function (p) { return G.place(p, part.c, pl.ang, { x: pl.x, y: pl.y }); });
  }
  function slabParts(slabId, list) {
    return (list || parts()).filter(function (p) { var pl = placement(p); return pl && pl.slab === slabId; });
  }

  // --- slabs ---------------------------------------------------------------------------
  function defaultSize() { return { w: +($('slabW') && $('slabW').value) || 126, h: +($('slabH') && $('slabH').value) || 63 }; }
  var MATERIALS = ['Quartz', 'Quartzite', 'Marble', 'Granite', 'Porcelain'];
  /** New slabs start with the job's material and thickness (sent by the app, see chrome.js). */
  function defaultStone() {
    var j = window.DSC_STONE || {}, t = MATERIALS.indexOf(j.type) >= 0 ? j.type : j.type === 'Neolith' || j.type === 'Dekton' ? 'Porcelain' : 'Quartz';
    return { material: t, thick: [6, 12, 20, 30].indexOf(+j.mm) >= 0 ? +j.mm : t === 'Porcelain' ? 12 : 30 };
  }
  function addSlab(o) {
    o = o || {};
    var d = defaultSize(), st = defaultStone();
    var s = { id: id('s'), name: o.name || 'Slab ' + (L.slabs.length + 1), w: o.w || d.w, h: o.h || d.h,
      material: o.material || st.material, thick: o.thick || st.thick, img: o.img || null };
    ['crop', 'src', 'quad', 'rot', 'tone', 'flipX', 'flipY'].forEach(function (k) { if (o[k] != null) s[k] = o[k]; });   // a photo from the squarer
    L.slabs.push(s); changed(); return s;
  }
  /** Same as slab s (size, material, thickness, photo and how it's framed / flipped), but empty. */
  function likeSlab(s) {
    if (!s) return addSlabData({});
    return { id: id('s'), name: 'Slab ' + (L.slabs.length + 1), w: s.w, h: s.h, material: s.material, thick: s.thick, img: s.img || null,
      crop: s.crop ? Object.assign({}, s.crop) : null, src: s.src || null, quad: s.quad ? s.quad.map(function (p) { return { x: p.x, y: p.y }; }) : null,
      rot: s.rot || 0, tone: s.tone ? JSON.parse(JSON.stringify(s.tone)) : null, flipX: !!s.flipX, flipY: !!s.flipY };   // same photo, stored once
  }
  function addSlabData() { var d = defaultSize(), st = defaultStone(); return { id: id('s'), name: 'Slab ' + (L.slabs.length + 1), w: d.w, h: d.h, material: st.material, thick: st.thick, img: null }; }
  function duplicateSlab(sid) {
    var s = slab(sid); if (!s) return null;
    var copy = likeSlab(s);   // a new, blank slab: no pieces come with it
    L.slabs.splice(L.slabs.indexOf(s) + 1, 0, copy); changed(); return copy;
  }
  /** Take every part off a slab (they go back to unplaced). Returns how many. */
  function clearSlab(sid) {
    var n = 0;
    Object.keys(L.place).forEach(function (k) { if (L.place[k] && L.place[k].slab === sid) { delete L.place[k]; n++; } });
    if (n) changed();
    return n;
  }
  function unplace(key) { if (L.place[key]) { delete L.place[key]; changed(); } }
  /** Whether a part has a free spot on a slab (nothing changes). */
  function canFit(part, sid) {
    var s = slab(sid); if (!s) return false;
    var base = -G.mainAngle(part.pts);
    return !!findSpot(part, s, [base, base + Math.PI / 2], 0.5, parts());
  }
  /** Put one part on a slab: the first free spot (square to the slab), else the middle (shown red). */
  function placeOn(part, sid) {
    var s = slab(sid); if (!s) return null;
    var base = -G.mainAngle(part.pts), spot = findSpot(part, s, [base, base + Math.PI / 2], 0.5, parts());
    var fits = !!spot;
    if (!spot) spot = { x: s.w / 2, y: s.h / 2, ang: base };
    L.place[part.key] = { slab: s.id, x: spot.x, y: spot.y, ang: spot.ang }; changed();
    return { fits: fits };
  }
  function updateSlab(sid, patch) {
    var s = slab(sid); if (!s) return;
    var resized = (patch.w && patch.w !== s.w) || (patch.h && patch.h !== s.h);
    Object.assign(s, patch);
    if (resized && s.crop) s.crop = refitCrop(s.crop, s.w / s.h);
    changed();
  }

  // --- slab photo framing ----------------------------------------------------------------
  // crop = {x, y, w, h, iw, ih}: the part of the photo (fractions of its width/height) that
  // fills the slab; iw/ih are the photo's pixel size. No crop = the whole photo, stretched.
  /** Largest centred frame with the slab's shape: the starting point after a photo is added. */
  function coverCrop(iw, ih, aspect) {
    var w = 1, h = (iw / ih) / aspect;           // frame as wide as the photo
    if (h > 1) { w = 1 / h; h = 1; }             // too tall: as tall as the photo instead
    return { x: (1 - w) / 2, y: (1 - h) / 2, w: w, h: h, iw: iw, ih: ih };
  }
  /** Same centre and width, new shape (after the slab's size is edited). */
  function refitCrop(c, aspect) {
    var cx = c.x + c.w / 2, cy = c.y + c.h / 2, w = c.w, h = w * (c.iw / c.ih) / aspect;
    if (h > 1) { w = w / h; h = 1; }
    return clampCrop({ x: cx - w / 2, y: cy - h / 2, w: w, h: h, iw: c.iw, ih: c.ih });
  }
  function clampCrop(c) {
    c.w = Math.min(1, c.w); c.h = Math.min(1, c.h);
    c.x = Math.max(0, Math.min(1 - c.w, c.x)); c.y = Math.max(0, Math.min(1 - c.h, c.y));
    return c;
  }
  /** Source rectangle in photo pixels for drawImage(img, sx, sy, sw, sh, ...). */
  function srcRect(s, im) {
    var c = s.crop, W = im.naturalWidth, H = im.naturalHeight;
    return c ? [c.x * W, c.y * H, c.w * W, c.h * H] : [0, 0, W, H];
  }
  function removeSlab(sid) {
    L.slabs = L.slabs.filter(function (s) { return s.id !== sid; });
    Object.keys(L.place).forEach(function (k) { if (L.place[k].slab === sid) delete L.place[k]; }); // its parts go back to unplaced
    changed();
  }
  function addImage(dataUrl) { var k = id('img'); L.images[k] = dataUrl; return k; }

  // --- seams ---------------------------------------------------------------------------
  function pieceParts(pieceId) { return parts().filter(function (p) { return p.pieceId === pieceId; }); }
  /**
   * After a seam is added or removed, the piece's parts change. Keep each new part exactly
   * where its parent sat (same slab, same turn) so seaming on the slab doesn't scatter pieces.
   */
  function carryPlacements(pieceId, before) {
    Object.keys(L.place).forEach(function (k) { if (k.split(':')[0] === String(pieceId)) delete L.place[k]; });
    pieceParts(pieceId).forEach(function (np) {
      var from = before.find(function (op) { return op.pl && G.pointIn(np.c, op.pts); });
      if (!from) return;
      var at = G.place(np.c, from.c, from.pl.ang, from.pl);
      L.place[np.key] = { slab: from.pl.slab, x: at.x, y: at.y, ang: from.pl.ang };
    });
  }
  function snapshot(pieceId) { return pieceParts(pieceId).map(function (p) { return { pts: p.pts, c: p.c, pl: placement(p) }; }); }
  /** Mitered pieces hanging from a top: their parts change when the top's seams do. */
  function mitered(pieceId) { return S.pieces.filter(function (p) { return p.miterOf && p.miterOf.pieceId === pieceId && p.role !== 'backsplash'; }); }
  function kidsBefore(pieceId) { return mitered(pieceId).map(function (k) { return { id: k.id, snap: snapshot(k.id) }; }); }
  function carryKids(list) { list.forEach(function (k) { carryPlacements(k.id, k.snap); }); }
  /** a, b in drawing coords (the seam line runs through both). False if it doesn't cut the piece. */
  function addSeam(pc, a, b) {
    var before = snapshot(pc.id), count = before.length, kids = kidsBefore(pc.id);
    (L.seams[pc.id] = L.seams[pc.id] || []).push({ a: toPiece(pc, a), b: toPiece(pc, b) });
    if (cut(pc).polys.length === count) { L.seams[pc.id].pop(); if (!L.seams[pc.id].length) delete L.seams[pc.id]; return false; }
    carryPlacements(pc.id, before); carryKids(kids); changed(); return true;
  }
  function removeSeam(pieceId, i) {
    var list = L.seams[pieceId]; if (!list) return;
    var before = snapshot(pieceId), kids = kidsBefore(pieceId);
    list.splice(i, 1); if (!list.length) delete L.seams[pieceId];
    carryPlacements(pieceId, before); carryKids(kids); changed();
  }
  function seamLines(pc) { return cut(pc).lines; }
  /** Replace seam i with a new stroke (drawing coords), keeping parts where they sit. */
  function moveSeam(pc, i, a, b, before) {
    var list = L.seams[pc.id]; if (!list || !list[i]) return false;
    var old = list[i], count = (before || snapshot(pc.id)).length, kids = kidsBefore(pc.id);
    list[i] = { a: toPiece(pc, a), b: toPiece(pc, b) };
    if (cut(pc).polys.length !== count) { list[i] = old; return false; }
    carryPlacements(pc.id, before || snapshot(pc.id)); carryKids(kids); changed(false); return true;
  }

  // --- auto-nest -----------------------------------------------------------------------
  /**
   * Place every unplaced part onto the slabs: square each part up (0° or 90°), then scan each
   * slab bottom-left for the first spot that fits without overlapping. Adds slabs if needed.
   */
  function autoNest(gap) {
    gap = gap == null ? 0.5 : gap;
    var all = parts(), todo = all.filter(function (p) { var pl = placement(p); return !pl || !pl.slab || !slab(pl.slab); });
    todo.sort(function (a, b) { return b.area - a.area; });
    var placedCount = 0;
    todo.forEach(function (part) {
      var base = -G.mainAngle(part.pts), tries = [base, base + Math.PI / 2];
      for (var attempt = 0; attempt < 2; attempt++) {
        for (var si = 0; si < L.slabs.length; si++) {
          var s = L.slabs[si], spot = findSpot(part, s, tries, gap, all);
          if (spot) { L.place[part.key] = { slab: s.id, x: spot.x, y: spot.y, ang: spot.ang }; placedCount++; return; }
        }
        if (attempt === 0 && L.slabs.length < 12) {      // nowhere fits: add a slab like the last one
          L.slabs.push(likeSlab(L.slabs[L.slabs.length - 1]));
        }
      }
    });
    changed();
    return { placed: placedCount, left: todo.length - placedCount };
  }
  function findSpot(part, s, angles, gap, all) {
    var others = slabParts(s.id, all).filter(function (p) { return p.key !== part.key; }).map(function (p) { return placedPts(p); });
    for (var ai = 0; ai < angles.length; ai++) {
      var ang = angles[ai], shape = part.pts.map(function (p) { return G.place(p, part.c, ang, { x: 0, y: 0 }); }), bb = G.bbox(shape);
      if (bb.w > s.w + 0.01 || bb.h > s.h + 0.01) continue;
      for (var y = -bb.y0; y + bb.y1 <= s.h + 0.01; y += 1) {
        for (var x = -bb.x0; x + bb.x1 <= s.w + 0.01; x += 1) {
          var P = shape.map(function (p) { return { x: p.x + x, y: p.y + y }; });
          if (others.every(function (O) { return clearOf(P, O, gap); })) return { x: x, y: y, ang: ang };
        }
      }
    }
    return null;
  }
  /** P doesn't overlap O, and keeps a blade gap where their boxes are apart
   *  (shapes that interlock, like an L around an island, only need to not overlap). */
  function clearOf(P, O, gap) {
    if (G.overlaps(P, O)) return false;
    var a = G.bbox(P), b = G.bbox(O);
    var boxesApart = a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;
    if (!boxesApart) return true;
    return a.x1 + gap <= b.x0 || b.x1 + gap <= a.x0 || a.y1 + gap <= b.y0 || b.y1 + gap <= a.y0;
  }

  // --- checks & summary ----------------------------------------------------------------
  /** Parts that hang off their slab or overlap another part. */
  function problems(list) {
    list = list || parts();
    var bad = {};
    L.slabs.forEach(function (s) {
      var on = slabParts(s.id, list), P = on.map(function (p) { return placedPts(p); });
      on.forEach(function (p, i) {
        if (!G.insideRect(P[i], s.w, s.h)) bad[p.key] = 'Hangs off ' + s.name;
        for (var j = i + 1; j < on.length; j++) if (G.overlaps(P[i], P[j])) { bad[p.key] = bad[on[j].key] = 'Overlaps another piece'; }
      });
    });
    return bad;
  }
  function stats(list) {
    list = list || parts();
    var used = L.slabs.filter(function (s) { return slabParts(s.id, list).length; });
    var partArea = list.filter(function (p) { var pl = placement(p); return pl && pl.slab && slab(pl.slab); }).reduce(function (t, p) { return t + p.area; }, 0);
    var slabArea = used.reduce(function (t, s) { return t + s.w * s.h; }, 0);
    return { slabs: L.slabs.length, used: used.length, placed: list.length - list.filter(function (p) { var pl = placement(p); return !pl || !pl.slab || !slab(pl.slab); }).length,
      total: list.length, yieldPct: slabArea ? Math.round(partArea / slabArea * 100) : 0 };
  }

  /** What gets saved: only photos still used by a slab (and the originals of straightened ones). */
  function serialize() {
    var keep = {}; L.slabs.forEach(function (s) { [s.img, s.src].forEach(function (k) { if (k && L.images[k]) keep[k] = L.images[k]; }); });
    var live = {}; parts().forEach(function (p) { if (L.place[p.key]) live[p.key] = L.place[p.key]; });
    return { slabs: L.slabs, images: keep, seams: L.seams, place: live, toneRef: slab(L.toneRef) ? L.toneRef : null };
  }

  return {
    data: L, parts: parts, placement: placement, setPlacement: setPlacement, placedPts: placedPts, slab: slab, slabParts: slabParts,
    addSlab: addSlab, duplicateSlab: duplicateSlab, clearSlab: clearSlab, unplace: unplace, placeOn: placeOn, canFit: canFit, MATERIALS: MATERIALS, updateSlab: updateSlab, removeSlab: removeSlab, addImage: addImage,
    addSeam: addSeam, removeSeam: removeSeam, seamLines: seamLines, autoNest: autoNest, problems: problems, stats: stats,
    serialize: serialize, onChange: function (f) { listeners.push(f); }, changed: changed,
    undo: undo, redo: redo, canUndo: function () { return past.length > 0; }, canRedo: function () { return future.length > 0; },
    moveSeam: moveSeam, snapshot: snapshot, coverCrop: coverCrop, clampCrop: clampCrop, srcRect: srcRect,
    toPiece: toPiece, fromPiece: fromPiece,
    /** Slabs with at least one part on them — what the app prices when a layout exists. */
    slabCount: function () { return stats().used; },
    firstSlabSize: function () { var s = L.slabs[0]; return s ? [s.w, s.h] : null; },
  };
})();
