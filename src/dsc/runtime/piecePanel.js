// Piece panel: tap a piece on Draw and everything about that one counter is here.
//
//   Island ✎             24.50 sq ft   🗑  ✕
//   [Kitchen sink 30" × 18"]                   (only when it has cutouts)
//   [+ Cutout]  [+ Backsplash]  [+ Waterfall]
//
// Name: ✎ renames. Cutouts: a chip opens the cutout editor, + Cutout opens the picker (cutouts.js:
// DSC_CUTOUTS.add / edit). Backsplash / Waterfall: a Height box, then tap the counter edge it goes
// on (toolbar.js: DSC_TOOLBAR.attach), then back here. Delete: Undo brings it back.
//
// iPhone: the panel takes the place of the tools at the bottom (inside #toolWrap, see dock.js).
// iPad: a card pinned top-left of the drawing.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage');
  var phone = matchMedia('(max-width:699px)');
  var panel = document.createElement('div');
  panel.id = 'piecePanel'; panel.setAttribute('role', 'region'); panel.setAttribute('aria-label', 'Selected piece');
  var renaming = false, sig = '';

  function home() {
    var target = phone.matches ? $('toolWrap') : stage;
    if (target && panel.parentNode !== target) target.appendChild(panel);
  }
  home();
  if (phone.addEventListener) phone.addEventListener('change', function () { home(); sig = ''; draw(); });

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pieceById(id) { return S.pieces.find(function (p) { return p.id === id; }) || null; }
  function selectedPiece() {
    if (S.sel == null || S.tool !== 'rect' || S.draft || dimCtx || angleCtx) return null;
    if (window.DSC_DOCK && DSC_DOCK.moveOnly()) return null;
    return pieceById(S.sel);
  }
  var ROLE = { backsplash: 'Backsplash', waterfall: 'Waterfall' };
  var TRASH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>';

  function render() {
    var att = window.DSC_TOOLBAR && DSC_TOOLBAR.attaching();
    var pc = att ? null : selectedPiece();
    var open = !!(att || pc);
    document.body.classList.toggle('piece-open', open);
    panel.classList.toggle('on', open);
    if (!open) { sig = ''; renaming = false; return; }
    var s;
    if (att) s = 'att|' + att + '|' + DSC_TOOLBAR.heights[att];
    else s = [pc.id, pc.name, areaSqIn(pc.pts).toFixed(0), renaming, JSON.stringify((pc.cutouts || []).map(function (c) { return [c.id, c.type, c.preset, c.shape, c.w, c.d]; }))].join('|');
    if (s === sig) return;
    if (panel.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // don't rebuild under a typing finger
    sig = s;
    if (att) {
      panel.innerHTML = '<div class="ppHead"><b>' + ROLE[att] + '</b><button type="button" class="ppX" data-act="cancel" aria-label="Cancel">✕</button></div>'
        + '<div class="ppRow"><label class="ppF"><span>Height</span><input id="ppHeight" inputmode="decimal" autocomplete="off" value="' + DSC_TOOLBAR.heights[att] + '"></label>'
        + '<span class="ppNote">Tap an edge</span></div>';
      return;
    }
    var cuts = (pc.cutouts || []).map(function (co) {
      return '<button type="button" class="ppChip" data-co="' + co.id + '"><span>' + esc(DSC_CUTOUTS.label(co)) + '</span><small>' + esc(DSC_CUTOUTS.size(co)) + '</small></button>';
    }).join('');
    var title = renaming
      ? '<input id="ppName" class="ppName" value="' + esc(pc.name) + '" autocomplete="off" aria-label="Piece name">'
      : '<button type="button" class="ppTitle" data-act="rename" aria-label="Rename ' + esc(pc.name) + '"><b>' + esc(pc.name) + '</b><span aria-hidden="true">✎</span></button>';
    var flat = !pc.role;   // a backsplash / waterfall doesn't get its own splash
    panel.innerHTML = '<div class="ppHead">' + title + '<span class="ppSq">' + (areaSqIn(pc.pts) / 144).toFixed(2) + ' sq ft</span>'
      + '<button type="button" class="ppDel" data-act="delete" aria-label="Delete ' + esc(pc.name) + '">' + TRASH + '</button>'
      + '<button type="button" class="ppX" data-act="close" aria-label="Close">✕</button></div>'
      + (cuts ? '<div class="ppRow ppCuts">' + cuts + '</div>' : '')
      + '<div class="ppRow"><button type="button" class="ppAdd" data-act="addCut">+ Cutout</button>'
      + (flat ? '<button type="button" class="ppAdd" data-act="splash">+ Backsplash</button><button type="button" class="ppAdd" data-act="waterfall">+ Waterfall</button>' : '')
      + '</div>';
    if (renaming) { var n = $('ppName'); n.focus(); n.select(); }
  }

  function finishRename(save) {
    var n = $('ppName'), pc = pieceById(S.sel);
    if (save && n && pc && n.value.trim() && n.value.trim() !== pc.name) { pc.name = n.value.trim(); renaming = false; sig = ''; refresh(); return; }
    renaming = false; sig = ''; draw();
  }

  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var pc = pieceById(S.sel), act = b.dataset.act;
    if (act === 'cancel') return DSC_TOOLBAR.cancel();
    if (!pc) return;
    if (b.dataset.co) { var co = (pc.cutouts || []).find(function (c) { return String(c.id) === b.dataset.co; }); if (co) DSC_CUTOUTS.edit(pc, co); return; }
    if (act === 'close') { DSC_CUTOUTS.close(); S.sel = null; draw(); return; }
    if (act === 'rename') { renaming = true; sig = ''; render(); return; }
    if (act === 'addCut') return DSC_CUTOUTS.add(pc);
    if (act === 'splash') { DSC_CUTOUTS.close(); return DSC_TOOLBAR.attach('backsplash', pc.id); }
    if (act === 'waterfall') { DSC_CUTOUTS.close(); return DSC_TOOLBAR.attach('waterfall', pc.id); }
    if (act === 'delete') {
      DSC_CUTOUTS.close();
      S.pieces = S.pieces.filter(function (x) { return x !== pc; });
      S.sel = null; refresh();                       // records undo history, so Undo brings it back
    }
  });
  panel.addEventListener('keydown', function (e) {
    e.stopPropagation();                             // the drawing's own keyboard shortcuts stay out
    if (e.target.id === 'ppName') { if (e.key === 'Enter') finishRename(true); if (e.key === 'Escape') finishRename(false); }
    if (e.target.id === 'ppHeight' && e.key === 'Enter') e.target.blur();
  });
  panel.addEventListener('focusout', function (e) { if (e.target.id === 'ppName') setTimeout(function () { if (renaming) finishRename(true); }, 0); });
  panel.addEventListener('change', function (e) {
    if (e.target.id === 'ppHeight') { var r = DSC_TOOLBAR.attaching(); if (r) e.target.value = DSC_TOOLBAR.setHeight(r, e.target.value); }
  });

  // Re-render after every redraw (draw is the tool's global; selection and tools change through it).
  var toolDraw = draw;
  draw = function () { toolDraw.apply(this, arguments); render(); };
  render();
})();
