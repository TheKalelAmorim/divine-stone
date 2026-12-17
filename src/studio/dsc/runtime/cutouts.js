// Cutouts: sinks, cooktops, faucet holes and outlets in one tool.
//
//  - Presets for quick quoting (kitchen sink 30×18, bath sink 18×13, cooktop, outlet 2×4…)
//  - Shapes: rectangle (corner radius, 0 = sharp), oval, round (diameter); basin depth noted
//  - Drawn to scale with red centreline crosshairs; the selected cutout shows its
//    centreline-to-edge distances, which can be typed to position it exactly
//  - Placing / dragging snaps to the piece's centreline and lines up with other cutouts
//  - Each cutout keeps its pricing `type` (coUnder, coCook, …), so counts and upcharges
//    are unchanged. Cutouts never reduce square footage: piece area is its outline only.
//
// Cutout record: {id, type, x, y, preset, shape:'rect'|'oval'|'round', w, d, r, basin, ang}
// (inches; ang in radians, w runs along `ang`). Older cutouts get defaults from their type.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage');

  var TYPES = [
    ['coUnder', 'Undermount sink'], ['coDrop', 'Drop-in sink'], ['coFarm', 'Farmhouse sink'], ['coInteg', 'Integrated sink'],
    ['coCook', 'Cooktop'], ['coFauc', 'Faucet hole'], ['coOutlet', 'Outlet / box'],
  ];
  var PRESETS = [
    { key: 'kitchen', label: 'Kitchen sink', type: 'coUnder', shape: 'rect', w: 30, d: 18, r: 1, basin: 9 },
    { key: 'bath', label: 'Bathroom sink', type: 'coUnder', shape: 'oval', w: 18, d: 13, r: 0, basin: 6 },
    { key: 'cooktop', label: 'Cooktop', type: 'coCook', shape: 'rect', w: 30, d: 20, r: 0, basin: 0 },
    { key: 'outlet', label: 'Outlet / box', type: 'coOutlet', shape: 'rect', w: 2, d: 4, r: 0, basin: 0 },
    { key: 'faucet', label: 'Faucet hole', type: 'coFauc', shape: 'round', w: 1.375, d: 1.375, r: 0, basin: 0 },
    { key: 'dropin', label: 'Drop-in sink', type: 'coDrop', shape: 'rect', w: 33, d: 22, r: 2, basin: 9 },
    { key: 'farm', label: 'Farmhouse sink', type: 'coFarm', shape: 'rect', w: 33, d: 20, r: 0.5, basin: 10 },
    { key: 'integ', label: 'Integrated sink', type: 'coInteg', shape: 'rect', w: 30, d: 18, r: 1, basin: 9 },
  ];
  var BY_TYPE = { coUnder: 'kitchen', coDrop: 'dropin', coFarm: 'farm', coInteg: 'integ', coCook: 'cooktop', coFauc: 'faucet', coOutlet: 'outlet' };
  var SINKS = { coUnder: 1, coDrop: 1, coFarm: 1, coInteg: 1 };
  var SNAP_PX = 10;
  var sel = null;     // {pieceId, id} of the selected cutout
  var guides = [];    // snap guide lines (world), drawn while dragging

  function presetOf(key) { return PRESETS.find(function (p) { return p.key === key; }); }
  function pieceById(id) { return S.pieces.find(function (p) { return p.id === id; }); }
  function selected() {
    var pc = sel && pieceById(sel.pieceId);
    var co = pc && (pc.cutouts || []).find(function (c) { return c.id === sel.id; });
    return co ? { pc: pc, co: co } : null;
  }
  /** Fill in size/shape for older cutouts that only had a type + position. */
  function norm(co) {
    if (co.shape) return co;
    var p = presetOf(co.preset || BY_TYPE[co.type] || 'kitchen');
    co.preset = p.key; co.shape = p.shape; co.w = p.w; co.d = p.d; co.r = p.r; co.basin = p.basin;
    if (co.ang == null) co.ang = 0;
    return co;
  }

  // --- geometry ---------------------------------------------------------------------
  function axes(ang) { return { u: { x: Math.cos(ang), y: Math.sin(ang) }, v: { x: -Math.sin(ang), y: Math.cos(ang) } }; }
  /** Distance from o along dir to the piece outline (nearest crossing), or null. */
  function ray(pts, o, dir) { var h = rayHit(pts, o, dir); return h ? h.t : null; }
  /** Same, plus which outline edge it hits: {t, edge}. */
  function rayHit(pts, o, dir) {
    var best = null;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      var ex = q.x - p.x, ey = q.y - p.y, den = dir.x * ey - dir.y * ex;
      if (Math.abs(den) < 1e-9) continue;
      var t = ((p.x - o.x) * ey - (p.y - o.y) * ex) / den;
      var s = ((p.x - o.x) * dir.y - (p.y - o.y) * dir.x) / den;
      if (t > 1e-6 && s >= -1e-9 && s <= 1 + 1e-9 && (best === null || t < best.t)) best = { t: t, edge: i };
    }
    return best;
  }
  /** Direction of the run (leg) nearest a point, so a sink lies along the counter. */
  function runAngle(pc, w) {
    if (pc.path && pc.path.length > 1) {
      var best = null, bd = Infinity;
      for (var j = 0; j < pc.path.length - 1; j++) {
        var a = pc.path[j], b = pc.path[j + 1], d = distToSeg(w, a, b);
        if (d < bd) { bd = d; best = Math.atan2(b.y - a.y, b.x - a.x); }
      }
      if (best !== null) {
        if (best > Math.PI / 2) best -= Math.PI; if (best < -Math.PI / 2) best += Math.PI; // keep text upright
        return best;
      }
    }
    var xs = pc.pts.map(function (p) { return p.x; }), ys = pc.pts.map(function (p) { return p.y; });
    return (Math.max.apply(null, ys) - Math.min.apply(null, ys)) > (Math.max.apply(null, xs) - Math.min.apply(null, xs)) ? Math.PI / 2 : 0;
  }
  /** Point midway across the counter (front-to-back) through o. */
  function acrossCentre(pc, o, ang) {
    var v = axes(ang).v, a = ray(pc.pts, o, v), b = ray(pc.pts, o, { x: -v.x, y: -v.y });
    if (a === null || b === null) return null;
    var off = (a - b) / 2;
    return { x: o.x + v.x * off, y: o.y + v.y * off, off: off };
  }
  /**
   * Where the cutout sits on the counter, along its own axes:
   *   along the run (u):     centreline to each end   (uNeg / uPos)
   *   across the depth (v):  centreline to each edge  (vNeg / vPos); setbacks subtract half the cutout
   * front: +1 / -1 = which v side is the counter's front (its finished edge), 0 if unclear.
   */
  function edgeDistances(pc, co) {
    var ax = axes(co.ang || 0), o = { x: co.x, y: co.y };
    var vn = rayHit(pc.pts, o, { x: -ax.v.x, y: -ax.v.y }), vp = rayHit(pc.pts, o, ax.v);
    var fin = function (h) { var t = h && edgeType(pc.edged && pc.edged[h.edge]); return t === 'finished' || t === 'mitered'; };
    var front = fin(vp) && !fin(vn) ? 1 : fin(vn) && !fin(vp) ? -1 : 0;
    return {
      uNeg: ray(pc.pts, o, { x: -ax.u.x, y: -ax.u.y }), uPos: ray(pc.pts, o, ax.u),
      vNeg: vn ? vn.t : null, vPos: vp ? vp.t : null, ax: ax, front: front,
    };
  }
  /** Half the cutout's size across the counter (front-to-back). */
  function halfAcross(co) { return (co.shape === 'round' ? co.w : co.d) / 2; }
  /** Front edge of counter to front edge of cutout. */
  function setback(ed, co) {
    var side = ed.front || 1, d = side > 0 ? ed.vPos : ed.vNeg;
    return d === null ? null : { side: side, value: d - halfAcross(co), known: !!ed.front };
  }
  function screenDirName(d, kind) { // which way a world direction points on screen
    if (Math.abs(d.x) >= Math.abs(d.y)) return d.x < 0 ? 'left ' + kind : 'right ' + kind;
    return d.y < 0 ? 'top ' + kind : 'bottom ' + kind;
  }
  function hitTest(w, padPx) {
    for (var i = S.pieces.length - 1; i >= 0; i--) {
      var pc = S.pieces[i], list = pc.cutouts || [];
      for (var j = list.length - 1; j >= 0; j--) {
        var co = norm(list[j]), ax = axes(co.ang || 0), dx = w.x - co.x, dy = w.y - co.y;
        var lu = Math.abs(dx * ax.u.x + dx * 0 + dy * ax.u.y), lv = Math.abs(dx * ax.v.x + dy * ax.v.y);
        var minHalf = 14 / S.zoom, pad = padPx / S.zoom;
        if (lu <= Math.max(co.w / 2, minHalf) + pad && lv <= Math.max(co.d / 2, minHalf) + pad) return { pc: pc, co: co };
      }
    }
    return null;
  }

  // --- drawing ------------------------------------------------------------------------
  function shapePath(co, z) {
    var w = co.w * z, d = co.d * z;
    ctx.beginPath();
    if (co.shape === 'round' || co.shape === 'oval') { ctx.ellipse(0, 0, w / 2, (co.shape === 'round' ? w : d) / 2, 0, 0, Math.PI * 2); return; }
    var r = Math.min(Math.max(0, co.r || 0) * z, w / 2, d / 2), x = -w / 2, y = -d / 2;
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + d, r); ctx.arcTo(x + w, y + d, x, y + d, r);
    ctx.arcTo(x, y + d, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawOne(pc, co, isSel) {
    norm(co);
    var s = toScreen(co), z = S.zoom, w = co.w * z, d = (co.shape === 'round' ? co.w : co.d) * z;
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(co.ang || 0);
    var tiny = Math.max(w, d) < 12;
    if (tiny) { ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); }
    else shapePath(co, z);
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
    ctx.lineWidth = isSel ? 2.5 : 1.5; ctx.strokeStyle = isSel ? '#059669' : '#334155'; ctx.stroke();
    // centrelines: red dashes through the centre, a little past the cutout
    var ext = Math.max(8, 0.18 * Math.max(w, d)), hw = Math.max(w, 10) / 2 + ext, hd = Math.max(d, 10) / 2 + ext;
    ctx.setLineDash([6, 4]); ctx.lineWidth = 1; ctx.strokeStyle = '#DC2626';
    ctx.beginPath(); ctx.moveTo(-hw, 0); ctx.lineTo(hw, 0); ctx.moveTo(0, -hd); ctx.lineTo(0, hd); ctx.stroke();
    ctx.setLineDash([]);
    // size label inside, when there's room
    var txt = co.shape === 'round' ? 'Ø ' + fmtIn(co.w) : fmtIn(co.w) + ' × ' + fmtIn(co.d);
    ctx.font = DSC_LOD.font(600, 11);
    var tw = ctx.measureText(txt).width;
    if (w > tw + 14 && d > 30) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#334155';
      ctx.fillText(txt, 0, Math.min(d / 2 - 9, 10));
    }
    ctx.restore();
    var hb = Math.max(w, d, 28) / 2;
    S.cutoutLabels.push({ x: s.x - hb, y: s.y - hb, w: hb * 2, h: hb * 2, pieceId: pc.id, cutoutId: co.id });
  }
  /**
   * The selected cutout's position: centreline to each end along the run, and counter edge
   * to cutout edge (setback) front and back.
   */
  function drawEdgeDims(pc, co) {
    var ed = edgeDistances(pc, co), o = { x: co.x, y: co.y }, half = halfAcross(co);
    [['uNeg', -1, 'u'], ['uPos', 1, 'u'], ['vNeg', -1, 'v'], ['vPos', 1, 'v']].forEach(function (k) {
      var dist = ed[k[0]]; if (dist === null) return;
      var dir = ed.ax[k[2]], e = { x: o.x + dir.x * dist * k[1], y: o.y + dir.y * dist * k[1] };
      var across = k[2] === 'v', from = across ? { x: o.x + dir.x * half * k[1], y: o.y + dir.y * half * k[1] } : o;
      var val = across ? dist - half : dist;
      if (across && val < 0.05) return;                       // cutout runs to the edge (e.g. farmhouse)
      var a = toScreen(from), b = toScreen(e);
      ctx.strokeStyle = '#059669'; ctx.lineWidth = 1.25; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      var isFront = across && ed.front === k[1];
      var t = (isFront ? 'Front ' : '') + fmtIn(val), mx = a.x + (b.x - a.x) * 0.5, my = a.y + (b.y - a.y) * 0.5;
      ctx.font = DSC_LOD.font(700, 11);
      var bw = ctx.measureText(t).width + 10;
      ctx.fillStyle = '#ECFDF5'; ctx.fillRect(mx - bw / 2, my - 9, bw, 18);
      ctx.strokeStyle = '#059669'; ctx.strokeRect(mx - bw / 2 + .5, my - 8.5, bw - 1, 17);
      ctx.fillStyle = '#047857'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, mx, my);
    });
  }
  // Replace the tool's marker drawing with to-scale cutouts.
  drawCutouts = function (pc) {
    (pc.cutouts || []).forEach(function (co) { drawOne(pc, co, !!(sel && sel.id === co.id && sel.pieceId === pc.id)); });
  };
  var prevDraw = draw;
  draw = function () {
    prevDraw.apply(this, arguments);
    var s = selected();
    if (s && (S.tool === 'cutout' || S.tool === 'rect')) drawEdgeDims(s.pc, s.co);
    guides.forEach(function (g) {
      var a = toScreen(g.a), b = toScreen(g.b);
      ctx.strokeStyle = 'rgba(5,150,105,.7)'; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    });
    placePanel();
  };

  // --- snapping ---------------------------------------------------------------------
  function snapPosition(pc, co, w) {
    guides = [];
    var ang = co.ang || 0, ax = axes(ang), tol = SNAP_PX / S.zoom, p = { x: w.x, y: w.y };
    var mid = acrossCentre(pc, p, ang);
    if (mid && Math.abs(mid.off) < tol) {             // onto the counter's centreline
      p = { x: mid.x, y: mid.y };
      guides.push({ a: { x: p.x - ax.u.x * 400, y: p.y - ax.u.y * 400 }, b: { x: p.x + ax.u.x * 400, y: p.y + ax.u.y * 400 } });
    }
    (pc.cutouts || []).forEach(function (o) {          // line up with another cutout's centreline
      if (o === co) return;
      var du = (o.x - p.x) * ax.u.x + (o.y - p.y) * ax.u.y;
      if (Math.abs(du) < tol) {
        p = { x: p.x + ax.u.x * du, y: p.y + ax.u.y * du };
        guides.push({ a: { x: p.x - ax.v.x * 200, y: p.y - ax.v.y * 200 }, b: { x: o.x + ax.v.x * 200, y: o.y + ax.v.y * 200 } });
      }
    });
    if (!pointIn(p, pc.pts)) return { x: co.x, y: co.y }; // stay on the piece
    return p;
  }

  // --- panel: add (presets) / edit ------------------------------------------------------
  var panel = document.createElement('div'); panel.id = 'coPanel'; stage.appendChild(panel);
  var mode = null, addAt = null, openedAt = 0;
  function close(commit) {
    mode = null; addAt = null; panel.classList.remove('on'); panel.innerHTML = '';
    if (commit) refresh(); else draw();
  }
  function openAdd(pc, w) {
    mode = 'add'; addAt = { pieceId: pc.id, w: w }; sel = null;
    panel.innerHTML = '<div class="coHead"><b>Add cutout</b><button type="button" class="coX" aria-label="Close">✕</button></div>'
      + '<div class="coGrid">' + PRESETS.map(function (p) {
        var size = p.shape === 'round' ? 'Ø ' + fmtIn(p.w) : fmtIn(p.w) + ' × ' + fmtIn(p.d);
        return '<button type="button" data-preset="' + p.key + '"><span>' + p.label + '</span><small>' + size + '</small></button>';
      }).join('') + '</div>';
    panel.classList.add('on'); openedAt = Date.now(); placePanel();
  }
  function addPreset(key) {
    var pc = pieceById(addAt.pieceId), p = presetOf(key); if (!pc || !p) return;
    var ang = key === 'outlet' ? 0 : runAngle(pc, addAt.w);
    var at = addAt.w;
    if (key !== 'outlet') { var mid = acrossCentre(pc, at, ang); if (mid) at = { x: mid.x, y: mid.y }; } // centred front-to-back
    var co = { id: nextCutoutId++, type: p.type, preset: p.key, shape: p.shape, w: p.w, d: p.d, r: p.r, basin: p.basin, ang: ang, x: at.x, y: at.y };
    pc.cutouts = pc.cutouts || []; pc.cutouts.push(co);
    sel = { pieceId: pc.id, id: co.id };
    refresh(); openEdit();
  }
  function field(id, label, value, hint) {
    return '<label class="coF"><span>' + label + '</span><input id="' + id + '" inputmode="decimal" autocomplete="off" value="' + value + '">' + (hint ? '<small>' + hint + '</small>' : '') + '</label>';
  }
  function openEdit() {
    var s = selected(); if (!s) return close(false);
    var co = norm(s.co), ed = edgeDistances(s.pc, co), sb = setback(ed, co);
    mode = 'edit';
    var round = co.shape === 'round';
    var p = presetOf(co.preset) || {};
    panel.innerHTML = '<div class="coHead"><b>' + (p.label || 'Cutout') + '</b><button type="button" class="coX" aria-label="Done">✕</button></div>'
      + '<label class="coF wide"><span>Type</span><select id="coType">' + TYPES.map(function (t) {
        return '<option value="' + t[0] + '"' + (t[0] === co.type ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select></label>'
      + '<div class="coSeg" role="group" aria-label="Shape">' + [['rect', 'Rectangle'], ['oval', 'Oval'], ['round', 'Round']].map(function (sh) {
        return '<button type="button" data-shape="' + sh[0] + '" class="' + (co.shape === sh[0] ? 'on' : '') + '">' + sh[1] + '</button>'; }).join('') + '</div>'
      + '<div class="coRow">' + (round ? field('coW', 'Diameter', fmtIn(co.w))
          : field('coW', 'Width', fmtIn(co.w)) + field('coD', 'Length', fmtIn(co.d))) + '</div>'
      + '<div class="coRow">' + (co.shape === 'rect' ? field('coR', 'Radius', fmtIn(co.r || 0)) : '')
          + (SINKS[co.type] ? field('coB', 'Depth', fmtIn(co.basin || 0)) : '') + '</div>'
      + '<div class="coRow">'
          + (ed.uNeg !== null ? field('coU', 'From ' + screenDirName({ x: -ed.ax.u.x, y: -ed.ax.u.y }, 'end'), fmtIn(ed.uNeg)) : '')
          + (sb ? field('coV', sb.known ? 'From front'
                : 'From ' + screenDirName({ x: ed.ax.v.x * sb.side, y: ed.ax.v.y * sb.side }, 'edge'), fmtIn(Math.max(0, sb.value))) : '')
      + '</div>'
      + '<div class="coActions"><button type="button" id="coRot">Rotate</button><button type="button" id="coCenter">Center</button>'
      + '<button type="button" id="coDel" class="danger">Delete</button><button type="button" id="coDone" class="primary">Done</button></div>';
    if (!panel.classList.contains('on')) openedAt = Date.now();
    panel.classList.add('on'); placePanel();
  }
  function applyField(id, raw) {
    var s = selected(); if (!s) return;
    var co = s.co, v = parseLen(raw);
    if (!isFinite(v) || v < 0) return;
    if (id === 'coW') co.w = Math.max(0.25, v);   // round uses w as its diameter; d is kept for switching back
    if (id === 'coD') co.d = Math.max(0.25, v);
    if (id === 'coR') co.r = v;
    if (id === 'coB') co.basin = v;
    if (id === 'coU' || id === 'coV') {
      var ed = edgeDistances(s.pc, co), nx, ny;
      if (id === 'coU') {
        if (ed.uNeg === null) return;
        nx = co.x + ed.ax.u.x * (v - ed.uNeg); ny = co.y + ed.ax.u.y * (v - ed.uNeg);
      } else {                                   // setback: front edge of counter to front edge of cutout
        var sb = setback(ed, co); if (!sb) return;
        var toFront = { x: ed.ax.v.x * sb.side, y: ed.ax.v.y * sb.side }, move = sb.value - v;
        nx = co.x + toFront.x * move; ny = co.y + toFront.y * move;
      }
      if (!pointIn({ x: nx, y: ny }, s.pc.pts)) return;
      co.x = nx; co.y = ny;
    }
    draw();
  }
  panel.addEventListener('input', function (e) { if (e.target.id && e.target.tagName === 'INPUT') applyField(e.target.id, e.target.value); });
  panel.addEventListener('change', function (e) {
    var s = selected();
    if (e.target.id === 'coType' && s) { s.co.type = e.target.value; refresh(); openEdit(); return; }
    if (e.target.tagName === 'INPUT') { refresh(); openEdit(); }   // record undo + refresh the distance fields
  });
  panel.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur && e.target.blur(); }
    if (e.key === 'Escape') close(true);
  });
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    // The tap that opened the panel can land a delayed click on whatever just appeared under the finger.
    if (Date.now() - openedAt < 450) return;
    var s = selected();
    if (b.dataset.preset) return addPreset(b.dataset.preset);
    if (b.classList.contains('coX') || b.id === 'coDone') { sel = mode === 'edit' ? sel : null; return close(true); }
    if (!s) return;
    if (b.dataset.shape) { s.co.shape = b.dataset.shape; refresh(); return openEdit(); }
    if (b.id === 'coRot') { s.co.ang = (s.co.ang || 0) + Math.PI / 2; if (s.co.ang > Math.PI / 2 + 1e-6) s.co.ang -= Math.PI; refresh(); return openEdit(); }
    if (b.id === 'coCenter') { var m = acrossCentre(s.pc, s.co, s.co.ang || 0); if (m) { s.co.x = m.x; s.co.y = m.y; } refresh(); return openEdit(); }
    if (b.id === 'coDel') { removeCutout(s.pc, s.co.id); sel = null; return close(false); }
  });
  function placePanel() {
    if (!panel.classList.contains('on')) return;
    if (cv.clientWidth < 600) { panel.style.left = ''; panel.style.top = ''; return; } // docked at the bottom (CSS)
    var anchor = mode === 'add' ? addAt && toScreen(addAt.w) : (selected() && toScreen(selected().co));
    if (!anchor) return;
    var pw = panel.offsetWidth, ph = panel.offsetHeight, W = cv.clientWidth, H = cv.clientHeight;
    var x = anchor.x + 40 + pw < W - 8 ? anchor.x + 40 : anchor.x - 40 - pw;
    panel.style.left = Math.max(8, Math.min(W - pw - 8, x)) + 'px';
    panel.style.top = Math.max(8, Math.min(H - ph - 8, anchor.y - ph / 2)) + 'px';
  }

  // --- canvas interaction in the Cutouts tool -----------------------------------------
  var drag = null;
  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function busy() { return window.DSC_GESTURE && DSC_GESTURE.busy(); }
  stage.addEventListener('pointerdown', function (e) {
    // Cutouts tool, or Draw (where only a finger on a cutout is ours; everything else draws)
    var onDraw = S.tool === 'rect' && !(window.DSC_DOCK && DSC_DOCK.moveOnly());
    if (e.target !== cv || !(S.tool === 'cutout' || onDraw) || e.button !== 0) return;
    if (busy()) { if (drag) { drag.co.x = drag.x0; drag.co.y = drag.y0; drag = null; draw(); } return; }
    var w = toWorld(pos(e)), hit = hitTest(w, e.pointerType === 'touch' ? 8 : 2);
    if (hit) {
      e.stopPropagation();
      sel = { pieceId: hit.pc.id, id: hit.co.id };
      if (onDraw) S.sel = hit.pc.id;                    // its piece stays selected (piece panel)
      drag = { pc: hit.pc, co: hit.co, start: w, x0: hit.co.x, y0: hit.co.y, moved: false, sx: e.clientX, sy: e.clientY };
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      draw(); return;
    }
    if (onDraw) { if (mode || sel) { sel = null; close(true); } return; }
    var pc = pieceAt(w);
    if (pc) { e.stopPropagation(); if (mode) close(false); placeAt(pc, w, cur); return; }   // drop the picked cutout here
    if (mode) { sel = null; close(true); }
  }, true);
  stage.addEventListener('pointermove', function (e) {
    if (!drag) return;
    if (busy()) { drag.co.x = drag.x0; drag.co.y = drag.y0; drag = null; guides = []; draw(); return; }
    e.stopPropagation();
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
    if (!drag.moved) { drag.moved = true; panel.classList.remove('on'); }
    var w = toWorld(pos(e));
    var p = snapPosition(drag.pc, drag.co, { x: drag.x0 + w.x - drag.start.x, y: drag.y0 + w.y - drag.start.y });
    drag.co.x = p.x; drag.co.y = p.y; draw();
  }, true);
  function end(e) {
    if (!drag) return;
    e.stopPropagation();
    var d = drag; drag = null; guides = [];
    if (d.moved) refresh();
    openEdit();
  }
  stage.addEventListener('pointerup', end, true);
  stage.addEventListener('pointercancel', function (e) { if (drag) { drag.co.x = drag.x0; drag.co.y = drag.y0; drag = null; guides = []; draw(); e.stopPropagation(); } }, true);

  // Leaving the Cutouts tool closes the panel.
  document.querySelectorAll('.toolbar button').forEach(function (b) {
    b.addEventListener('click', function () { if (S.tool !== 'cutout' && (mode || sel)) { sel = null; close(true); } });
  });
  window.addEventListener('keydown', function (e) {
    if (!(S.tool === 'cutout' || S.tool === 'rect') || !sel || mode === 'add') return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) {
      var s = selected(); if (s) { removeCutout(s.pc, s.co.id); sel = null; close(false); }
    }
  });

  // --- Cutouts list (toolbar): pick a cutout, set its size right under it, then tap counters ---
  // Each item keeps its own sizes (a copy of its preset), so a 33" kitchen sink stays 33" for
  // the next one. Tapping a placed cutout still opens its editor (position, rotate, delete).
  var cur = 'kitchen';
  var sizes = {}; PRESETS.forEach(function (p) { sizes[p.key] = { shape: p.shape, w: p.w, d: p.d, r: p.r, basin: p.basin }; });
  function placeAt(pc, w, key) {
    var p = presetOf(key), z = sizes[key]; if (!pc || !p) return;
    var ang = key === 'outlet' ? 0 : runAngle(pc, w), at = w;
    if (key !== 'outlet') { var mid = acrossCentre(pc, at, ang); if (mid) at = { x: mid.x, y: mid.y }; }   // centred front-to-back
    var co = { id: nextCutoutId++, type: p.type, preset: p.key, shape: z.shape, w: z.w, d: z.d, r: z.shape === 'rect' ? z.r : 0, basin: z.basin, ang: ang, x: at.x, y: at.y };
    pc.cutouts = pc.cutouts || []; pc.cutouts.push(co);
    sel = { pieceId: pc.id, id: co.id };
    refresh();
  }
  var list = document.createElement('div'); list.id = 'cutGroupBar'; list.className = 'toolbar groupBar';
  var opts = document.createElement('div'); opts.id = 'cutOpts'; opts.className = 'cutOpts';
  PRESETS.forEach(function (p, i) {
    var b = document.createElement('button'); b.type = 'button'; b.id = 'cut-' + p.key; b.dataset.cut = p.key;
    b.textContent = p.label; b.title = 'Pick, then tap a counter to place it';
    b.style.order = 61 + 2 * i; if (i === PRESETS.length - 1) b.classList.add('lastItem');
    list.appendChild(b);
  });
  list.appendChild(opts);
  document.querySelector('.toolStack').appendChild(list);
  function fieldRow(id, label, v) { return '<label class="coF"><span>' + label + '</span><input id="' + id + '" inputmode="decimal" autocomplete="off" value="' + fmtIn(v) + '"></label>'; }
  function renderOpts() {
    var z = sizes[cur], i = PRESETS.findIndex(function (p) { return p.key === cur; }), sink = SINKS[presetOf(cur).type];
    opts.style.order = 62 + 2 * i;
    list.classList.toggle('lastOpen', i === PRESETS.length - 1);
    opts.innerHTML = '<div class="coSeg" role="group" aria-label="Shape">' + [['rect', 'Rectangle'], ['oval', 'Oval'], ['round', 'Round']].map(function (sh) {
        return '<button type="button" data-cshape="' + sh[0] + '" class="' + (z.shape === sh[0] ? 'on' : '') + '">' + sh[1] + '</button>'; }).join('') + '</div>'
      + (z.shape === 'round' ? fieldRow('cutW', 'Diameter', z.w) : fieldRow('cutW', 'Width', z.w) + fieldRow('cutD', 'Length', z.d))
      + (z.shape === 'rect' ? fieldRow('cutR', 'Radius', z.r || 0) : '')
      + (sink ? fieldRow('cutB', 'Depth', z.basin || 0) : '');
    list.querySelectorAll('button[data-cut]').forEach(function (b) { b.classList.toggle('on', b.dataset.cut === cur); });
  }
  list.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cut) { cur = b.dataset.cut; if (S.tool !== 'cutout') $('tCutout').click(); renderOpts(); return; }
    if (b.dataset.cshape) { sizes[cur].shape = b.dataset.cshape; renderOpts(); }
  });
  opts.addEventListener('input', function (e) {
    var v = parseLen(e.target.value), z = sizes[cur]; if (!isFinite(v) || v < 0) return;
    if (e.target.id === 'cutW') z.w = Math.max(0.25, v);
    if (e.target.id === 'cutD') z.d = Math.max(0.25, v);
    if (e.target.id === 'cutR') z.r = v;
    if (e.target.id === 'cutB') z.basin = v;
  });
  opts.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); });
  renderOpts();
  var prevSyncCut = syncToolUI;
  syncToolUI = function () { prevSyncCut.apply(this, arguments); list.classList.toggle('show', S.tool === 'cutout'); };
  syncToolUI();

  if (typeof HINTS === 'object') HINTS.cutout = 'Tap inside a piece to add a sink, cooktop or outlet. Tap a cutout to edit it; drag to move (it snaps to centrelines).';

  // Older cutouts: give them a size, and turn them to follow their run.
  S.pieces.forEach(function (pc) {
    (pc.cutouts || []).forEach(function (co) { var had = co.shape; norm(co); if (!had && co.type !== 'coOutlet') co.ang = runAngle(pc, co); });
  });

  /** Screen boxes of a piece's cutouts, so piece names can steer around them. */
  /** A point inside the piece to add a cutout at: its middle, or the middle of its run. */
  function middleOf(pc) {
    var xs = pc.pts.map(function (q) { return q.x; }), ys = pc.pts.map(function (q) { return q.y; });
    var c = { x: (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, y: (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2 };
    if (pointIn(c, pc.pts)) return c;
    var path = pc.path || pc.pts, k = Math.floor((path.length - 1) / 2), a = path[k], b = path[k + 1] || path[0];
    var m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return pointIn(m, pc.pts) ? m : c;
  }
  window.DSC_CUTOUTS = {
    presets: PRESETS,
    /** Cutouts list: which one is picked, and pick one */
    picked: function () { return cur; }, pick: function (k) { if (presetOf(k)) { cur = k; renderOpts(); } },
    /** Piece panel: open the add picker for this piece (lands in its middle). */
    add: function (pc) { openAdd(pc, middleOf(pc)); draw(); },
    /** Piece panel: open the editor for one of its cutouts. */
    edit: function (pc, co) { sel = { pieceId: pc.id, id: co.id }; openEdit(); draw(); },
    close: function () { if (mode || sel) { sel = null; close(true); } },
    label: function (co) { norm(co); var p = presetOf(co.preset) || presetOf(BY_TYPE[co.type]); return p ? p.label : 'Cutout'; },
    size: function (co) { norm(co); return co.shape === 'round' ? 'Ø ' + fmtIn(co.w) : fmtIn(co.w) + ' × ' + fmtIn(co.d); },
    marks: function (pc) {
      return (pc.cutouts || []).map(function (co) {
        norm(co); var s = toScreen(co), a = Math.abs(Math.cos(co.ang || 0)), b = Math.abs(Math.sin(co.ang || 0));
        var w = co.w * S.zoom, d = (co.shape === 'round' ? co.w : co.d) * S.zoom;
        return { x: s.x, y: s.y, hw: (w * a + d * b) / 2 + 4, hh: (w * b + d * a) / 2 + 4 };
      });
    },
  };
  // Fill in sizes for older cutouts now, then start undo history from here, so the first
  // save (e.g. after a pinch) doesn't record a do-nothing step that Undo would then show.
  S.pieces.forEach(function (pc) { (pc.cutouts || []).forEach(norm); });
  historyStack = [JSON.stringify(S.pieces)]; historyIdx = 0; syncUndoRedoButtons();
  draw();
})();
