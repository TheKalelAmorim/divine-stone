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
// Roles: Backsplash and Waterfall pieces are drawn like any run, flat in plan: a backsplash's
// width is its height, a waterfall's run length is its drop. Each role remembers its own Depth
// (counter 25.5", backsplash 4", waterfall 34.5"). The 3D view stands them up (see Render3D).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var mainBar = document.querySelector('.toolStack .toolbar');
  var ROLE_NAME = { backsplash: 'Backsplash', waterfall: 'Waterfall' };
  var roleDepth = { counter: null, backsplash: 4, waterfall: 34.5 };
  if (!S.drawRole) S.drawRole = 'counter';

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
  if ($('mDrawMode')) drawBar.appendChild($('mDrawMode'));
  ['bsLf', 'bsH'].forEach(function (id) { var f = $(id), l = f && f.closest('label'); if (l) { l.classList.add('splashEst'); drawBar.appendChild(l); } });
  var splashLbl = $('bsLf') && $('bsLf').closest('label');
  if (splashLbl) splashLbl.querySelector('.dimLabel').textContent = 'Or estimate: splash ft';
  var splashH = $('bsH') && $('bsH').closest('label');
  if (splashH) splashH.querySelector('.dimLabel').textContent = 'ht (in)';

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
  if ($('tMagnet')) trBar.appendChild($('tMagnet'));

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
    if (S.tool === 'rotate') return 'transform';
    if (S.tool === 'edge') return 'edges';
    return 'config';
  }
  function setRole(r) {
    var d = $('depth');
    if (d && S.drawRole !== r) { roleDepth[S.drawRole] = +d.value || roleDepth[S.drawRole]; if (roleDepth[r] != null) d.value = roleDepth[r]; }
    S.drawRole = r;
  }

  G.draw.onclick = function () { if (S.tool !== 'rect') $('tRect').click(); else { syncToolUI(); } };
  G.config.onclick = function () { if (group() !== 'config') $(lastCfg).click(); };
  G.edges.onclick = function () { if (S.tool !== 'edge') $('tEdge').click(); };
  G.transform.onclick = function () { if (S.tool !== 'rotate') setRotateMode(lastRot); };
  drawBar.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-role]'); if (!b) return;
    setRole(b.dataset.role);
    if (S.tool !== 'rect') $('tRect').click(); else syncToolUI();
  });
  cfgBar.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tool]'); if (!b) return;
    lastCfg = b.dataset.tool;
    if (S.tool !== CFG_TOOL[b.dataset.tool]) $(b.dataset.tool).click();
  });

  var prevSync = syncToolUI;
  syncToolUI = function () {
    prevSync.apply(this, arguments);
    var g = group();
    Object.keys(G).forEach(function (k) { G[k].classList.toggle('on', k === g); G[k].setAttribute('aria-pressed', String(k === g)); });
    drawBar.classList.toggle('show', g === 'draw');
    cfgBar.classList.toggle('show', g === 'config');
    trBar.classList.toggle('show', g === 'transform');
    drawBar.querySelectorAll('button[data-role]').forEach(function (b) { b.classList.toggle('on', b.dataset.role === S.drawRole); });
    drawBar.classList.toggle('splash', S.drawRole === 'backsplash');
    cfgBar.querySelectorAll('button[data-tool]').forEach(function (b) { b.classList.toggle('on', S.tool === CFG_TOOL[b.dataset.tool]); });
    if (g === 'draw' && S.drawRole !== 'counter') $('hint').textContent = S.drawRole === 'backsplash'
      ? 'Backsplash: draw it along the wall edge like a run — its width is the backsplash height (Depth, 4" to start). In 3D it stands up on the counter.'
      : 'Waterfall: draw it off the end it drops from — its length along that edge, its run is the drop height (Depth, 34.5" to start). In 3D it drops to the floor.';
  };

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
  window.DSC_TOOLBAR = { group: group, setRole: setRole };
})();
