// Slab & Layout workspace (replaces the tool's old Slab Layout view).
//
//   Sheet (left / top):  slabs stacked top to bottom with their photos, an "Unplaced" tray, and every part.
//                        Drag parts onto slabs (edges snap flush to slab sides and other
//                        parts), turn them with the ↻ handle (snaps square), seam them (seamTool.js).
// Slab sizes are in inches only. Slab photos are framed with crop.js.
//   Preview drawer:      the job assembled as drawn, each part showing the exact patch of slab
//                        photo it was placed on, for checking vein flow. Tucked away under a
//                        handle above the tools: swipe up once for a 50/50 split, again for full
//                        screen; swipe down to step back. Pinch to look closer; it snaps back.
//   Tools:               where the Draw tools are (bottom bar on iPhone, left rail on iPad).
//
// Cutouts (sinks, cooktops…) show as holes in the parts, so seams can run through them.
// Gestures: one finger on a part moves it, on empty space pans; two fingers pan + zoom;
// double-tap, hold and drag up / down zooms in / out (one-handed, like Maps).
// On the sheet: Fit (bottom left) and Undo / Redo (bottom right), as on the drawing.
(function () {
  var M = DSC_LAYOUT, G = DSC_GEOM;
  var $ = function (id) { return document.getElementById(id); };
  var GAP = 14;                    // inches between slabs on the sheet
  var SNAP_PX = 12, ROT_SNAP = 4 * Math.PI / 180;

  // ---------- DOM ----------
  var root = document.createElement('div');
  root.id = 'lw';
  root.innerHTML =
    '<div class="lwMain">' +
      '<div class="lwSheet" id="lwSheet"><canvas id="lwCv"></canvas>' +
        '<div id="lwStatus"></div><div id="lwToast"></div><div id="lwPanel"></div>' +
        '<button type="button" id="lwSeamDel">Remove seam</button>' +
        '<div class="lwView lwFitCtl"><button type="button" id="lwFit" aria-label="Fit everything on screen"></button></div>' +
      '</div>' +
      '<div class="lwDrawer" id="lwDrawer">' +
        '<div id="lwHandle" role="button" tabindex="0"><span class="lwGrip"></span><span id="lwHandleTxt"></span></div>' +
        '<div class="lwPrev" id="lwPrev"><canvas id="lwPv"></canvas></div>' +
      '</div>' +
    '</div>' +
    '<div class="lwTools" id="lwTools">' +
      '<div class="lwToolRow" role="group" aria-label="Layout tools">' +
        '<button type="button" data-mode="move" class="on">Move</button><button type="button" data-mode="seam">Seam</button>' +
        '<button type="button" id="lwAddSlab">+ Slab</button><button type="button" id="lwNest">Auto-nest</button>' +
        '<button type="button" id="lwBack" class="lwBack">← Drawing</button>' +
      '</div>' +
      '<div class="lwSubRow lwSeamSeg" role="group" aria-label="Seam type"><span class="subOf">Seam ›</span>' +
        '<button type="button" data-sub="square" class="on">90° / corner</button><button type="button" data-sub="free">Free</button></div>' +
    '</div>' +
    '<input type="file" id="lwFile" accept="image/*" hidden>';
  document.body.appendChild(root);
  // Fit button: same icon as the drawing's; Undo / Redo from chrome.js (shared with the drawing)
  $('lwFit').innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span>Fit</span>';
  if (window.DSC_HIST) { var hist = DSC_HIST.make(); hist.classList.add('lwView', 'lwHist'); $('lwSheet').appendChild(hist); }
  var cvs = $('lwCv'), c2 = cvs.getContext('2d'), pv = $('lwPv'), p2 = pv.getContext('2d'), sheet = $('lwSheet');

  // ---------- state ----------
  var view = { z: 3, px: 40, py: 40 };
  var mode = 'move', selPart = null, selSlab = null, drag = null, seamPointer = null;
  var SEAM = window.DSC_SEAM_TOOL;   // loaded after this file; looked up when first used
  var origins = {};                // slab id -> sheet origin {x, y}
  var images = {};                 // image key -> HTMLImageElement
  var touches = new Map(), pinch = null, lastTap = null;
  var isOpen = false;
  var KEY_DRAWER = 'dsc-lw-drawer';
  var drawer = 0;                  // preview drawer: 0 tucked, 1 half, 2 full screen
  var pvz = { k: 1, x: 0, y: 0 };  // preview zoom (pinch); snaps back to 1 when released

  function img(key) {
    if (!key || !M.data.images[key]) return null;
    if (!images[key]) { var im = new Image(); im.onload = render; im.src = M.data.images[key]; images[key] = im; }
    return images[key].complete && images[key].naturalWidth ? images[key] : null;
  }
  function toS(p) { return { x: p.x * view.z + view.px, y: p.y * view.z + view.py }; }
  function toW(s) { return { x: (s.x - view.px) / view.z, y: (s.y - view.py) / view.z }; }
  function seamTool() { return SEAM || (SEAM = window.DSC_SEAM_TOOL); }
  /** Slab sizes: inches only, e.g. 126" or 63.5". */
  function inches(v) { return (Math.round(v * 100) / 100) + '"'; }
  function pos(e, el) { var r = (el || cvs).getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  // ---------- arrangement on the sheet ----------
  /** Slabs stack top to bottom, one under the other (room above each for its name). */
  function arrange() {
    origins = {};
    var y = 0;
    M.data.slabs.forEach(function (s) { origins[s.id] = { x: 0, y: y }; y += s.h + GAP; });
  }
  /** Tap target for a slab's name label above it, so a slab covered in pieces can still be edited. */
  function slabLabel(s) { return s.name + ' · ' + inches(s.w) + ' × ' + inches(s.h) + '  ✎'; }
  function slabLabelAt(sp) {
    c2.font = '600 12px Inter, system-ui, sans-serif';
    return M.data.slabs.find(function (s) {   // just the label text, so strokes near a slab edge still work
      var a = toS(origins[s.id]), w = c2.measureText(slabLabel(s)).width + 10;
      return sp.x >= a.x - 6 && sp.x <= a.x + w && sp.y >= a.y - 22 && sp.y <= a.y - 1;
    }) || null;
  }
  /** Part outline on the sheet (absolute), from its placement. */
  function sheetPts(part, pl) {
    pl = pl || M.placement(part);
    var pts = M.placedPts(part, pl); if (!pts) return null;
    var o = pl.slab && origins[pl.slab];
    return o ? pts.map(function (p) { return { x: p.x + o.x, y: p.y + o.y }; }) : pts;
  }
  /** Give tray parts a spot above the slabs the first time they're seen. */
  function seatUnplaced(list) {
    var x = 0;
    list.forEach(function (p) {
      var pl = M.placement(p);
      if (pl && (!pl.slab || M.slab(pl.slab))) { if (!pl.slab) { var b = G.bbox(sheetPts(p)); x = Math.max(x, b.x1 + 4); } return; }
    });
    list.forEach(function (p) {
      var pl = M.placement(p);
      if (pl && (!pl.slab || M.slab(pl.slab))) return;
      var ang = -G.mainAngle(p.pts), shape = p.pts.map(function (q) { return G.place(q, p.c, ang, { x: 0, y: 0 }); }), bb = G.bbox(shape);
      M.data.place[p.key] = { slab: null, x: x - bb.x0, y: -GAP - bb.y1, ang: ang };
      x += bb.w + 4;
    });   // saved with the next change; no re-render needed
  }
  function slabAt(w) {
    return M.data.slabs.find(function (s) { var o = origins[s.id]; return w.x >= o.x && w.y >= o.y && w.x <= o.x + s.w && w.y <= o.y + s.h; }) || null;
  }

  // ---------- rendering: sheet ----------
  function sizeCanvas(c, ctx) {
    var r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    var W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: r.width, h: r.height };
  }
  function polyPath(ctx, pts, f) {
    ctx.beginPath(); pts.forEach(function (p, i) { var s = f ? f(p) : p; i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.closePath();
  }
  function render() {
    if (!isOpen) return;
    var size = sizeCanvas(cvs, c2);
    c2.fillStyle = '#F1F5F9'; c2.fillRect(0, 0, size.w, size.h);
    arrange();
    var list = M.parts(); seatUnplaced(list);
    var bad = M.problems(list);

    // tray
    var tray = list.filter(function (p) { var pl = M.placement(p); return pl && !pl.slab; });
    if (tray.length) {
      var tb = G.bbox([].concat.apply([], tray.map(function (p) { return sheetPts(p); })));
      var a = toS({ x: tb.x0 - 3, y: tb.y0 - 3 }), b = toS({ x: tb.x1 + 3, y: tb.y1 + 3 });
      c2.setLineDash([6, 5]); c2.strokeStyle = '#94A3B8'; c2.lineWidth = 1; c2.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); c2.setLineDash([]);
      label(c2, 'Unplaced — drag onto a slab', a.x, a.y - 8, '#64748B', 'left');
    }
    // slabs
    M.data.slabs.forEach(function (s) {
      var o = origins[s.id], a = toS(o), w = s.w * view.z, h = s.h * view.z, im = img(s.img);
      c2.save();
      if (im) { c2.globalAlpha = 0.42; drawSlabImg(c2, im, s, a.x, a.y, w, h); c2.globalAlpha = 1; }
      else { c2.fillStyle = '#E2E8F0'; c2.fillRect(a.x, a.y, w, h); }
      c2.lineWidth = selSlab === s.id ? 3 : 1.5; c2.strokeStyle = selSlab === s.id ? '#059669' : '#64748B'; c2.strokeRect(a.x, a.y, w, h);
      c2.restore();
      var n = M.slabParts(s.id, list).length;
      label(c2, slabLabel(s), a.x, a.y - 9, selSlab === s.id ? '#047857' : '#0F172A', 'left');
    });
    // parts
    list.forEach(function (p) {
      var pl = (drag && drag.part && drag.part.key === p.key) ? drag.temp : M.placement(p);
      var P = sheetPts(p, pl); if (!P) return;
      var s = pl.slab && M.slab(pl.slab), im = s && img(s.img), o = s && origins[s.id];
      var abs = o ? { x: pl.x + o.x, y: pl.y + o.y, ang: pl.ang } : pl;
      var onSheet = function () { c2.translate(view.px, view.py); c2.scale(view.z, view.z); c2.translate(abs.x, abs.y); c2.rotate(abs.ang); c2.translate(-p.c.x, -p.c.y); };
      // the part, with its cutouts left open so the slab shows through them
      c2.save(); polyPath(c2, P, toS); c2.clip();
      polyPath(c2, P, toS); addHoles(c2, p, onSheet);
      if (im) { c2.save(); c2.clip('evenodd'); var a = toS(o); drawSlabImg(c2, im, s, a.x, a.y, s.w * view.z, s.h * view.z); c2.restore(); }  // the imprint
      else { c2.fillStyle = s ? 'rgba(16,185,129,.22)' : 'rgba(255,255,255,.9)'; c2.fill('evenodd'); }
      holeLines(c2, p, onSheet, view.z, true);
      c2.restore(); c2.save();
      var isSel = selPart === p.key;
      c2.lineWidth = isSel ? 3 : 1.75; c2.strokeStyle = bad[p.key] ? '#DC2626' : isSel ? '#059669' : '#0F172A';
      polyPath(c2, P, toS); c2.stroke();
      c2.restore();
      var bb = G.bbox(P.map(toS)), cc = toS(G.centroid(P));
      c2.font = '600 12px Inter, system-ui, sans-serif';
      if (c2.measureText(p.name).width < bb.w - 8 && bb.h > 18) label(c2, p.name, cc.x, cc.y, im ? '#fff' : '#0F172A', 'center', im);
      if (isSel && mode === 'move') drawHandle(P);
    });
    if (seamTool()) seamTool().draw(c2, api, mode === 'seam');
    status(list, bad);
    renderPreview(list);
    placePanel(); placeSeamChip();
  }
  // ---------- cutouts as holes ----------
  function cutoutsOf(part) { var pc = S.pieces.find(function (x) { return x.id === part.pieceId; }); return (pc && pc.cutouts) || []; }
  /** One cutout's outline as a sub-path, centred on 0,0 in inches (same shapes as the drawing). */
  function coShape(ctx, co) {
    var sh = co.shape || 'rect', w = co.w || 30, d = sh === 'round' ? w : (co.d || 18);
    if (sh === 'round' || sh === 'oval') { ctx.moveTo(w / 2, 0); ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, Math.PI * 2); ctx.closePath(); return; }
    var r = Math.min(Math.max(0, co.r || 0), w / 2, d / 2), x = -w / 2, y = -d / 2;
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + d, r); ctx.arcTo(x + w, y + d, x, y + d, r);
    ctx.arcTo(x, y + d, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  /** Add the part's cutouts to the current path; `frame` maps drawing inches onto the canvas. */
  function addHoles(ctx, part, frame) {
    cutoutsOf(part).forEach(function (co) { ctx.save(); frame(); ctx.translate(co.x, co.y); ctx.rotate(co.ang || 0); coShape(ctx, co); ctx.restore(); });
  }
  /** Dashed hole outlines, plus red centrelines on the sheet (to seam through a sink's centre).
   *  `px` = canvas px per inch, so lines keep the same on-screen weight at any zoom. */
  function holeLines(ctx, part, frame, px, centres) {
    cutoutsOf(part).forEach(function (co) {
      var w = co.w || 30, d = co.shape === 'round' ? w : (co.d || 18);
      ctx.save(); frame(); ctx.translate(co.x, co.y); ctx.rotate(co.ang || 0);
      ctx.beginPath(); coShape(ctx, co); ctx.setLineDash([5 / px, 3 / px]); ctx.lineWidth = 1.5 / px; ctx.strokeStyle = '#334155'; ctx.stroke();
      if (centres && Math.max(w, d) * px > 16) {
        var e = 3 + 8 / px;
        ctx.beginPath(); ctx.moveTo(-w / 2 - e, 0); ctx.lineTo(w / 2 + e, 0); ctx.moveTo(0, -d / 2 - e); ctx.lineTo(0, d / 2 + e);
        ctx.setLineDash([6 / px, 4 / px]); ctx.lineWidth = 1 / px; ctx.strokeStyle = '#DC2626'; ctx.stroke();
      }
      ctx.restore();
    });
  }
  /** The framed part of a slab photo (slab.crop) drawn into a rectangle. */
  function drawSlabImg(ctx, im, slab, x, y, w, h) { var r = M.srcRect(slab, im); ctx.drawImage(im, r[0], r[1], r[2], r[3], x, y, w, h); }
  function label(ctx, t, x, y, color, align, halo) {
    ctx.font = '600 12px Inter, system-ui, sans-serif'; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    if (halo) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(15,23,42,.55)'; ctx.strokeText(t, x, y); }
    ctx.fillStyle = color; ctx.fillText(t, x, y);
  }
  function handlePos(P) { var bb = G.bbox(P.map(toS)); return { x: (bb.x0 + bb.x1) / 2, y: bb.y0 - 28 }; }
  function drawHandle(P) {
    var h = handlePos(P), bb = G.bbox(P.map(toS));
    c2.strokeStyle = '#059669'; c2.lineWidth = 1.5; c2.beginPath(); c2.moveTo(h.x, h.y + 12); c2.lineTo(h.x, bb.y0); c2.stroke();
    c2.beginPath(); c2.arc(h.x, h.y, 14, 0, Math.PI * 2); c2.fillStyle = '#fff'; c2.fill(); c2.stroke();
    c2.fillStyle = '#059669'; c2.font = '700 15px Inter, system-ui, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText('↻', h.x, h.y + 1);
  }
  function status(list, bad) {
    var st = M.stats(list), issues = Object.keys(bad).length;
    $('lwStatus').innerHTML = st.slabs + (st.slabs === 1 ? ' slab' : ' slabs') + ' · ' + st.placed + '/' + st.total + ' placed'
      + (st.used ? ' · ' + st.yieldPct + '% yield' : '') + (issues ? ' · <span class="bad">' + issues + ' to fix</span>' : '');
  }

  // ---------- rendering: assembled preview ----------
  /** Drawing inches -> preview px, at rest (pvz then zooms around that). */
  function previewFit(w, h) {
    var bb = G.bbox([].concat.apply([], S.pieces.map(function (pc) { return pc.pts; })));
    var pad = 16, k = Math.min((w - pad * 2) / Math.max(bb.w, 1), (h - pad * 2) / Math.max(bb.h, 1));
    var ox = (w - bb.w * k) / 2 - bb.x0 * k, oy = (h - bb.h * k) / 2 - bb.y0 * k;
    return { k: k * pvz.k, ox: ox * pvz.k + pvz.x, oy: oy * pvz.k + pvz.y };
  }
  function renderPreview(list) {
    if (!drawer) return;
    var size = sizeCanvas(pv, p2);
    p2.fillStyle = '#fff'; p2.fillRect(0, 0, size.w, size.h);
    if (!list.length) { label(p2, 'Draw pieces first', 16, 20, '#64748B'); return; }
    var f = previewFit(size.w, size.h), s = f.k;
    var dpr = window.devicePixelRatio || 1;
    function inDrawing() { p2.setTransform(dpr * s, 0, 0, dpr * s, dpr * f.ox, dpr * f.oy); }
    list.forEach(function (p) {
      var pl = M.placement(p), slab = pl && pl.slab && M.slab(pl.slab), im = slab && img(slab.img);
      inDrawing(); p2.save(); polyPath(p2, p.pts); p2.clip();
      polyPath(p2, p.pts); addHoles(p2, p, inDrawing); p2.clip('evenodd');   // cutouts stay open
      if (im) {
        // slab coords -> drawing coords: undo the placement (centre, turn, move)
        p2.translate(p.c.x, p.c.y); p2.rotate(-pl.ang); p2.translate(-pl.x, -pl.y);
        drawSlabImg(p2, im, slab, 0, 0, slab.w, slab.h);
      } else { p2.fillStyle = slab ? '#E2E8F0' : '#FEF3C7'; p2.fill(); }
      p2.restore();
      inDrawing(); p2.save(); polyPath(p2, p.pts); p2.clip(); holeLines(p2, p, inDrawing, s, false); p2.restore();
      inDrawing(); polyPath(p2, p.pts); p2.lineWidth = (selPart === p.key ? 2.5 : 1) / s; p2.strokeStyle = selPart === p.key ? '#059669' : '#0F172A'; p2.stroke();
    });
    // seams
    inDrawing(); p2.strokeStyle = '#B91C1C'; p2.lineWidth = 2.5 / s;
    S.pieces.forEach(function (pc) { M.seamLines(pc).forEach(function (l) { p2.beginPath(); p2.moveTo(l.a.x, l.a.y); p2.lineTo(l.b.x, l.b.y); p2.stroke(); }); });
    p2.setTransform(dpr, 0, 0, dpr, 0, 0);
    var unplaced = list.filter(function (p) { var pl = M.placement(p); return !pl || !pl.slab; }).length;
    if (unplaced) label(p2, unplaced + ' not on a slab yet (yellow)', 10, size.h - 12, '#92400E');
  }

  // ---------- view controls ----------
  function fit() {
    arrange(); seatUnplaced(M.parts());   // tray pieces need a spot before they can be framed
    var pts = [];
    M.data.slabs.forEach(function (s) { var o = origins[s.id]; pts.push(o, { x: o.x + s.w, y: o.y + s.h }); });
    M.parts().forEach(function (p) { var P = sheetPts(p); if (P) pts = pts.concat(P); });
    if (!pts.length) { view = { z: 3, px: 40, py: 60 }; return render(); }
    // margins shrink on short sheets (iPhone sideways, half-open preview) so the slabs stay readable
    var bb = G.bbox(pts), W = cvs.clientWidth, H = cvs.clientHeight, pad = Math.min(36, H * 0.08), top = Math.min(40, H * 0.12);
    view.z = Math.max(0.3, Math.min(14, Math.min((W - pad * 2) / Math.max(bb.w, 1), (H - pad * 2 - top) / Math.max(bb.h, 1))));
    view.px = W / 2 - (bb.x0 + bb.x1) / 2 * view.z; view.py = (H - top) / 2 - (bb.y0 + bb.y1) / 2 * view.z + top * 0.75;
    render();
  }
  function zoomAtS(s, f) { var w = toW(s); view.z = Math.max(0.3, Math.min(14, view.z * f)); view.px = s.x - w.x * view.z; view.py = s.y - w.y * view.z; render(); }

  // ---------- panels ----------
  var panel = $('lwPanel');
  function toast(t) { var el = $('lwToast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 2600); }
  function showPanel(html) { panel.innerHTML = html; panel.classList.add('on'); placePanel(); }
  function hidePanel() { panel.classList.remove('on'); panel.innerHTML = ''; }
  function round2(v) { return Math.round(v * 100) / 100; }
  function fieldHtml(id, lbl, val) { return '<label class="lwF"><span>' + lbl + '</span><input id="' + id + '" inputmode="decimal" autocomplete="off" value="' + val + '"></label>'; }
  function slabPanel() {
    var s = M.slab(selSlab); if (!s) return hidePanel();
    showPanel('<div class="lwHead"><input id="lwName" class="lwName" value="' + s.name.replace(/"/g, '&quot;') + '"><button type="button" class="lwX" aria-label="Close">✕</button></div>'
      + '<div class="lwRow">' + fieldHtml('lwW', 'Width (in)', round2(s.w)) + fieldHtml('lwH', 'Length (in)', round2(s.h)) + '</div>'
      + '<div class="lwBtns">' + (s.img ? '<button type="button" id="lwFrame" class="primary">Straighten &amp; frame</button>' : '')
      + '<button type="button" id="lwPhoto">' + (s.img ? 'Replace photo' : 'Add slab photo') + '</button>'
      + (s.img ? '<button type="button" id="lwNoPhoto">Remove photo</button>' : '')
      + '<button type="button" id="lwDup">Duplicate slab</button><button type="button" id="lwClear">Send pieces to tray</button>'
      + '<button type="button" id="lwDelSlab" class="danger">Delete slab</button></div>');
  }
  function placePanel() {
    // iPad: top-right of the sheet (slabs are laid out from the left); iPhone: docked at the bottom by CSS
    if (!panel.classList.contains('on') || cvs.clientWidth < 600) { panel.style.left = ''; panel.style.top = ''; return; }
    panel.style.left = (cvs.clientWidth - panel.offsetWidth - 12) + 'px'; panel.style.top = '12px';
  }
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var s = M.slab(selSlab);
    if (b.classList.contains('lwX')) { selSlab = selPart = null; hidePanel(); return render(); }
    if (b.id === 'lwPhoto') { $('lwFile').click(); return; }
    if (b.id === 'lwNoPhoto' && s) { M.updateSlab(s.id, { img: null, crop: null, src: null, quad: null }); slabPanel(); return; }
    if (b.id === 'lwFrame' && s) { DSC_CROP.open(s, function () { slabPanel(); render(); }); return; }
    if (b.id === 'lwDup' && s) { var c = M.duplicateSlab(s.id); selSlab = c.id; slabPanel(); toast('Duplicated — same size and photo'); return fit(); }
    if (b.id === 'lwClear' && s) { M.slabParts(s.id).forEach(function (x) { delete M.data.place[x.key]; }); M.changed(); return render(); }
    if (b.id === 'lwDelSlab' && s) {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
      M.removeSlab(s.id); selSlab = null; hidePanel(); return fit();
    }
  });
  panel.addEventListener('change', function (e) {
    var s = M.slab(selSlab), v = parseFloat(String(e.target.value).replace(/["”]|in(ches)?/gi, ''));
    if (e.target.id === 'lwName' && s) { M.updateSlab(s.id, { name: e.target.value.trim() || s.name }); return render(); }
    if (e.target.id === 'lwW' || e.target.id === 'lwH') {
      if (s && isFinite(v) && v >= 6 && v <= 240) { var patch = {}; patch[e.target.id === 'lwW' ? 'w' : 'h'] = v; M.updateSlab(s.id, patch); slabPanel(); return fit(); }
      toast('Enter the size in inches, between 6 and 240'); return slabPanel();
    }
  });
  panel.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') e.target.blur && e.target.blur(); });

  // Slab photos: shrink to ≤1600px JPEG before storing (they're saved with the job).
  $('lwFile').addEventListener('change', function () {
    var f = this.files && this.files[0], s = M.slab(selSlab); this.value = '';
    if (!f || !s) return;
    var rd = new FileReader();
    rd.onload = function () {
      var im = new Image();
      im.onload = function () {
        var k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        var key = M.addImage(c.toDataURL('image/jpeg', 0.8));
        M.updateSlab(s.id, { img: key, crop: M.coverCrop(c.width, c.height, s.w / s.h), src: null, quad: null });
        slabPanel(); render();
        DSC_CROP.open(M.slab(s.id), function () { slabPanel(); render(); toast('Pieces on this slab now show its veining'); });
      };
      im.onerror = function () { toast("Couldn't read that image"); };
      im.src = rd.result;
    };
    rd.readAsDataURL(f);
  });

  // ---------- top bar ----------
  root.querySelector('.lwToolRow').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-mode]'); if (!b) return;
    mode = b.dataset.mode;
    root.querySelectorAll('.lwToolRow button[data-mode]').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    root.classList.toggle('seaming', mode === 'seam');
    if (seamTool()) seamTool().cancel();
    if (mode === 'seam') toast(seamTool().sub() === 'free' ? 'Drag a line across a piece · tap a seam to remove it' : 'Touch a piece to see the seam, lift to place · tap a seam to remove it');
    render();
  });
  root.querySelector('.lwSeamSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-sub]'); if (!b) return;
    seamTool().setSub(b.dataset.sub);
    root.querySelectorAll('.lwSeamSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    toast(b.dataset.sub === 'free' ? 'Free seam: drag a line at any angle across a piece' : '90° seams, with corner-to-corner on L shapes');
    render();
  });
  $('lwAddSlab').onclick = function () { var s = M.addSlab(); selSlab = s.id; selPart = null; slabPanel(); fit(); toast('Slab added — tap it to set size or add a photo'); };
  $('lwNest').onclick = function () {
    if (!M.parts().length) return toast('Draw some pieces first');
    if (!M.data.slabs.length) M.addSlab();
    var r = M.autoNest(0.5); fit();
    toast(r.left ? r.placed + ' placed · ' + r.left + " didn't fit (too big for these slabs — try a seam)" : r.placed ? 'Nested ' + r.placed + (r.placed === 1 ? ' piece' : ' pieces') : 'Everything is already on a slab');
  };

  // ---------- preview drawer ----------
  var HANDLE_TXT = ['Assembled preview · swipe up', 'Swipe up for full screen · down to hide', 'Swipe down to go back · pinch to zoom'];
  function setDrawer(n) {
    n = Math.max(0, Math.min(2, n));
    var was = drawer; drawer = n;
    root.classList.remove('drawer0', 'drawer1', 'drawer2'); root.classList.add('drawer' + n);
    $('lwHandleTxt').textContent = HANDLE_TXT[n];
    $('lwHandle').setAttribute('aria-label', n ? 'Preview open. Tap to ' + (n === 2 ? 'go back to half screen' : 'hide it') : 'Show the assembled preview');
    if (n < 2) try { localStorage.setItem(KEY_DRAWER, String(n)); } catch (_) {}
    pvz = { k: 1, x: 0, y: 0 };
    if (was !== n && isOpen) setTimeout(function () { if (n < 2) fit(); else render(); }, 0);
  }
  /** A vertical swipe (or a tap) on the handle or the preview steps the drawer up or down. */
  function swipeStep(dy, tapped) {
    if (tapped) return setDrawer(drawer === 0 ? 1 : drawer === 1 ? 0 : 1);
    if (dy < -28) setDrawer(drawer + 1); else if (dy > 28) setDrawer(drawer - 1);
  }
  var hs = null;
  $('lwHandle').addEventListener('pointerdown', function (e) { hs = { y: e.clientY, x: e.clientX }; try { this.setPointerCapture(e.pointerId); } catch (_) {} });
  $('lwHandle').addEventListener('pointerup', function (e) {
    if (!hs) return; var dy = e.clientY - hs.y, dx = e.clientX - hs.x; hs = null;
    swipeStep(dy, Math.abs(dy) < 10 && Math.abs(dx) < 10);
  });
  $('lwHandle').addEventListener('pointercancel', function () { hs = null; });
  $('lwHandle').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); swipeStep(0, true); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setDrawer(drawer + 1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setDrawer(drawer - 1); }
  });
  ['touchstart', 'touchmove'].forEach(function (t) { $('lwHandle').addEventListener(t, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });

  // ---------- removing a seam: tap it in Seam mode ----------
  function placeSeamChip() {
    var chip = $('lwSeamDel'), sm = mode === 'seam' && seamTool() && seamTool().picked(api);
    if (!sm) { chip.classList.remove('on'); return; }
    var A = toS(sm.A), B = toS(sm.B), m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    chip.classList.add('on');
    chip.style.left = Math.max(6, Math.min(cvs.clientWidth - chip.offsetWidth - 6, m.x - chip.offsetWidth / 2)) + 'px';
    chip.style.top = Math.max(6, m.y - chip.offsetHeight - 16) + 'px';
  }
  $('lwSeamDel').onclick = function () {
    var sm = seamTool() && seamTool().picked(api); if (!sm) return;
    seamTool().clearPicked(); M.removeSeam(sm.pc.id, sm.i);
    if (typeof window.draw === 'function') window.draw();
    toast('Seam removed'); render();
  };
  $('lwBack').onclick = close;
  $('lwFit').onclick = fit;

  // ---------- sheet interaction ----------
  function hitPart(w) {
    var list = M.parts();
    for (var i = list.length - 1; i >= 0; i--) { var P = sheetPts(list[i]); if (P && G.pointIn(w, P)) return list[i]; }
    return null;
  }
  function selectedPart() { return selPart && M.parts().find(function (x) { return x.key === selPart; }); }
  /** Snap a moving part flush to slab sides and other parts (two passes: one per direction). */
  function snapMove(part, temp) {
    var P = sheetPts(part, temp), tol = SNAP_PX / view.z, targets = [];
    M.data.slabs.forEach(function (s) {
      var o = origins[s.id], r = [o, { x: o.x + s.w, y: o.y }, { x: o.x + s.w, y: o.y + s.h }, { x: o.x, y: o.y + s.h }];
      targets = targets.concat(G.edges(r));
    });
    M.parts().forEach(function (q) { if (q.key !== part.key) { var Q = sheetPts(q); if (Q) targets = targets.concat(G.edges(Q)); } });
    var first = G.edgeSnap(P, targets, tol);
    if (!first) return temp;
    temp = { slab: null, x: temp.x + first.dx, y: temp.y + first.dy, ang: temp.ang };
    var second = G.edgeSnap(sheetPts(part, temp), targets, tol, first.n);
    if (second) temp = { slab: null, x: temp.x + second.dx, y: temp.y + second.dy, ang: temp.ang };
    return temp;
  }
  function snapAngle(part, ang) {
    var base = -G.mainAngle(part.pts), k = Math.round((ang - base) / (Math.PI / 2)), sq = base + k * Math.PI / 2;
    return Math.abs(ang - sq) < ROT_SNAP ? sq : ang;
  }
  /** Absolute (tray-style) placement for a part, wherever it currently is. */
  function absPlacement(part) {
    var pl = M.placement(part), o = pl.slab && origins[pl.slab];
    return { slab: null, x: pl.x + (o ? o.x : 0), y: pl.y + (o ? o.y : 0), ang: pl.ang };
  }
  function commitDrop(part, temp) {
    var s = slabAt({ x: temp.x, y: temp.y });
    var pl = s ? { slab: s.id, x: temp.x - origins[s.id].x, y: temp.y - origins[s.id].y, ang: temp.ang } : temp;
    M.setPlacement(part.key, pl);
  }
  /** What the seam tool may use from the workspace. */
  var api = {
    parts: function () { return M.parts(); }, sheetPts: function (p) { return sheetPts(p); }, absPlacement: absPlacement,
    toS: toS, toW: toW, zoom: function () { return view.z; }, hitPart: hitPart, render: render, toast: toast,
    pieceOf: function (part) { return S.pieces.find(function (x) { return x.id === part.pieceId; }); },
  };

  cvs.addEventListener('pointerdown', function (e) {
    var s = pos(e), w = toW(s);
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, s);
      if (touches.size === 2) {                         // pinch: cancel whatever one finger began
        drag = null; if (seamTool()) seamTool().cancel();
        var t = Array.from(touches.values());
        pinch = { d: Math.hypot(t[1].x - t[0].x, t[1].y - t[0].y), m: { x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 } };
        render(); return;
      }
      if (touches.size > 2) return;
      // second tap of a double-tap: hold and drag up / down to zoom around that spot
      if (lastTap && Date.now() - lastTap.t < 320 && Math.hypot(s.x - lastTap.x, s.y - lastTap.y) < 40) {
        lastTap = null; drag = { kind: 'zoom', anchor: s, ly: s.y, id: e.pointerId };
        try { cvs.setPointerCapture(e.pointerId); } catch (_) {}
        return;
      }
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try { cvs.setPointerCapture(e.pointerId); } catch (_) {}
    var sp = selectedPart();
    if (sp && mode === 'move') {
      var hp = handlePos(sheetPts(sp));
      if (Math.hypot(s.x - hp.x, s.y - hp.y) < 24) {
        var ab = absPlacement(sp);
        drag = { kind: 'rotate', part: sp, temp: ab, a0: Math.atan2(w.y - ab.y, w.x - ab.x), ang0: ab.ang, id: e.pointerId };
        return;
      }
    }
    // while seaming, the seam tool goes first (a stroke may start near a slab's name)
    if (mode === 'seam' && seamTool().down(api, w, s)) { seamPointer = e.pointerId; return; }
    var lab = slabLabelAt(s);
    if (lab) { selSlab = lab.id; selPart = null; slabPanel(); return render(); }
    var part = mode === 'move' ? hitPart(w) : null;
    if (part) {
      selPart = part.key; selSlab = null; hidePanel();
      drag = { kind: 'move', part: part, start: w, base: absPlacement(part), temp: absPlacement(part), moved: false, id: e.pointerId, sx: s.x, sy: s.y };
      render(); return;
    }
    drag = { kind: 'pan', from: s, px: view.px, py: view.py, moved: false, id: e.pointerId, sx: s.x, sy: s.y, slab: slabAt(w) };
  });
  cvs.addEventListener('pointermove', function (e) {
    var s = pos(e);
    if (touches.has(e.pointerId)) touches.set(e.pointerId, s);
    if (pinch && touches.size >= 2) {
      var t = Array.from(touches.values()), d = Math.hypot(t[1].x - t[0].x, t[1].y - t[0].y), m = { x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 };
      if (pinch.d > 0) zoomAtS(m, d / pinch.d);
      view.px += m.x - pinch.m.x; view.py += m.y - pinch.m.y; pinch = { d: d, m: m }; render(); return;
    }
    var w = toW(s);
    if (seamPointer === e.pointerId) { seamTool().move(api, w, s); return; }
    if (mode === 'seam' && !drag && e.pointerType === 'mouse' && !e.buttons) { seamTool().hover(api, w); return; }
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.kind === 'zoom') { zoomAtS(drag.anchor, Math.exp(-(s.y - drag.ly) * 0.012)); drag.ly = s.y; return; }
    if (!drag.moved && drag.sx != null && Math.hypot(s.x - drag.sx, s.y - drag.sy) < 6) return;
    drag.moved = true;
    if (drag.kind === 'pan') { view.px = drag.px + s.x - drag.from.x; view.py = drag.py + s.y - drag.from.y; render(); return; }
    if (drag.kind === 'move') {
      var t2 = { slab: null, x: drag.base.x + w.x - drag.start.x, y: drag.base.y + w.y - drag.start.y, ang: drag.base.ang };
      drag.temp = snapMove(drag.part, t2); render(); return;
    }
    if (drag.kind === 'rotate') {
      var a = Math.atan2(w.y - drag.temp.y, w.x - drag.temp.x);
      drag.temp = { slab: null, x: drag.temp.x, y: drag.temp.y, ang: snapAngle(drag.part, drag.ang0 + a - drag.a0) };
      render();
    }
  });
  function up(e) {
    touches.delete(e.pointerId);
    if (pinch) { if (touches.size === 0) pinch = null; return; }
    if (seamPointer === e.pointerId) { seamPointer = null; seamTool().up(api, toW(pos(e)), pos(e)); return; }
    if (!drag || e.pointerId !== drag.id) return;
    var dr = drag; drag = null;
    if (dr.kind === 'zoom') return;
    // a quick one-finger tap may be the first half of a double-tap-and-drag zoom
    lastTap = e.pointerType === 'touch' && !dr.moved && (dr.kind === 'pan' || dr.kind === 'move') ? { t: Date.now(), x: dr.sx, y: dr.sy } : null;
    if (dr.kind === 'pan') {
      if (!dr.moved) { selPart = null; selSlab = dr.slab ? dr.slab.id : null; if (selSlab) slabPanel(); else hidePanel(); }
      return render();
    }
    if (dr.kind === 'move' && !dr.moved) { hidePanel(); return render(); }   // a tap just selects
    commitDrop(dr.part, dr.temp);
    render();
  }
  cvs.addEventListener('pointerup', up);
  cvs.addEventListener('pointercancel', function (e) { touches.delete(e.pointerId); drag = null; seamPointer = null; if (seamTool()) seamTool().cancel(); pinch = null; render(); });
  cvs.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && seamTool() && !seamTool().active()) { seamTool().clearGhost(); render(); } });
  cvs.addEventListener('wheel', function (e) {
    e.preventDefault();
    var s = pos(e), mouse = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
    if (e.ctrlKey) zoomAtS(s, Math.exp(-e.deltaY * 0.01));
    else if (mouse) zoomAtS(s, Math.exp(-e.deltaY * 0.0015));
    else { view.px -= e.deltaX; view.py -= e.deltaY; render(); }
  }, { passive: false });
  ['touchstart', 'touchmove'].forEach(function (t) { cvs.addEventListener(t, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });

  // ---------- preview: tap a part to select it, swipe to step the drawer, pinch to zoom ----------
  var pvTouch = new Map(), pvPinch = null, pvStart = null, snapAnim = 0;
  function snapBack() {
    // ease the zoom back to the resting view
    var from = { k: pvz.k, x: pvz.x, y: pvz.y }, t0 = performance.now();
    cancelAnimationFrame(snapAnim);
    (function step(now) {
      var t = Math.min(1, (now - t0) / 220), e = 1 - Math.pow(1 - t, 3);
      pvz = { k: from.k + (1 - from.k) * e, x: from.x * (1 - e), y: from.y * (1 - e) };
      renderPreview(M.parts());
      if (t < 1) snapAnim = requestAnimationFrame(step);
    })(t0);
  }
  pv.addEventListener('pointerdown', function (e) {
    cancelAnimationFrame(snapAnim);
    var s = pos(e, pv); pvTouch.set(e.pointerId, s); try { pv.setPointerCapture(e.pointerId); } catch (_) {}
    if (pvTouch.size === 2) {
      var t = Array.from(pvTouch.values());
      pvPinch = { d: Math.hypot(t[1].x - t[0].x, t[1].y - t[0].y), m: { x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 }, z: { k: pvz.k, x: pvz.x, y: pvz.y } };
      pvStart = null;
    } else if (pvTouch.size === 1 && !pvPinch) pvStart = s;
  });
  pv.addEventListener('pointermove', function (e) {
    if (!pvTouch.has(e.pointerId)) return;
    pvTouch.set(e.pointerId, pos(e, pv));
    if (!pvPinch || pvTouch.size < 2) return;
    var t = Array.from(pvTouch.values()), d = Math.hypot(t[1].x - t[0].x, t[1].y - t[0].y), m = { x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 };
    var k = Math.max(1, Math.min(8, pvPinch.z.k * d / Math.max(pvPinch.d, 1))), r = k / pvPinch.z.k;
    // keep the point that was under the fingers under them
    pvz = { k: k, x: m.x - (pvPinch.m.x - pvPinch.z.x) * r, y: m.y - (pvPinch.m.y - pvPinch.z.y) * r };
    renderPreview(M.parts());
  });
  function pvUp(e) {
    if (!pvTouch.has(e.pointerId)) return;
    var s = pos(e, pv); pvTouch.delete(e.pointerId);
    if (pvPinch) { if (!pvTouch.size) { pvPinch = null; snapBack(); } return; }
    var st = pvStart; pvStart = null; if (!st || e.type === 'pointercancel') return;
    var dx = s.x - st.x, dy = s.y - st.y;
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {         // tap: select that part on the sheet
      var f = previewFit(pv.clientWidth, pv.clientHeight), w = { x: (s.x - f.ox) / f.k, y: (s.y - f.oy) / f.k };
      var p = M.parts().find(function (x) { return G.pointIn(w, x.pts); });
      if (p) { selPart = p.key; selSlab = null; hidePanel(); render(); }
      return;
    }
    if (Math.abs(dy) > Math.abs(dx) * 1.5) swipeStep(dy, false);
  }
  pv.addEventListener('pointerup', pvUp);
  pv.addEventListener('pointercancel', pvUp);
  var wheelT = 0;
  pv.addEventListener('wheel', function (e) {   // trackpad pinch / Ctrl+wheel: zoom, then snap back
    e.preventDefault(); if (!e.ctrlKey) return;
    var s = pos(e, pv), k = Math.max(1, Math.min(8, pvz.k * Math.exp(-e.deltaY * 0.01))), r = k / pvz.k;
    pvz = { k: k, x: s.x - (s.x - pvz.x) * r, y: s.y - (s.y - pvz.y) * r }; renderPreview(M.parts());
    clearTimeout(wheelT); wheelT = setTimeout(snapBack, 450);
  }, { passive: false });
  ['touchstart', 'touchmove'].forEach(function (t) { pv.addEventListener(t, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });

  // ---------- open / close ----------
  function open() {
    isOpen = true; root.classList.add('on');
    var d = 0; try { d = +localStorage.getItem(KEY_DRAWER) === 1 ? 1 : 0; } catch (_) {}
    setDrawer(d);
    requestAnimationFrame(fit); postUi();
  }
  function close() { isOpen = false; root.classList.remove('on'); selPart = selSlab = null; hidePanel(); resize(); postUi(); }
  function postUi() { if (window.DSC_UI_POST) DSC_UI_POST(); }
  // Ctrl/Cmd+Z (and Shift+Z / Ctrl+Y) undo layout steps while the workspace is open.
  window.addEventListener('keydown', function (e) {
    if (!isOpen || !(e.ctrlKey || e.metaKey) || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    var k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    e.preventDefault(); e.stopPropagation();
    if (k === 'y' || e.shiftKey) M.redo(); else M.undo();
    postUi();
  }, true);
  $('tLayout').onclick = open;
  window.addEventListener('resize', function () { if (isOpen) render(); });
  if (window.ResizeObserver) new ResizeObserver(function () { if (isOpen) render(); }).observe(root);
  M.onChange(function () {
    if (!isOpen) return;
    if (selPart && !M.parts().some(function (x) { return x.key === selPart; })) selPart = null; // undone away
    if (selSlab && !M.slab(selSlab)) { selSlab = null; hidePanel(); }
    render(); postUi();
  });
  M.onChange(function () { if (window.DSC_HIST) DSC_HIST.refresh(); });

  // Seams also show on the drawing, as solid red lines.
  var prevDraw = draw;
  draw = function () {
    prevDraw.apply(this, arguments);
    // solid (cutout centrelines are dashed), so a seam never reads as a centreline
    ctx.save(); ctx.strokeStyle = '#B91C1C'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    S.pieces.forEach(function (pc) { M.seamLines(pc).forEach(function (l) { var a = toScreen(l.a), b = toScreen(l.b); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }); });
    ctx.restore();
  };

  window.DSC_LAYOUT_VIEW = {
    open: open, close: close, render: render, fit: fit, isOpen: function () { return isOpen; },
    drawer: function () { return drawer; }, setDrawer: setDrawer, previewZoom: function () { return pvz.k; },
    /** Sheet inches -> canvas px, and a part's outline on the sheet (for tests / later modules). */
    toScreen: function (p) { return toS(p); },
    partOnSheet: function (key) { arrange(); var p = M.parts().find(function (x) { return x.key === key; }); return p && sheetPts(p); },
  };
})();
