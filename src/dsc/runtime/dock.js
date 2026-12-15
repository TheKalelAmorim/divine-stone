// iPhone bottom tool drawer: a slim pull handle above the tools (no text).
//
//   drag the handle (or the tool rows) down / up   the drawer follows your finger; let go and it
//                                                  snaps shut or open (a quick flick is enough)
//   tap the handle                                 opens / closes it, animated
//   closed = MOVE MODE                             one finger only moves around the drawing;
//                                                  nothing can be drawn, selected or changed by
//                                                  accident (see gestures.js, DSC_DOCK.moveOnly)
//   open = EDIT MODE                               everything works as usual
//
// The tools sit in a wrapper (#toolWrap) whose height animates; the canvas above grows and
// shrinks with it. The choice is remembered on this device. iPad has no drawer (CSS: the
// wrapper is display:contents there and the tools are a side rail), so iPad is always editing.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var main = document.querySelector('main'), tools = document.querySelector('.toolStack');
  var KEY = 'dsc-dock-min';
  var phone = matchMedia('(max-width:699px)');
  var EASE = 'cubic-bezier(.22,1,.36,1)';   // fast start, soft landing (ease-out quint)

  var dock = document.createElement('div');
  dock.id = 'dock';
  dock.innerHTML = '<button type="button" id="dockHandle" aria-label="Hide tools"><span></span></button>';
  main.insertBefore(dock, tools);
  var wrap = document.createElement('div'); wrap.id = 'toolWrap';
  main.insertBefore(wrap, tools); wrap.appendChild(tools);

  var note = document.createElement('div'); note.id = 'modeNote'; note.setAttribute('role', 'status');
  $('stage').appendChild(note);
  var noteT = 0;
  function flash(t) { var tip = $('gestureTip'); if (tip) tip.classList.add('gone'); note.textContent = t; note.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(function () { note.classList.remove('on'); }, 1400); }

  function isMin() { return document.body.classList.contains('dock-min'); }
  /** Switch modes (no animation by itself; see slide). */
  function setMin(on, quiet) {
    var was = isMin();
    document.body.classList.toggle('dock-min', on);
    $('dockHandle').setAttribute('aria-label', on ? 'Show tools (edit mode)' : 'Hide tools (move mode)');
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) {}
    if (on) { S.sel = null; S.hover = null; }
    if (!quiet && was !== on) flash(on ? 'Move' : 'Edit');
    if (frozen) draw(); else { resize(); draw(); }   // mid-slide the canvas keeps its tall size
  }

  // ---------- the slide ----------
  // While the drawer moves, the drawing stays put: drawn once at the tallest it can get, pinned to
  // the top, and the stage just clips it. Re-sizing and redrawing the whole canvas on every finger
  // move is what made the drawer stutter (and look like it jumped) on iPhone. Sized for real at the end.
  var frozen = false;
  function freeze() {
    if (frozen) return; frozen = true;
    var H = $('stage').getBoundingClientRect().height + wrap.getBoundingClientRect().height, dpr = window.devicePixelRatio || 1;
    cv.style.height = H + 'px'; cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw();
  }
  function thaw() { if (!frozen) return; frozen = false; cv.style.height = ''; resize(); }
  var anim = 0;
  function full() { var pp = $('piecePanel'); return Math.max(tools.offsetHeight, pp ? pp.offsetHeight : 0); }   // the tools' (or piece panel's) natural height
  /** Animate the drawer open or shut, from its current (or given) height. */
  function slide(open, fromH, ms) {
    if (!phone.matches) { setMin(!open); return; }
    clearTimeout(anim); freeze();
    var from = fromH != null ? fromH : wrap.getBoundingClientRect().height;
    setMin(!open);
    var to = open ? full() : 0;
    wrap.style.transition = 'none'; wrap.style.height = from + 'px';
    void wrap.offsetHeight;                              // start from here
    var d = ms || Math.round(Math.max(140, Math.min(240, Math.abs(to - from) * 1.6)));
    wrap.style.transition = 'height ' + d + 'ms ' + EASE;
    wrap.style.height = to + 'px';
    anim = setTimeout(function () { wrap.style.transition = ''; wrap.style.height = ''; thaw(); }, d + 30);
  }

  $('dockHandle').onclick = function () { slide(isMin()); };

  // ---------- drag to open / close (handle or tool rows) ----------
  var g = null;   // {y0, x0, h0, lock: null|'v'|'h', samples}
  function onStart(e) {
    if (!phone.matches || e.touches.length !== 1) { g = null; return; }
    var t = e.touches[0];
    clearTimeout(anim); wrap.style.transition = 'none';
    g = { x0: t.clientX, y0: t.clientY, h0: wrap.getBoundingClientRect().height, lock: null, samples: [{ y: t.clientY, t: performance.now() }], onHandle: !!(e.target.closest && e.target.closest('#dock')) };
  }
  function onMove(e) {
    if (!g) return;
    var t = e.touches[0], dx = t.clientX - g.x0, dy = t.clientY - g.y0;
    if (!g.lock) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      g.lock = Math.abs(dy) > Math.abs(dx) ? 'v' : 'h';      // sideways = scroll the tool row
      if (g.lock === 'v') freeze();
    }
    if (g.lock !== 'v') return;
    if (e.cancelable) e.preventDefault();
    var max = full(), h = g.h0 - dy;
    if (h > max) h = max + (h - max) * 0.25;                // a little give past fully open
    if (h < 0) h = 0;
    wrap.style.height = h + 'px';
    g.samples.push({ y: t.clientY, t: performance.now() }); if (g.samples.length > 5) g.samples.shift();
  }
  function onEnd(e) {
    if (!g) return;
    var gg = g; g = null;
    var t = e.changedTouches[0];
    if (gg.lock !== 'v') {
      wrap.style.transition = '';
      // a plain tap on the handle: toggle (a swipe just before can make the browser skip the click)
      if (!gg.lock && gg.onHandle) { e.preventDefault(); slide(isMin()); }
      return;
    }
    var s0 = gg.samples[0], s1 = gg.samples[gg.samples.length - 1];
    var v = (s1.y - s0.y) / Math.max(1, s1.t - s0.t);       // px/ms, + = moving down
    var h = wrap.getBoundingClientRect().height, max = full();
    var open = v < -0.35 ? true : v > 0.35 ? false : h > max / 2;   // a flick wins; else nearest
    slide(open, h, Math.abs(v) > 0.35 ? 160 : null);
    void t;
  }
  [dock, wrap].forEach(function (el) {
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: false });
    el.addEventListener('touchcancel', function () { if (g) { var h = wrap.getBoundingClientRect().height; g = null; slide(h > full() / 2, h); } });
  });

  window.DSC_DOCK = {
    /** Tools folded away on iPhone: one finger only moves around the drawing. */
    moveOnly: function () { return phone.matches && isMin(); },
    setMin: setMin,
    /** Open (true) or close (false) the drawer, animated. */
    slide: function (open) { slide(open); },
  };

  var saved = null; try { saved = localStorage.getItem(KEY); } catch (_) {}
  setMin(saved === '1', true);
})();
