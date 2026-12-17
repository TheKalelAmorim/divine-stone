// Runs your DSC Quoting tool (dsc-quoting.html) inside each job and connects it
// to the app. The page for one job is assembled from:
//
//   dsc-quoting.html   the tool itself, with the small checked edits in patches.ts
//   runtime/theme.css  the app's look + per-device layout
//   runtime/lod.js     labels that scale/thin out with zoom       (loaded before the tool)
//   DSC_BRIDGE (below) sends each save + its takeoff to the app's vendor/margin engine
//   runtime/chrome.js       labels, details sheet, view controls, undo link   (after the tool)
//   runtime/legacy.js       makes old rectangle pieces resizable
//   runtime/gestures.js     keeps pan/zoom separate from drawing
//   runtime/contextMenu.js  right-click a piece (any drawing tool): Rename, Rotate (dial), Delete piece
//   runtime/angleDial.js    corner angle dial: 0° toward the previous corner, 0–180°, no self-overlap
//   runtime/cutouts.js      sinks/cooktops/outlets: presets, shapes, centrelines, snapping
//   runtime/curves.js       Curves tool: corner radii (inside + outside) and arched edges
//   runtime/toolbar.js      the four top-level tools (Draw · Configurations · Edges · Transform), piece roles
//   runtime/dock.js         iPhone: swipeable dock that folds the tools away
//   runtime/layout/*        Slabs & layout workspace: slabs + photos, nesting, seams, vein preview
//
// To update the tool later, replace dsc-quoting.html; any patch point that no
// longer exists fails the build with a clear message.
import raw from './dsc-quoting.html?raw';
import themeCss from './runtime/theme.css?raw';
import lodJs from './runtime/lod.js?raw';
import chromeJs from './runtime/chrome.js?raw';
import legacyJs from './runtime/legacy.js?raw';
import gesturesJs from './runtime/gestures.js?raw';
import contextMenuJs from './runtime/contextMenu.js?raw';
import angleDialJs from './runtime/angleDial.js?raw';
import cutoutsJs from './runtime/cutouts.js?raw';
import curvesJs from './runtime/curves.js?raw';
import toolbarJs from './runtime/toolbar.js?raw';
import dockJs from './runtime/dock.js?raw';
import layoutCss from './runtime/layout/layout.css?raw';
import layoutGeomJs from './runtime/layout/geom.js?raw';
import layoutModelJs from './runtime/layout/model.js?raw';
import layoutViewJs from './runtime/layout/view.js?raw';
import layoutSquarerJs from './runtime/layout/squarer.js?raw';
import layoutSeamJs from './runtime/layout/seamTool.js?raw';
import { applyPatches } from './patches';
import type { Takeoff } from '../types';

export interface DscSave {
  state: unknown;
  takeoff: Takeoff;
  packedSlabs: number;
  slabSize: [number, number];
  clientTotal: number;
  profile: string;
  /** Everything the 3D view needs (see render3d/scene.ts), refreshed on every save. */
  render3d?: Render3dData;
}

export interface R3Point { x: number; y: number }
export interface R3Cutout { type: string; x: number; y: number; w: number; d: number; shape: string; r: number; ang: number }
export interface R3Piece { id: number; name: string; role?: string; miterOf?: { pieceId: number; edge: number }; pts: R3Point[]; edged: unknown[]; cutouts: R3Cutout[]; seams: [R3Point, R3Point][] }
/** One part of a piece (a piece, or one side of a seam) and where it sits on its slab in Layout. */
export interface R3Part { pieceId: number; pts: R3Point[]; c: R3Point; slab: string | null; x: number; y: number; ang: number }
export interface Render3dData { pieces: R3Piece[]; parts: R3Part[]; profile: string }

const patched = applyPatches(raw);

// Maps the tool's edge profile names onto the vendor price sheets' profiles.
const PROFILE_MAP = { 'Eased / Flat': 'flat_polish', Bullnose: 'bullnose', 'Half Bullnose': 'half_bullnose', Ogee: 'ogee', Bevel: 'bevel', 'Mitered 2"': 'mitered',
  'Demi Bullnose': 'demi_bullnose', 'Double Bevel': 'double_bevel', 'Reverse Bevel': 'reverse_bevel', Cove: 'cove', DuPont: 'dupont', Lamination: 'lamination', 'Ritz Carlton': 'ritz' };

// Evaluated inside the tool's page. It references the tool's own globals (S, $, EDGES,
// areaSqIn, edgeLen, edgeType, countCutouts, packPieces, calc) at call time.
const BRIDGE = `
window.DSC_BRIDGE = function(data, tries){
  // The tool saves once as it opens, before the Slabs & Layout module has started. Saving then
  // would drop the job's layout (it was lost on the next visit), so wait for the module; if it
  // never comes, keep the layout this job opened with.
  if (!window.DSC_LAYOUT && (tries || 0) < 40) { setTimeout(function(){ window.DSC_BRIDGE(data, (tries || 0) + 1); }, 50); return; }
  if (!window.DSC_LAYOUT && window.DSC_INIT && window.DSC_INIT.layout) data.layout = window.DSC_INIT.layout;
  var MAP = ${JSON.stringify(PROFILE_MAP)};
  var name = (EDGES[$("edgeSel").selectedIndex] || {}).name;
  var prof = MAP[name] || "flat_polish";
  var counter = 0, drawnSplash = 0, billed = 0, lf = {}, total = 0, appLF = 0, falls = 0, arcsOut = 0, arcsIn = 0;
  function add(k, v){ lf[k] = (lf[k] || 0) + v; total += v; }
  S.pieces.forEach(function(pc){
    // drawn backsplash pieces count as backsplash; tops, waterfalls and miter aprons as counter
    if (pc.role === "waterfall") falls++;
    (pc.arches || []).forEach(function(a){ if (a.h > 0) arcsOut++; else if (a.h < 0) arcsIn++; });
    // Measured the way Moraware (GMP's quoting software) does: from the drawn runs, so bump-ins,
    // inward arches and corner radii don't take area away (bump-outs still add theirs).
    var exact = areaSqIn(pc.pts), base = 0;
    try { if (pc.path && pc.path.length > 1) { var run = buildRun(pc.path, null, pieceHalves(pc), pc.side); if (run && run.ok !== false && run.pts) base = areaSqIn(run.pts); } } catch (e) {}
    billed += Math.max(exact, base) / 144;
    if (pc.role === "backsplash") drawnSplash += areaSqIn(pc.pts) / 144; else counter += areaSqIn(pc.pts) / 144;
    pc.pts.forEach(function(p, i){
      var t = edgeType(pc.edged && pc.edged[i]);
      var L = edgeLen(p, pc.pts[(i + 1) % pc.pts.length]) / 12;
      if (t === "finished") add(MAP[edgeProfileName(pc.edged && pc.edged[i])] || prof, L);   // each edge's own profile else if (t === "mitered") add("mitered", L); else if (t === "appliance") appLF += L;
    });
  });
  var bs = (+$("bsLf").value || 0) * ((+$("bsH").value || 0) / 12) + drawnSplash;
  function r2(n){ return Math.round(n * 100) / 100; }
  for (var k in lf) lf[k] = r2(lf[k]);
  var c = countCutouts();
  var sw = +$("slabW").value || 126, sh = +$("slabH").value || 63;
  // Slabs & layout: saved with the drawing; once pieces sit on slabs, that slab count is what gets priced.
  var lay = window.DSC_LAYOUT, laid = lay ? lay.slabCount() : 0;
  if (lay) { data.layout = lay.serialize(); if (laid && lay.firstSlabSize()) { sw = lay.firstSlabSize()[0]; sh = lay.firstSlabSize()[1]; } }
  parent.postMessage({ type: "dsc-save", jobId: window.DSC_JOB, payload: {
    state: data,
    takeoff: { counterSqFt: r2(counter), splashSqFt: r2(bs), totalSqFt: r2(counter + bs), edgeLF: lf, totalEdgeLF: r2(total),
      cutouts: { undermount: c.coUnder, topmount: c.coDrop, farmhouse: c.coFarm, integrated: c.coInteg || 0, cooktop: c.coCook, faucet: c.coFauc, outlet: c.coOutlet },
      billedSqFt: r2(billed + (+$("bsLf").value || 0) * ((+$("bsH").value || 0) / 12)), applianceLF: r2(appLF), waterfalls: falls, arcsOut: arcsOut, arcsIn: arcsIn },
    packedSlabs: laid || (S.pieces.length ? packPieces(S.pieces, sw, sh, 2).length : 0),
    slabSize: [sw, sh],
    clientTotal: calc().total,
    profile: name || "",
    render3d: {
      profile: name || "",
      pieces: S.pieces.map(function(pc){ return { id: pc.id, name: pc.name, role: pc.role, miterOf: pc.miterOf, pts: pc.pts, edged: pc.edged || [],
        cutouts: (pc.cutouts || []).map(function(co){ return { type: co.type, x: co.x, y: co.y, w: co.w || 30, d: co.d || 18, shape: co.shape || "rect", r: co.r || 0, ang: co.ang || 0 }; }),
        seams: lay ? lay.seamLines(pc).map(function(l){ return [l.a, l.b]; }) : [] }; }),
      parts: lay ? lay.parts().map(function(p){ var pl = lay.placement(p) || {};
        return { pieceId: p.pieceId, pts: p.pts, c: p.c, slab: pl.slab || null, x: pl.x || 0, y: pl.y || 0, ang: pl.ang || 0 }; }) : []
    }
  }}, "*");
};`;

const safeJson = (v: unknown) => JSON.stringify(v ?? null).replace(/</g, '\\u003c');
const script = (js: string) => `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`;

const HEAD = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">'
  + `<style>${themeCss}\n${layoutCss}</style>`;
// Each runs in order after the tool; one failing must not take down the others.
const AFTER = [chromeJs, legacyJs, gesturesJs, cutoutsJs, curvesJs, toolbarJs, dockJs, contextMenuJs, angleDialJs, layoutGeomJs, layoutModelJs, layoutViewJs, layoutSquarerJs, layoutSeamJs]
  .map(js => script(`try{${js}}catch(e){console.error("DSC module failed", e)}`)).join('');

/** The full document for one job's iframe. */
export function dscDocument(jobId: string, state: unknown): string {
  const boot = HEAD + script(`window.DSC_JOB=${safeJson(jobId)};window.DSC_INIT=${safeJson(state)};${BRIDGE}\n${lodJs}`);
  const at = patched.indexOf('<script>');
  const doc = patched.slice(0, at) + boot + patched.slice(at);
  const end = doc.lastIndexOf('</body>');
  return end < 0 ? doc + AFTER : doc.slice(0, end) + AFTER + doc.slice(end);
}
