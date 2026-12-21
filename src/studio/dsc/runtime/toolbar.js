// Drawing toolbar: the five phases of a drawing, outside in. Each phase's options show in a row
// under it, and go away when another phase is picked. Each button presses the tool's own (hidden)
// button, so every tool keeps its behaviour:
//
//   Counters   Depth                                   (draw runs: tool 'rect')
//   Verticals  (see below)
//   Details    Bumps · Radius · Arches · Diagonals · Fill, each one's options right under it
//   Verticals  Backsplash · Waterfall, Height right under the picked one         (tap a counter edge: 'edge' + attachRole)
//   Edges      Finished (› profiles) · Unfinished · Appliance · Mitered (› Height)   ('edge')
//   Cutouts    (tap inside a counter: 'cutout')
//
// Rotate and Delete are on the right-click menu of a piece (contextMenu.js).
// There is no floating piece box: clicking a piece in Counters just selects it. DSC_TOOLBAR.attach
// (role, pieceId) is kept for a caller that adds one vertical and returns to that piece; the
// Verticals phase stays in Verticals to add more.
//
// Hidden but still in the page (bring one back by un-hiding it here): Fillet, Offset, the Rotate
// tool, Parallel, Align, Straighten, the units toggle, Run/Poly, Draw by hand, bump Edit and every
// hint line.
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
    counters: btn('gCounters', 'Counters'),
    verticals: btn('gVerticals', 'Verticals'),
    details: btn('gDetails', 'Details'),
    edges: btn('gEdges', 'Edges'),
    cutouts: btn('gCutouts', 'Cutouts'),
  };
  var first = mainBar.firstChild;
  Object.keys(G).forEach(function (k) { mainBar.insertBefore(G[k], first); });

  // ---------- second-level rows ----------
  function row(id) { var r = el('div', { id: id, class: 'toolbar groupBar' }); return r; }
  var drawBar = row('drawGroupBar');
  var detailBar = row('detailGroupBar');
  var vertBar = row('vertGroupBar');
  mainBar.insertAdjacentElement('afterend', drawBar);
  drawBar.insertAdjacentElement('afterend', detailBar);
  detailBar.insertAdjacentElement('afterend', vertBar);
  // Details: one list of shape edits. Each one's options (curveSubBar / bumpSubBar / filletSubBar)
  // open right under it (theme.css orders them on desktop).
  //   Radius     Curves, corner mode     round a corner by the typed radius
  //   Arch       Curves, arch mode       bow an edge out or in
  //   Bumps      Bump tool               bump out or notch in an edge
  //   Diagonals  Curves, diag mode       clip an outside corner / fill an inside one by the typed length
  //   Fill       Fillet tool             tap two edges to close the gap between them (square only:
  //                                      round the new corner with Radius; no options row)
  var D = {
    bump: btn('dBump', 'Bumps', 'Bump out or notch in an edge'),
    radius: btn('dRadius', 'Radius', 'Round a corner'),
    arch: btn('dArch', 'Arches', 'Bow an edge out or in'),
    diag: btn('dDiag', 'Diagonals', 'Clip a corner off, or fill in an inside corner'),
    fill: btn('dFill', 'Fill/Trim', 'Tap two edges to close the gap between them'),
  };
  Object.keys(D).forEach(function (k) { detailBar.appendChild(D[k]); });
  var lastDetail = 'bump';   // the first in the list
  var CURVE_MODE = { radius: 'corner', arch: 'arch', diag: 'diag' };
  function detailNow() {
    if (S.tool === 'bump') return 'bump';
    if (S.tool === 'fillet') return 'fill';
    if (S.tool === 'curve') return S.curveMode === 'arch' ? 'arch' : S.curveMode === 'diag' ? 'diag' : 'radius';
    return null;
  }

  // Draw: roles, then the existing Run / Poly method button, then the quick splash estimate
  var ROLES = [['counter', 'Tops'], ['backsplash', 'Backsplash'], ['waterfall', 'Waterfall']];
  ROLES.forEach(function (r) { var b = btn('role-' + r[0], r[1], 'Draw ' + r[1].toLowerCase() + ' pieces'); b.dataset.role = r[0]; drawBar.appendChild(b); });
  var depthLbl = $('depth') && $('depth').closest('label');
  if (depthLbl) { depthLbl.classList.add('roleDepth'); var dl = depthLbl.querySelector('.dimLabel'); if (dl) dl.textContent = 'Depth'; drawBar.appendChild(depthLbl); }
  // Verticals: Backsplash · Waterfall · Height (the buttons are made with the roles above)
  var hLbl = el('label', { class: 'subField roleH' }, '<span class="dimLabel">Height</span><input id="roleH" type="text" inputmode="decimal" autocomplete="off">');
  var handBtn = btn('roleHand', 'Draw by hand', 'Draw it as a run instead of from an edge');
  handBtn.classList.add('roleHand'); drawBar.appendChild(handBtn);
  if ($('mDrawMode')) drawBar.appendChild($('mDrawMode'));
  vertBar.appendChild($('role-backsplash')); vertBar.appendChild($('role-waterfall')); vertBar.appendChild(hLbl);
  var lastVertical = 'backsplash';
  // the old quick estimate (linear ft × height) is gone: the width comes from the edge you tap.
  // A job that still has an estimate typed in keeps showing it, so nothing is priced out of sight.
  ['bsLf', 'bsH'].forEach(function (id) { var f = $(id), l = f && f.closest('label'); if (l) { l.classList.add('splashEst'); drawBar.appendChild(l); } });
  var splashLbl = $('bsLf') && $('bsLf').closest('label');
  if (splashLbl) splashLbl.querySelector('.dimLabel').textContent = 'Old estimate: splash ft';
  var splashH = $('bsH') && $('bsH').closest('label');
  if (splashH) splashH.querySelector('.dimLabel').textContent = 'ht (in)';
  function legacySplash() { return (+($('bsLf') && $('bsLf').value) || 0) > 0; }

  // Hidden extras (see the top of this file)
  ['role-counter', 'tCurve', 'mCurveCorner', 'mCurveArch', 'mBump', 'mCurve', 'mBumpEdit', 'mRotateFree', 'mRotateParallel', 'mRotateAlign', 'mRotateStraighten', 'tUnits', 'mApex', 'roleHand', 'mDrawMode']
    .forEach(function (id) { if ($(id)) $(id).classList.add('tbHidden'); });
  // Short labels on the options rows
  [['mCurveCorner', 'Corner'], ['mCurveArch', 'Arch'], ['mFilletSquare', 'Square'], ['mFilletRound', 'Rounded']].forEach(function (x) { if ($(x[0])) $(x[0]).textContent = x[1]; });
  document.querySelectorAll('#curveSubBar .dimLabel').forEach(function (l) { l.textContent = l.textContent.replace(/\s*\(in\)/, ''); });
  if ($('miterHeightLabel')) $('miterHeightLabel').textContent = 'Height';
  // Snap: a floating button on the canvas, top right (styled like Fit and Undo); tap to cycle
  // Both > Edges > Corners > Off.
  if ($('tMagnet') && $('stage')) {
    var snapCtl = document.createElement('div'); snapCtl.id = 'snapCtl'; snapCtl.className = 'floatCtl';
    snapCtl.appendChild($('tMagnet')); $('stage').appendChild(snapCtl);
    var MAG_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 7h4M14 7h4"/></svg>';
    var prevMag = applyMagnetUI;
    applyMagnetUI = function () {
      prevMag.apply(this, arguments);
      var b = $('tMagnet'); b.innerHTML = MAG_ICON;
      b.setAttribute('aria-label', S.magnetMode === 'off' ? 'Snap off' : 'Snap on');
      b.setAttribute('aria-pressed', String(S.magnetMode !== 'off'));
    };
    // Snap is just on / off (on = edges + corners)
    $('tMagnet').onclick = function () { S.magnetMode = S.magnetMode === 'off' ? 'both' : 'off'; applyMagnetUI(); S.snapHits = null; refresh(); };
    applyMagnetUI();
  }

  // Edges: Finished first, then the rest. Each one's options open right under it (theme.css):
  // Finished › the edge profiles (pick one, then tap edges: each edge keeps its own profile),
  // Mitered › Height. The job's default profile stays in the side panel (Edge Profile).
  var eb = $('edgeSubBar'), profTray = null;
  if (eb && $('mEdgeFinished')) {
    eb.insertBefore($('mEdgeFinished'), eb.firstChild);
    profTray = el('div', { id: 'edgeProfiles', class: 'edgeProfiles', role: 'group', 'aria-label': 'Edge profile' });
    // Retired profiles stay in EDGES (saved jobs store the list position) but aren't offered.
    var RETIRED = { 'Custom': 1, 'Mitered 2"': 1, 'Demi Bullnose': 1, 'Cove': 1, 'DuPont': 1, 'Ritz Carlton': 1, 'Lamination': 1 };
    EDGES.forEach(function (m, k) {
      if (RETIRED[m.name]) return;
      var b = btn('prof' + k, m.name.split(' /')[0], m.name + ' edge'); b.dataset.prof = m.name; profTray.appendChild(b);
    });
    $('mEdgeFinished').insertAdjacentElement('afterend', profTray);
    profTray.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-prof]'); if (!b) return;
      S.edgeProfile = b.dataset.prof; if (S.edgeMode !== 'finished') setEdgeMode('finished'); else syncToolUI();
    });
    if (!S.edgeProfile) S.edgeProfile = edgeProfileName('finished');   // starts on the job's default
    // the old job-wide Profile picker: the list above replaces it (it stays as the default for
    // edges marked finished before profiles were per edge)
    if ($('edgeSel')) [].forEach.call($('edgeSel').options, function (o, k) {
      if (RETIRED[o.textContent] && o.textContent !== 'Custom' && k !== $('edgeSel').selectedIndex) o.hidden = true;
    });
    var oldProf = $('edgeSel') && $('edgeSel').closest('label'); if (oldProf) oldProf.classList.add('tbHidden');
    // Finished, Mitered, Appliance, Unfinished
    $('mEdgeFinished').insertAdjacentElement('afterend', $('mEdgeMitered'));
    $('mEdgeMitered').insertAdjacentElement('afterend', $('mEdgeAppliance'));
    $('mEdgeAppliance').insertAdjacentElement('afterend', $('mEdgeUnfinished'));
    var miterTray = el('div', { id: 'miterTray', class: 'miterTray' });
    miterTray.appendChild($('miterHeightLabel')); miterTray.appendChild($('miterHeight'));
    $('mEdgeMitered').insertAdjacentElement('afterend', miterTray);
  }

  // ---------- which group is on ----------
  function group() {
    if (S.tool === 'rect') return 'counters';
    if (S.tool === 'edge') return S.attachRole && returnTo == null ? 'verticals' : S.attachRole ? 'counters' : 'edges';
    if (S.tool === 'curve' || S.tool === 'bump' || S.tool === 'fillet') return 'details';
    if (S.tool === 'cutout') return 'cutouts';
    return null;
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

  function goDetail(k) {
    lastDetail = k; S.attachRole = null;
    if (CURVE_MODE[k]) { if (S.tool !== 'curve') $('tCurve').click(); DSC_CURVES.setMode(CURVE_MODE[k]); }
    else if (k === 'fill') { S.filletMode = 'square'; if (S.tool !== 'fillet') $('tFillet').click(); }   // Fill only closes gaps square; rounding is Radius
    else { if (S.tool !== 'bump') $('tBump').click(); if (S.bumpMode !== 'bump') setBumpMode('bump'); }
    syncToolUI();
  }
  function leaveVerticals() {                        // back to plain edge marking
    if (!S.attachRole) return;
    S.attachRole = null; returnTo = null; setRole('counter'); S.miterPreview = null;
    setEdgeMode('finished');
  }
  // Tapping the phase that's already on hides its options (the tool stays on); tapping it again
  // shows them. Another phase always opens with its options showing.
  var collapsed = false, lastGroup = null;
  function phase(k, fn) {
    return function () {
      var was = group() === k, keep = collapsed;
      fn();
      collapsed = was ? !keep : false; lastGroup = group();
      if (!was) subCollapsed = false;
      syncToolUI();
    };
  }
  // The same inside a phase: tapping the item that's already picked (Radius, Backsplash, Finished,
  // Kitchen sink…) hides its options, tapping it again shows them; picking another item opens its.
  // Runs in the capture phase, before the item's own click handler changes what's picked.
  var subCollapsed = false;
  var ITEM = '#detailGroupBar>button,#vertGroupBar>button,#edgeSubBar>.edgeModeBtn,#cutGroupBar>button[data-cut]';
  var stack = mainBar.parentNode;
  stack.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest(ITEM); if (!b) return;
    subCollapsed = b.classList.contains('on') ? !subCollapsed : false;
    stack.classList.toggle('subCollapsed', subCollapsed);
  }, true);
  // items that have options get the open / closed arrow
  ['dRadius', 'dArch', 'dBump', 'dDiag', 'role-backsplash', 'role-waterfall', 'mEdgeFinished', 'mEdgeMitered']
    .forEach(function (id) { if ($(id)) $(id).classList.add('hasOpts'); });
  document.querySelectorAll('#cutGroupBar>button[data-cut]').forEach(function (b) { b.classList.add('hasOpts'); });
  G.counters.onclick = phase('counters', function () { byHand = false; returnTo = null; setRole('counter'); enterRole(); });
  G.details.onclick = phase('details', function () { goDetail(lastDetail); });
  G.verticals.onclick = phase('verticals', function () { byHand = false; returnTo = null; setRole(lastVertical); enterRole(); syncToolUI(); draw(); });
  G.edges.onclick = phase('edges', function () { leaveVerticals(); if (S.tool !== 'edge') $('tEdge').click(); else syncToolUI(); draw(); });
  G.cutouts.onclick = phase('cutouts', function () { S.attachRole = null; if (S.tool !== 'cutout') $('tCutout').click(); else syncToolUI(); });
  Object.keys(D).forEach(function (k) { D[k].onclick = function () { goDetail(k); }; });
  vertBar.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-role]'); if (!b) return;
    lastVertical = b.dataset.role; byHand = false;
    setRole(b.dataset.role); enterRole(); syncToolUI(); draw();
  });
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

  var prevSync = syncToolUI;
  syncToolUI = function () {
    prevSync.apply(this, arguments);
    if (S.tool !== 'edge') {                               // left for another tool
      S.attachRole = null;
      if (S.drawRole !== 'counter') { returnTo = null; setRole('counter'); }
    }
    var g = group();
    if (g !== lastGroup) { collapsed = false; subCollapsed = false; lastGroup = g; }   // got here some other way: options open
    mainBar.parentNode.classList.toggle('phaseCollapsed', collapsed);
    mainBar.parentNode.classList.toggle('subCollapsed', subCollapsed);
    document.body.classList.toggle('attachMode', !!S.attachRole);
    drawBar.classList.toggle('role', S.drawRole !== 'counter');
    drawBar.classList.toggle('hand', byHand);
    handBtn.classList.toggle('on', byHand);
    drawBar.classList.toggle('legacySplash', S.drawRole === 'backsplash' && legacySplash());
    Object.keys(G).forEach(function (k) { G[k].classList.toggle('on', k === g); G[k].setAttribute('aria-pressed', String(k === g)); });
    drawBar.classList.toggle('show', g === 'counters');
    detailBar.classList.toggle('show', g === 'details');
    vertBar.classList.toggle('show', g === 'verticals');
    var dn = detailNow();
    Object.keys(D).forEach(function (k) { D[k].classList.toggle('on', k === dn); });
    vertBar.querySelectorAll('button[data-role]').forEach(function (b) { b.classList.toggle('on', b.dataset.role === S.drawRole); });
    vertBar.classList.toggle('wf', S.drawRole === 'waterfall');
    if (eb) {
      eb.classList.toggle('fin', S.edgeMode === 'finished'); eb.classList.toggle('mit', S.edgeMode === 'mitered');
      if (profTray) profTray.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.prof === S.edgeProfile); });
    }   // Height sits under the picked one (theme.css)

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
    if (S.pieces.length === count) return;               // didn't fit there: still waiting for an edge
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
    if (returnTo != null) backToPiece();                // from the piece panel: back to that piece
    else { S.miterPreview = null; if (TWO_STEP[role]) S.sel = np.id; syncToolUI(); draw(); }   // Verticals phase: ready for the next edge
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
    if (S.tool !== 'edge' || S.edgeMode !== 'mitered' || twoStep() || (e.pointerType === 'mouse' && S.miterPreview)) return;
    var r = cv.getBoundingClientRect();
    S.miterPreview = findMiterTarget(toWorld({ x: e.clientX - r.left, y: e.clientY - r.top }));
  }, true);
  // ---------- two-step placing (Waterfall, Backsplash; Bumps below; Radius / Arches / Diagonals in curves.js) ----------
  // Nothing follows the mouse. 1) Click near a counter edge: the preview appears there and stays.
  // 2) Click the preview: the piece is placed (and selected). Clicking another edge moves the
  // preview; clicking empty space clears it. Without leaving Verticals, a placed piece of this
  // role can be resized: drag any of its edges (its height or its length), or tap its dimension
  // boxes to type a size, as in Counters.
  var TWO_STEP = { waterfall: true, backsplash: true };
  function twoStep() { return S.tool === 'edge' && S.edgeMode === 'mitered' && !!S.attachRole && !!TWO_STEP[S.attachRole]; }
  function placedEdgeAt(scr, touch) {             // an edge of a placed piece of this role (drag to resize)
    var w = toWorld(scr), best = null, bd = (touch ? 22 : 10) / S.zoom;
    S.pieces.forEach(function (pc) {
      if (pc.role !== S.attachRole || !pc.legOf || !pc.path) return;
      for (var i = 0; i < pc.pts.length; i++) {
        if (typeof pc.legOf[i] !== 'number') continue;
        var d = distToSeg(w, pc.pts[i], pc.pts[(i + 1) % pc.pts.length]);
        if (d < bd) { bd = d; best = { pieceId: pc.id, edge: i }; }
      }
    });
    return best;
  }
  function previewRect() {
    var t = S.miterPreview, pc = t && S.pieces.find(function (p) { return p.id === t.pieceId; });
    var h = roleDepth[S.attachRole];
    return pc && h > 0 ? miterRectFor(pc, t.edge, h) : null;
  }
  function onPreview(w, touch) {
    var r = previewRect(); if (!r) return false;
    if (pointIn(w, r)) return true;
    var pad = (touch ? 14 : 6) / S.zoom;
    return r.some(function (p, i) { return distToSeg(w, p, r[(i + 1) % r.length]) < pad; });
  }
  function rolePieceAt(w) {
    for (var i = S.pieces.length - 1; i >= 0; i--) { var pc = S.pieces[i]; if (pc.role === S.attachRole && pointIn(w, pc.pts)) return pc; }
    return null;
  }
  function scrOf(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  var stageEl = document.getElementById('stage');
  stageEl.addEventListener('pointerdown', function (e) {
    if (!twoStep() || e.target !== cv || e.button !== 0 || S.spaceDown) return;
    var scr = scrOf(e), w = toWorld(scr), touch = e.pointerType !== 'mouse';
    if (onPreview(w, touch)) {                       // 2nd click, on the preview: place it (before any dimension box under it)
      e.stopPropagation(); e.preventDefault();
      var tp = S.miterPreview, host = S.pieces.find(function (p) { return p.id === tp.pieceId; });
      if (host) doMiter(host, tp.edge);
      return;
    }
    if (S.labels.some(function (b) { return scr.x >= b.x && scr.x <= b.x + b.w && scr.y >= b.y && scr.y <= b.y + b.h; })) return;   // a dimension box: its editor
    e.stopPropagation(); e.preventDefault();
    if (typeof dimCtx !== 'undefined' && dimCtx) closeDimEditor();
    var hv = placedEdgeAt(scr, touch);
    if (hv) {                                        // drag a placed piece's edge: resize it, as in Counters
      var pc = S.pieces.find(function (p) { return p.id === hv.pieceId; }), h = pieceHalves(pc);
      grab(e); S.sel = pc.id; S.miterPreview = null; S.hover = null;
      drag = { resize: true, pieceId: pc.id, edge: hv.edge, start: w, nm: edgeNormal(pc.pts, hv.edge),
        orig: { path: pc.path.map(function (p) { return { x: p.x, y: p.y }; }), hA: h.hA, hB: h.hB, side: pc.side, legOf: pc.legOf.slice() } };
      refresh(); return;
    }
    var own = rolePieceAt(w);
    if (own) { S.sel = own.id; S.miterPreview = null; draw(); return; }   // a placed one: select it
    S.miterPreview = findMiterTarget(w);             // 1st click: the preview appears on the nearest edge
    draw();
  }, true);
  stageEl.addEventListener('pointermove', function (e) {
    if (!twoStep() || drag || e.target !== cv) return;
    e.stopPropagation();                             // the preview no longer follows the mouse
    var scr = scrOf(e), w = toWorld(scr), hv = e.pointerType === 'mouse' ? placedEdgeAt(scr, false) : null;
    var changed = (hv && hv.pieceId) !== (S.hover && S.hover.pieceId) || (hv && hv.edge) !== (S.hover && S.hover.edge);
    S.hover = hv;
    cv.style.cursor = hv ? 'move' : onPreview(w, false) || findMiterTarget(w) ? 'pointer' : '';
    if (changed) draw();
  }, true);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && twoStep() && S.miterPreview) { S.miterPreview = null; draw(); }
  });

  // Bumps, the same way: 1) click near an edge: the bump preview appears there (inside the piece it
  // notches in, outside it bumps out). With a mouse it then goes live: it follows the cursor along
  // the edges, as it used to, and the next click places it where it is. With a finger it stays put:
  // tap it to place it, tap elsewhere to move it. Empty space or Escape clears it (back to nothing
  // following the mouse). Hovering a placed bump still shows its X; its gap boxes and right-click
  // menu work as before.
  // The live preview stays on the edge that was clicked (bumpLock): it glides along that edge only,
  // however near another edge the cursor gets; which side of that edge the cursor is on still picks
  // bump out / notch in. A click near that edge places it; near another edge moves the preview there;
  // anywhere else clears it.
  function bumpTwoStep() { return S.tool === 'bump' && S.bumpMode === 'bump' && !S.bumpEdit; }
  // No bump on top of another: over an existing bump's stretch of the edge (or where the free
  // stretch beside it is too short for this bump) there is no target, so no preview and no place.
  var rawBumpTarget = findBumpTarget, bumpLock = null;
  function bumpReach() { return Math.max(24, Math.max(0.5, parseLen($('bumpWidthIn').value) || 3) + 12); }   // as findBumpTarget
  /** The target on the locked edge only: the cursor projected onto it (clamped to its ends). */
  function lockedTarget(w) {
    var k = bumpLock, pc = k && S.pieces.find(function (p) { return p.id === k.pieceId; }); if (!pc || !pc.path) return null;
    var run = buildRun(pc.path, null, pieceHalves(pc), pc.side); if (!run || !run.pts) return null;
    var n = run.legs;
    for (var i = 0; i < run.pts.length; i++) {
      var lo = run.legOf[i]; if (typeof lo !== 'number') continue;
      var leg = lo < 0 ? -lo - 1 : lo, face = lo < 0 ? (i === n ? 'capEnd' : 'capStart') : (i < n ? 'A' : 'B');
      if (leg !== k.leg || face !== k.face) continue;
      var a = run.pts[i], b = run.pts[(i + 1) % run.pts.length];
      if (lo >= 0) { var pa = pc.path[leg], pb = pc.path[leg + 1]; if ((b.x - a.x) * (pb.x - pa.x) + (b.y - a.y) * (pb.y - pa.y) < 0) { var tmp = a; a = b; b = tmp; } }
      var L = edgeLen(a, b) || 1, u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
      var t = Math.max(0, Math.min(1, ((w.x - a.x) * u.x + (w.y - a.y) * u.y) / L));
      // which side of this edge: the piece's side is inside
      var nrm = { x: -u.y, y: u.x }, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, e = 0.05;
      if (!pointIn({ x: mid.x + nrm.x * e, y: mid.y + nrm.y * e }, run.pts)) nrm = { x: -nrm.x, y: -nrm.y };
      var side = (w.x - mid.x) * nrm.x + (w.y - mid.y) * nrm.y;
      return { pieceId: pc.id, leg: leg, face: face, t: t, L: L, dist: distToSeg(w, a, b), inside: side > 0 };
    }
    return null;
  }
  function lockOf(t) { return t ? { pieceId: t.pieceId, leg: t.leg, face: t.face } : null; }
  findBumpTarget = function (w) {
    var t = bumpLive && bumpLock && bumpTwoStep() ? lockedTarget(w) : rawBumpTarget.apply(this, arguments);
    return freeSpot(t);
  };
  function freeSpot(t) {
    if (!t) return t;
    var pc = S.pieces.find(function (p) { return p.id === t.pieceId; }); if (!pc || !(pc.bumps || []).length) return t;
    var at = t.t * t.L, gap = bumpFreeGap(pc, t.leg, t.face, t.L, at);
    var half = bumpHalf(parseLen($('bumpLength').value) || 30, t.L);
    var over = pc.bumps.some(function (b) {                 // inside an existing bump's own stretch
      if (b.leg !== t.leg || b.face !== t.face) return false;
      var h = bumpHalf(b.width, t.L), c = bumpCenterDist(b.t * t.L, 0, t.L, h);
      return at > c - h && at < c + h;
    });
    if (over) return null;
    if (at < gap.lo - 1e-6 || at > gap.hi + 1e-6 || gap.hi - gap.lo < 2 * half - 1e-6) return null;
    return t;
  };
  function onBumpPreview(t) {                      // is target t on the pinned bump preview?
    var p = S.bumpPreview; if (!p || !t) return false;
    if (t.pieceId !== p.pieceId || t.leg !== p.leg || t.face !== p.face || !!t.inside !== !!p.inside) return false;
    var len = parseLen($('bumpLength').value) || 30;
    return Math.abs(t.t * t.L - p.t * p.L) <= Math.min(len, p.L) / 2 + 2;
  }
  stageEl.addEventListener('pointerdown', function (e) {
    if (!bumpTwoStep() || e.target !== cv || e.button !== 0 || S.spaceDown) return;
    var scr = scrOf(e), w = toWorld(scr);
    var inBox = function (b) { return scr.x >= b.x && scr.x <= b.x + b.w && scr.y >= b.y && scr.y <= b.y + b.h; };
    if (S.labels.some(inBox) || (S.gapGhosts || []).some(inBox) || S.bumpLabels.some(inBox) || S.bumpHover) return;   // gap box / a bump's X: as before
    if (bumpLive && bumpLock) {
      var lt = lockedTarget(w);
      if (lt && lt.dist < bumpReach() && S.bumpPreview) { placingBump = true; return; }   // near its edge: the drawing places it where it is
      e.stopPropagation(); e.preventDefault();
      var r = rawBumpTarget(w);                      // near another edge: the preview moves there; else it clears
      if (r) { bumpLock = lockOf(r); S.bumpPreview = freeSpot(r); } else stopLive();
      draw(); return;
    }
    var t = findBumpTarget(w);
    if (!bumpLive && onBumpPreview(t)) { placingBump = true; return; }    // 2nd tap, on the preview: placed
    e.stopPropagation(); e.preventDefault();
    if (typeof dimCtx !== 'undefined' && dimCtx) closeDimEditor();
    S.bumpPreview = t;                               // 1st click: the preview appears there (or clears)
    bumpLive = !!t && e.pointerType === 'mouse';     // and with a mouse, follows it along that edge from now on
    bumpLock = bumpLive ? lockOf(t) : null;
    draw();
  }, true);
  window.DSC_PREVIEW_HIT = window.DSC_PREVIEW_HIT || [];   // gestures.js: a tap on a pinned preview isn't a double-tap zoom
  DSC_PREVIEW_HIT.push(function (scr) { return twoStep() && onPreview(toWorld(scr), true); });
  DSC_PREVIEW_HIT.push(function (scr) { return bumpTwoStep() && !bumpLive && onBumpPreview(findBumpTarget(toWorld(scr))); });
  var pinnedBump, placingBump = false, bumpLive = false;
  function stopLive() { bumpLive = false; bumpLock = null; S.bumpPreview = null; pinnedBump = null; }
  stageEl.addEventListener('pointerdown', function () {   // after the drawing placed it: nothing pinned now
    if (!placingBump) return;
    placingBump = false; stopLive(); draw();
  });
  stageEl.addEventListener('pointermove', function (e) {
    if (!bumpTwoStep()) { bumpLive = false; bumpLock = null; return; }
    if (drag || e.target !== cv) return;
    pinnedBump = S.bumpPreview;                      // the drawing's hover moves it; put it back after (unless live)
  }, true);
  stageEl.addEventListener('pointermove', function (e) {
    if (!bumpTwoStep() || drag || e.target !== cv || bumpLive) return;
    var moved = S.bumpPreview !== pinnedBump;
    S.bumpPreview = pinnedBump || null;
    if (!S.bumpHover && e.pointerType === 'mouse') {
      var t = findBumpTarget(toWorld(scrOf(e)));
      cv.style.cursor = t ? 'pointer' : '';
    }
    if (moved) draw();
  });
  stageEl.addEventListener('pointerleave', function () { if (bumpTwoStep() && !bumpLive && pinnedBump !== undefined) { S.bumpPreview = pinnedBump || null; draw(); } });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && bumpTwoStep() && (S.bumpPreview || bumpLive)) { stopLive(); draw(); }
  });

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
    // a pinned preview whose piece (or edge) is gone — deleted, undone, rebuilt — is dropped
    var has = function (id) { return S.pieces.find(function (p) { return p.id === id; }); };
    if (S.miterPreview) { var mp = has(S.miterPreview.pieceId); if (!mp || S.miterPreview.edge >= mp.pts.length) S.miterPreview = null; }
    if (S.bumpPreview && !has(S.bumpPreview.pieceId)) S.bumpPreview = null;
    prevDraw.apply(this, arguments);
    ctx.save();
    S.pieces.forEach(function (pc) {
      if (!TINT[pc.role]) return;
      ctx.beginPath(); pc.pts.forEach(function (q, i) { var s = toScreen(q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.closePath();
      ctx.fillStyle = TINT[pc.role]; ctx.fill();
    });
    ctx.restore();
  };

  // ---------- piece panel: add a backsplash / waterfall to a piece ----------
  var returnTo = null;              // the piece to come back to once it's placed (or cancelled)
  function attach(role, pieceId) { byHand = false; returnTo = pieceId; setRole(role); enterRole(); draw(); }
  function backToPiece() {
    var back = returnTo; returnTo = null;
    S.attachRole = null; setRole('counter');
    if (S.tool !== 'rect') $('tRect').click();
    S.sel = back; syncToolUI(); draw();
  }
  function setHeight(role, v) {
    v = parseFloat(String(v).replace(/["”]|in(ches)?/gi, ''));
    if (isFinite(v) && v > 0 && v <= 120) roleDepth[role] = v;
    draw(); return roleDepth[role];
  }

  // ---------- keyboard shortcuts (computer) ----------
  // One key jumps straight to a tool, like tapping it (but never hides its options):
  //   C Counters · B Backsplash · W Waterfall · U Bumps · R Radius · A Arches · D Diagonals · F Fill/Trim
  //   E Edges · Q Cutouts · Tab fits every piece on screen.
  // Ignored while typing in a field, with Ctrl / Cmd / Alt held, or while the layout workspace is open.
  function goVertical(role) { lastVertical = role; byHand = false; returnTo = null; setRole(role); enterRole(); syncToolUI(); draw(); }
  var KEYS = {
    c: function () { byHand = false; returnTo = null; setRole('counter'); enterRole(); },
    b: function () { goVertical('backsplash'); },
    w: function () { goVertical('waterfall'); },
    u: function () { goDetail('bump'); },
    r: function () { goDetail('radius'); },
    a: function () { goDetail('arch'); },
    d: function () { goDetail('diag'); },
    f: function () { goDetail('fill'); },
    e: function () { leaveVerticals(); if (S.tool !== 'edge') $('tEdge').click(); },
    q: function () { S.attachRole = null; if (S.tool !== 'cutout') $('tCutout').click(); },
  };
  function shortcut(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    var t = e.target;
    if (t && (/INPUT|SELECT|TEXTAREA/.test(t.tagName) || t.isContentEditable)) return;
    if (window.DSC_LAYOUT_VIEW && DSC_LAYOUT_VIEW.isOpen()) return;
    try { if (window.frameElement && !window.frameElement.getClientRects().length) return; } catch (_) {}   // drawing not on screen
    if (e.key === 'Tab') {
      if (e.shiftKey) return;
      e.preventDefault(); if ($('btnFit')) $('btnFit').click(); return;
    }
    if (e.shiftKey) return;
    var f = KEYS[String(e.key).toLowerCase()]; if (!f || e.repeat) return;
    e.preventDefault();
    var g = group();
    f();
    if (group() !== g) { collapsed = false; subCollapsed = false; }   // a new phase opens with its options showing
    lastGroup = group(); syncToolUI(); draw();
  }
  // (the outer page often has the keyboard focus, so listen there too)
  [window].concat((function () { try { return window.parent !== window ? [window.parent] : []; } catch (_) { return []; } })())
    .forEach(function (w) { w.addEventListener('keydown', shortcut); });
  [['gCounters', 'C'], ['role-backsplash', 'B'], ['role-waterfall', 'W'], ['dBump', 'U'], ['dRadius', 'R'], ['dArch', 'A'], ['dDiag', 'D'], ['dFill', 'F'], ['gEdges', 'E'], ['gCutouts', 'Q'], ['btnFit', 'Tab']]
    .forEach(function (x) { var b = $(x[0]); if (b) b.title = (b.title || b.textContent) + ' (' + x[1] + ')'; });

  syncToolUI(); draw();
  setRole(S.drawRole);
  window.DSC_TOOLBAR = { group: group, collapsed: function () { return collapsed; }, subCollapsed: function () { return subCollapsed; }, setRole: setRole, enterRole: enterRole, heights: roleDepth,
    attach: attach, cancel: backToPiece, setHeight: setHeight, attaching: function () { return S.attachRole && returnTo != null ? S.attachRole : null; } };
})();
