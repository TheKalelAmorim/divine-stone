// Drawing toolbar, four top-level tools. Every existing tool keeps its behaviour; this only
// moves it into a hierarchy (the tool's own buttons stay in the page, hidden, and are what the
// new buttons press):
//
//   Draw            Tops · Backsplash · Waterfall   (the normal run drawing; each new piece is
//                                                    tagged with that role: pc.role) · Run/Poly
//   Configurations  Bumps · Curves · Fillet · Offset · Cutouts   (each opens its own options row)
//   Edges           Finished · Unfinished · Appliance · Mitered · Edge profile
//   Transform       Rotate · Parallel · Align · Straighten · Depth · Units · Snapping
//
// Roles: Backsplash and Waterfall are added from an edge: pick one, set its Height, tap a counter
// edge — the piece appears 1" off that edge, as long as the edge and as tall as the height (the
// same machinery as Edges › Mitered: doMiter). A waterfall's edge becomes Mitered; a backsplash's
// edge becomes Unfinished (it sits on the wall side). The new piece is an ordinary run, so bumps,
// notches, curves and resizing all work on it afterwards. "Draw by hand" draws one as a run
// instead (its width is then the height). Heights are remembered per role: backsplash 18",
// waterfall 35". The 3D view stands them up on that exact edge (see Render3D).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var mainBar = document.querySelector('.toolStack .toolbar');
  var ROLE_NAME = { backsplash: 'Backsplash', waterfall: 'Waterfall' };
  var roleDepth = { counter: null, backsplash: 18, waterfall: 35 };
  if (!S.drawRole) S.drawRole = 'counter';
  S.attachRole = null;            // 'backsplash' | 'waterfall' while picking an edge to add one to
  var byHand = false;             // Draw by hand instead of from an edge

  function el(tag, attrs, html) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  function btn(id, label, title) { return el('button', { type: 'button', id: id, title: title || label }, label); }

  // ---------- top level ----------
  ['tRect', 'tBump', 'tCurve', 'tFillet', 'tOffset', 'tEdge', 'tCutout'].forEach(function (id) { if ($(id)) $(id).classList.add('tbHidden'); });
  var G = {
    draw: btn('gDraw', 'Draw', 'Draw tops, backsplashes and waterfalls'),
    config: btn('gConfig', 'Configurations', 'Bumps, curves, fillets, offsets and cutouts'),
    edges: btn('gEdges', 'Edges', 'Finished, unfinished, appliance and mitered edges; edge profile'),
    transform: btn('gTransform', 'Transform', 'Rotate, parallel, align, straighten; depth, units, snapping'),
  };
  mainBar.insertBefore(G.transform, mainBar.firstChild);
  mainBar.insertBefore(G.edges, G.transform);
  mainBar.insertBefore(G.config, G.edges);
  mainBar.insertBefore(G.draw, G.config);

  // ---------- second-level rows ----------
  function row(id) { var r = el('div', { id: id, class: 'toolbar groupBar' }); return r; }
  var drawBar = row('drawGroupBar'), cfgBar = row('configGroupBar'), trBar = row('transformGroupBar');
  mainBar.insertAdjacentElement('afterend', trBar);
  mainBar.insertAdjacentElement('afterend', cfgBar);
  mainBar.insertAdjacentElement('afterend', drawBar);

  // Draw: roles, then the existing Run / Poly method button, then the quick splash estimate
  var ROLES = [['counter', 'Tops'], ['backsplash', 'Backsplash'], ['waterfall', 'Waterfall']];
  ROLES.forEach(function (r) { var b = btn('role-' + r[0], r[1], 'Draw ' + r[1].toLowerCase() + ' pieces'); b.dataset.role = r[0]; drawBar.appendChild(b); });
  var hLbl = el('label', { class: 'subField roleH' }, '<span class="dimLabel">Height (in)</span><input id="roleH" type="text" inputmode="decimal" autocomplete="off">');
  drawBar.appendChild(hLbl);
  var handBtn = btn('roleHand', 'Draw by hand', 'Draw it as a run instead of from an edge');
  handBtn.classList.add('roleHand'); drawBar.appendChild(handBtn);
  if ($('mDrawMode')) drawBar.appendChild($('mDrawMode'));
  // the old quick estimate (linear ft × height) is gone: the width comes from the edge you tap.
  // A job that still has an estimate typed in keeps showing it, so nothing is priced out of sight.
  ['bsLf', 'bsH'].forEach(function (id) { var f = $(id), l = f && f.closest('label'); if (l) { l.classList.add('splashEst'); drawBar.appendChild(l); } });
  var splashLbl = $('bsLf') && $('bsLf').closest('label');
  if (splashLbl) splashLbl.querySelector('.dimLabel').textContent = 'Old estimate: splash ft';
  var splashH = $('bsH') && $('bsH').closest('label');
  if (splashH) splashH.querySelector('.dimLabel').textContent = 'ht (in)';
  function legacySplash() { return (+($('bsLf') && $('bsLf').value) || 0) > 0; }

  // Configurations: proxies for the tools' own (hidden) buttons; each then shows its options row
  var CFG = [['tBump', 'Bumps'], ['tCurve', 'Curves'], ['tFillet', 'Fillet'], ['tOffset', 'Offset'], ['tCutout', 'Cutouts']];
  var CFG_TOOL = { tBump: 'bump', tCurve: 'curve', tFillet: 'fillet', tOffset: 'offset', tCutout: 'cutout' };
  var lastCfg = 'tBump';
  CFG.forEach(function (c) { var b = btn('c-' + c[0], c[1]); b.dataset.tool = c[0]; cfgBar.appendChild(b); });
  ['bumpSubBar', 'curveSubBar', 'filletSubBar', 'offsetSubBar'].forEach(function (id) { if ($(id)) $(id).classList.add('lvl3'); });

  // Transform: the rotate family (moved), then Depth, Units, Snapping
  var ROT = { mRotateFree: 'rotate', mRotateParallel: 'parallel', mRotateAlign: 'align', mRotateStraighten: 'straighten' };
  var lastRot = 'rotate';
  Object.keys(ROT).forEach(function (id) {
    var b = $(id); if (!b) return;
    trBar.appendChild(b);
    b.onclick = function () { lastRot = ROT[id]; if (!(S.tool === 'rotate' && S.rotateMode === ROT[id])) setRotateMode(ROT[id]); };
  });
  var depthLbl = $('depth') && $('depth').closest('label'); if (depthLbl) trBar.appendChild(depthLbl);
  if ($('tUnits')) trBar.appendChild($('tUnits'));
  // Snap: a floating button on the canvas, top right (styled like Fit and Undo); tap to cycle
  // Both > Edges > Corners > Off.
  if ($('tMagnet') && $('stage')) {
    var snapCtl = document.createElement('div'); snapCtl.id = 'snapCtl'; snapCtl.className = 'floatCtl';
    snapCtl.appendChild($('tMagnet')); $('stage').appendChild(snapCtl);
    var MAG_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 7h4M14 7h4"/></svg>';
    var MAG_TXT = { both: 'Snap', edge: 'Snap: edges', corner: 'Snap: corners', off: 'Snap off' };
    var prevMag = applyMagnetUI;
    applyMagnetUI = function () {
      prevMag.apply(this, arguments);
      var b = $('tMagnet'); b.innerHTML = MAG_ICON + '<span>' + MAG_TXT[S.magnetMode] + '</span>';
      b.setAttribute('aria-label', b.title);
    };
    applyMagnetUI();
  }

  // Edges: Finished first, then the rest, then the profile picker
  var eb = $('edgeSubBar');
  if (eb && $('mEdgeFinished')) {
    eb.insertBefore($('mEdgeFinished'), eb.firstChild);
    var prof = $('edgeSel') && $('edgeSel').closest('label');
    if (prof) { prof.querySelector('.dimLabel').textContent = 'Edge profile'; eb.appendChild(prof); }
  }

  // ---------- which group is on ----------
  function group() {
    if (S.tool === 'rect') return 'draw';
    if (S.tool === 'edge' && S.attachRole) return 'draw';
    if (S.tool === 'rotate') return 'transform';
    if (S.tool === 'edge') return 'edges';
    return 'config';
  }
  var counterDepth = null;
  function setRole(r) {
    var d = $('depth');
    if (d && S.drawRole !== r) {
      if (S.drawRole === 'counter') counterDepth = +d.value || counterDepth;
      if (r === 'counter' && counterDepth) d.value = counterDepth;
    }
    S.drawRole = r;
    if (d && r !== 'counter' && byHand) d.value = roleDepth[r];   // drawn by hand: its width is the height
    $('roleH').value = roleDepth[r] != null ? roleDepth[r] : '';
  }
  /** Go to the right tool for the current role: tap-an-edge, or drawing runs. */
  function enterRole() {
    if (S.drawRole !== 'counter' && !byHand) {
      S.attachRole = S.drawRole;
      if (S.tool !== 'edge') $('tEdge').click();
      setEdgeMode('mitered');                      // the edge-pick + preview machinery (syncs the UI)
    } else {
      S.attachRole = null;
      if (S.tool !== 'rect') $('tRect').click(); else syncToolUI();
    }
  }

  G.draw.onclick = function () { enterRole(); };
  G.config.onclick = function () { S.attachRole = null; if (group() !== 'config') $(lastCfg).click(); };
  G.edges.onclick = function () { S.attachRole = null; if (S.tool !== 'edge') $('tEdge').click(); else syncToolUI(); };
  G.transform.onclick = function () { S.attachRole = null; if (S.tool !== 'rotate') setRotateMode(lastRot); };
  drawBar.addEventListener('click', function (e) {
    if (e.target.closest('#roleHand')) { byHand = !byHand; setRole(S.drawRole); return enterRole(); }
    var b = e.target.closest('button[data-role]'); if (!b) return;
    if (b.dataset.role !== S.drawRole) byHand = false;
    setRole(b.dataset.role);
    enterRole();
  });
  $('roleH').addEventListener('change', function () {
    var v = parseFloat(String(this.value).replace(/["”]|in(ches)?/gi, ''));
    if (S.drawRole === 'counter') return;
    if (isFinite(v) && v > 0 && v <= 120) { roleDepth[S.drawRole] = v; if (byHand && $('depth')) $('depth').value = v; }
    this.value = roleDepth[S.drawRole];
    draw();
  });
  $('roleH').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') this.blur(); });
  cfgBar.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tool]'); if (!b) return;
    lastCfg = b.dataset.tool;
    if (S.tool !== CFG_TOOL[b.dataset.tool]) $(b.dataset.tool).click();
  });

  var prevSync = syncToolUI;
  syncToolUI = function () {
    prevSync.apply(this, arguments);
    if (S.tool !== 'edge') S.attachRole = null;            // left for another tool
    var g = group();
    document.body.classList.toggle('attachMode', !!S.attachRole);
    drawBar.classList.toggle('role', S.drawRole !== 'counter');
    drawBar.classList.toggle('hand', byHand);
    handBtn.classList.toggle('on', byHand);
    drawBar.classList.toggle('legacySplash', S.drawRole === 'backsplash' && legacySplash());
    Object.keys(G).forEach(function (k) { G[k].classList.toggle('on', k === g); G[k].setAttribute('aria-pressed', String(k === g)); });
    drawBar.classList.toggle('show', g === 'draw');
    cfgBar.classList.toggle('show', g === 'config');
    trBar.classList.toggle('show', g === 'transform');
    drawBar.querySelectorAll('button[data-role]').forEach(function (b) { b.classList.toggle('on', b.dataset.role === S.drawRole); });

    cfgBar.querySelectorAll('button[data-tool]').forEach(function (b) { b.classList.toggle('on', S.tool === CFG_TOOL[b.dataset.tool]); });
    if (g === 'draw' && S.drawRole !== 'counter') $('hint').textContent = byHand
      ? (S.drawRole === 'backsplash' ? 'Draw the backsplash as a run along the wall edge — its width is the height.' : 'Draw the waterfall as a run off the end it drops from — its width is the drop.')
      : (S.drawRole === 'backsplash' ? 'Set the height, then tap the wall edge of a counter — the backsplash appears 1" off it, as long as that edge.'
        : 'Set the height, then tap the counter edge it drops from — the waterfall appears 1" off it and that edge turns Mitered.');
  };

  // ---------- adding a backsplash / waterfall from an edge (Edges › Mitered's doMiter) ----------
  var prevMiter = doMiter;
  doMiter = function (pc, edgeIdx) {
    var role = S.attachRole;
    if (!role) return prevMiter.apply(this, arguments);
    var mh = $('miterHeight'), keep = mh.value, count = S.pieces.length;
    var before = S.pieces.map(function (p) { return (p.edged || []).slice(); });
    mh.value = roleDepth[role];
    try { prevMiter.call(this, pc, edgeIdx); } finally { mh.value = keep; S.miterPreview = null; }   // no stale preview left on a phone
    if (S.pieces.length === count) return;               // didn't fit there
    var np = S.pieces[S.pieces.length - 1], R = np.miterRoles || {};
    np.role = role;
    np.name = ROLE_NAME[role] + ' ' + S.pieces.filter(function (p) { return p.role === role; }).length;
    if (role === 'backsplash') {
      // a backsplash isn't a miter: leave every other edge as it was; the counter's edge is a wall
      // edge (unfinished), the splash's top is finished, the rest unfinished
      S.pieces.forEach(function (p, i) { if (i < before.length) p.edged = before[i]; });
      pc.edged[edgeIdx] = 'unfinished';
      np.edged = np.pts.map(function () { return false; });
      if (R.far != null) np.edged[R.far] = 'finished';
    }
    refresh();
  };
  // the preview shows a backsplash in blue (a waterfall keeps the miter purple)
  var prevPreview = drawMiterPreview;
  drawMiterPreview = function () {
    if (S.attachRole !== 'backsplash') return prevPreview.apply(this, arguments);
    var root = document.documentElement, old = root.style.getPropertyValue('--edge-mitered');
    root.style.setProperty('--edge-mitered', '#2563EB');
    try { withHeight(prevPreview, this, arguments); } finally { if (old) root.style.setProperty('--edge-mitered', old); else root.style.removeProperty('--edge-mitered'); }
  };
  var prevPreview2 = drawMiterPreview;
  drawMiterPreview = function () { return S.attachRole === 'waterfall' ? withHeight(prevPreview2, this, arguments) : prevPreview2.apply(this, arguments); };
  // A finger has no hover, so on a tap pick the edge under it first (Mitered used to need a hover)
  document.getElementById('stage').addEventListener('pointerdown', function (e) {
    if (S.tool !== 'edge' || S.edgeMode !== 'mitered' || (e.pointerType === 'mouse' && S.miterPreview)) return;
    var r = cv.getBoundingClientRect();
    S.miterPreview = findMiterTarget(toWorld({ x: e.clientX - r.left, y: e.clientY - r.top }));
  }, true);
  /** Run f with the miter height set to the role's height (the preview's size and its label). */
  function withHeight(f, self, args) {
    var mh = $('miterHeight'), keep = mh.value; mh.value = roleDepth[S.attachRole];
    try { return f.apply(self, args); } finally { mh.value = keep; }
  }

  // ---------- new pieces get the role being drawn ----------
  var prevAdd = addPiece;
  addPiece = function () {
    prevAdd.apply(this, arguments);
    var pc = S.pieces[S.pieces.length - 1], r = S.drawRole || 'counter';
    if (pc && r !== 'counter' && !pc.miterOf) {
      pc.role = r;
      pc.name = ROLE_NAME[r] + ' ' + S.pieces.filter(function (p) { return p.role === r; }).length;
    }
  };

  // ---------- 2D: backsplash / waterfall pieces get a tint, so they read differently ----------
  var TINT = { backsplash: 'rgba(59,130,246,.16)', waterfall: 'rgba(168,85,247,.16)' };
  var prevDraw = draw;
  draw = function () {
    prevDraw.apply(this, arguments);
    ctx.save();
    S.pieces.forEach(function (pc) {
      if (!TINT[pc.role]) return;
      ctx.beginPath(); pc.pts.forEach(function (q, i) { var s = toScreen(q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.closePath();
      ctx.fillStyle = TINT[pc.role]; ctx.fill();
    });
    ctx.restore();
  };

  syncToolUI(); draw();
  setRole(S.drawRole);
  window.DSC_TOOLBAR = { group: group, setRole: setRole, enterRole: enterRole, heights: roleDepth };
})();
