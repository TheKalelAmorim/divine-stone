// Runs your DSC Quoting tool (dsc-quoting.html, kept byte-for-byte as you built it)
// inside each job, and connects it to the app:
//   - each job loads/saves its own drawing instead of one shared localStorage slot
//   - every save also sends a takeoff (sq ft, edge LF by type, cutouts, packed
//     slab count, the tool's own client total) to the app's vendor/margin engine.
// To update the tool later, replace dsc-quoting.html with the new version; the
// two patch points below are checked at build time.
import raw from './dsc-quoting.html?raw';
import type { Takeoff } from '../geometry';

export interface DscSave {
  state: unknown;
  takeoff: Takeoff;
  packedSlabs: number;
  slabSize: [number, number];
  clientTotal: number;
  profile: string;
}

const PATCHES: [string, string][] = [
  ['try{ localStorage.setItem(KEY, JSON.stringify(data)); }catch(e){}',
   'try{ window.DSC_BRIDGE && window.DSC_BRIDGE(data); }catch(e){}'],
  ['try{ const raw=localStorage.getItem(KEY); if(raw) load(JSON.parse(raw)); }catch(e){}',
   'try{ if(window.DSC_INIT) load(window.DSC_INIT); }catch(e){}'],
];

let patched = raw;
for (const [from, to] of PATCHES) {
  if (!patched.includes(from)) throw new Error('DSC Quoting changed: patch point not found: ' + from.slice(0, 40));
  patched = patched.replace(from, to);
}

// Maps the tool's edge profile names onto the vendor price sheets' profiles.
const PROFILE_MAP = { 'Eased / Flat': 'flat_polish', Bullnose: 'bullnose', 'Half Bullnose': 'bullnose', Ogee: 'ogee', Bevel: 'bevel', 'Mitered 2"': 'mitered' };

// Evaluated inside the tool's page. It references the tool's own globals (S, $, EDGES,
// areaSqIn, edgeLen, edgeType, countCutouts, packPieces, calc) at call time.
const BRIDGE = `
window.DSC_BRIDGE = function(data){
  var MAP = ${JSON.stringify(PROFILE_MAP)};
  var name = (EDGES[$("edgeSel").selectedIndex] || {}).name;
  var prof = MAP[name] || "flat_polish";
  var counter = 0, lf = {}, total = 0;
  function add(k, v){ lf[k] = (lf[k] || 0) + v; total += v; }
  S.pieces.forEach(function(pc){
    counter += areaSqIn(pc.pts) / 144;
    pc.pts.forEach(function(p, i){
      var t = edgeType(pc.edged && pc.edged[i]);
      var L = edgeLen(p, pc.pts[(i + 1) % pc.pts.length]) / 12;
      if (t === "finished") add(prof, L); else if (t === "mitered") add("mitered", L);
    });
  });
  var bs = (+$("bsLf").value || 0) * ((+$("bsH").value || 0) / 12);
  function r2(n){ return Math.round(n * 100) / 100; }
  for (var k in lf) lf[k] = r2(lf[k]);
  var c = countCutouts();
  var sw = +$("slabW").value || 126, sh = +$("slabH").value || 63;
  parent.postMessage({ type: "dsc-save", jobId: window.DSC_JOB, payload: {
    state: data,
    takeoff: { counterSqFt: r2(counter), splashSqFt: r2(bs), totalSqFt: r2(counter + bs), edgeLF: lf, totalEdgeLF: r2(total),
      cutouts: { undermount: c.coUnder, topmount: c.coDrop, farmhouse: c.coFarm, integrated: c.coInteg || 0, cooktop: c.coCook, faucet: c.coFauc, outlet: c.coOutlet } },
    packedSlabs: S.pieces.length ? packPieces(S.pieces, sw, sh, 2).length : 0,
    slabSize: [sw, sh],
    clientTotal: calc().total,
    profile: name || ""
  }}, "*");
};`;

const safeJson = (v: unknown) => JSON.stringify(v ?? null).replace(/</g, '\\u003c');

// The tool is built to fill a whole screen with scrolling turned off. Embedded on a
// phone or small tablet its stacked toolbars + canvas + sidebar don't fit, so there
// it becomes a normal scrolling page: fixed-height canvas, full sidebar below.
// Scroll by touching the toolbars or sidebar (the canvas keeps touches for drawing).
const MOBILE_CSS = `<style>
/* Inside the app, the vendor engine owns pricing: hide the tool's own rate,
   labor and quote sections, its total chip and file buttons. */
header h1,#chipTotal,#btnSave,#btnLoad{display:none!important}
header{padding-top:4px!important;padding-bottom:4px!important;min-height:0!important}
header button{padding-top:4px!important;padding-bottom:4px!important}
.sec:has(#matSel),.sec:has(#instRate),.sec:has(#quote),.row:has(#edgeRate){display:none!important}
@media (max-width:820px){
  html,body{height:auto!important;overflow:auto!important}
  body{display:block!important;-webkit-overflow-scrolling:touch}
  main{display:block!important}
  #canvasRow{display:block!important}
  #canvasRow.hide{display:none!important}
  #stage{height:58vh;min-height:220px;flex:none!important}
  aside{max-height:none!important;border-top:1px solid var(--line)}
  #asideContent{overflow:visible!important}
  #layoutModal.on{display:flex!important;min-height:70vh}
}
</style>`;

/** The full document for one job's iframe. */
export function dscDocument(jobId: string, state: unknown): string {
  const boot = `${MOBILE_CSS}<script>window.DSC_JOB=${safeJson(jobId)};window.DSC_INIT=${safeJson(state)};${BRIDGE}</script>`;
  const at = patched.indexOf('<script>');
  return patched.slice(0, at) + boot + patched.slice(at);
}
