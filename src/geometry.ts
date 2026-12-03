import { Piece, EdgeProfile, Side, CutoutType, FINISHED_EDGES } from './types';

/** Areas and lengths are rounded to 2 decimals everywhere (CLAUDE.md §4A). */
export const r2 = (n: number) => Math.round(n * 100) / 100;

export const sideLength = (p: Piece, s: Side) => (s === 'top' || s === 'bottom' ? p.w : p.d);

export interface Takeoff {
  counterSqFt: number; splashSqFt: number; totalSqFt: number;
  edgeLF: Partial<Record<Exclude<EdgeProfile, 'none'>, number>>; totalEdgeLF: number;
  cutouts: Record<CutoutType, number>;
  /** From the drawing tool: appliance-edge feet, waterfalls, bump-out / bump-in arcs. */
  /** Sq ft measured the Moraware way (bump-ins and curves don't reduce it). GMP bills this, rounded up. */
  billedSqFt?: number;
  applianceLF?: number; waterfalls?: number; arcsOut?: number; arcsIn?: number;
}

export function takeoff(pieces: Piece[]): Takeoff {
  const cutouts: Record<CutoutType, number> = { undermount: 0, topmount: 0, farmhouse: 0, integrated: 0, cooktop: 0, faucet: 0, outlet: 0 };
  const edgeLF: Takeoff['edgeLF'] = {};
  let counter = 0, splash = 0;
  for (const p of pieces) {
    const a = (p.w * p.d) / 144;
    if (p.kind === 'splash') splash += a; else counter += a;
    (['top', 'right', 'bottom', 'left'] as Side[]).forEach(s => {
      const e = p.edges[s];
      if (e !== 'none') edgeLF[e] = (edgeLF[e] ?? 0) + sideLength(p, s) / 12;
    });
    p.cutouts.forEach(c => { cutouts[c.type]++; });
  }
  const totalEdgeLF = FINISHED_EDGES.reduce((t, e) => t + (edgeLF[e] ?? 0), 0);
  for (const k in edgeLF) edgeLF[k as keyof typeof edgeLF] = r2(edgeLF[k as keyof typeof edgeLF]!);
  return { counterSqFt: r2(counter), splashSqFt: r2(splash), totalSqFt: r2(counter + splash), edgeLF, totalEdgeLF: r2(totalEdgeLF), cutouts };
}

/** Rotate a piece 90° clockwise in place (edges + cutouts follow). */
export function rotatePiece(p: Piece): Piece {
  return {
    ...p, w: p.d, d: p.w,
    edges: { top: p.edges.left, right: p.edges.top, bottom: p.edges.right, left: p.edges.bottom },
    cutouts: p.cutouts.map(c => ({ ...c, x: p.d - c.y, y: c.x })),
  };
}
