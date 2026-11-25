// Slab photo editor, two steps:
//
//   1 Corners   Straighten a photo taken at an angle. Four handles sit on the photo; drag each
//               onto a corner of the slab (a magnifier shows what's under your finger). The
//               photo is then flattened with a 4-point perspective warp into a straight-on
//               rectangle with the slab's true proportions.
//   2 Frame     Line the (flattened) photo up with the slab and cut away what's left: drag to
//               move, pinch / wheel / slider to zoom. Only what's inside the frame is used.
//
// Untouched corners skip the warp, so a photo already shot straight-on is just framed.
// Saves slab.img (the flattened copy, or the photo itself), slab.crop, and for straightened
// photos slab.src (the original) + slab.quad (the corners, as fractions of the original), so
// the corners can be adjusted again later. See model.js.
window.DSC_CROP = (function () {
  var M = DSC_LAYOUT, G = DSC_GEOM;
  var $ = function (id) { return document.getElementById(id); };
  var el = document.createElement('div');
  el.id = 'lwCrop';
  el.innerHTML =
    '<div class="crHead"><div class="crText"><b id="crTitle"></b><span id="crHint"></span></div>' +
      '<div class="crSeg" role="group" aria-label="Step"><button type="button" data-m="corners">1 Corners</button><button type="button" data-m="frame">2 Frame</button></div></div>' +
    '<canvas id="crCv"></canvas>' +
    '<div class="crBar">' +
      '<label class="crZoom crF"><span>Zoom</span><input id="crZ" type="range" min="1" max="6" step="0.01" value="1"></label>' +
      '<button type="button" id="crRot" class="crC">Rotate 90°</button>' +
      '<button type="button" id="crReset">Reset</button>' +
      '<button type="button" id="crCancel">Cancel</button>' +
      '<button type="button" id="crFlat" class="primary crC">Flatten →</button>' +
      '<button type="button" id="crSave" class="primary crF">Save</button>' +
    '</div>';
  ($('lw') || document.body).appendChild(el);
  var cv = $('crCv'), g = cv.getContext('2d');
  // st: {slab, onDone, mode,
  //      srcKey, src, quad, touched, dirty, flatKey   -- step 1, on the original photo
  //      key, im, iw, ih, crop, cover}                -- step 2, on the photo being framed
  var st = null;
  var INSET = 0.06;
  function defaultQuad() { var a = INSET, b = 1 - INSET; return [{ x: a, y: a }, { x: b, y: a }, { x: b, y: b }, { x: a, y: b }]; }

  function aspect() { return st.slab.w / st.slab.h; }
  function inches(v) { return (Math.round(v * 100) / 100) + '"'; }
  function loadImg(key, cb) { var im = new Image(); im.onload = function () { cb(im); }; im.src = M.data.images[key]; }

  // ---------- step switching ----------
  function setMode(m) {
    st.mode = m; el.dataset.mode = m;
    el.querySelectorAll('.crSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.m === m); b.setAttribute('aria-pressed', String(b.dataset.m === m)); });
    $('crTitle').textContent = m === 'corners' ? 'Straighten slab photo' : 'Frame slab photo';
    hint(); render();
  }
  function hint() {
    var h = $('crHint'), bad = st.mode === 'corners' && !G.quadOk(st.quad);
    h.textContent = st.mode === 'corners'
      ? (bad ? 'Corners are crossed: put each dot on its own corner of the slab.' : 'Drag the 4 dots onto the slab\'s corners. It\'s flattened to a straight-on view.')
      : 'Drag to move · pinch or slide to zoom. Only what is inside the frame is used.';
    h.classList.toggle('bad', bad);
    $('crFlat').disabled = bad;
  }
  /** Go to step 2, flattening first if the corners were moved since the last flatten. */
  function toFrame() {
    if (st.touched && !G.quadOk(st.quad)) { hint(); return; }
    if (st.touched && (st.dirty || !st.flatKey)) { st.flatKey = M.addImage(warp(st.src, st.quad, aspect())); st.dirty = false; }
    frameImage(st.touched ? st.flatKey : st.srcKey, function () { setMode('frame'); });
  }
  function frameImage(key, cb) {
    if (st.key === key && st.im) return cb();
    loadImg(key, function (im) {
      if (!st) return;
      var keep = st.slab.img === key && st.slab.crop, c = st.slab.crop;
      st.key = key; st.im = im; st.iw = im.naturalWidth; st.ih = im.naturalHeight;
      st.cover = M.coverCrop(st.iw, st.ih, aspect());
      st.crop = keep && c.iw === st.iw && c.ih === st.ih ? Object.assign({}, c) : Object.assign({}, st.cover);
      cb();
    });
  }

  // ---------- the warp ----------
  /** Flatten the slab inside quad (TL, TR, BR, BL as fractions of the photo) into a straight-on
   *  rectangle of the given width/height ratio. Inverse mapping with bilinear sampling. */
  function warp(im, quad, ratio) {
    var iw = im.naturalWidth, ih = im.naturalHeight;
    var q = quad.map(function (p) { return { x: p.x * iw, y: p.y * ih }; });
    var len = function (a, b) { return Math.hypot(b.x - a.x, b.y - a.y); };
    var long = Math.max(400, Math.min(1600, Math.round(Math.max(len(q[0], q[1]), len(q[3], q[2]), len(q[0], q[3]), len(q[1], q[2])))));
    var W = ratio >= 1 ? long : Math.round(long * ratio), H = ratio >= 1 ? Math.round(long / ratio) : long;
    var sc = document.createElement('canvas'); sc.width = iw; sc.height = ih;
    var sx = sc.getContext('2d'); sx.drawImage(im, 0, 0);
    var S = sx.getImageData(0, 0, iw, ih).data;
    var oc = document.createElement('canvas'); oc.width = W; oc.height = H;
    var ox = oc.getContext('2d'), out = ox.createImageData(W, H), O = out.data;
    var m = G.squareToQuad(q).m, a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], gg = m[6], hh = m[7];
    var mx = iw - 1, my = ih - 1, o = 0;
    for (var y = 0; y < H; y++) {
      var v = (y + 0.5) / H;
      for (var x = 0; x < W; x++, o += 4) {
        var u = (x + 0.5) / W, w = gg * u + hh * v + 1;
        var px = (a * u + b * v + c) / w - 0.5, py = (d * u + e * v + f) / w - 0.5;
        if (px < 0) px = 0; else if (px > mx) px = mx;
        if (py < 0) py = 0; else if (py > my) py = my;
        var x0 = px | 0, y0 = py | 0, x1 = x0 < mx ? x0 + 1 : x0, y1 = y0 < my ? y0 + 1 : y0, fx = px - x0, fy = py - y0;
        var i00 = (y0 * iw + x0) * 4, i10 = (y0 * iw + x1) * 4, i01 = (y1 * iw + x0) * 4, i11 = (y1 * iw + x1) * 4;
        for (var k = 0; k < 3; k++) {
          var t = S[i00 + k] + (S[i10 + k] - S[i00 + k]) * fx, bt = S[i01 + k] + (S[i11 + k] - S[i01 + k]) * fx;
          O[o + k] = t + (bt - t) * fy;
        }
        O[o + 3] = 255;
      }
    }
    ox.putImageData(out, 0, 0);
    return oc.toDataURL('image/jpeg', 0.85);
  }

  // ---------- drawing ----------
  function size() {
    var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0F172A'; g.fillRect(0, 0, r.width, r.height);
    return r;
  }
  function render() { if (!st) return; if (st.mode === 'corners') renderCorners(); else renderFrame(); }

  /** Where the whole original photo sits on screen in step 1. */
  function photoBox() {
    var W = cv.clientWidth, H = cv.clientHeight, m = 26, a = st.src.naturalWidth / st.src.naturalHeight;
    var w = W - m * 2, h = w / a;
    if (h > H - m * 2) { h = H - m * 2; w = h * a; }
    return { x: (W - w) / 2, y: (H - h) / 2, w: w, h: h };
  }
  function toScr(p, P) { return { x: P.x + p.x * P.w, y: P.y + p.y * P.h }; }
  function quadPath(Q) { g.beginPath(); g.moveTo(Q[0].x, Q[0].y); for (var i = 1; i < 4; i++) g.lineTo(Q[i].x, Q[i].y); g.closePath(); }
  function quadLines(Q, P, ok, lw) {
    quadPath(Q); g.strokeStyle = ok ? '#34D399' : '#F87171'; g.lineWidth = 2 * lw; g.stroke();
    if (!ok) return;
    var f = G.squareToQuad(Q); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = lw; // thirds, in perspective
    for (var i = 1; i < 3; i++) {
      var a = f(i / 3, 0), b = f(i / 3, 1), c = f(0, i / 3), d = f(1, i / 3);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.moveTo(c.x, c.y); g.lineTo(d.x, d.y); g.stroke();
    }
  }
  var NAMES = ['top left', 'top right', 'bottom right', 'bottom left'];
  function renderCorners() {
    var r = size(); if (!st.src) return;
    var P = photoBox(), Q = st.quad.map(function (p) { return toScr(p, P); }), ok = G.quadOk(st.quad);
    g.drawImage(st.src, P.x, P.y, P.w, P.h);
    if (ok) { g.fillStyle = 'rgba(15,23,42,.55)'; g.beginPath(); g.rect(0, 0, r.width, r.height); g.moveTo(Q[0].x, Q[0].y); for (var i = 1; i < 4; i++) g.lineTo(Q[i].x, Q[i].y); g.closePath(); g.fill('evenodd'); }
    quadLines(Q, P, ok, 1);
    Q.forEach(function (p, i) {
      var on = drag && drag.k === i;
      g.beginPath(); g.arc(p.x, p.y, on ? 7 : 12, 0, Math.PI * 2);
      g.fillStyle = on ? 'rgba(16,185,129,.25)' : 'rgba(16,185,129,.85)'; g.fill();
      g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke();
    });
    if (drag) loupe(P, Q, Q[drag.k], ok);
  }
  /** Magnifier above the finger, so the corner under it can be placed exactly. */
  function loupe(P, Q, p, ok) {
    var R = 58, Z = 3, cx = Math.max(R + 6, Math.min(cv.clientWidth - R - 6, p.x)), cy = p.y - R - 54;
    if (cy < R + 6) cy = p.y + R + 54;
    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = '#0F172A'; g.fill(); g.clip();
    g.translate(cx, cy); g.scale(Z, Z); g.translate(-p.x, -p.y);
    g.drawImage(st.src, P.x, P.y, P.w, P.h);
    quadLines(Q, P, ok, 1 / Z);
    g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx - 12, cy); g.lineTo(cx + 12, cy); g.moveTo(cx, cy - 12); g.lineTo(cx, cy + 12); g.stroke();
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.lineWidth = 3; g.stroke();
    g.fillStyle = '#fff'; g.font = '600 12px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillText(NAMES[drag.k], cx, cy + R + 4);
  }
  function frame() {
    var W = cv.clientWidth, H = cv.clientHeight, m = 28, a = aspect();
    var fw = W - m * 2, fh = fw / a;
    if (fh > H - m * 2) { fh = H - m * 2; fw = fh * a; }
    return { x: (W - fw) / 2, y: (H - fh) / 2, w: fw, h: fh };
  }
  function renderFrame() {
    var r = size(); if (!st.im) return;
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
  /** Zoom about a point given as fractions of the frame (0..1). */
  function zoomTo(z, fx, fy) {
    var c = st.crop, a = aspect();
    z = Math.max(1, Math.min(6, z));
    var px = c.x + c.w * (fx == null ? 0.5 : fx), py = c.y + c.h * (fy == null ? 0.5 : fy);
    var w = st.cover.w / z, h = w * (st.iw / st.ih) / a;
    st.crop = M.clampCrop({ x: px - w * (fx == null ? 0.5 : fx), y: py - h * (fy == null ? 0.5 : fy), w: w, h: h, iw: st.iw, ih: st.ih });
    render();
  }

  // ---------- touch ----------
  var pts = new Map(), last = null, drag = null;
  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  cv.addEventListener('pointerdown', function (e) {
    if (!st) return;
    var p = pos(e); pts.set(e.pointerId, p); try { cv.setPointerCapture(e.pointerId); } catch (_) {} last = null;
    if (st.mode !== 'corners' || !st.src) return;
    // grab the nearest corner within reach; keep the grab offset so it doesn't jump under the finger
    var P = photoBox(), best = -1, bd = e.pointerType === 'mouse' ? 24 : 44;
    st.quad.forEach(function (q, i) { var s = toScr(q, P), dd = Math.hypot(s.x - p.x, s.y - p.y); if (dd < bd) { bd = dd; best = i; } });
    if (best >= 0) { var s = toScr(st.quad[best], P); drag = { k: best, id: e.pointerId, ox: s.x - p.x, oy: s.y - p.y }; render(); }
  });
  cv.addEventListener('pointermove', function (e) {
    if (!st || !pts.has(e.pointerId)) return;
    var prev = pts.get(e.pointerId), p = pos(e); pts.set(e.pointerId, p);
    if (st.mode === 'corners') {
      if (!drag || drag.id !== e.pointerId) return;
      var P = photoBox();
      st.quad[drag.k] = { x: Math.max(0, Math.min(1, (p.x + drag.ox - P.x) / P.w)), y: Math.max(0, Math.min(1, (p.y + drag.oy - P.y) / P.h)) };
      st.touched = st.dirty = true; hint(); render(); return;
    }
    var F = frame(), k = F.w / (st.crop.w * st.iw);
    if (pts.size >= 2) {
      var a = Array.from(pts.values()), d = Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y), m = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
      if (last && last.d > 0) zoomTo((st.cover.w / st.crop.w) * d / last.d, (m.x - F.x) / F.w, (m.y - F.y) / F.h);
      last = { d: d }; return;
    }
    st.crop = M.clampCrop({ x: st.crop.x - (p.x - prev.x) / (st.iw * k), y: st.crop.y - (p.y - prev.y) / (st.ih * k), w: st.crop.w, h: st.crop.h, iw: st.iw, ih: st.ih });
    render();
  });
  ['pointerup', 'pointercancel'].forEach(function (t) {
    cv.addEventListener(t, function (e) { pts.delete(e.pointerId); last = null; if (drag && drag.id === e.pointerId) { drag = null; render(); } });
  });
  cv.addEventListener('wheel', function (e) {
    e.preventDefault(); if (!st || st.mode !== 'frame') return;
    var F = frame(), p = pos(e);
    zoomTo((st.cover.w / st.crop.w) * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), (p.x - F.x) / F.w, (p.y - F.y) / F.h);
  }, { passive: false });
  ['touchstart', 'touchmove'].forEach(function (t) { cv.addEventListener(t, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });
  $('crZ').addEventListener('input', function () { zoomTo(+this.value); });

  // ---------- buttons ----------
  el.querySelector('.crSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-m]'); if (!b || !st || b.dataset.m === st.mode) return;
    if (b.dataset.m === 'frame') toFrame(); else setMode('corners');
  });
  $('crRot').onclick = function () {
    // turn the original photo; saved as this slab's own copy so duplicates keep theirs
    var im = st.src, c = document.createElement('canvas'); c.width = im.naturalHeight; c.height = im.naturalWidth;
    var x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(im, 0, 0);
    var key = M.addImage(c.toDataURL('image/jpeg', 0.85)), q = st.quad;
    loadImg(key, function (r) {
      if (!st) return;
      // the corners turn with the photo: (x, y) -> (1 - y, x), and the old bottom-left becomes top-left
      var turn = function (p) { return { x: 1 - p.y, y: p.x }; };
      st.srcKey = key; st.src = r; st.quad = [turn(q[3]), turn(q[0]), turn(q[1]), turn(q[2])];
      st.dirty = true; st.flatKey = null; st.key = null; st.im = null;
      hint(); render();
    });
  };
  $('crReset').onclick = function () {
    if (st.mode === 'corners') { st.quad = defaultQuad(); st.touched = false; st.dirty = true; st.flatKey = null; hint(); }
    else st.crop = Object.assign({}, st.cover);
    render();
  };
  $('crFlat').onclick = toFrame;
  $('crCancel').onclick = function () { close(false); };
  $('crSave').onclick = function () { close(true); };
  function close(save) {
    if (save && st) M.updateSlab(st.slab.id, { img: st.key, crop: Object.assign({}, st.crop), src: st.touched ? st.srcKey : null, quad: st.touched ? st.quad : null });
    var done = st && st.onDone; st = null; drag = null; el.classList.remove('on');
    if (done) done(save);
  }
  window.addEventListener('resize', render);

  return {
    /** Opens on step 1 (Corners), or on step 2 when the photo was already straightened. */
    open: function (slab, onDone) {
      if (!slab || !slab.img) return;
      var straight = !!(slab.src && slab.quad && M.data.images[slab.src]);
      st = { slab: slab, onDone: onDone, mode: 'corners', srcKey: straight ? slab.src : slab.img,
        quad: straight ? slab.quad.map(function (p) { return { x: p.x, y: p.y }; }) : defaultQuad(),
        touched: straight, dirty: false, flatKey: straight ? slab.img : null };
      el.classList.add('on'); setMode('corners');
      loadImg(st.srcKey, function (im) {
        if (!st) return; st.src = im;
        if (straight) toFrame(); else render();
      });
    },
    warp: warp,
  };
})();
