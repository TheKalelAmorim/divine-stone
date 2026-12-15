// What the drawing feeds into pricing: the same Takeoff shape the quoting app already prices.
import type { CutoutType } from '../types';
import { FINISHED_EDGES } from '../types';
import type { Takeoff } from '../geometry';
import { CUTOUTS, Drawing } from './model';
import { areaIn, billedIn, edgeLength, r2 } from './geometry';

export function takeoff(d: Drawing): Takeoff {
  const cutouts: Record<CutoutType, number> = { undermount: 0, topmount: 0, farmhouse: 0, integrated: 0, cooktop: 0, faucet: 0, outlet: 0 };
  const edgeLF: Takeoff['edgeLF'] = {};
  let counter = 0, splash = 0, billed = 0, appliance = 0, waterfalls = 0, arcsOut = 0, arcsIn = 0;
  for (const p of d.pieces) {
    const a = areaIn(p);
    if (p.role === 'backsplash') splash += a; else counter += a;
    billed += billedIn(p);
    if (p.role === 'waterfall') waterfalls++;
    p.edges.forEach((e, i) => {
      if (e.arch > 0) arcsOut++; else if (e.arch < 0) arcsIn++;
      if (p.attach && i === 0) return; // the joint with the counter is counted on the counter's edge
      const ft = edgeLength(p, i) / 12;
      if (e.type === 'finished') edgeLF[d.profile === 'none' ? 'flat_polish' : d.profile] = (edgeLF[d.profile === 'none' ? 'flat_polish' : d.profile] ?? 0) + ft;
      else if (e.type === 'mitered') edgeLF.mitered = (edgeLF.mitered ?? 0) + ft;
      else if (e.type === 'appliance') appliance += ft;
    });
    p.cutouts.forEach(c => { cutouts[CUTOUTS[c.kind].type]++; });
  }
  const totalEdgeLF = FINISHED_EDGES.reduce((t, e) => t + (edgeLF[e] ?? 0), 0);
  for (const k in edgeLF) edgeLF[k as keyof typeof edgeLF] = r2(edgeLF[k as keyof typeof edgeLF]!);
  return {
    counterSqFt: r2(counter / 144), splashSqFt: r2(splash / 144), totalSqFt: r2((counter + splash) / 144),
    edgeLF, totalEdgeLF: r2(totalEdgeLF), cutouts,
    billedSqFt: r2(billed / 144), applianceLF: r2(appliance), waterfalls, arcsOut, arcsIn,
  };
}
