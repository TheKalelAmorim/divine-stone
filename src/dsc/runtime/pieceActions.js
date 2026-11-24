// A small action bar that floats over the selected piece. Tap a piece to select
// it, then Delete is right there. Replaces the standalone Delete tool. Add more
// buttons to ACTIONS later (duplicate, rename, ...).
(function () {
  var stage = document.getElementById('stage');
  var bar = document.createElement('div');
  bar.id = 'pieceActions';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Selected piece');
  stage.appendChild(bar);

  var TRASH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>';
  var ACTIONS = [
    { id: 'paDelete', html: TRASH + '<span>Delete</span>', cls: 'danger', run: function (pc) {
        S.pieces = S.pieces.filter(function (x) { return x !== pc; });
        S.sel = null;
        refresh(); // records undo history, so Undo brings it back
      } },
  ];
  var name = document.createElement('span'); name.className = 'paName'; bar.appendChild(name);
  ACTIONS.forEach(function (a) {
    var b = document.createElement('button');
    b.type = 'button'; b.id = a.id; b.className = a.cls || ''; b.innerHTML = a.html;
    b.addEventListener('click', function () {
      var pc = S.pieces.find(function (p) { return p.id === S.sel; });
      if (pc) a.run(pc);
    });
    bar.appendChild(b);
  });

  function selectedPiece() {
    if (S.sel == null || drag || dimCtx || angleCtx || S.draft) return null;
    if (!(S.tool === 'rect' || (S.tool === 'rotate' && S.rotateMode === 'rotate'))) return null;
    return S.pieces.find(function (p) { return p.id === S.sel; }) || null;
  }

  function place() {
    var pc = selectedPiece();
    if (!pc) { bar.classList.remove('on'); return; }
    name.textContent = pc.name;
    bar.classList.add('on');
    var pts = pc.pts.map(toScreen);
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
    var top = Math.min.apply(null, ys), bottom = Math.max.apply(null, ys);
    var bw = bar.offsetWidth, bh = bar.offsetHeight, W = cv.clientWidth, H = cv.clientHeight;
    // above the piece, clear of its dimension labels; below it if there's no room
    var y = top - bh - 34;
    if (y < 8) y = bottom + 34;
    if (y + bh > H - 8) y = Math.max(8, Math.min(H - bh - 8, (top + bottom) / 2 - bh / 2));
    bar.style.left = Math.max(8, Math.min(W - bw - 8, cx - bw / 2)) + 'px';
    bar.style.top = y + 'px';
  }

  // Re-place after every redraw (draw is a global function in the tool).
  var toolDraw = draw;
  draw = function () { toolDraw.apply(this, arguments); place(); };
  place();
})();
