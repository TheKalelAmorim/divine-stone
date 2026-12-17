// Small, targeted edits to the DSC Quoting tool's own source, applied when the
// app builds each job's drawing page. Each one is checked at build time: if the
// tool changes and a patch point is gone, the build fails instead of silently
// shipping a half-working tool. Helpers they call (DSC_LOD, DSC_BRIDGE, DSC_INIT)
// are defined by the modules in ./runtime.

interface Patch { why: string; from: string; to: string; all?: boolean }

export const PATCHES: Patch[] = [
  { why: 'More edge profiles (GMP price list). Added after Custom: saved jobs store the list position.',
    from: "  {name:\"Mitered 2\\\"\",   rate:35},\n  {name:\"Custom\",        rate:0}\n];",
    to: "  {name:\"Mitered 2\\\"\",   rate:35},\n  {name:\"Custom\",        rate:0},\n  {name:\"Demi Bullnose\", rate:0},\n  {name:\"Double Bevel\", rate:0},\n  {name:\"Reverse Bevel\", rate:0},\n  {name:\"Cove\", rate:0},\n  {name:\"DuPont\", rate:0},\n  {name:\"Lamination\", rate:0},\n  {name:\"Ritz Carlton\", rate:0}\n];" },
  // --- app wiring -------------------------------------------------------------
  { why: 'Each job saves its own drawing through the app, not one shared slot',
    from: 'try{ localStorage.setItem(KEY, JSON.stringify(data)); }catch(e){}',
    to: 'try{ window.DSC_BRIDGE && window.DSC_BRIDGE(data); }catch(e){}' },
  { why: 'Load this job\'s drawing',
    from: 'try{ const raw=localStorage.getItem(KEY); if(raw) load(JSON.parse(raw)); }catch(e){}',
    to: 'try{ if(window.DSC_INIT) load(window.DSC_INIT); }catch(e){}' },

  // --- backsplash / waterfall from an edge (toolbar.js): an inch off the counter --------------
  { why: 'A return piece (miter, waterfall, backsplash) appears 1" off its edge, not 2"',
    from: 'const MITER_GAP=2;',
    to: 'const MITER_GAP=1;' },

  // --- snapping (gestures.js): edge drags and piece moves go 1/16" + magnet, not the 3" grid ----
  { why: 'Edge drags and moves can switch the 3" grid off (DSC_FINE) so the magnet decides',
    from: 'const snap = v => S.magnetMode!=="off" ? Math.round(v/SNAP)*SNAP : Math.round(v*16)/16;',
    to: 'const snap = v => (S.magnetMode!=="off" && !window.DSC_FINE) ? Math.round(v/SNAP)*SNAP : window.DSC_EXACT ? v : Math.round(v*16)/16;' },

  // --- units: inches by default (shop standard); the ft + in toggle stays -------------
  { why: 'New drawings show plain inches',
    from: 'units: "ftin",       // "ftin" | "in"',
    to: 'units: "in",         // "ftin" | "in" (inches by default)' },
  { why: 'The units button names what is showing (inches) before any job loads',
    from: '<button id="tUnits" title="Toggle units">ft + in</button>',
    to: '<button id="tUnits" title="Toggle units">inches</button>' },
  { why: 'Remember when the units were picked on purpose',
    from: 'S.units = S.units==="ftin" ? "in" : "ftin";',
    to: 'S.units = S.units==="ftin" ? "in" : "ftin"; S.unitsSet = true;' },
  { why: 'Save that choice with the job',
    from: 'units:S.units, magnetMode',
    to: 'units:S.units, unitsSet:!!S.unitsSet, magnetMode' },
  { why: 'Older jobs saved ft + in only because it was the old default: open them in inches too',
    from: 'if(data.units) S.units=data.units;',
    to: 'if(data.units && data.unitsSet){ S.units=data.units; S.unitsSet=true; }' },

  // --- Curves tool (runtime/curves.js): arches replay on every rebuild, like fillets ------
  { why: 'Edge types (finished, mitered…) survive a rebuild of a piece that has bumps, radii or arches: carry each over by which edge it is, not by position',
    from: `  const baseEdged = run.pts.map((_,k)=>
    (oldEdged && oldEdged.length===run.pts.length && oldEdged[k]!==undefined) ? oldEdged[k] : false);`,
    to: `  const oldLegOf=pc.legOf, newCap=capEndIndexOf(run.legOf);
  const baseEdged = run.pts.map((_,k)=>{
    const fe = oldEdged && oldLegOf ? faceForEdge(run.legOf, k, newCap) : null;
    const j = fe ? findEdgeByFace(oldLegOf, fe.leg, fe.face) : -1;
    if(j>=0 && oldEdged[j]!==undefined) return oldEdged[j];
    return (oldEdged && oldEdged.length===run.pts.length && oldEdged[k]!==undefined) ? oldEdged[k] : false;
  });` },
  { why: 'An edge next to a rounded corner is dimensioned full length, to where the square corner would be (curves.js edgeFullLen)',
    from: '    const t = fmtIn(L);\n    // Rotate/Bumps/Fillet/Offset all lock',
    // in Edges, a finished edge's label also names its own profile ("84\" · Ogee")
    to: '    const t = fmtIn((!live && pc && pc.legOf && pts===pc.pts && typeof edgeFullLen==="function") ? edgeFullLen(pts, pc.legOf, i) : L)'
      + ' + (!live && S.tool==="edge" && edgeTypeHere==="finished" ? " · "+edgeProfileName(edged[i]).split(" /")[0] : "");\n    // Rotate/Bumps/Fillet/Offset all lock' },
  { why: 'Typing a length edits that same full length',
    from: '    : edgeLen(pc.pts[ctxObj.k], pc.pts[(ctxObj.k+1)%pc.pts.length]);\n}',
    to: '    : (typeof edgeFullLen==="function" ? edgeFullLen(pc.pts, pc.legOf, ctxObj.k) : edgeLen(pc.pts[ctxObj.k], pc.pts[(ctxObj.k+1)%pc.pts.length]));\n}' },
  { why: '...and the resize maths measures it the same way (so 84 typed means 84 overall)',
    from: '  const curEdge = edgeLen(pc.pts[k], pc.pts[(k+1)%pc.pts.length]);\n  const curLeg  = edgeLen(pc.path[j], pc.path[j+1]);',
    to: '  const curEdge = typeof edgeFullLen==="function" ? edgeFullLen(pc.pts, pc.legOf, k) : edgeLen(pc.pts[k], pc.pts[(k+1)%pc.pts.length]);\n  const curLeg  = edgeLen(pc.path[j], pc.path[j+1]);' },
  { why: 'Edge arches survive a rebuild (resize, angle change, new bump)',
    from: `  if(pc.fillets && pc.fillets.length){
    const filleted=applyFilletsToRun(curPts, curLegOf, curEdged, pc.fillets);
    curPts=filleted.pts; curLegOf=filleted.legOf; curEdged=filleted.edged;
  }
  pc.pts=curPts; pc.legOf=curLegOf; pc.edged=curEdged;`,
    to: `  if(pc.fillets && pc.fillets.length){
    const filleted=applyFilletsToRun(curPts, curLegOf, curEdged, pc.fillets);
    curPts=filleted.pts; curLegOf=filleted.legOf; curEdged=filleted.edged;
  }
  if(pc.arches && pc.arches.length && window.DSC_CURVES){
    const arched=DSC_CURVES.applyArches(curPts, curLegOf, curEdged, pc.arches);
    curPts=arched.pts; curLegOf=arched.legOf; curEdged=arched.edged;
  }
  pc.pts=curPts; pc.legOf=curLegOf; pc.edged=curEdged;` },
  { why: 'Adding a corner radius keeps the edge arches already on the piece',
    from: `  cleaned=normalizeRingStart(cleaned.pts, cleaned.legOf, cleaned.edged);
  pc.fillets=trial;`,
    to: `  cleaned=normalizeRingStart(cleaned.pts, cleaned.legOf, cleaned.edged);
  if(pc.arches && pc.arches.length && window.DSC_CURVES) cleaned=DSC_CURVES.applyArches(cleaned.pts, cleaned.legOf, cleaned.edged, pc.arches);
  pc.fillets=trial;` },
  { why: 'A rounded corner takes its edges\' type (a radius on a finished edge is finished, for edge pricing)',
    from: `  newPts.push(TA); newLegOf.push("fillet"); newEdged.push(false);
  for(let s=1;s<steps;s++){
    const a=angA+delta*(s/steps);
    newPts.push({x:center.x+Math.cos(a)*radius, y:center.y+Math.sin(a)*radius});
    newLegOf.push("fillet"); newEdged.push(false);
  }`,
    to: `  const tA=edgeType(edged[eA]), tB=edgeType(edged[eB]);
  const arcEdge = tA==="finished" ? edged[eA] : tB==="finished" ? edged[eB] : (tA===tB && tA!=="unfinished" ? tA : false);   // keeps a finished edge's own profile
  newPts.push(TA); newLegOf.push("fillet"); newEdged.push(arcEdge);
  for(let s=1;s<steps;s++){
    const a=angA+delta*(s/steps);
    newPts.push({x:center.x+Math.cos(a)*radius, y:center.y+Math.sin(a)*radius});
    newLegOf.push("fillet"); newEdged.push(arcEdge);
  }` },
  { why: 'Curves is its own tool now; the Bumps tool is just Bumps',
    from: '<button id="mCurve" title="Add a radius to a corner (coming soon)">Curves</button>',
    to: '<button id="mCurve" title="Curves moved to its own tool" hidden>Curves</button>' },

  // --- dimension editing works in every tool except Bumps -----------------------
  { why: 'Width boxes stay editable outside the Draw tool',
    from: '  const locked = dimsLocked();\n  const u = unitDirs(pc.path);',
    to: '  const locked = DSC_LOD.sizesLocked();\n  const u = unitDirs(pc.path);' },
  { why: 'Edge length boxes stay editable outside the Draw tool',
    from: '&& typeof pc.legOf[i]==="number" && !dimsLocked());',
    to: '&& typeof pc.legOf[i]==="number" && !DSC_LOD.sizesLocked());' },
  { why: 'Locked styling only where sizes really are locked',
    from: 'const locked = !live && !editable && dimsLocked();',
    to: 'const locked = !live && !editable && DSC_LOD.sizesLocked();' },
  { why: 'First tap on a dimension opens its editor (bigger target for fingers)',
    from: 'const lb = (dimsLocked() && !bumpGapEditActive()) ? null\n    : S.labels.find(b => scr.x>=b.x && scr.x<=b.x+b.w && scr.y>=b.y && scr.y<=b.y+b.h);',
    to: 'const lb = (DSC_LOD.sizesLocked() && !bumpGapEditActive()) ? null\n    : DSC_LOD.labelAt(S.labels, scr, e.pointerType);' },
  { why: 'Focus the editor inside the tap itself, so iPhone opens the keyboard first time',
    from: '  setTimeout(()=>{ el.focus(); el.select(); }, 0);',
    to: '  el.focus(); setTimeout(()=>{ el.select(); }, 0);', all: true },

  // --- cutouts follow their piece ----------------------------------------------------
  { why: 'Moving a piece carries its cutouts along (they used to stay behind)',
    from: '          path0:pc.path?pc.path.map(p=>({x:p.x,y:p.y})):null};',
    to: '          path0:pc.path?pc.path.map(p=>({x:p.x,y:p.y})):null,\n          cut0:pc.cutouts?pc.cutouts.map(c=>({...c})):null};' },
  { why: 'Moving a piece carries its cutouts along (they used to stay behind)',
    from: '    if(d.path0) pc.path=d.path0.map(p=>({x:p.x+ox, y:p.y+oy}));\n  };',
    to: '    if(d.path0) pc.path=d.path0.map(p=>({x:p.x+ox, y:p.y+oy}));\n    if(d.cut0) pc.cutouts=d.cut0.map(c=>({...c, x:c.x+ox, y:c.y+oy}));\n  };' },
  { why: 'Rotating a piece turns its cutouts with it',
    from: '  if(orig.cutouts) pc.cutouts = orig.cutouts.map(c=>({...c, ...rotatePt(c,pivot,rad)}));',
    to: '  if(orig.cutouts) pc.cutouts = orig.cutouts.map(c=>({...c, ...rotatePt(c,pivot,rad), ang:(c.ang||0)+rad}));' },

  // --- view -----------------------------------------------------------------------
  { why: 'Fit keeps a margin sized to the canvas, so short (landscape phone) views still fill',
    from: '  const w=cv.clientWidth, h=cv.clientHeight, PAD=70;',
    to: '  const w=cv.clientWidth, h=cv.clientHeight, PAD=Math.max(28, Math.min(70, Math.min(w, h)*0.14));' },

  // --- labels scale and thin out with zoom (level of detail) ------------------------
  { why: 'Skip dimension labels on edges too short to label at this zoom',
    from: '    if(L*S.zoom < 26) continue;',
    to: '    if(!gapHit && L*S.zoom < (live ? 26 : DSC_LOD.minEdgePx())) continue;   // a bump\'s gap box always shows' },
  { why: 'Labels sit closer to the edge when zoomed out',
    from: '    const OFF = 24;   // far enough out that the box clears the edge grab zone',
    to: '    const OFF = 24*DSC_LOD.k();   // far enough out that the box clears the edge grab zone' },
  { why: 'Edge label text scales with zoom',
    from: '    ctx.font = (live||editable ? "700 12px " : (locked ? "600 9px " : "600 11px "))+"ui-sans-serif,system-ui,sans-serif";',
    to: '    ctx.font = live||editable ? DSC_LOD.font(700,12) : (locked ? DSC_LOD.font(600,9) : DSC_LOD.font(600,11));' },
  { why: 'Edge label box scales with zoom',
    from: '    const bw = wpx+(locked?8:12), bh = locked?14:19;',
    to: '    const bw = wpx+(locked?8:12), bh = DSC_LOD.box(locked?14:19);\n    if(!live && !gapHit && !DSC_LOD.edgeHasRoom(L, bw)) continue;' },
  { why: 'Width arrows only when the piece is thick enough on screen to hold one',
    from: '    if(!w || w*S.zoom < 34) continue;',
    to: '    if(!w || w*S.zoom < DSC_LOD.minBandPx()) continue;' },
  { why: 'Width label text scales with zoom',
    from: '    ctx.font=(locked ? "600 9px " : "700 12px ")+"ui-sans-serif,system-ui,sans-serif";',
    to: '    ctx.font=locked ? DSC_LOD.font(600,9) : DSC_LOD.font(700,12);' },
  { why: 'Width label box scales with zoom',
    from: '    const bw=ctx.measureText(t).width+(locked?8:12), bh=locked?14:19;',
    to: '    const bw=ctx.measureText(t).width+(locked?8:12), bh=DSC_LOD.box(locked?14:19);' },
  { why: 'Piece name + area only when they fit inside the piece (turned sideways on tall pieces)',
    from: '  ctx.font = "700 13px ui-sans-serif,system-ui,sans-serif";\n  ctx.textAlign="center"; ctx.textBaseline="middle";\n  ctx.fillStyle = css("--ink");\n  ctx.fillText(pc.name, cx, cy-9);\n  ctx.font = "600 12px ui-sans-serif,system-ui,sans-serif";\n  ctx.fillStyle = css("--muted");\n  ctx.fillText(a.toFixed(2)+" sq ft", cx, cy+8);',
    to: '  DSC_LOD.pieceLabel(pc.name, a.toFixed(2)+" sq ft", pts, cx, cy, window.DSC_CUTOUTS ? DSC_CUTOUTS.marks(pc) : (pc.cutouts||[]).map(toScreen));' },
  { why: 'Cutout markers scale with zoom',
    from: '    const s=toScreen(co);\n    const r=11;',
    to: '    const s=toScreen(co);\n    const r=DSC_LOD.box(11);' },
  { why: 'Cutout marker letter scales with zoom',
    from: '    ctx.font="700 11px ui-sans-serif,system-ui,sans-serif";\n    ctx.textAlign="center"; ctx.textBaseline="middle";\n    ctx.fillStyle=css("--warn");',
    to: '    ctx.font=DSC_LOD.font(700,11);\n    ctx.textAlign="center"; ctx.textBaseline="middle";\n    ctx.fillStyle=css("--warn");' },
];

export function applyPatches(src: string): string {
  let out = src;
  for (const p of PATCHES) {
    if (!out.includes(p.from)) throw new Error(`DSC Quoting changed; patch point not found (${p.why})`);
    out = p.all ? out.split(p.from).join(p.to) : out.replace(p.from, p.to);
  }
  return out;
}
