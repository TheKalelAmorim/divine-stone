// iPhone bottom dock: a slim pull handle above the tools (no text).
//
//   swipe down (or tap the handle)   tools fold away: MOVE MODE. One finger only moves
//                                    around the drawing; nothing can be drawn, selected or
//                                    changed by accident (see gestures.js, DSC_DOCK.moveOnly).
//   swipe up (or tap again)          tools come back: EDIT MODE, everything works as usual.
//
// The choice is remembered on this device. Hidden on iPad (CSS), which has room for both,
// so iPad is always in edit mode.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var main = document.querySelector('main'), tools = document.querySelector('.toolStack');
  var KEY = 'dsc-dock-min';
  var phone = matchMedia('(max-width:699px)');

  var dock = document.createElement('div');
  dock.id = 'dock';
  dock.innerHTML = '<button type="button" id="dockHandle" aria-label="Hide tools"><span></span></button>';
  main.insertBefore(dock, tools);

  var note = document.createElement('div'); note.id = 'modeNote'; note.setAttribute('role', 'status');
  $('stage').appendChild(note);
  var noteT = 0;
  function flash(t) { var tip = $('gestureTip'); if (tip) tip.classList.add('gone'); note.textContent = t; note.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(function () { note.classList.remove('on'); }, 1400); }

  function isMin() { return document.body.classList.contains('dock-min'); }
  function setMin(on, quiet) {
    var was = isMin();
    document.body.classList.toggle('dock-min', on);
    $('dockHandle').setAttribute('aria-label', on ? 'Show tools (edit mode)' : 'Hide tools (move mode)');
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) {}
    if (on) { S.sel = null; S.hover = null; if (window.DSC_PIECE_ACTIONS && DSC_PIECE_ACTIONS.hide) DSC_PIECE_ACTIONS.hide(); }
    if (!quiet && was !== on) flash(on ? 'Move mode · swipe up to edit' : 'Edit mode');
    resize(); draw();
  }

  $('dockHandle').onclick = function () { setMin(!isMin()); };

  // Vertical swipes on the dock or the tool rows (sideways swipes still scroll the tools).
  var start = null;
  [dock, tools].forEach(function (el) {
    el.addEventListener('touchstart', function (e) { var t = e.touches[0]; start = { x: t.clientX, y: t.clientY }; }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (!start) return;
      var t = e.changedTouches[0], dx = t.clientX - start.x, dy = t.clientY - start.y; start = null;
      // A plain tap on the handle: act on it right here (a swipe just before can
      // leave the browser skipping the follow-up click). preventDefault stops a double fire.
      var btn = el === dock && e.target.closest && e.target.closest('#dockHandle');
      if (btn && Math.abs(dx) < 10 && Math.abs(dy) < 10) { e.preventDefault(); btn.click(); return; }
      if (Math.abs(dy) < 28 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
      if (dy > 0) setMin(true); else if (isMin()) setMin(false);
    }, { passive: false });
  });

  window.DSC_DOCK = {
    /** Tools folded away on iPhone: one finger only moves around the drawing. */
    moveOnly: function () { return phone.matches && isMin(); },
    setMin: setMin,
  };

  var saved = null; try { saved = localStorage.getItem(KEY); } catch (_) {}
  setMin(saved === '1', true);
})();
