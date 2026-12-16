import { describe, expect, it } from 'vitest';
import { Pt } from './model';
import { chord, depthDims, pushEdgeClean, setDepth } from './geometry';
import { finishRun, runPiece, startRun, stepRun } from './run';

function drag(points: Pt[], depth = 25.5) {
  let st = startRun(points[0]);
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1], b = points[k];
    for (let i = 1; i <= 20; i++) st = stepRun(st, { x: a.x + (b.x - a.x) * i / 20, y: a.y + (b.y - a.y) * i / 20 }, depth).st;
  }
  return runPiece(finishRun(st, depth)!, 'C');
}
const U = () => drag([{ x: 0, y: 100 }, { x: 0, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 100 }]);
const L = () => drag([{ x: 0, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 100 }]);
const box = (p: { pts: Pt[] }) => { const xs = p.pts.map(q => q.x), ys = p.pts.map(q => q.y); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };

describe('leg depths', () => {
  it('a U has one depth dimension, for the middle', () => {
    const u = U(), dims = depthDims(u);
    expect(dims).toHaveLength(1);
    expect(dims[0].t).toBeCloseTo(25.5);
    expect(chord(u, dims[0].a)).toBeGreaterThan(chord(u, dims[0].b));
  });
  it('a straight run and an L have none (their ends show the depth)', () => {
    expect(depthDims(L())).toHaveLength(0);
    expect(depthDims(drag([{ x: 0, y: 0 }, { x: 120, y: 0 }]))).toHaveLength(0);
  });
  it('setting the middle depth moves only the inner side', () => {
    const u = U(), dim = depthDims(u)[0], n = setDepth(u, dim, 30)!;
    expect(depthDims(n)[0].t).toBeCloseTo(30);
    expect(box(n)).toEqual(box(u));
    expect(setDepth(u, dim, 200)).toBeNull();
  });
});

describe('dragging a side back onto a corner', () => {
  it('a U leg pushed back past the corner becomes an L', () => {
    const u = U();
    // The leg end is the shortest side at the bottom; find it.
    const end = u.pts.findIndex((_, i) => Math.abs(chord(u, i) - 25.5) < 1e-6 && Math.abs(u.pts[i].y - u.pts[(i + 1) % 8].y) < 1e-6);
    const n = pushEdgeClean(u, end, -500)!;
    expect(n.pts).toHaveLength(6);
    expect(n.edges).toHaveLength(6);
    expect(n.radii).toHaveLength(6);
  });
  it('an L leg pushed back becomes a rectangle', () => {
    const l = L();
    const end = l.pts.findIndex((_, i) => Math.abs(chord(l, i) - 25.5) < 1e-6 && Math.abs(l.pts[i].y - l.pts[(i + 1) % 6].y) < 1e-6);
    const n = pushEdgeClean(l, end, -500)!;
    expect(n.pts).toHaveLength(4);
    expect(box(n)).toEqual([box(l)[0], 25.5]);
  });
  it('a small push just moves the side', () => {
    const l = L(), n = pushEdgeClean(l, 0, 6)!;
    expect(n.pts).toHaveLength(6);
  });
  it('a rectangle cannot be pushed flat', () => {
    const r = drag([{ x: 0, y: 0 }, { x: 120, y: 0 }]);
    expect(pushEdgeClean(r, 0, -30)).toBeNull();
  });
});
