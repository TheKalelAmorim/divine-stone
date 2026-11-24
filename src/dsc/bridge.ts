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


// ---------------------------------------------------------------------------
// Inside the app the tool wears the app's look and lays itself out per device.
// Only styling + layout change here; the tool's drawing and math are untouched.
//   iPhone (portrait):  canvas on top, one sideways-scrolling tool strip at the
//                       bottom, details in a pull-up sheet.
//   iPad / landscape:   tool rail on the left, details panel on the right.
// ---------------------------------------------------------------------------
const THEME_CSS = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap"><style>
:root{color-scheme:light;
  --bg:#F8FAFC!important;--panel:#FFFFFF!important;--ink:#0F172A!important;--muted:#64748B!important;--line:#E2E8F0!important;
  --accent:#059669!important;--accent-ink:#FFFFFF!important;--grid:#EEF2F6!important;--grid-major:#DDE3EA!important;
  --shape:#047857!important;--shape-fill:rgba(16,185,129,.12)!important;--good:#059669!important}
body{font:15px/1.45 Inter,system-ui,-apple-system,sans-serif!important;background:var(--bg)!important}

/* The app owns pricing, undo/redo and the job header. */
header{display:none!important}
.sec:has(#matSel),.sec:has(#instRate),.sec:has(#quote),.row:has(#edgeRate){display:none!important}

/* App-style controls: sentence case, rounded, 44px touch targets. */
button{border-radius:10px;min-height:44px;padding:8px 12px;font-weight:500;letter-spacing:0!important;text-transform:none!important;border-color:var(--line)}
button:hover{border-color:var(--line)}
button.on{font-weight:600}
button.danger{background:#fff;color:#B91C1C}
input,select{border-radius:10px;background:#fff!important;min-height:44px}
.toolStack{background:#fff;border:0;padding:8px}
.toolbar{border:0!important;box-shadow:none!important;background:transparent!important;padding:0!important}
.hint{border-radius:10px;box-shadow:0 2px 10px rgba(15,23,42,.06)}
#btnFit{border-radius:12px;box-shadow:0 2px 10px rgba(15,23,42,.1)}
#angleDial,#cutoutPicker,#bumpDial,#pieceRotateDial{border-radius:16px;box-shadow:0 12px 32px rgba(15,23,42,.18);padding:12px}
.sec h2{font-size:12px;letter-spacing:.08em;font-weight:600}
.piece{border-radius:12px;padding:12px}
.piece.sel{border-color:#10B981;box-shadow:0 0 0 1px #10B981;background:#ECFDF5}
aside{background:#fff;border-color:var(--line)!important}

/* Slab layout: opens like the app's own panels. */
#layoutModal{background:var(--bg)}
#layoutModal .lhead{background:#fff;padding:12px 16px}
#layoutModal h2{font:600 18px "Space Grotesk",Inter,sans-serif}
#layoutModal .lctl input{min-height:44px;width:72px;border-radius:10px;background:#fff}
#slabSummary{background:#fff;padding:10px 16px}
#slabScroll{padding:16px}
.slabCard{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px}
.slabCard canvas{border-radius:10px}

/* iPhone portrait */
@media (max-width:699px){
  main{flex-direction:column}
  .toolStack{order:2;border-top:1px solid var(--line);gap:6px;align-items:stretch;padding:8px 10px}
  .toolbar{flex-wrap:nowrap!important;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}
  .toolbar::-webkit-scrollbar{display:none}
  .toolbar>*{flex-shrink:0}
  .toolStack .toolbar:first-child{order:2}
  .bumpHint{display:none!important}
  #canvasRow{flex-direction:column}
  #stage{min-height:0!important;flex:1}
  aside,aside.collapsed{width:100%!important;max-height:none!important;border:0!important;border-top:1px solid var(--line)!important;transition:none}
  #asideToggle{position:static!important;width:100%;height:44px;border-radius:0;border:0;box-shadow:none;background:#fff;color:var(--ink);
    font-size:14px;font-weight:600;justify-content:space-between;padding:0 16px}
  aside:not(.collapsed){position:fixed;left:0;right:0;bottom:0;height:78%;z-index:30;border-top:0!important;
    border-radius:18px 18px 0 0;box-shadow:0 -10px 30px rgba(15,23,42,.18);overflow:hidden}
  aside:not(.collapsed) #asideToggle{border-bottom:1px solid var(--line)}
  aside:not(.collapsed) #asideContent{padding:12px 16px 28px}
  body.sheet-open #sheetScrim{display:block;position:fixed;inset:0;background:rgba(15,23,42,.32);z-index:29}
}
#sheetScrim{display:none}

/* iPad, and iPhone in landscape */
@media (min-width:700px){
  main{flex-direction:row}
  .toolStack{order:0;width:150px;flex-shrink:0;overflow-y:auto;border-right:1px solid var(--line);align-items:stretch;gap:10px;padding:10px 8px}
  .toolbar{flex-direction:column;flex-wrap:nowrap!important;align-items:stretch}
  .toolStack .toolbar:not(:first-child){border-top:1px solid var(--line)!important;padding-top:10px!important;border-radius:0}
  .toolbar button{text-align:left}
  .toolbar input{width:100%!important}
  .bumpHint{font-size:12px;margin:0!important;line-height:1.35}
  .toolStack .toolbar{align-items:stretch!important}
  #canvasRow{flex:1;min-width:0;flex-direction:row!important}
  #stage{min-height:0!important}
  #layoutModal.on{flex:1;min-width:0}
  aside{width:320px;max-height:none!important;border-top:0!important;border-left:1px solid var(--line)!important}
  aside.collapsed{width:26px!important}
  #asideToggle{background:#fff;color:var(--accent);border:1px solid var(--line);box-shadow:-2px 2px 10px rgba(15,23,42,.08)}
}
@media (min-width:700px) and (max-height:500px){
  aside:not(.collapsed){width:270px}
  .toolStack{padding:6px}
}
</style>`;

// Runs after the tool's own script: friendlier labels, the pull-up sheet, and the
// link to the app (undo/redo state out, undo/redo commands in).
const AFTER = `<script>(function(){
  var $ = function(id){ return document.getElementById(id); };
  var labels = { tRect:"Draw", tBump:"Bumps & curves", tFillet:"Fillet", tOffset:"Offset", tEdge:"Edges", tCutout:"Cutouts", tDel:"Delete", tLayout:"Slab layout", zIn:"Zoom +", zOut:"Zoom −" };
  for (var k in labels) if ($(k)) $(k).textContent = labels[k];
  var done = $("layoutClose"); done.textContent = "Done"; done.classList.remove("danger"); done.classList.add("primary");

  var aside = document.querySelector("aside"), toggle = $("asideToggle");
  var phone = matchMedia("(max-width:699px)");
  var handheld = Math.min(screen.width, screen.height) < 500; // an iPhone in either orientation (the frame itself is always short)
  var scrim = document.createElement("div"); scrim.id = "sheetScrim"; document.body.appendChild(scrim);
  function sync(){
    var closed = aside.classList.contains("collapsed");
    toggle.textContent = phone.matches ? (closed ? "Pieces & details  ⌃" : "Done  ⌄") : (closed ? "‹" : "›");
    document.body.classList.toggle("sheet-open", phone.matches && !closed);
  }
  if (phone.matches || handheld) aside.classList.add("collapsed");
  var toolToggle = toggle.onclick;
  toggle.onclick = function(){ toolToggle(); sync(); };
  scrim.onclick = function(){ aside.classList.add("collapsed"); sync(); resize(); };
  phone.addEventListener && phone.addEventListener("change", function(){ sync(); resize(); });
  sync(); resize();
  // Re-fit the canvas whenever its box changes (panel opened, rotation, sheet), not only on window resize.
  if (window.ResizeObserver) new ResizeObserver(function(){ resize(); }).observe(document.getElementById("stage"));

  function post(){ parent.postMessage({ type:"dsc-ui", jobId: window.DSC_JOB, canUndo: !$("btnUndo").disabled, canRedo: !$("btnRedo").disabled }, "*"); }
  ["btnUndo","btnRedo"].forEach(function(id){ new MutationObserver(post).observe($(id), { attributes:true }); });
  post();
  window.addEventListener("message", function(e){
    if (e.source !== parent || !e.data || e.data.type !== "dsc-cmd") return;
    if (e.data.cmd === "undo") $("btnUndo").click();
    if (e.data.cmd === "redo") $("btnRedo").click();
  });
})();</script>`;

/** The full document for one job's iframe. */
export function dscDocument(jobId: string, state: unknown): string {
  const boot = `${THEME_CSS}<script>window.DSC_JOB=${safeJson(jobId)};window.DSC_INIT=${safeJson(state)};${BRIDGE}</script>`;
  const at = patched.indexOf('<script>');
  const doc = patched.slice(0, at) + boot + patched.slice(at);
  const end = doc.lastIndexOf('</body>');
  return end < 0 ? doc + AFTER : doc.slice(0, end) + AFTER + doc.slice(end);
}
