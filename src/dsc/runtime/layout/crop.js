// Slab photo framing: line the photo up with the real slab and cut away the background.
// A frame with the slab's exact shape sits in the middle; drag the photo to move it,
// pinch / wheel / slider to zoom, Rotate 90° for photos taken sideways. Saves slab.crop
// (see model.js) — the sheet, the imprints and the preview all use that framed area.
window.DSC_CROP = (function () {
  var M = DSC_LAYOUT;
  var $ = function (id) { return document.getElementById(id); };
  var el = document.createElement('div');
  el.id = 'lwCrop';
  el.innerHTML =
    '<div class="crHead"><b>Frame slab photo</b><span>Drag to move · pinch or slide to zoom. Only what is inside the frame is used.</span></div>' +
    '<canvas id="crCv"></canvas>' +
    '<div class="crBar">' +
      '<label class="crZoom"><span>Zoom</span><input id="crZ" type="range" min="1" max="6" step="0.01" value="1"></label>' +
      '<button type="button" id="crRot">Rotate 90°</button><button type="button" id="crReset">Reset</button>' +
      '<button type="button" id="crCancel">Cancel</button><button type="button" id="crSave" class="primary">Save</button>' +
    '</div>';
  ($('lw') || document.body).appendChild(el);
  var cv = $('crCv'), g = cv.getContext('2d');
  var st = null; // {slab, key, im, iw, ih, crop, cover, onDone}

  function aspect() { return st.slab.w / st.slab.h; }
  function frame() {
    var W = cv.clientWidth, H = cv.clientHeight, m = 28, a = aspect();
    var fw = W - m * 2, fh = fw / a;
    if (fh > H - m * 2) { fh = H - m * 2; fw = fh * a; }
    return { x: (W - fw) / 2, y: (H - fh) / 2, w: fw, h: fh };
  }
  function render() {
    if (!st) return;
    var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0F172A'; g.fillRect(0, 0, r.width, r.height);
    if (!st.im.naturalWidth) return;
    var F = frame(), c = st.crop, k = F.w / (c.w * st.iw);
    g.drawImage(st.im, F.x - c.x * st.iw * k, F.y - c.y * st.ih * k, st.iw * k, st.ih * k);
    // dim everything outside the frame
    g.fillStyle = 'rgba(15,23,42,.62)'; g.beginPath(); g.rect(0, 0, r.width, r.height); g.rect(F.x, F.y, F.w, F.h); g.fill('evenodd');
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(F.x, F.y, F.w, F.h);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; // thirds, to help square it up
    for (var i = 1; i < 3; i++) { g.beginPath(); g.moveTo(F.x + F.w * i / 3, F.y); g.lineTo(F.x + F.w * i / 3, F.y + F.h); g.moveTo(F.x, F.y + F.h * i / 3); g.lineTo(F.x + F.w, F.y + F.h * i / 3); g.stroke(); }
    g.fillStyle = '#fff'; g.font = '600 13px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
    g.fillText(st.slab.name + ' · ' + inches(st.slab.w) + ' × ' + inches(st.slab.h), F.x + F.w / 2, F.y - 6);
    $('crZ').value = String(st.cover.w / c.w);
  }
  function inches(v) { return (Math.round(v * 100) / 100) + '"'; }
  /** Zoom about a point given as fractions of the frame (0..1). */
  function zoomTo(z, fx, fy) {
    var c = st.crop, a = aspect();
    z = Math.max(1, Math.min(6, z));
    var px = c.x + c.w * (fx == null ? 0.5 : fx), py = c.y + c.h * (fy == null ? 0.5 : fy);
    var w = st.cover.w / z, h = w * (st.iw / st.ih) / a;
    st.crop = M.clampCrop({ x: px - w * (fx == null ? 0.5 : fx), y: py - h * (fy == null ? 0.5 : fy), w: w, h: h, iw: st.iw, ih: st.ih });
    render();
  }
  function load(key, crop) {
    st.key = key; st.im = new Image();
    st.im.onload = function () {
      st.iw = st.im.naturalWidth; st.ih = st.im.naturalHeight;
      st.cover = M.coverCrop(st.iw, st.ih, aspect());
      st.crop = crop && crop.iw === st.iw && crop.ih === st.ih ? Object.assign({}, crop) : Object.assign({}, st.cover);
      render();
    };
    st.im.src = M.data.images[key];
  }

  // drag / pinch / wheel
  var pts = new Map(), last = null;
  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  cv.addEventListener('pointerdown', function (e) { pts.set(e.pointerId, pos(e)); try { cv.setPointerCapture(e.pointerId); } catch (_) {} last = null; });
  cv.addEventListener('pointermove', function (e) {
    if (!st || !pts.has(e.pointerId)) return;
    var prev = pts.get(e.pointerId), p = pos(e); pts.set(e.pointerId, p);
    var F = frame(), k = F.w / (st.crop.w * st.iw);
    if (pts.size >= 2) {
      var a = Array.from(pts.values()), d = Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y), m = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
      if (last && last.d > 0) zoomTo((st.cover.w / st.crop.w) * d / last.d, (m.x - F.x) / F.w, (m.y - F.y) / F.h);
      last = { d: d }; return;
    }
    st.crop = M.clampCrop({ x: st.crop.x - (p.x - prev.x) / (st.iw * k), y: st.crop.y - (p.y - prev.y) / (st.ih * k), w: st.crop.w, h: st.crop.h, iw: st.iw, ih: st.ih });
    render();
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { cv.addEventListener(t, function (e) { pts.delete(e.pointerId); last = null; }); });
  cv.addEventListener('wheel', function (e) {
    e.preventDefault(); var F = frame(), p = pos(e);
    zoomTo((st.cover.w / st.crop.w) * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), (p.x - F.x) / F.w, (p.y - F.y) / F.h);
  }, { passive: false });
  ['touchstart', 'touchmove'].forEach(function (t) { cv.addEventListener(t, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });
  $('crZ').addEventListener('input', function () { zoomTo(+this.value); });

  $('crRot').onclick = function () {
    // turn the photo itself; saved as this slab's own copy so duplicates keep theirs
    var c = document.createElement('canvas'); c.width = st.ih; c.height = st.iw;
    var x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(st.im, 0, 0);
    load(M.addImage(c.toDataURL('image/jpeg', 0.85)), null);
  };
  $('crReset').onclick = function () { st.crop = Object.assign({}, st.cover); render(); };
  $('crCancel').onclick = function () { close(false); };
  $('crSave').onclick = function () { close(true); };
  function close(save) {
    if (save && st) M.updateSlab(st.slab.id, { img: st.key, crop: Object.assign({}, st.crop) });
    var done = st && st.onDone; st = null; el.classList.remove('on');
    if (done) done(save);
  }
  window.addEventListener('resize', render);

  return {
    open: function (slab, onDone) {
      if (!slab || !slab.img) return;
      st = { slab: slab, onDone: onDone };
      el.classList.add('on');
      load(slab.img, slab.crop);
    },
  };
})();
