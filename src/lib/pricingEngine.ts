import { Settings, Pricing, Markup, Piece, Job, FINISHED_EDGES, EDGE_LABELS } from '../types';
import { takeoff, Takeoff } from '../geometry';

export const applyMarkup = (cost: number, m: Markup) => (m.mode === 'pct' ? cost * (1 + m.value / 100) : cost + m.value);
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface CostLine { key: string; label: string; cost: number; price: number; clientVisible: boolean; detail: string[] }
export interface Quote {
  takeoff: Takeoff; slabs: number; /** slabs charged as material (0 when the client buys the stone) */ materialSlabs: number; installSqFt: number; tearOutSqFt: number;
  lines: CostLine[]; vendorLines: { label: string; amount: number }[];
  /** True when your installer does the install (always for Slab Cutters, who don't install). */
  fabOnly: boolean;
  /** Things on this job the chosen vendor has no rate for yet (priced at $0). */
  missingRates: string[];
  totalCost: number; totalPrice: number; profit: number; marginPct: number;
}

export function slabsNeeded(sqft: number, slabW: number, slabH: number, waste: number) {
  if (sqft <= 0) return 0;
  return Math.ceil((sqft * (1 + waste)) / ((slabW * slabH) / 144));
}

/** A job's measurements: from the DSC Quoting drawing once it exists, else from simple pieces. */
export const jobTakeoff = (job: Job): Takeoff => job.dsc?.takeoff ?? takeoff(job.pieces);
/** A slab in the job's Layout: whether pieces sit on it, and whether it's charged. */
export interface JobSlab { id: string; name: string; used: boolean; charged: boolean }
export function jobSlabs(job: Job, pr: Pricing = job.pricing): JobSlab[] {
  const lay = (job.dsc?.state as { layout?: { slabs?: { id: string; name: string }[] } } | null)?.layout;
  const used = new Set((job.dsc?.render3d?.parts ?? []).map(p => p.slab).filter(Boolean));
  return (lay?.slabs ?? []).map(sl => {
    const u = used.has(sl.id), pick = pr.slabPick?.[sl.id];
    return { id: sl.id, name: sl.name, used: u, charged: pick ?? u };
  });
}
export const quoteFor = (job: Job, s: Settings, pr: Pricing = job.pricing) => priceTakeoff(jobTakeoff(job), pr, s, jobSlabs(job, pr));
export const priceJob = (pieces: Piece[], pr: Pricing, s: Settings) => priceTakeoff(takeoff(pieces), pr, s);

export function priceTakeoff(t: Takeoff, pr: Pricing, s: Settings, layoutSlabs: JobSlab[] = []): Quote {
  const mat = s.materials.find(m => m.id === pr.materialId) ?? s.materials[0];
  const slabs = pr.slabOverride ?? slabsNeeded(t.totalSqFt, mat.slabW, mat.slabH, s.wasteFactor);
  const sinks = t.cutouts.undermount + t.cutouts.topmount + t.cutouts.farmhouse;
  const integrated = t.cutouts.integrated ?? 0;
  const fabOnly = pr.vendor === 'A' || pr.fabOnly;
  const vendorLines: { label: string; amount: number }[] = [];
  const missingRates: string[] = [];
  const v = (label: string, amount: number) => { if (amount) vendorLines.push({ label, amount: r2(amount) }); };
  // count × rate, noting anything on the job that has no rate set yet
  const plural = (n: number, w: string) => `${w}${n === 1 ? '' : 's'}`;
  const each = (n: number, what: string, rate: number) => {
    if (n > 0 && !rate) missingRates.push(plural(2, what));
    v(`${n} ${plural(n, what)} × $${rate}`, n * rate);
  };

  if (pr.vendor === 'A') {
    const A = s.vendorA, ad = pr.addOns;
    const perSlab = A.perSlab[mat.type] ?? 0;
    if (!perSlab) missingRates.push(`${mat.type} slab cutting`);
    v(`${slabs} ${plural(slabs, 'slab')} × $${perSlab} (${mat.type}, cutting)`, slabs * perSlab);
    FINISHED_EDGES.forEach(e => {
      const lf = t.edgeLF[e] ?? 0;
      if (lf > 0 && !A.edgeLF[e]) missingRates.push(`${EDGE_LABELS[e]} edge`);
      v(`${EDGE_LABELS[e]} edge ${lf.toFixed(2)} LF × $${A.edgeLF[e]}`, lf * A.edgeLF[e]);
    });
    each(sinks, 'sink cutout', A.sinkCutout);
    each(integrated, 'integrated sink cutout', A.integratedSink);
    each(t.cutouts.cooktop, 'cooktop cutout', A.cooktopCutout);
    each(t.cutouts.outlet, 'outlet cutout', A.outletHole);
    each(t.cutouts.faucet, 'faucet hole', A.faucetHole);
    if (ad?.templateTransfer) v(`Template transfer`, A.templateTransfer);
    if (ad?.veinMatch) v(`Vein matching, ${slabs} ${plural(slabs, 'slab')} × $${A.veinMatchPerSlab}`, slabs * A.veinMatchPerSlab);
    if (ad?.rendering) v(`3D rendering, ${slabs} ${plural(slabs, 'slab')} × $${A.renderingPerSlab}`, slabs * A.renderingPerSlab);
  } else {
    const B = s.vendorB;
    const rate = fabOnly ? B.sqftFabOnly : B.sqftFabInstall;
    v(`${t.totalSqFt.toFixed(2)} sq ft × $${rate} (${fabOnly ? 'fab only' : 'fab + install'})`, t.totalSqFt * rate);
    FINISHED_EDGES.filter(e => e !== 'flat_polish').forEach(e => { const lf = t.edgeLF[e] ?? 0; v(`${EDGE_LABELS[e]} edge ${lf.toFixed(2)} LF × $${B.edgeLF[e]}`, lf * B.edgeLF[e]); });
    each(sinks + integrated, 'sink cutout', B.sinkCutout);
  }
  const fabCost = vendorLines.reduce((a, l) => a + l.amount, 0);
  const lines: CostLine[] = [];
  // Material: the Layout's ticked slabs once there is a layout (unless the count was set by hand),
  // else the estimate. Left out completely when the client buys the stone.
  const includeMaterial = pr.includeMaterial !== false;
  const matSlabs = !includeMaterial ? 0 : pr.slabOverride == null && layoutSlabs.length ? layoutSlabs.filter(x => x.charged).length : slabs;
  if (includeMaterial) {
    const materialCost = matSlabs * mat.slabCost;
    lines.push({ key: 'material', label: `Material: ${mat.name}`, cost: r2(materialCost), price: r2(applyMarkup(materialCost, pr.markups.material)), clientVisible: true,
      detail: [`${matSlabs} slab${matSlabs === 1 ? '' : 's'} × $${mat.slabCost}`] });
  }
  lines.push({ key: 'fabrication', label: fabOnly ? 'Fabrication' : 'Fabrication & installation', cost: r2(fabCost),
    price: r2(applyMarkup(fabCost, pr.markups.fabrication)), clientVisible: true, detail: vendorLines.map(l => l.label) });

  const installSqFt = t.totalSqFt;
  const tearOutSqFt = pr.includeTearOut ? (pr.tearOutSqFt ?? installSqFt) : 0;
  if (fabOnly) {
    const I = s.installer;
    const c = installSqFt * I.installRate + tearOutSqFt * I.tearOutRate;
    lines.push({ key: 'installer', label: pr.includeTearOut ? 'Installation & tear-out' : 'Installation', cost: r2(c),
      price: r2(applyMarkup(c, pr.markups.installer)), clientVisible: true,
      detail: [`Install ${installSqFt.toFixed(1)} sq ft × $${I.installRate}`, ...(pr.includeTearOut ? [`Tear-out ${tearOutSqFt.toFixed(1)} sq ft × $${I.tearOutRate}`] : [])] });
  }
  pr.ancillary.forEach(a => lines.push({ key: a.id, label: a.label, cost: r2(a.cost), price: r2(applyMarkup(a.cost, a.markup)), clientVisible: a.clientVisible, detail: [] }));

  const totalCost = r2(lines.reduce((a, l) => a + l.cost, 0));
  const totalPrice = r2(lines.reduce((a, l) => a + l.price, 0));
  const profit = r2(totalPrice - totalCost);
  return { takeoff: t, slabs, materialSlabs: matSlabs, installSqFt, tearOutSqFt, lines, vendorLines, fabOnly, missingRates, totalCost, totalPrice, profit,
    marginPct: totalPrice > 0 ? (profit / totalPrice) * 100 : 0 };
}
