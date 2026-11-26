// The tool's "chrome" inside the app: friendlier labels, the iPhone pull-up
// details sheet, on-canvas controls (Fit bottom-left, Undo/Redo bottom-right; zooming
// is by pinch or double-tap-and-drag, see gestures.js), a one-time gesture tip, and the
// link to the app (undo/redo state out, commands in).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage');

  // --- labels -----------------------------------------------------------------
  var labels = { tRect: 'Draw', tBump: 'Bumps & curves', tFillet: 'Fillet', tOffset: 'Offset', tEdge: 'Edges', tCutout: 'Cutouts', tLayout: 'Slab layout' };
  for (var k in labels) if ($(k)) $(k).textContent = labels[k];
  // Label each options row with the tool it belongs to ("Draw ›"), so it reads as a sub-row.
  var SUB_OF = { drawSubBar: 'tRect', bumpSubBar: 'tBump', filletSubBar: 'tFillet', offsetSubBar: 'tOffset', edgeSubBar: 'tEdge' };
  Object.keys(SUB_OF).forEach(function (bar) {
    var el = $(bar), main = $(SUB_OF[bar]); if (!el || !main) return;
    var tag = document.createElement('span'); tag.className = 'subOf'; tag.textContent = main.textContent + ' ›';
    el.insertBefore(tag, el.firstChild);
  });
  // The Pieces & details panel is gone (pieces are on the canvas; totals are on Price).
  // Its few settings move into the tool rows they belong to:
  //   Draw ›   Depth (counter width for new runs)      Edges ›  Profile, Splash ft, Splash ht
  function moveField(id, bar, label, width) {
    var f = $(id), b = $(bar); if (!f || !b) return;
    var l = document.createElement('label'); l.className = 'subField';
    l.innerHTML = '<span class="dimLabel">' + label + '</span>';
    if (width) f.style.width = width;
    l.appendChild(f); b.appendChild(l);
  }
  moveField('depth', 'drawSubBar', 'Depth (in)', '64px');
  moveField('edgeSel', 'edgeSubBar', 'Profile');
  moveField('bsLf', 'edgeSubBar', 'Splash ft', '60px');
  moveField('bsH', 'edgeSubBar', 'Splash ht (in)', '56px');
  var done = $('layoutClose'); done.textContent = 'Done'; done.classList.remove('danger'); done.classList.add('primary');

  // --- on-canvas controls: Fit (bottom left), Undo / Redo (bottom right) -----------
  var ICON = {
    fit: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    undo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
    redo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/></svg>',
  };
  // zoom buttons are gone (pinch or double-tap-and-drag instead); kept hidden for the tool's code
  $('zOut').hidden = true; $('zIn').hidden = true;
  var fitCtl = document.createElement('div'); fitCtl.id = 'fitCtl'; fitCtl.className = 'floatCtl';
  $('btnFit').innerHTML = ICON.fit + '<span>Fit</span>'; $('btnFit').setAttribute('aria-label', 'Fit all pieces on screen');
  fitCtl.appendChild($('btnFit'));
  stage.appendChild(fitCtl);

  /** Floating Undo / Redo. They act on the drawing, or on Slabs & layout while it's open.
   *  make() returns a new pair (the drawing and the layout workspace each have one). */
  var histEls = [];
  function inLayout() { return !!(window.DSC_LAYOUT_VIEW && DSC_LAYOUT_VIEW.isOpen()); }
  function canUndo() { var lay = inLayout() && window.DSC_LAYOUT; return lay ? lay.canUndo() : !$('btnUndo').disabled; }
  function canRedo() { var lay = inLayout() && window.DSC_LAYOUT; return lay ? lay.canRedo() : !$('btnRedo').disabled; }
  function undo() { if (inLayout()) DSC_LAYOUT.undo(); else $('btnUndo').click(); refreshHist(); }
  function redo() { if (inLayout()) DSC_LAYOUT.redo(); else $('btnRedo').click(); refreshHist(); }
  function makeHist() {
    var el = document.createElement('div'); el.className = 'floatCtl histCtl'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'History');
    el.innerHTML = '<button type="button" class="hUndo" aria-label="Undo" title="Undo">' + ICON.undo + '</button>'
      + '<button type="button" class="hRedo" aria-label="Redo" title="Redo">' + ICON.redo + '</button>';
    el.querySelector('.hUndo').onclick = undo; el.querySelector('.hRedo').onclick = redo;
    histEls.push(el); refreshHist(); return el;
  }
  function refreshHist() {
    var u = !canUndo(), r = !canRedo();
    histEls.forEach(function (el) { el.querySelector('.hUndo').disabled = u; el.querySelector('.hRedo').disabled = r; });
  }
  var drawHist = makeHist(); drawHist.id = 'histCtl';
  stage.appendChild(drawHist);
  window.DSC_HIST = { make: makeHist, refresh: refreshHist };

  // --- details: pull-up sheet on iPhone, side panel on iPad ----------------------
  var aside = document.querySelector('aside'), toggle = $('asideToggle');
  var phone = matchMedia('(max-width:699px)');
  var handheld = Math.min(screen.width, screen.height) < 500; // an iPhone in either orientation
  var scrim = document.createElement('div'); scrim.id = 'sheetScrim'; document.body.appendChild(scrim);
  function sync() {
    var closed = aside.classList.contains('collapsed');
    toggle.textContent = phone.matches ? (closed ? 'Pieces & details  ⌃' : 'Done  ⌄') : (closed ? '‹' : '›');
    document.body.classList.toggle('sheet-open', phone.matches && !closed);
  }
  if (phone.matches || handheld) aside.classList.add('collapsed');
  var toolToggle = toggle.onclick;
  toggle.onclick = function () { toolToggle(); sync(); };
  scrim.onclick = function () { aside.classList.add('collapsed'); sync(); resize(); };
  if (phone.addEventListener) phone.addEventListener('change', function () { sync(); resize(); });
  sync(); resize();
  // Open every job framed: all pieces in view. Until you touch the drawing, keep it
  // framed as the area settles (the app sizes the frame after load, rotation, etc.).
  var autoFit = S.pieces.length > 0;
  ['pointerdown', 'wheel'].forEach(function (t) { stage.addEventListener(t, function () { autoFit = false; }, { capture: true, once: true }); });
  // Re-fit the canvas whenever its box changes (panel, rotation, sheet), not only on window resize.
  function onBox() { resize(); if (autoFit && cv.clientWidth > 50 && cv.clientHeight > 50) fitToPieces(); }
  if (window.ResizeObserver) new ResizeObserver(onBox).observe(stage);
  requestAnimationFrame(onBox);

  // --- iOS: no page zoom / text loupe from the drawing (see theme.css for the CSS side) --
  ['gesturestart', 'gesturechange'].forEach(function (t) { document.addEventListener(t, function (e) { e.preventDefault(); }, { passive: false }); });

  // --- one-time gesture tip on touch screens ------------------------------------
  if (matchMedia('(pointer:coarse)').matches) {
    var tip = document.createElement('div'); tip.id = 'gestureTip';
    tip.textContent = 'One finger draws · double-tap & drag to zoom';
    stage.appendChild(tip);
    var hide = function () { tip.classList.add('gone'); };
    setTimeout(hide, 4500);
    stage.addEventListener('pointerdown', hide, { once: true });
  }

  // --- link to the app -----------------------------------------------------------
  // Undo/redo state goes out to the app too (it can also send undo / redo commands).
  function post() {
    refreshHist();
    parent.postMessage({ type: 'dsc-ui', jobId: window.DSC_JOB, canUndo: canUndo(), canRedo: canRedo() }, '*');
  }
  window.DSC_UI_POST = post;
  ['btnUndo', 'btnRedo'].forEach(function (id) { new MutationObserver(post).observe($(id), { attributes: true }); });
  post();
  window.addEventListener('message', function (e) {
    if (e.source !== parent || !e.data || e.data.type !== 'dsc-cmd') return;
    if (e.data.cmd === 'material') {   // the job's material + thickness, for the slab cards
      window.DSC_MATERIAL = String(e.data.label || '');
      if (window.DSC_LAYOUT_VIEW && DSC_LAYOUT_VIEW.isOpen()) DSC_LAYOUT_VIEW.render();
      return;
    }
    if (e.data.cmd === 'view') {   // the app's Draw / Layout tabs
      var lv = window.DSC_LAYOUT_VIEW; if (!lv) return;
      if (e.data.view === 'layout') { if (!lv.isOpen()) lv.open(); } else if (lv.isOpen()) lv.close();
      return;
    }
    if (e.data.cmd === 'undo') undo();
    if (e.data.cmd === 'redo') redo();
    post();
  });
})();
