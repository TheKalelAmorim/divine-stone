// Right-click a piece on the drawing: a small menu at the pointer with Rename, Rotate and Delete
// piece. Rename turns the menu's title into a name box: Enter saves (Undo puts the old name back),
// Escape cancels.
// Rotate opens the exact-angle dial (degrees, clockwise / counter-clockwise, around the piece's
// middle). Works the same in every drawing phase (Counters, Details, Verticals, Edges, Cutouts):
// it listens on window in the capture phase, ahead of every tool's own handlers. The Rotate
// tool's right-click on its handle still opens the rotate dial.
(function () {
  var TRASH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  var css = document.createElement('style');
  css.textContent =
    '#pcMenu{position:fixed;z-index:60;min-width:200px;background:#fff;border:1px solid #E2E8F0;border-radius:12px;' +
    'box-shadow:0 10px 30px rgba(15,23,42,.16);padding:6px;font:14px Inter,system-ui,sans-serif;color:#0F172A}' +
    '#pcMenu .pcmHead{display:flex;justify-content:space-between;gap:12px;padding:6px 10px 8px;border-bottom:1px solid #F1F5F9;margin-bottom:4px}' +
    '#pcMenu .pcmName{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px}' +
    '#pcMenu .pcmArea{color:#64748B;white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '#pcMenu button{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:0 10px;border:0;border-radius:8px;' +
    'background:transparent;color:#B91C1C;font:inherit;font-weight:500;cursor:pointer;text-align:left}' +
    '#pcMenu button:hover,#pcMenu button:focus-visible{background:#FEF2F2;outline:none}';
  document.head.appendChild(css);

  var ROTATE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>';
  css.textContent += '#pcMenu button.pcmPlain{color:#0F172A}#pcMenu button.pcmPlain:hover,#pcMenu button.pcmPlain:focus-visible{background:#ECFDF5}';
  var PEN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  css.textContent += '#pcMenu .pcmInput{flex:1 1 auto;min-width:0;min-height:40px;font:inherit;font-weight:600;color:#0F172A;border:1px solid #10B981;border-radius:8px;padding:4px 8px;outline:none;box-shadow:0 0 0 3px #ECFDF5}';
  var menu = null, toolAt = null;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function close() { if (menu) { menu.remove(); menu = null; } }

  function open(pc, x, y, scr) {
    close();
    toolAt = S.tool;
    menu = document.createElement('div');
    menu.id = 'pcMenu'; menu.setAttribute('role', 'menu');
    var area = (areaSqIn(pc.pts) / 144).toFixed(2);
    menu.innerHTML = '<div class="pcmHead"><span class="pcmName">' + esc(pc.name || 'Piece') + '</span><span class="pcmArea">' + area + ' sq ft</span></div>' +
      '<button type="button" role="menuitem" id="pcmRename" class="pcmPlain">' + PEN + 'Rename</button>' +
      '<button type="button" role="menuitem" id="pcmRotate" class="pcmPlain">' + ROTATE + 'Rotate</button>' +
      '<button type="button" role="menuitem" id="pcmDelete">' + TRASH + 'Delete piece</button>';
    document.body.appendChild(menu);
    // keep it on screen
    var r = menu.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    menu.style.left = Math.max(4, Math.min(x, W - r.width - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, H - r.height - 4)) + 'px';
    menu.querySelector('#pcmRename').addEventListener('click', function () {
      var head = menu.querySelector('.pcmName');
      var inp = document.createElement('input');
      inp.className = 'pcmInput'; inp.id = 'pcmName'; inp.value = pc.name || ''; inp.setAttribute('aria-label', 'Piece name'); inp.autocomplete = 'off';
      head.replaceWith(inp);
      menu.querySelector('#pcmRename').remove();
      inp.focus(); inp.select();
      inp.addEventListener('keydown', function (e) {
        e.stopPropagation();                            // the drawing's shortcuts (Delete, Ctrl+Z…) stay out
        if (e.key === 'Enter') {
          e.preventDefault();
          var v = inp.value.trim();
          close();
          if (v && v !== pc.name) { pc.name = v; refresh(); } else draw();   // refresh records undo history
        }
      });
    });
    menu.querySelector('#pcmRotate').addEventListener('click', function () {
      close();
      try { if (window.DSC_CUTOUTS && DSC_CUTOUTS.close) DSC_CUTOUTS.close(); } catch (_) {}
      var p = scr || { x: cv.clientWidth / 2, y: cv.clientHeight / 2 };
      if (S.rotatePivot && S.rotatePivot.pieceId === pc.id) S.rotatePivot = null;   // spin around its middle
      openRotateDial({ pieceId: pc.id, x: p.x, y: p.y, w: 0, h: 0 });
    });
    menu.querySelector('#pcmDelete').addEventListener('click', function () {
      close();
      try { if (window.DSC_CUTOUTS && DSC_CUTOUTS.close) DSC_CUTOUTS.close(); } catch (_) {}
      S.pieces = S.pieces.filter(function (x) { return x !== pc; });
      S.sel = null; refresh();                        // records undo history: Undo brings it back
    });
    menu.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    menu.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    menu.querySelector('#pcmRename').focus({ preventScroll: true });
  }

  window.addEventListener('contextmenu', function (e) {
    if (e.target !== cv) return;
    e.preventDefault();                                 // never the browser's own menu on the drawing
    var r = cv.getBoundingClientRect(), scr = { x: e.clientX - r.left, y: e.clientY - r.top };
    // Rotate tool: a right-click on its handle opens the rotate dial, as before.
    var rb = S.rotateHandleBox;
    if (S.tool === 'rotate' && rb && scr.x >= rb.x && scr.x <= rb.x + rb.w && scr.y >= rb.y && scr.y <= rb.y + rb.h) { close(); return; }
    var pc = pieceAt(toWorld(scr));
    if (!pc) { close(); return; }
    e.stopImmediatePropagation();
    S.sel = pc.id; draw();
    open(pc, e.clientX, e.clientY, scr);
  }, true);

  window.addEventListener('pointerdown', function (e) { if (menu && !menu.contains(e.target)) close(); }, true);
  window.addEventListener('keydown', function (e) { if (menu && e.key === 'Escape') { e.stopPropagation(); close(); } }, true);
  window.addEventListener('wheel', close, { capture: true, passive: true });
  window.addEventListener('resize', close);
  window.addEventListener('blur', close);
  // a tool change, or the app switching to Layout, closes it
  window.addEventListener('message', function (e) { if (e.data && e.data.type === 'dsc-cmd' && e.data.cmd === 'view') close(); });
  var redraw = draw;
  draw = function () { redraw.apply(this, arguments); if (menu && S.tool !== toolAt) close(); };

  window.DSC_PIECE_MENU = { open: open, close: close, isOpen: function () { return !!menu; } };
})();
