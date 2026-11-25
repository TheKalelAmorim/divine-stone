// Slab & Layout workspace (replaces the tool's old Slab Layout view).
//
//   Sheet (left / top):  slabs stacked top to bottom with their photos, an "Unplaced" tray, and every part.
//                        Drag parts onto slabs (edges snap flush to slab sides and other
//                        parts), turn them with the ↻ handle (snaps square), seam them (seamTool.js).
// Slab sizes are in inches only. Slab photos are framed with crop.js.
//   Preview (right / bottom): the job assembled as drawn, each part showing the exact patch
//                        of slab photo it was placed on, for checking vein flow.
//
// Gestures: one finger on a part moves it, on empty space pans; two fingers pan + zoom.
(function () {
  var M = DSC_LAYOUT, G = DSC_GEOM;
  var $ = function (id) { return document.getElementById(id); };
  var GAP = 14;                    // inches between slabs on the sheet
  var SNAP_PX = 12, ROT_SNAP = 4 * Math.PI / 180;

  // ---------- DOM ----------
  var root = document.createElement('div');
  root.id = 'lw';
  root.innerHTML =
    '<div class="lwTop">' +
      '<button type="button" id="lwBack" class="lwBack">← Drawing</button>' +
      '<b class="lwTitle">Slabs & layout</b>' +
      '<div class="lwSeg" role="group" aria-label="Mode"><button type="button" data-mode="move" class="on">Move</button><button type="button" data-mode="seam">Seam</button></div>' +
      '<div class="lwSeg lwSeamSeg" role="group" aria-label="Seam type"><button type="button" data-sub="square" class="on">90° / corner</button><button type="button" data-sub="free">Free</button></div>' +
      '<button type="button" id="lwAddSlab">+ Slab</button>' +
      '<button type="button" id="lwNest">Auto-nest</button>' +
      '<button type="button" id="lwPrevBtn" class="on">Preview</button>' +
    '</div>' +
    '<div class="lwBody">' +
      '<div class="lwSheet" id="lwSheet"><canvas id="lwCv"></canvas>' +
        '<div id="lwStatus"></div><div id="lwToast"></div><div id="lwPanel"></div>' +
        '<div class="lwView"><button type="button" id="lwZo" aria-label="Zoom out">−</button><button type="button" id="lwFit">Fit</button><button type="button" id="lwZi" aria-label="Zoom in">+</button></div>' +
      '</div>' +
      '<div class="lwPrev" id="lwPrev"><div class="lwPrevHead">Assembled preview <small>vein flow as cut</small></div><canvas id="lwPv"></canvas></div>' +
    '</div>' +
    '<input type="file" id="lwFile" accept="image/*" hidden>';
  document.body.appendChild(root);
  var cvs = $('lwCv'), c2 = cvs.getContext('2d'), pv = $('lwPv'), p2 = pv.getContext('2d'), sheet = $('lwSheet');

  // ---------- state ----------
  var view = { z: 3, px: 40, py: 40 };
  var mode = 'move', selPart = null, selSlab = null, drag = null, seamPointer = null;
  var SEAM = window.DSC_SEAM_TOOL;   // loaded after this file; looked up when first used
  var origins = {};                // slab id -> sheet origin {x, y}
  var images = {};                 // image key -> HTMLImageElement
  var touches = new Map(), pinch = null;
  var isOpen = false;
  var KEY_PREV = 'dsc-lw-preview';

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
      c2.save(); polyPath(c2, P, toS);
      if (im) { c2.save(); c2.clip(); var a = toS(o); drawSlabImg(c2, im, s, a.x, a.y, s.w * view.z, s.h * view.z); c2.restore(); }  // the imprint
      else { c2.fillStyle = s ? 'rgba(16,185,129,.22)' : 'rgba(255,255,255,.9)'; c2.fill(); }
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
    placePanel();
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
  function renderPreview(list) {
    if (!$('lwPrev').classList.contains('on')) return;
    var size = sizeCanvas(pv, p2);
    p2.fillStyle = '#fff'; p2.fillRect(0, 0, size.w, size.h);
    if (!list.length) { label(p2, 'Draw pieces first', 16, 20, '#64748B'); return; }
    var bb = G.bbox([].concat.apply([], S.pieces.map(function (pc) { return pc.pts; })));
    var pad = 16, s = Math.min((size.w - pad * 2) / Math.max(bb.w, 1), (size.h - pad * 2) / Math.max(bb.h, 1));
    var ox = (size.w - bb.w * s) / 2 - bb.x0 * s, oy = (size.h - bb.h * s) / 2 - bb.y0 * s;
    var dpr = window.devicePixelRatio || 1;
    function inDrawing() { p2.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy); }
    list.forEach(function (p) {
      var pl = M.placement(p), slab = pl && pl.slab && M.slab(pl.slab), im = slab && img(slab.img);
      inDrawing(); p2.save(); polyPath(p2, p.pts); p2.clip();
      if (im) {
        // slab coords -> drawing coords: undo the placement (centre, turn, move)
        p2.translate(p.c.x, p.c.y); p2.rotate(-pl.ang); p2.translate(-pl.x, -pl.y);
        drawSlabImg(p2, im, slab, 0, 0, slab.w, slab.h);
      } else { p2.fillStyle = slab ? '#E2E8F0' : '#FEF3C7'; p2.fill(); }
      p2.restore();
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
    arrange();
    var pts = [];
    M.data.slabs.forEach(function (s) { var o = origins[s.id]; pts.push(o, { x: o.x + s.w, y: o.y + s.h }); });
    M.parts().forEach(function (p) { var P = sheetPts(p); if (P) pts = pts.concat(P); });
    if (!pts.length) { view = { z: 3, px: 40, py: 60 }; return render(); }
    var bb = G.bbox(pts), W = cvs.clientWidth, H = cvs.clientHeight, pad = 36;
    view.z = Math.max(0.3, Math.min(14, Math.min((W - pad * 2) / Math.max(bb.w, 1), (H - pad * 2 - 40) / Math.max(bb.h, 1))));
    view.px = W / 2 - (bb.x0 + bb.x1) / 2 * view.z; view.py = (H - 40) / 2 - (bb.y0 + bb.y1) / 2 * view.z + 10;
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
  function partPanel() {
    var p = M.parts().find(function (x) { return x.key === selPart; }); if (!p) return hidePanel();
    var pl = M.placement(p), deg = Math.round(((pl ? pl.ang : 0) * 180 / Math.PI) * 10) / 10;
    var seams = (M.data.seams[p.pieceId] || []);
    showPanel('<div class="lwHead"><b>' + p.name + '</b><button type="button" class="lwX" aria-label="Close">✕</button></div>'
      + '<div class="lwRow">' + fieldHtml('lwAng', 'Angle (°)', deg) + '<div class="lwF"><span>Turn</span><div class="lwTurn"><button type="button" id="lwL90">⟲ 90°</button><button type="button" id="lwR90">⟳ 90°</button></div></div></div>'
      + '<div class="lwBtns"><button type="button" id="lwSquare">Square up</button><button type="button" id="lwTray">Back to tray</button></div>'
      + (seams.length ? '<div class="lwSub">Seams on this piece</div>' + seams.map(function (_, i) { return '<button type="button" class="lwSeamDel" data-i="' + i + '">Remove seam ' + (i + 1) + '</button>'; }).join('') : '')
      + '<p class="lwHint">' + (mode === 'seam' ? 'Tap a piece to place the seam shown; drag a seam to move it.' : 'Tip: switch to Seam to split this piece across slabs.') + '</p>');
  }
  function placePanel() {
    // iPad: top-right of the sheet (slabs are laid out from the left); iPhone: docked at the bottom by CSS
    if (!panel.classList.contains('on') || cvs.clientWidth < 600) { panel.style.left = ''; panel.style.top = ''; return; }
    panel.style.left = (cvs.clientWidth - panel.offsetWidth - 12) + 'px'; panel.style.top = '12px';
  }
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var s = M.slab(selSlab), p = selPart && M.parts().find(function (x) { return x.key === selPart; }), pl = p && M.placement(p);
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
    if (p && pl) {
      if (b.id === 'lwL90' || b.id === 'lwR90') { pl.ang += (b.id === 'lwR90' ? 1 : -1) * Math.PI / 2; M.setPlacement(p.key, pl); partPanel(); return render(); }
      if (b.id === 'lwSquare') { var base = -G.mainAngle(p.pts), k = Math.round((pl.ang - base) / (Math.PI / 2)); pl.ang = base + k * Math.PI / 2; M.setPlacement(p.key, pl); partPanel(); return render(); }
      if (b.id === 'lwTray') { delete M.data.place[p.key]; M.changed(); selPart = null; hidePanel(); return render(); }
    }
    if (b.classList.contains('lwSeamDel') && p) { var pieceId = p.pieceId; M.removeSeam(pieceId, +b.dataset.i); selPart = null; hidePanel(); toast('Seam removed'); return render(); }
  });
  panel.addEventListener('change', function (e) {
    var s = M.slab(selSlab), v = parseFloat(String(e.target.value).replace(/["”]|in(ches)?/gi, ''));
    if (e.target.id === 'lwName' && s) { M.updateSlab(s.id, { name: e.target.value.trim() || s.name }); return render(); }
    if (e.target.id === 'lwW' || e.target.id === 'lwH') {
      if (s && isFinite(v) && v >= 6 && v <= 240) { var patch = {}; patch[e.target.id === 'lwW' ? 'w' : 'h'] = v; M.updateSlab(s.id, patch); slabPanel(); return fit(); }
      toast('Enter the size in inches, between 6 and 240'); return slabPanel();
    }
    if (e.target.id === 'lwAng') {
      var p = M.parts().find(function (x) { return x.key === selPart; }), pl = p && M.placement(p), d = parseFloat(e.target.value);
      if (pl && isFinite(d)) { pl.ang = d * Math.PI / 180; M.setPlacement(p.key, pl); render(); }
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
  root.querySelector('.lwSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-mode]'); if (!b) return;
    mode = b.dataset.mode;
    root.querySelectorAll('.lwSeg button[data-mode]').forEach(function (x) { x.classList.toggle('on', x === b); });
    root.classList.toggle('seaming', mode === 'seam');
    if (seamTool()) seamTool().cancel();
    if (mode === 'seam') toast(seamTool().sub() === 'free' ? 'Drag a line across a piece' : 'Touch a piece to see the seam, lift to place');
    if (selPart) partPanel();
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
  $('lwPrevBtn').onclick = function () {
    var on = !$('lwPrev').classList.contains('on');
    $('lwPrev').classList.toggle('on', on); this.classList.toggle('on', on);
    try { localStorage.setItem(KEY_PREV, on ? '1' : '0'); } catch (_) {}
    setTimeout(fit, 0);
  };
  $('lwBack').onclick = close;
  $('lwFit').onclick = fit;
  $('lwZi').onclick = function () { zoomAtS({ x: cvs.clientWidth / 2, y: cvs.clientHeight / 2 }, 1.25); };
  $('lwZo').onclick = function () { zoomAtS({ x: cvs.clientWidth / 2, y: cvs.clientHeight / 2 }, 0.8); };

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
      selPart = part.key; selSlab = null;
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
    if (dr.kind === 'pan') {
      if (!dr.moved) { selPart = null; selSlab = dr.slab ? dr.slab.id : null; if (selSlab) slabPanel(); else hidePanel(); }
      return render();
    }
    if (dr.kind === 'move' && !dr.moved) { partPanel(); return render(); }
    commitDrop(dr.part, dr.temp);
    partPanel(); render();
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

  // Preview: tap a part to select it on the sheet.
  pv.addEventListener('click', function (e) {
    var s = pos(e, pv), size = pv.getBoundingClientRect();
    var bb = G.bbox([].concat.apply([], S.pieces.map(function (pc) { return pc.pts; }))), pad = 16;
    var k = Math.min((size.width - pad * 2) / Math.max(bb.w, 1), (size.height - pad * 2) / Math.max(bb.h, 1));
    var ox = (size.width - bb.w * k) / 2 - bb.x0 * k, oy = (size.height - bb.h * k) / 2 - bb.y0 * k;
    var w = { x: (s.x - ox) / k, y: (s.y - oy) / k };
    var p = M.parts().find(function (x) { return G.pointIn(w, x.pts); });
    if (p) { selPart = p.key; selSlab = null; partPanel(); render(); }
  });

  // ---------- open / close ----------
  function open() {
    isOpen = true; root.classList.add('on');
    var prevOn = true; try { prevOn = localStorage.getItem(KEY_PREV) !== '0'; } catch (_) {}
    $('lwPrev').classList.toggle('on', prevOn); $('lwPrevBtn').classList.toggle('on', prevOn);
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
    if (selPart && !M.parts().some(function (x) { return x.key === selPart; })) { selPart = null; hidePanel(); } // undone away
    if (selSlab && !M.slab(selSlab)) { selSlab = null; hidePanel(); }
    render(); postUi();
  });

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
    /** Sheet inches -> canvas px, and a part's outline on the sheet (for tests / later modules). */
    toScreen: function (p) { return toS(p); },
    partOnSheet: function (key) { arrange(); var p = M.parts().find(function (x) { return x.key === key; }); return p && sheetPts(p); },
  };
})();
