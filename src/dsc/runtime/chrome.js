// The tool's "chrome" inside the app: friendlier labels, the iPhone pull-up
// details sheet, on-canvas view controls (zoom out / fit / zoom in), a one-time
// gesture tip, and the link to the app (undo/redo state out, commands in).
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
  var done = $('layoutClose'); done.textContent = 'Done'; done.classList.remove('danger'); done.classList.add('primary');

  // --- view controls, grouped on the canvas -----------------------------------
  var ICON = {
    minus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    plus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    fit: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  };
  var ctl = document.createElement('div'); ctl.id = 'viewCtl'; ctl.setAttribute('role', 'group'); ctl.setAttribute('aria-label', 'View');
  $('zOut').innerHTML = ICON.minus; $('zOut').setAttribute('aria-label', 'Zoom out'); $('zOut').title = 'Zoom out';
  $('zIn').innerHTML = ICON.plus; $('zIn').setAttribute('aria-label', 'Zoom in'); $('zIn').title = 'Zoom in';
  $('btnFit').innerHTML = ICON.fit + '<span>Fit</span>'; $('btnFit').setAttribute('aria-label', 'Fit all pieces');
  ctl.append($('zOut'), $('btnFit'), $('zIn'));
  stage.appendChild(ctl);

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

  // --- one-time gesture tip on touch screens ------------------------------------
  if (matchMedia('(pointer:coarse)').matches) {
    var tip = document.createElement('div'); tip.id = 'gestureTip';
    tip.textContent = 'One finger draws · two fingers move and zoom';
    stage.appendChild(tip);
    var hide = function () { tip.classList.add('gone'); };
    setTimeout(hide, 4500);
    stage.addEventListener('pointerdown', hide, { once: true });
  }

  // --- link to the app -----------------------------------------------------------
  // Undo/Redo in the app header act on the drawing, or on Slabs & layout while it's open.
  function inLayout() { return !!(window.DSC_LAYOUT_VIEW && DSC_LAYOUT_VIEW.isOpen()); }
  function post() {
    var lay = inLayout() && window.DSC_LAYOUT;
    parent.postMessage({ type: 'dsc-ui', jobId: window.DSC_JOB,
      canUndo: lay ? lay.canUndo() : !$('btnUndo').disabled, canRedo: lay ? lay.canRedo() : !$('btnRedo').disabled }, '*');
  }
  window.DSC_UI_POST = post;
  ['btnUndo', 'btnRedo'].forEach(function (id) { new MutationObserver(post).observe($(id), { attributes: true }); });
  post();
  window.addEventListener('message', function (e) {
    if (e.source !== parent || !e.data || e.data.type !== 'dsc-cmd') return;
    if (e.data.cmd === 'view') {   // the app's Draw / Layout tabs
      var lv = window.DSC_LAYOUT_VIEW; if (!lv) return;
      if (e.data.view === 'layout') { if (!lv.isOpen()) lv.open(); } else if (lv.isOpen()) lv.close();
      return;
    }
    if (inLayout()) { if (e.data.cmd === 'undo') DSC_LAYOUT.undo(); else DSC_LAYOUT.redo(); return post(); }
    if (e.data.cmd === 'undo') $('btnUndo').click();
    if (e.data.cmd === 'redo') $('btnRedo').click();
  });
})();
