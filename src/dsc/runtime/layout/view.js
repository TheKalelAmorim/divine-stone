// Slab & Layout workspace (replaces the tool's old Slab Layout view).
//
//   Sheet:               a bounded page anchored at its top-left corner (it can't be dragged
//                        past it; zoomed out, everything fits the width): a feed of slab cards,
//                        one per slab, ending in a "+ Add slab" card (with no slabs yet, just a
//                        big "+ Add your first slab" card). + Slab opens a setup sheet first
//                        (name, size, material, thickness, optional photo).
//                        Each card's title bar has icon buttons: flip the photo across / up-down
//                        (bookmatching; only with a photo), take all pieces off (only when it has
//                        some) and duplicate (a blank slab with the same size, stone and photo).
//                        Drag parts around and between slabs (edges snap flush to slab sides and
//                        other parts), turn them with the ↻ handle (snaps square), seam them
//                        (seamTool.js). A selected part has a Remove chip: off the slab, back to
//                        unplaced. Dropped off every slab, a part goes back where it was.
// Slab sizes are in inches only. Slab photos are framed with crop.js.
//   Preview drawer:      the job assembled as drawn — where pieces are picked from. Unplaced parts
//                        are blank outlines: tap one and it lands on the slab in view (or the
//                        selected one). Placed parts fill with the exact patch of slab photo they
//                        sit on (turn, flip and all), for checking vein flow across seams. Tap a
//                        placed part to find it on its slab. Under a handle above the tools: half
//                        screen (opens there while pieces are unplaced), swipe up for full screen,
//                        down to tuck it away. Pinch to look closer; it snaps back.
//   Tools:               where the Draw tools are (bottom bar on iPhone, left rail on iPad).
//                        On iPhone they fold away like the Draw tools: one handle is a ladder —
//                        swipe down folds the tools (MOVE MODE: one finger only moves around, no
//                        piece or seam can be dragged by accident); swipe up brings them back,
//                        again opens the preview half way, again full screen. The tools follow
//                        the finger while dragging and snap open / shut on release.
//
// Cutouts (sinks, cooktops…) show as holes in the parts, so seams can run through them.
// Gestures: one finger on a part moves it, on empty space pans; two fingers pan + zoom;
// double-tap, hold and drag up / down zooms in / out (one-handed, like Maps).
// On the sheet: Fit (bottom left) and Undo / Redo (bottom right), as on the drawing.
(function () {
  var M = DSC_LAYOUT, G = DSC_GEOM;
  var $ = function (id) { return document.getElementById(id); };
  var GAP = 24;                    // inches between slab cards (room for each card's title)
  var PAGE_TOP = 10;               // inches above the first card (room for its title bar)
  var HEAD = 40;                   // card title bar, screen px (name + icon buttons)
  var EDGE_M = 14, TOP_M = 40, BOTTOM_M = 66;   // screen px kept clear around the page (top: status pill; bottom: Fit / Undo)
  var ext = { w: 120, h: 100 };    // the page's size in inches (set by arrange)
  var addCard = null;
  var SNAP_PX = 12, ROT_SNAP = 4 * Math.PI / 180;

  // ---------- DOM ----------
  var root = document.createElement('div');
  root.id = 'lw';
  root.innerHTML =
    '<div class="lwMain">' +
      '<div class="lwSheet" id="lwSheet"><canvas id="lwCv"></canvas>' +
        '<div id="lwStatus"></div><div id="lwToast"></div><div id="lwPanel"></div>' +
        '<button type="button" id="lwSeamDel">Remove seam</button>' +
        '<button type="button" id="lwPartDel">Remove from slab</button>' +
        '<div class="lwView lwFitCtl"><button type="button" id="lwFit" aria-label="Fit everything on screen"></button></div>' +
      '</div>' +
      '<div class="lwDrawer" id="lwDrawer">' +
        '<div id="lwHandle" role="button" tabindex="0"><span class="lwGrip"></span><span id="lwHandleTxt"></span></div>' +
        '<div class="lwPrev" id="lwPrev"><canvas id="lwPv"></canvas></div>' +
      '</div>' +
    '</div>' +
    '<div id="lwToolWrap"><div class="lwTools" id="lwTools">' +
      '<div class="lwToolRow" role="group" aria-label="Layout tools">' +
        '<button type="button" data-mode="move" class="on">Move</button><button type="button" data-mode="seam">Seam</button>' +
        '<button type="button" id="lwAddSlab">+ Slab</button><button type="button" id="lwNest">Auto-nest</button>' +
        '<button type="button" id="lwBack" class="lwBack">← Drawing</button>' +
      '</div>' +
      '<div class="lwSubRow lwSeamSeg" role="group" aria-label="Seam type">' +
        '<button type="button" data-sub="square" class="on">90° / corner</button><button type="button" data-sub="free">Free</button></div>' +
    '</div></div>' +
    '<input type="file" id="lwFile" accept="image/*" hidden>' +
    '<div id="lwNew" role="dialog" aria-modal="true" aria-labelledby="lwNewTitle"><form class="lwNewCard" novalidate>' +
      '<div class="lwHead"><b id="lwNewTitle">New slab</b><button type="button" class="lwX" data-act="cancel" aria-label="Cancel">✕</button></div>' +
      '<div class="lwSeg lwTabs" id="lwNTabs" role="group" aria-label="How to add it"><button type="button" data-tab="photo">From photo</button><button type="button" data-tab="inv">From inventory</button><button type="button" data-tab="blank">Blank</button></div>' +
      '<div data-for="inv"><div class="lwInv"><b>Inventory is coming</b>Slabs you add to your inventory will show up here — tap one to bring in its name, size, stone and photo.</div></div>' +
      '<div data-for="blank"><label class="lwF"><span>Slab name</span><input id="lwNName" autocomplete="off"></label>' +
        '<div class="lwRow"><label class="lwF"><span>Width (in)</span><input id="lwNW" inputmode="decimal" autocomplete="off"></label>' +
        '<label class="lwF"><span>Height (in)</span><input id="lwNH" inputmode="decimal" autocomplete="off"></label></div></div>' +
      '<div data-for="photo blank"><div class="lwF"><span>Material</span><div class="lwSeg" id="lwNMat"></div></div>' +
        '<div class="lwF"><span>Thickness</span><div class="lwSeg" id="lwNThk"></div></div></div>' +
      '<p class="lwNewNote" data-for="photo">Pick one or more slab photos. Each one opens in the Slab Squarer: square it up, enter its size, match its tone.</p>' +
      '<div class="lwNewBtns"><button type="button" data-act="cancel">Cancel</button><button type="submit" class="primary" id="lwNCreate">Choose photos</button></div>' +
    '</form></div>' +
    '<input type="file" id="lwNFile" accept="image/*" multiple hidden>';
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
  /**
   * Lay out the page from its top-left corner: the slab cards top to bottom, then the
   * "+ Add slab" card (a big "+ Add your first slab" card while there are none).
   */
  function arrange() {
    origins = {};
    var widest = M.data.slabs.reduce(function (m, s) { return Math.max(m, s.w); }, 0) || 126;
    var TW = Math.max(widest, 96);
    // spacing is set in screen px at the zoomed-out view, so cards sit the same distance apart on
    // iPhone and iPad (in inches it would grow with the zoom)
    var z0 = Math.max(0.3, (cvs.clientWidth - EDGE_M * 2) / TW);
    GAP = Math.min(48, Math.max(10, 76 / z0)); PAGE_TOP = Math.min(20, Math.max(6, (HEAD + 8) / z0));
    var sy = PAGE_TOP, last = null;
    M.data.slabs.forEach(function (s) { origins[s.id] = { x: 0, y: sy }; sy += s.h + GAP; last = s; });
    addCard = last ? { x: 0, y: sy - GAP + Math.min(16, 20 / z0), w: last.w, h: 18, first: false }
      : { x: 0, y: PAGE_TOP, w: TW, h: Math.round(TW / 2), first: true };
    ext = { w: TW, h: addCard.y + Math.max(addCard.h, 44 / z0) + 80 / z0 };   // clear of Fit / Undo at the end
  }
  /** Keep the page anchored: never past its top-left corner, never scrolled beyond its end. */
  function clampView() {
    var W = cvs.clientWidth, H = cvs.clientHeight;
    view.z = Math.max(minZoom(), Math.min(14, view.z));
    var cw = ext.w * view.z, ch = ext.h * view.z;
    view.px = cw + EDGE_M * 2 <= W ? EDGE_M : Math.min(EDGE_M, Math.max(W - EDGE_M - cw, view.px));
    view.py = ch + TOP_M + BOTTOM_M <= H ? TOP_M : Math.min(TOP_M, Math.max(H - BOTTOM_M - ch, view.py));
  }
  /** Zoomed all the way out = the page's width fills the screen. */
  function minZoom() { return Math.max(0.3, Math.min(14, (cvs.clientWidth - EDGE_M * 2) / Math.max(ext.w, 1))); }
  // ---------- slab cards: title bar (name + icon buttons) ----------
  var THICK_LABEL = { 6: '1/4"', 12: '1/2"', 20: '2 cm', 30: '3 cm' };
  function slabLabel(s) { return s.name + ' · ' + inches(s.w) + ' × ' + inches(s.h); }
  function stoneLabel(s) { return [s.material, THICK_LABEL[s.thick]].filter(Boolean).join(' · '); }
  /** The card's icon buttons, right to left: duplicate, take pieces off (if any), flips (if a photo). */
  function cardBtns(s, list) {
    var b = ['dup'];
    if (M.slabParts(s.id, list).length) b.push('clear');
    if (s.img) b.push('flipY', 'flipX');
    var a = toS(origins[s.id]), w = s.w * view.z, cy = a.y - HEAD / 2 - 2;
    return b.map(function (act, i) { return { act: act, x: a.x + w - 14 - i * 42, y: cy, slab: s }; });
  }
  function cardBtnAt(sp) {
    var list = M.parts(), hit = null;
    M.data.slabs.forEach(function (s) { cardBtns(s, list).forEach(function (b) { if (Math.abs(sp.x - b.x) <= 21 && Math.abs(sp.y - b.y) <= 22) hit = b; }); });
    return hit;
  }
  /** Tap target for a slab's name, so a slab covered in pieces can still be edited. */
  function slabLabelAt(sp) {
    return M.data.slabs.find(function (s) {
      var a = toS(origins[s.id]), btns = cardBtns(s), right = btns.length ? btns[btns.length - 1].x - 22 : a.x + s.w * view.z;
      return sp.x >= a.x - 8 && sp.x <= right && sp.y >= a.y - HEAD - 4 && sp.y <= a.y - 1;
    }) || null;
  }
  function icon(ctx, act, x, y, on) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2);
    ctx.fillStyle = on ? '#ECFDF5' : '#F8FAFC'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = on ? '#6EE7B7' : '#E2E8F0'; ctx.stroke();
    ctx.translate(x, y); ctx.strokeStyle = ctx.fillStyle = on ? '#047857' : act === 'clear' ? '#B45309' : '#334155';
    ctx.lineWidth = 1.7; ctx.lineCap = ctx.lineJoin = 'round';
    if (act === 'flipY') ctx.rotate(Math.PI / 2);
    if (act === 'flipX' || act === 'flipY') {          // ◁ ┊ ▷ : mirror across the dashed line
      ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(-9, 5); ctx.lineTo(-3, 5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(3, -6); ctx.lineTo(9, 5); ctx.lineTo(3, 5); ctx.closePath(); ctx.stroke();
      ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 9); ctx.stroke();
    } else if (act === 'dup') {                        // two overlapping sheets
      roundRect(ctx, -7, -7, 10, 10, 2); ctx.stroke();
      roundRect(ctx, -3, -3, 10, 10, 2); ctx.fillStyle = '#F8FAFC'; ctx.fill(); ctx.stroke();
    } else if (act === 'clear') {                      // arrow down into the drawer below
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 3); ctx.moveTo(-4, -1); ctx.lineTo(0, 3); ctx.lineTo(4, -1);
      ctx.moveTo(-7, 3); ctx.lineTo(-7, 7); ctx.lineTo(7, 7); ctx.lineTo(7, 3); ctx.stroke();
    }
    ctx.restore();
  }
  /** Without `pl`: null for a part that isn't on a slab (it only lives in the preview).
   *  With `pl` (a drag in progress): slab null means sheet coordinates. */
  function sheetPts(part, pl) {
    var given = !!pl;
    pl = pl || M.placement(part);
    if (!pl) return null;
    var o = pl.slab && origins[pl.slab];
    if (!o && !(given && !pl.slab)) return null;
    var pts = M.placedPts(part, pl);
    return o ? pts.map(function (p) { return { x: p.x + o.x, y: p.y + o.y }; }) : pts;
  }
  function isPlaced(part) { var pl = M.placement(part); return !!(pl && pl.slab && M.slab(pl.slab)); }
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
    var list = M.parts(); arrange(); clampView();
    var bad = M.problems(list);

    // slabs: a feed of cards
    M.data.slabs.forEach(function (s) {
      var o = origins[s.id], a = toS(o), w = s.w * view.z, h = s.h * view.z, im = img(s.img), on = selSlab === s.id;
      c2.save();   // the card behind the slab, with its title bar
      c2.shadowColor = 'rgba(15,23,42,.10)'; c2.shadowBlur = 12; c2.shadowOffsetY = 2; c2.fillStyle = '#fff';
      roundRect(c2, a.x - 8, a.y - HEAD - 4, w + 16, h + HEAD + 12, 12); c2.fill(); c2.restore();
      c2.save();
      if (on) { c2.strokeStyle = '#10B981'; c2.lineWidth = 2; roundRect(c2, a.x - 8, a.y - HEAD - 4, w + 16, h + HEAD + 12, 12); c2.stroke(); }
      if (im) { c2.globalAlpha = 0.42; drawSlabImg(c2, im, s, a.x, a.y, w, h); c2.globalAlpha = 1; }
      else { c2.fillStyle = '#E2E8F0'; c2.fillRect(a.x, a.y, w, h); }
      c2.lineWidth = on ? 2.5 : 1.25; c2.strokeStyle = on ? '#059669' : '#64748B'; c2.strokeRect(a.x, a.y, w, h);
      c2.restore();
      var btns = cardBtns(s, list), room = (btns.length ? btns[btns.length - 1].x - 24 : a.x + w) - a.x;
      c2.font = '600 12px Inter, system-ui, sans-serif';
      var t = slabLabel(s); if (c2.measureText(t + '  ✎').width > room) t = s.name;
      while (t.length > 3 && c2.measureText(t + '…  ✎').width > room) t = t.slice(0, -1);
      if (t !== slabLabel(s) && t !== s.name) t += '…';
      label(c2, t + '  ✎', a.x, a.y - HEAD / 2 - 2, on ? '#047857' : '#0F172A', 'left');
      btns.forEach(function (b) { icon(c2, b.act, b.x, b.y, (b.act === 'flipX' && s.flipX) || (b.act === 'flipY' && s.flipY)); });
      var st = stoneLabel(s);   // material · thickness, a chip in the slab's top-right corner (under any pieces)
      c2.font = '600 11px Inter, system-ui, sans-serif';
      var sw = c2.measureText(st).width + 14;
      if (st && w > sw + 12 && h > 30) {
        c2.save(); c2.fillStyle = 'rgba(255,255,255,.9)'; roundRect(c2, a.x + w - sw - 6, a.y + 6, sw, 20, 10); c2.fill();
        c2.fillStyle = '#334155'; c2.textAlign = 'left'; c2.textBaseline = 'middle'; c2.fillText(st, a.x + w - sw + 1, a.y + 16); c2.restore();
      }
    });
    // "+ Add slab" card at the end of the feed (or the only thing there, to start)
    if (addCard) {
      var ca = toS(addCard), cw2 = addCard.w * view.z, ch2 = Math.max(44, addCard.h * view.z);
      c2.save(); c2.setLineDash([6, 5]); c2.strokeStyle = '#10B981'; c2.lineWidth = 1.5; c2.fillStyle = 'rgba(236,253,245,.7)';
      roundRect(c2, ca.x - 8, ca.y, cw2 + 16, ch2, 12); c2.fill(); c2.stroke(); c2.restore();
      if (addCard.first) {
        c2.font = '600 16px Inter, system-ui, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillStyle = '#047857';
        c2.fillText('+ Add your first slab', ca.x + cw2 / 2, ca.y + ch2 / 2 - 10);
        c2.font = '500 12px Inter, system-ui, sans-serif'; c2.fillStyle = '#64748B';
        c2.fillText('Then tap pieces in the drawing below to place them', ca.x + cw2 / 2, ca.y + ch2 / 2 + 14);
      } else label(c2, '+ Add slab', ca.x + cw2 / 2, ca.y + ch2 / 2, '#047857', 'center');
    }
    // parts
    list.forEach(function (p) {
      var dragging = drag && drag.part && drag.part.key === p.key, pl = dragging ? drag.temp : M.placement(p);
      var P = sheetPts(p, dragging ? pl : null); if (!P) return;   // not on a slab: only in the preview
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
    placePanel(); placeSeamChip(); placePartChip();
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
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function onAddCard(sp) {
    if (!addCard) return false;
    var a = toS(addCard), w = addCard.w * view.z, h = Math.max(44, addCard.h * view.z);   // same box as drawn
    return sp.x >= a.x - 8 && sp.x <= a.x + w + 8 && sp.y >= a.y && sp.y <= a.y + h;
  }
  /** The framed part of a slab photo (slab.crop) drawn into a rectangle. */
  function drawSlabImg(ctx, im, slab, x, y, w, h) {
    var r = M.srcRect(slab, im);
    if (!slab.flipX && !slab.flipY) return ctx.drawImage(im, r[0], r[1], r[2], r[3], x, y, w, h);
    ctx.save();   // mirrored (bookmatch): flip inside the slab's own rectangle
    ctx.translate(slab.flipX ? x * 2 + w : 0, slab.flipY ? y * 2 + h : 0); ctx.scale(slab.flipX ? -1 : 1, slab.flipY ? -1 : 1);
    ctx.drawImage(im, r[0], r[1], r[2], r[3], x, y, w, h);
    ctx.restore();
  }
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
    if (!drawer && !frozen) return;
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
      } else { p2.fillStyle = slab ? '#CBD5E1' : '#fff'; p2.fill(); }   // placed on a slab with no photo: plain stone grey
      p2.restore();
      inDrawing(); p2.save(); polyPath(p2, p.pts); p2.clip(); holeLines(p2, p, inDrawing, s, false); p2.restore();
      inDrawing(); polyPath(p2, p.pts);
      if (slab) { p2.lineWidth = (selPart === p.key ? 2.5 : 1) / s; p2.strokeStyle = selPart === p.key ? '#059669' : '#0F172A'; p2.stroke(); }
      else { p2.save(); p2.setLineDash([6 / s, 4 / s]); p2.lineWidth = 1.5 / s; p2.strokeStyle = '#059669'; p2.stroke(); p2.restore(); }   // unplaced: a blank outline, ready to pick
      if (!slab && f.k * Math.min(G.bbox(p.pts).w, G.bbox(p.pts).h) > 26) {   // a small "+" in the middle says "tap to place"
        var cc = plusSpot(p); p2.setTransform(dpr, 0, 0, dpr, 0, 0);
        var sx = cc.x * s + f.ox, sy = cc.y * s + f.oy;
        p2.beginPath(); p2.arc(sx, sy, 10, 0, Math.PI * 2); p2.fillStyle = '#ECFDF5'; p2.fill(); p2.strokeStyle = '#6EE7B7'; p2.lineWidth = 1; p2.stroke();
        p2.strokeStyle = '#047857'; p2.lineWidth = 2; p2.beginPath(); p2.moveTo(sx - 4.5, sy); p2.lineTo(sx + 4.5, sy); p2.moveTo(sx, sy - 4.5); p2.lineTo(sx, sy + 4.5); p2.stroke();
      }
    });
    // seams
    inDrawing(); p2.strokeStyle = '#B91C1C'; p2.lineWidth = 2.5 / s;
    S.pieces.forEach(function (pc) { M.seamLines(pc).forEach(function (l) { p2.beginPath(); p2.moveTo(l.a.x, l.a.y); p2.lineTo(l.b.x, l.b.y); p2.stroke(); }); });
    p2.setTransform(dpr, 0, 0, dpr, 0, 0);
    var unplaced = list.filter(function (p) { return !isPlaced(p); }).length;
    label(p2, unplaced ? 'Tap a piece to place it · ' + unplaced + ' to go' : 'All pieces placed · tap one to find it', 10, size.h - 12, unplaced ? '#047857' : '#64748B');
  }

  /** Where a part's "+" goes: its centre, unless that's off the part (an L) or in a sink; then
   *  the roomiest spot clear of edges and cutouts. */
  function plusSpot(p) {
    var cos = cutoutsOf(p).map(function (co) { var w = co.w || 30, d = co.shape === 'round' ? w : (co.d || 18), r = Math.max(w, d) / 2 + 1; return { x: co.x, y: co.y, r: r }; });
    var clear = function (q) { return G.pointIn(q, p.pts) && cos.every(function (c) { return Math.hypot(q.x - c.x, q.y - c.y) > c.r; }); };
    var c = G.centroid(p.pts); if (clear(c)) return c;
    var bb = G.bbox(p.pts), E = G.edges(p.pts), best = c, room = -1;
    for (var i = 1; i < 16; i++) for (var j = 1; j < 16; j++) {
      var q = { x: bb.x0 + bb.w * i / 16, y: bb.y0 + bb.h * j / 16 }; if (!clear(q)) continue;
      var m = Math.min.apply(null, E.map(function (e) { return segDist(q, e.a, e.b); }).concat(cos.map(function (k) { return Math.hypot(q.x - k.x, q.y - k.y) - k.r; })));
      if (m > room) { room = m; best = q; }
    }
    return best;
  }
  function segDist(q, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L)) : 0;
    return Math.hypot(q.x - a.x - dx * t, q.y - a.y - dy * t);
  }

  // ---------- picking pieces from the preview ----------
  /** The slab new pieces go on: the selected one (or the selected part's), else the one most in view. */
  function activeSlab() {
    if (selSlab && M.slab(selSlab)) return M.slab(selSlab);
    var sp = selectedPart(), pl = sp && M.placement(sp);
    if (pl && pl.slab && M.slab(pl.slab)) return M.slab(pl.slab);
    var H = cvs.clientHeight, best = null, most = -1;
    M.data.slabs.forEach(function (s) {
      var top = toS(origins[s.id]).y, bottom = top + s.h * view.z, seen = Math.min(H, bottom) - Math.max(0, top);
      if (seen > most) { most = seen; best = s; }
    });
    return best;
  }
  /** Put an unplaced part on the slab in view, select it and bring it on screen. */
  function pick(part) {
    if (!M.data.slabs.length) { openNewSlab(part.key); return; }
    arrange();
    var s = activeSlab();
    if (!M.canFit(part, s.id)) s = M.data.slabs.find(function (o) { return M.canFit(part, o.id); }) || s;   // no room here: a slab with room
    var r = M.placeOn(part, s.id);
    var np = M.parts().find(function (x) { return x.key === part.key; });
    selPart = part.key; selSlab = null; hidePanel();
    if (np) { var bb = G.bbox(sheetPts(np)); scrollToY(bb.y0 - 34 / view.z, bb.h + 60 / view.z); }
    toast(r && r.fits ? part.name + ' → ' + s.name : part.name + " doesn't fit the free space on " + s.name + ' — move it, seam it or try another slab');
    render();
  }

  // ---------- view controls ----------
  /** Back to the start of the page: zoomed out so its width fills the screen, top-left in view. */
  function fit() {
    arrange();
    view.z = minZoom(); view.px = EDGE_M; view.py = TOP_M;
    render();
  }
  function zoomAtS(s, f) { var w = toW(s); view.z = Math.max(minZoom(), Math.min(14, view.z * f)); view.px = s.x - w.x * view.z; view.py = s.y - w.y * view.z; render(); }
  /** Scroll the page so a sheet point (inches) is in view (e.g. a slab just added). */
  function scrollToY(yIn, h) {
    var H = cvs.clientHeight, top = yIn * view.z + view.py, bottom = (yIn + h) * view.z + view.py;
    if (bottom > H - BOTTOM_M) view.py -= bottom - (H - BOTTOM_M);
    if (top < TOP_M) view.py += TOP_M - top;
    render();
  }

  // ---------- auto-scroll while dragging a piece near the top / bottom edge ----------
  var scrollAnim = 0;
  function autoScroll() {
    scrollAnim = 0;
    if (!drag || drag.kind !== 'move' || !drag.last) return;
    var sp = drag.last, H = cvs.clientHeight, ZONE = 64, d = 0;
    if (sp.y > H - ZONE) d = -Math.min(18, (sp.y - (H - ZONE)) * 0.35 + 2);
    else if (sp.y < ZONE) d = Math.min(18, (ZONE - sp.y) * 0.35 + 2);
    if (!d) return;
    var before = view.py; view.py += d; clampView();
    if (view.py === before) return;
    var w = toW(sp);
    drag.temp = snapMove(drag.part, { slab: null, x: drag.base.x + w.x - drag.start.x, y: drag.base.y + w.y - drag.start.y, ang: drag.base.ang });
    render();
    scrollAnim = requestAnimationFrame(autoScroll);
  }

  // ---------- panels ----------
  var panel = $('lwPanel');
  function toast(t) { var el = $('lwToast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 2600); }
  function showPanel(html) { panel.innerHTML = html; panel.classList.add('on'); placePanel(); }
  function hidePanel() { panel.classList.remove('on'); panel.innerHTML = ''; }
  function round2(v) { return Math.round(v * 100) / 100; }
  var THICKS = [20, 30, 12, 6];
  function selectHtml(id, lbl, opts, val) {
    return '<label class="lwF"><span>' + lbl + '</span><select id="' + id + '">' + opts.map(function (o) {
      return '<option value="' + o[0] + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
  }
  function fieldHtml(id, lbl, val) { return '<label class="lwF"><span>' + lbl + '</span><input id="' + id + '" inputmode="decimal" autocomplete="off" value="' + val + '"></label>'; }
  function slabPanel() {
    var s = M.slab(selSlab); if (!s) return hidePanel();
    showPanel('<div class="lwHead"><input id="lwName" class="lwName" value="' + s.name.replace(/"/g, '&quot;') + '"><button type="button" class="lwX" aria-label="Close">✕</button></div>'
      + '<div class="lwRow">' + fieldHtml('lwW', 'Width (in)', round2(s.w)) + fieldHtml('lwH', 'Height (in)', round2(s.h)) + '</div>'
      + '<div class="lwRow">' + selectHtml('lwMat', 'Material', M.MATERIALS.map(function (m) { return [m, m]; }), s.material)
      + selectHtml('lwThk', 'Thickness', THICKS.map(function (t) { return [t, THICK_LABEL[t]]; }), s.thick) + '</div>'
      + '<div class="lwBtns">' + (s.img ? '<button type="button" id="lwFrame" class="primary">Edit photo</button>' : '')
      + (s.img && photoSlabs(s.id).length ? '<button type="button" id="lwCopyLook">Copy look to…</button>' : '')
      + '<button type="button" id="lwPhoto">' + (s.img ? 'Replace photo' : 'Add slab photo') + '</button>'
      + (s.img ? '<button type="button" id="lwNoPhoto">Remove photo</button>' : '')
      + '<button type="button" id="lwDelSlab" class="danger">Delete slab</button></div>');
  }
  function photoSlabs(except) { return M.data.slabs.filter(function (o) { return o.img && M.data.images[o.img] && o.id !== except; }); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  // Copy look: pick the other slabs that should look like this one; each is re-toned from its photo.
  function copyLookPanel() {
    var s = M.slab(selSlab); if (!s) return hidePanel();
    var list = photoSlabs(s.id);
    showPanel('<div class="lwHead"><b class="lwPickTitle">Copy the look of ' + esc(s.name) + '</b><button type="button" class="lwX" aria-label="Close">✕</button></div>'
      + '<p class="lwPickNote">Pick the slabs that should match its lighting and color. It also becomes the reference for new slab photos.</p>'
      + '<div class="lwPick">' + list.map(function (o) {
        return '<label><input type="checkbox" value="' + o.id + '" checked><img alt="" src="' + M.data.images[o.img] + '"><span>' + esc(o.name) + '</span></label>'; }).join('') + '</div>'
      + '<div class="lwBtns"><button type="button" id="lwCopyGo" class="primary">Match ' + list.length + ' slab' + (list.length === 1 ? '' : 's') + '</button>'
      + '<button type="button" id="lwCopyBack">Back</button></div>');
  }
  function copyCount() {
    var n = panel.querySelectorAll('.lwPick input:checked').length, b = $('lwCopyGo');
    if (b) { b.textContent = 'Match ' + n + ' slab' + (n === 1 ? '' : 's'); b.disabled = !n; }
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
    if (b.id === 'lwNoPhoto' && s) { M.updateSlab(s.id, { img: null, crop: null, src: null, quad: null, flipX: false, flipY: false }); slabPanel(); return; }
    if (b.id === 'lwFrame' && s) { editPhoto(s); return; }
    if (b.id === 'lwCopyLook' && s) { copyLookPanel(); return; }
    if (b.id === 'lwCopyBack') { slabPanel(); return; }
    if (b.id === 'lwCopyGo' && s) {
      var ids = Array.prototype.map.call(panel.querySelectorAll('.lwPick input:checked'), function (i) { return i.value; });
      if (!ids.length) return;
      b.disabled = true; b.textContent = 'Matching…';
      M.data.toneRef = s.id;
      DSC_SQUARER.matchSlabs(ids, s.id, function (d, t) { b.textContent = 'Matching ' + d + ' of ' + t + '…'; }).then(function (n) {
        M.changed(); slabPanel(); render();
        toast(n ? 'Matched ' + n + ' slab' + (n === 1 ? '' : 's') + ' to ' + s.name : "Couldn't match those slabs");
      });
      return;
    }
    if (b.id === 'lwDelSlab' && s) {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
      M.removeSlab(s.id); selSlab = null; hidePanel(); return fit();
    }
  });
  panel.addEventListener('change', function (e) {
    if (e.target.closest && e.target.closest('.lwPick')) return copyCount();
    var s = M.slab(selSlab), v = parseFloat(String(e.target.value).replace(/["”]|in(ches)?/gi, ''));
    if (e.target.id === 'lwName' && s) { M.updateSlab(s.id, { name: e.target.value.trim() || s.name }); return render(); }
    if (e.target.id === 'lwMat' && s) { M.updateSlab(s.id, { material: e.target.value }); return render(); }
    if (e.target.id === 'lwThk' && s) { M.updateSlab(s.id, { thick: +e.target.value }); return render(); }
    if (e.target.id === 'lwW' || e.target.id === 'lwH') {
      if (s && isFinite(v) && v >= 6 && v <= 240) { var patch = {}; patch[e.target.id === 'lwW' ? 'w' : 'h'] = v; M.updateSlab(s.id, patch); slabPanel(); return fit(); }
      toast('Enter the size in inches, between 6 and 240'); return slabPanel();
    }
  });
  panel.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') e.target.blur && e.target.blur(); });

  // Slab photos go through the Slab Squarer (squarer.js): square up, size, tone; kept in the job.
  function editPhoto(s, file) {
    DSC_SQUARER.edit(s, function (ids) { if (ids.length) { selSlab = s.id; slabPanel(); toast('Pieces on this slab now show its veining'); } render(); }, file);
  }
  $('lwFile').addEventListener('change', function () {
    var f = this.files && this.files[0], s = M.slab(selSlab); this.value = '';
    if (f && s) editPhoto(s, f);
  });

  // ---------- + Slab: set it up before it's created ----------
  var nw = { el: $('lwNew'), mat: 'Quartz', thick: 30, pending: null, tab: 'photo' };
  function segHtml(opts, val) { return opts.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (String(o[0]) === String(val)) + '"' + (String(o[0]) === String(val) ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join(''); }
  function newSlabUi() {
    $('lwNMat').innerHTML = segHtml(M.MATERIALS.map(function (m) { return [m, m]; }), nw.mat);
    $('lwNThk').innerHTML = segHtml([20, 30, 12, 6].map(function (t) { return [t, THICK_LABEL[t]]; }), nw.thick);
    $('lwNTabs').innerHTML = segHtml([['photo', 'From photo'], ['inv', 'From inventory'], ['blank', 'Blank']], nw.tab).replace(/data-v=/g, 'data-tab=');
    nw.el.querySelector('.lwNewCard').dataset.tab = nw.tab;
    var go = $('lwNCreate'); go.textContent = nw.tab === 'photo' ? 'Choose photos' : 'Create slab'; go.hidden = nw.tab === 'inv';
  }
  /** Open the setup sheet; `pendingKey` = a part to put on the new slab once it exists. */
  function openNewSlab(pendingKey) {
    var last = M.data.slabs[M.data.slabs.length - 1], st = window.DSC_STONE || {};
    var d = { w: +($('slabW') && $('slabW').value) || 126, h: +($('slabH') && $('slabH').value) || 63 };
    try { var ls = JSON.parse(localStorage.getItem('dsc-slab-size') || 'null'); if (ls && ls[0] > 0) d = { w: ls[0], h: ls[1] }; } catch (_) {}
    $('lwNName').value = 'Slab ' + (M.data.slabs.length + 1);
    $('lwNW').value = round2(last ? last.w : d.w); $('lwNH').value = round2(last ? last.h : d.h);
    nw.mat = last && last.material || (M.MATERIALS.indexOf(st.type) >= 0 ? st.type : (st.type === 'Neolith' || st.type === 'Dekton') ? 'Porcelain' : 'Quartz');
    nw.thick = last && last.thick || ([6, 12, 20, 30].indexOf(+st.mm) >= 0 ? +st.mm : nw.mat === 'Porcelain' ? 12 : 30);
    nw.pending = pendingKey || null;
    newSlabUi(); hidePanel();
    nw.el.classList.add('on');
    if (pendingKey) toast('Add a slab first — the piece goes on it');
  }
  function closeNewSlab() { nw.el.classList.remove('on'); nw.pending = null; }
  nw.el.addEventListener('click', function (e) {
    if (e.target === nw.el) return closeNewSlab();          // tap outside the card
    var tab = e.target.closest('button[data-tab]');
    if (tab) { nw.tab = tab.dataset.tab; return newSlabUi(); }
    var seg = e.target.closest('.lwSeg button');
    if (seg) { if (seg.parentNode.id === 'lwNMat') nw.mat = seg.dataset.v; else nw.thick = +seg.dataset.v; return newSlabUi(); }
    var b = e.target.closest('button[data-act]'); if (!b) return;
    if (b.dataset.act === 'cancel') closeNewSlab();
  });
  nw.el.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') closeNewSlab(); });
  // From photo: each picked photo opens in the squarer and becomes a slab
  $('lwNFile').addEventListener('change', function () {
    var files = Array.prototype.slice.call(this.files || []); this.value = '';
    if (!files.length) return;
    var pending = nw.pending, opts = { material: nw.mat, thick: nw.thick };
    closeNewSlab();
    DSC_SQUARER.fromPhotos(files, opts, function (ids) {
      if (!ids.length) return render();
      var s = M.slab(ids[ids.length - 1]); selSlab = s.id; selPart = null;
      arrange(); scrollToY(origins[s.id].y - HEAD / view.z, s.h + 60 / view.z);
      var part = pending && M.parts().find(function (x) { return x.key === pending; });
      if (part) pick(part); else toast((ids.length > 1 ? ids.length + ' slabs added' : s.name + ' added') + ' — tap pieces in the drawing below to place them');
    });
  });
  nw.el.querySelector('form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (nw.tab === 'photo') { $('lwNFile').click(); return; }
    if (nw.tab !== 'blank') return;
    var num = function (id) { return DSC_SQUARER.parseIn($(id).value); };
    var w = num('lwNW'), h = num('lwNH');
    if (!(w >= 6 && w <= 240) || !(h >= 6 && h <= 240)) { toast('Enter the width and height in inches, between 6 and 240'); return; }
    var s = M.addSlab({ name: $('lwNName').value.trim() || 'Slab ' + (M.data.slabs.length + 1), w: w, h: h, material: nw.mat, thick: nw.thick });
    var pending = nw.pending && M.parts().find(function (x) { return x.key === nw.pending; });
    try { localStorage.setItem('dsc-slab-size', JSON.stringify([w, h])); } catch (_) {}
    closeNewSlab();
    selSlab = s.id; selPart = null;
    arrange(); scrollToY(origins[s.id].y - HEAD / view.z, s.h + 60 / view.z);   // bring the new card into view
    if (pending) pick(pending); else toast(s.name + ' added — tap pieces in the drawing below to place them');
  });

  // ---------- card buttons: flip, take pieces off, duplicate ----------
  function cardAction(b) {
    var s = b.slab;
    if (b.act === 'dup') {
      var c = M.duplicateSlab(s.id); selSlab = c.id; selPart = null; hidePanel();
      arrange(); scrollToY(origins[c.id].y - HEAD / view.z, c.h + 60 / view.z);
      return toast('New blank slab — same size, stone' + (s.img ? ' and photo' : ''));
    }
    if (b.act === 'clear') {
      var n = M.clearSlab(s.id); selPart = null;
      return toast(n + (n === 1 ? ' piece' : ' pieces') + ' taken off ' + s.name + ' · Undo brings them back');
    }
    if (b.act === 'flipX' || b.act === 'flipY') {
      var patch = {}; patch[b.act] = !s[b.act]; M.updateSlab(s.id, patch);
      return toast((b.act === 'flipX' ? 'Mirrored left ↔ right' : 'Mirrored top ↕ bottom') + (patch[b.act] ? '' : ' (back to normal)'));
    }
  }

  // ---------- Remove: tap a placed part, take it off its slab ----------
  function placePartChip() {
    var chip = $('lwPartDel'), sp = selectedPart(), P = sp && !drag && mode === 'move' && !moveOnly() && sheetPts(sp);
    if (!P) { chip.classList.remove('on'); return; }
    var bb = G.bbox(P.map(toS)), W = cvs.clientWidth, H = cvs.clientHeight;
    chip.classList.add('on');
    var x = (bb.x0 + bb.x1) / 2 - chip.offsetWidth / 2, y = bb.y1 + 10;
    if (y + chip.offsetHeight > H - BOTTOM_M) y = Math.max(TOP_M, bb.y0 - chip.offsetHeight - 46);   // no room under it: above (clear of the ↻ handle)
    chip.style.left = Math.max(8, Math.min(W - chip.offsetWidth - 8, x)) + 'px'; chip.style.top = Math.max(8, Math.min(H - chip.offsetHeight - 8, y)) + 'px';
  }
  $('lwPartDel').onclick = function () {
    var sp = selectedPart(); if (!sp) return;
    selPart = null; M.unplace(sp.key);
    toast(sp.name + ' is back in the drawing below — tap it there to place it again');
  };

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
  $('lwAddSlab').onclick = function () { openNewSlab(null); };
  $('lwNest').onclick = function () {
    if (!M.parts().length) return toast('Draw some pieces first');
    if (!M.data.slabs.length) M.addSlab();
    var r = M.autoNest(0.5); selPart = null; fit();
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
    if (was !== n && isOpen) setTimeout(render, 0);   // the sheet keeps its scroll (a piece just picked stays in view)
  }
  /** A vertical swipe (or a tap) on the handle or the preview steps the drawer up or down, gliding. */
  function swipeStep(dy, tapped) {
    if (tapped) return glideTo(drawer === 0 ? 1 : drawer === 1 ? 0 : 1);
    if (dy < -28) glideTo(drawer + 1); else if (dy > 28) glideTo(drawer - 1);
  }

  // While a drawer moves, the canvases stay put: drawn once at the tallest they can get, pinned to
  // the top, and the sheet / preview just clip them. Redrawing (and re-sizing) a full-screen canvas
  // on every finger move is what made the drawers stutter and jump on iPhone. Sized for real at the end.
  var frozen = false;
  function freeze() {
    if (frozen) return; frozen = true;
    var H = root.querySelector('.lwMain').getBoundingClientRect().height + twrap.getBoundingClientRect().height;
    cvs.style.height = H + 'px';
    root.classList.add('moving');
    render();
  }
  function thaw() { if (!frozen) return; frozen = false; cvs.style.height = ''; root.classList.remove('moving'); render(); }
  // the preview itself is small: it's redrawn at its live size, at most once a frame, while moving
  var pvRaf = 0;
  function pvFrame() { if (pvRaf) return; pvRaf = requestAnimationFrame(function () { pvRaf = 0; renderPreview(M.parts()); }); }
  function pvLoop(ms) { var t0 = performance.now(); (function step() { renderPreview(M.parts()); if (performance.now() - t0 < ms) requestAnimationFrame(step); })(); }

  // The preview follows the finger: its height is set directly while dragging, then it glides to
  // the nearest stop (tucked, half, full screen); a flick goes on to the next stop that way.
  var drEl = $('lwDrawer'), pAnim = 0;
  function stops() {
    var T = toolsMin || !phoneMQ.matches ? 0 : toolsFull(), hh = $('lwHandle').offsetHeight;
    // the sheet + preview's height with the tools at their resting height (they may be squeezed now)
    var M = root.querySelector('.lwMain').getBoundingClientRect().height + (phoneMQ.matches ? twrap.getBoundingClientRect().height : 0) - T;
    return { h: [hh, Math.round((M + hh) / 2), M + T], M: M, T: T };
  }
  function drawerStart(y) {
    clearTimeout(pAnim); freeze();
    var h0 = drEl.getBoundingClientRect().height;
    if (drawer === 2 && phoneMQ.matches) {   // full screen: bring the (folded-flat) tools back into play
      twrap.style.transition = 'none'; twrap.style.height = '0px';
    }
    root.classList.remove('drawer0', 'drawer2'); root.classList.add('drawer1');
    drEl.style.transition = 'none'; drEl.style.flex = '0 0 auto'; drEl.style.height = h0 + 'px';
    return { h0: h0, samples: [{ y: y, t: performance.now() }], st: null };
  }
  function drawerMove(f, y, dy) {
    var st = f.st || (f.st = stops()), h = f.h0 - dy, lo = st.h[0], hi = st.M;
    if (h < lo) h = lo; if (h > hi) h = hi + Math.min(st.T, (h - hi) * 0.5);   // past the top: the tools give way
    drEl.style.height = h + 'px';
    if (phoneMQ.matches && h > hi) { twrap.style.transition = 'none'; twrap.style.height = Math.max(0, st.T - (h - hi)) + 'px'; }
    pvFrame();
    f.samples.push({ y: y, t: performance.now() }); if (f.samples.length > 5) f.samples.shift();
  }
  function drawerEnd(f) {
    var st = f.st || stops(), s0 = f.samples[0], s1 = f.samples[f.samples.length - 1];
    var v = (s1.y - s0.y) / Math.max(1, s1.t - s0.t), h = drEl.getBoundingClientRect().height + (phoneMQ.matches ? Math.max(0, st.T - twrap.getBoundingClientRect().height) : 0);
    var near = function (y) { var k = 0; st.h.forEach(function (x, i) { if (Math.abs(x - y) < Math.abs(st.h[k] - y)) k = i; }); return k; };
    var k = near(h), k0 = near(f.h0), moved = h - f.h0;   // + = pulled up
    if (v < -0.35 && st.h[k] <= h + 1) k++; else if (v > 0.35 && st.h[k] >= h - 1) k--;   // a flick
    // a deliberate swipe (40px+, still moving that way when let go) goes at least one stop on
    else if (moved > 40 && v < -0.05) k = Math.max(k, k0 + 1); else if (moved < -40 && v > 0.05) k = Math.min(k, k0 - 1);
    glideTo(Math.max(0, Math.min(2, k)), Math.abs(v) > 0.35 ? 180 : null, true);
  }
  /** Glide the preview drawer to stop n (0 tucked, 1 half, 2 full screen) from wherever it is. */
  function glideTo(n, ms, live) {
    n = Math.max(0, Math.min(2, n));
    var st = stops();
    if (!live) {   // a tap / swipe: start from where it sits now
      if (n === drawer) return;
      var f = drawerStart(0); f.st = st;
    }
    var from = drEl.getBoundingClientRect().height, to = n === 2 ? st.M + (phoneMQ.matches ? twrap.getBoundingClientRect().height : 0) : st.h[n];
    var d = ms || Math.round(Math.max(160, Math.min(260, Math.abs(to - from) * 0.8)));
    void drEl.offsetHeight;
    drEl.style.transition = 'height ' + d + 'ms ' + EASE; drEl.style.height = to + 'px';
    if (phoneMQ.matches) {
      twrap.style.transition = 'height ' + d + 'ms ' + EASE;
      twrap.style.height = (n === 2 || toolsMin ? 0 : toolsFull()) + 'px';
    }
    clearTimeout(pAnim); pvLoop(d);
    pAnim = setTimeout(function () {
      drEl.style.transition = drEl.style.height = drEl.style.flex = '';
      twrap.style.transition = twrap.style.height = '';
      setDrawer(n); thaw();
    }, d + 30);
  }

  // ---------- tool drawer (iPhone): fold the tools away, like the Draw tools ----------
  var phoneMQ = matchMedia('(max-width:699px)');
  var KEY_TOOLS = 'dsc-lw-tools-min', EASE = 'cubic-bezier(.22,1,.36,1)';
  var toolsMin = false; try { toolsMin = localStorage.getItem(KEY_TOOLS) === '1'; } catch (_) {}
  var twrap = $('lwToolWrap'), toolsEl = $('lwTools'), tAnim = 0;
  root.classList.toggle('tools-min', toolsMin);
  /** Tools folded on iPhone: one finger only moves around the sheet. */
  function moveOnly() { return phoneMQ.matches && toolsMin; }
  function setToolsMin(on, quiet) {
    var was = toolsMin; toolsMin = on; root.classList.toggle('tools-min', on);
    try { localStorage.setItem(KEY_TOOLS, on ? '1' : '0'); } catch (_) {}
    if (on) { if (seamTool()) seamTool().cancel(); selPart = null; hidePanel(); }
    if (!quiet && was !== on && isOpen) toast(on ? 'Move mode · swipe up to edit' : 'Edit mode');
  }
  function toolsFull() { return toolsEl.offsetHeight; }
  /** Slide the tools open or shut from their current (or given) height. */
  function slideTools(open, fromH, ms) {
    if (!phoneMQ.matches) { setToolsMin(!open); return; }
    clearTimeout(tAnim); freeze();
    var from = fromH != null ? fromH : twrap.getBoundingClientRect().height;
    setToolsMin(!open);
    var to = open ? toolsFull() : 0;
    twrap.style.transition = 'none'; twrap.style.height = from + 'px'; void twrap.offsetHeight;
    var d = ms || Math.round(Math.max(140, Math.min(240, Math.abs(to - from) * 1.6)));
    twrap.style.transition = 'height ' + d + 'ms ' + EASE; twrap.style.height = to + 'px';
    tAnim = setTimeout(function () { twrap.style.transition = ''; twrap.style.height = ''; thaw(); }, d + 30);
  }
  // A drag that moves the tools: follows the finger, then snaps (a flick is enough).
  function followStart(y) { clearTimeout(tAnim); freeze(); twrap.style.transition = 'none'; return { h0: twrap.getBoundingClientRect().height, samples: [{ y: y, t: performance.now() }] }; }
  function followMove(f, y, dy) {
    var max = toolsFull(), h = f.h0 - dy;
    if (h > max) h = max + (h - max) * 0.25; if (h < 0) h = 0;
    twrap.style.height = h + 'px';
    f.samples.push({ y: y, t: performance.now() }); if (f.samples.length > 5) f.samples.shift();
  }
  function followEnd(f) {
    var s0 = f.samples[0], s1 = f.samples[f.samples.length - 1], v = (s1.y - s0.y) / Math.max(1, s1.t - s0.t);
    var h = twrap.getBoundingClientRect().height, open = v < -0.35 ? true : v > 0.35 ? false : h > toolsFull() / 2;
    slideTools(open, h, Math.abs(v) > 0.35 ? 160 : null);
  }

  // The handle, driven by touch events on iPhone (what Safari reliably delivers mid-drag) and
  // pointer events for a mouse / pen. One drag picks what it moves once it's clearly going one way:
  //   preview tucked, tools open, dragging down   -> the tools fold away (move mode)
  //   tools folded, dragging up                   -> the tools come back
  //   otherwise                                   -> the preview follows the finger
  var hs = null;
  function hDown(x, y) { hs = { y: y, x: x, kind: null, f: null }; }
  function hMove(y) {
    if (!hs) return;
    var dy = y - hs.y;
    if (!hs.kind) {
      if (Math.abs(dy) < 6) return;
      if (phoneMQ.matches && drawer === 0 && ((dy > 0 && !toolsMin) || (dy < 0 && toolsMin))) { hs.kind = 'tools'; hs.f = followStart(hs.y); }
      else if (drawer === 0 && dy > 0) { hs.kind = 'none'; return; }
      else { hs.kind = 'drawer'; hs.f = drawerStart(hs.y); }
    }
    if (hs.kind === 'tools') followMove(hs.f, y, dy);
    if (hs.kind === 'drawer') drawerMove(hs.f, y, dy);
  }
  function hUp(x, y) {
    if (!hs) return; var h = hs; hs = null;
    if (h.kind === 'tools') return followEnd(h.f);
    if (h.kind === 'drawer') return drawerEnd(h.f);
    if (Math.abs(y - h.y) < 10 && Math.abs(x - h.x) < 10) { if (toolsMin && phoneMQ.matches) return slideTools(true); return swipeStep(0, true); }
  }
  var hEl = $('lwHandle');
  hEl.addEventListener('touchstart', function (e) { if (e.cancelable) e.preventDefault(); if (e.touches.length === 1) hDown(e.touches[0].clientX, e.touches[0].clientY); else hs = null; }, { passive: false });
  hEl.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); if (e.touches.length === 1) hMove(e.touches[0].clientY); }, { passive: false });
  hEl.addEventListener('touchend', function (e) { if (e.cancelable) e.preventDefault(); var t = e.changedTouches[0]; hUp(t.clientX, t.clientY); }, { passive: false });
  hEl.addEventListener('touchcancel', function () { if (hs && hs.kind === 'tools') followEnd(hs.f); else if (hs && hs.kind === 'drawer') drawerEnd(hs.f); hs = null; });
  hEl.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') return; hDown(e.clientX, e.clientY); try { this.setPointerCapture(e.pointerId); } catch (_) {} });
  hEl.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') hMove(e.clientY); });
  hEl.addEventListener('pointerup', function (e) { if (e.pointerType !== 'touch') hUp(e.clientX, e.clientY); });
  hEl.addEventListener('pointercancel', function (e) { if (e.pointerType !== 'touch' && hs) { if (hs.kind === 'tools') followEnd(hs.f); else if (hs.kind === 'drawer') drawerEnd(hs.f); hs = null; } });
  hEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (toolsMin && phoneMQ.matches) slideTools(true); else swipeStep(0, true); }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (toolsMin && phoneMQ.matches) slideTools(true); else glideTo(drawer + 1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); if (drawer === 0 && phoneMQ.matches) slideTools(false); else glideTo(drawer - 1); }
  });
  // Dragging the tool rows up / down moves them too (sideways still scrolls the row).
  var tg = null;
  twrap.addEventListener('touchstart', function (e) {
    if (!phoneMQ.matches || e.touches.length !== 1) { tg = null; return; }
    var t = e.touches[0]; tg = { x0: t.clientX, y0: t.clientY, lock: null };
  }, { passive: true });
  twrap.addEventListener('touchmove', function (e) {
    if (!tg) return;
    var t = e.touches[0], dx = t.clientX - tg.x0, dy = t.clientY - tg.y0;
    if (!tg.lock) { if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return; tg.lock = Math.abs(dy) > Math.abs(dx) ? 'v' : 'h'; if (tg.lock === 'v') tg.f = followStart(tg.y0); }
    if (tg.lock !== 'v') return;
    if (e.cancelable) e.preventDefault();
    followMove(tg.f, t.clientY, dy);
  }, { passive: false });
  twrap.addEventListener('touchend', function () { if (tg && tg.lock === 'v') followEnd(tg.f); tg = null; });
  twrap.addEventListener('touchcancel', function () { if (tg && tg.lock === 'v') followEnd(tg.f); tg = null; });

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
  /** Absolute (sheet) placement for a part, wherever it currently is. */
  function absPlacement(part) {
    var pl = M.placement(part), o = pl.slab && origins[pl.slab];
    return { slab: null, x: pl.x + (o ? o.x : 0), y: pl.y + (o ? o.y : 0), ang: pl.ang };
  }
  /** Drop on whichever slab is under the part's centre; off every slab it goes back where it was. */
  function commitDrop(part, temp) {
    var s = slabAt({ x: temp.x, y: temp.y });
    if (!s) { toast('Drop it on a slab — or use Remove to take it off'); return; }
    M.setPlacement(part.key, { slab: s.id, x: temp.x - origins[s.id].x, y: temp.y - origins[s.id].y, ang: temp.ang });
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
    if (moveOnly()) {   // tools folded: this finger only moves around the sheet
      drag = { kind: 'pan', from: s, px: view.px, py: view.py, moved: false, id: e.pointerId, sx: s.x, sy: s.y, slab: null, moveOnly: true };
      return;
    }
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
    var cb = cardBtnAt(s);   // a card's icon button: acts on lift (so a scroll starting there still scrolls)
    if (cb) { drag = { kind: 'pan', from: s, px: view.px, py: view.py, moved: false, id: e.pointerId, sx: s.x, sy: s.y, slab: null, btn: cb }; return; }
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
      view.px += m.x - pinch.m.x; view.py += m.y - pinch.m.y; pinch = { d: d, m: m }; clampView(); render(); return;
    }
    var w = toW(s);
    if (seamPointer === e.pointerId) { seamTool().move(api, w, s); return; }
    if (mode === 'seam' && !drag && e.pointerType === 'mouse' && !e.buttons) { seamTool().hover(api, w); return; }
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.kind === 'zoom') { zoomAtS(drag.anchor, Math.exp(-(s.y - drag.ly) * (window.DSC_DZ_RATE || 0.005))); drag.ly = s.y; return; }
    if (!drag.moved && drag.sx != null && Math.hypot(s.x - drag.sx, s.y - drag.sy) < 6) return;
    drag.moved = true;
    if (drag.kind === 'pan') {   // step by step, so pushing past the page's edge never builds up slack
      var lp = drag.lp || drag.from; view.px += s.x - lp.x; view.py += s.y - lp.y; drag.lp = s; render(); return;
    }
    if (drag.kind === 'move') {
      var t2 = { slab: null, x: drag.base.x + w.x - drag.start.x, y: drag.base.y + w.y - drag.start.y, ang: drag.base.ang };
      drag.temp = snapMove(drag.part, t2); drag.last = s; render();
      if (!scrollAnim) scrollAnim = requestAnimationFrame(autoScroll);
      return;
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
      if (dr.moveOnly) return render();   // move mode: taps don't select or open anything
      if (!dr.moved && dr.btn) { lastTap = null; cardAction(dr.btn); return render(); }
      if (!dr.moved && onAddCard(dr.from)) { lastTap = null; $('lwAddSlab').onclick(); return; }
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
      if (!p) return;
      if (drawer === 2) setDrawer(1);                                            // show the sheet again
      if (!isPlaced(p)) { pick(p); return; }                                     // blank outline: place it
      selPart = p.key; selSlab = null; hidePanel();                              // already placed: find it
      arrange(); var bb = G.bbox(sheetPts(p)); scrollToY(bb.y0 - 34 / view.z, bb.h + 60 / view.z);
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
    // pieces are picked from the preview, so it opens half way while any are left to place
    var d = 0; try { d = +localStorage.getItem(KEY_DRAWER) === 1 ? 1 : 0; } catch (_) {}
    if (M.parts().some(function (p) { return !isPlaced(p); })) d = 1;
    setDrawer(d);
    requestAnimationFrame(fit); postUi();
  }
  function close() { isOpen = false; root.classList.remove('on'); selPart = selSlab = null; hidePanel(); closeNewSlab(); resize(); postUi(); }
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
  if (window.ResizeObserver) { var ro = new ResizeObserver(function () { if (isOpen) render(); }); ro.observe(root); ro.observe(sheet); }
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
    drawer: function () { return drawer; }, setDrawer: setDrawer,
    toolsFolded: function () { return toolsMin; }, slideTools: slideTools, moveOnly: moveOnly, previewZoom: function () { return pvz.k; },
    /** Sheet inches -> canvas px, and a part's outline on the sheet (for tests / later modules). */
    toScreen: function (p) { return toS(p); },
    slabOrigin: function (id) { arrange(); return origins[id]; },
    cardButtons: function (id) { arrange(); var s = M.slab(id); return s ? cardBtns(s).map(function (b) { return { act: b.act, x: b.x, y: b.y }; }) : []; },
    pick: function (key) { var p = M.parts().find(function (x) { return x.key === key; }); if (p) pick(p); },
    selectSlab: function (id) { if (!M.slab(id)) return; selSlab = id; selPart = null; slabPanel(); render(); },
    newSlab: openNewSlab, toast: toast, activeSlab: function () { var s = activeSlab(); return s && s.id; },
    previewPoint: function (key) {   // where a part's centre is in the preview (px), for tests
      var p = M.parts().find(function (x) { return x.key === key; }); if (!p) return null;
      var f = previewFit(pv.clientWidth, pv.clientHeight), c = G.centroid(p.pts); return { x: c.x * f.k + f.ox, y: c.y * f.k + f.oy };
    },
    scrollTo: function (yIn, h) { arrange(); scrollToY(yIn, h || 0); },
    partOnSheet: function (key) { arrange(); var p = M.parts().find(function (x) { return x.key === key; }); return p && sheetPts(p); },
  };
})();
