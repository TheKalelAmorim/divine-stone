import { describe, expect, it } from 'vitest';
import { Pt, emptyDrawing } from './model';
import { areaIn, interiorAngle, setEdgeLength, sqft } from './geometry';
import { finishRun, runPiece, startRun, stepRun } from './run';
import { takeoff } from './outputs';

/** Drag through the given points (world inches), in small steps like a finger would. */
function drag(points: Pt[], depth = 25.5) {
  let st = startRun(points[0]);
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1], b = points[k];
    for (let i = 1; i <= 20; i++) st = stepRun(st, { x: a.x + (b.x - a.x) * i / 20, y: a.y + (b.y - a.y) * i / 20 }, depth).st;
  }
  const pts = finishRun(st, depth);
  return pts && runPiece(pts, 'Counter 1');
}
const round = (p: Pt[]) => p.map(q => [Math.round(q.x * 100) / 100, Math.round(q.y * 100) / 100]);

describe('run drawing', () => {
  it('a straight drag is a rectangle, depth deep, length on the 3″ grid', () => {
    const p = drag([{ x: 0, y: 0 }, { x: 121, y: 1 }])!;
    expect(p.pts).toHaveLength(4);
    expect(sqft(areaIn(p))).toBe(+(120 * 25.5 / 144).toFixed(2));
    expect(p.y).toBe(-12.75);
  });
  it('a small sideways wobble does not turn', () => {
    const p = drag([{ x: 0, y: 0 }, { x: 60, y: 10 }, { x: 96, y: -8 }])!;
    expect(p.pts).toHaveLength(4);
  });
  it('an L in one drag is one 6-sided piece', () => {
    const p = drag([{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 96 }])!;
    expect(p.pts).toHaveLength(6);
    // Centreline 120 + 96, depth 25.5: area = 25.5 × (120 + 96) (mitred corner counted once).
    expect(sqft(areaIn(p))).toBe(+((25.5 * 216) / 144).toFixed(2));
    expect(round(p.pts).length).toBe(6);
    expect(p.pts.map((_, i) => Math.round(interiorAngle(p.pts, i))).sort()).toEqual([270, 90, 90, 90, 90, 90].sort());
  });
  it('a U in one drag is one 8-sided piece that wraps inward', () => {
    const p = drag([{ x: 0, y: 96 }, { x: 0, y: 0 }, { x: 144, y: 0 }, { x: 144, y: 96 }])!;
    expect(p.pts).toHaveLength(8);
    expect(p.pts.map((_, i) => Math.round(interiorAngle(p.pts, i))).filter(a => a === 270)).toHaveLength(2);
    expect(sqft(areaIn(p))).toBe(+((25.5 * (96 + 144 + 96)) / 144).toFixed(2));
    const t = takeoff({ ...emptyDrawing(), pieces: [p] });
    expect(t.totalSqFt).toBe(sqft(areaIn(p)));
  });
  it('typing a side on a U stretches the whole leg beyond it', () => {
    const p = drag([{ x: 0, y: 96 }, { x: 0, y: 0 }, { x: 144, y: 0 }, { x: 144, y: 96 }])!;
    const top = p.pts.findIndex((q, i) => { const r = p.pts[(i + 1) % 8]; return q.y === 0 && r.y === 0; });
    const q = setEdgeLength(p, top, 200);
    const xs = q.pts.map(o => o.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBe(200);
    expect(q.pts.map((_, i) => Math.round(interiorAngle(q.pts, i))).filter(a => a === 90)).toHaveLength(6);
    expect(sqft(areaIn(q))).toBeGreaterThan(sqft(areaIn(p)));
    // Shrinking keeps the right leg whole (it slides in, it doesn't get squashed).
    const r = setEdgeLength(p, top, 120);
    const rx = r.pts.map(o => o.x);
    expect(Math.max(...rx) - Math.min(...rx)).toBe(120);
    expect(sqft(areaIn(r))).toBe(+((25.5 * (96 + 96 + 120 - 25.5)) / 144).toFixed(2));
    // Too short to fit both legs: refused.
    expect(setEdgeLength(p, top, 40)).toBe(p);
  });
  it('a shape that would cross itself keeps the last good one', () => {
    // Up, right, down, then back left across the start: the last leg crosses the first.
    const p = drag([{ x: 0, y: 0 }, { x: 0, y: -96 }, { x: 96, y: -96 }, { x: 96, y: 0 }, { x: -60, y: 0 }]);
    expect(p).not.toBeNull();
    expect(p!.pts.length).toBeGreaterThanOrEqual(6);
  });
  it('a tap without a drag draws nothing', () => {
    let st = startRun({ x: 0, y: 0 });
    st = stepRun(st, { x: 2, y: 1 }, 25.5).st;
    expect(finishRun(st, 25.5)).toBeNull();
  });
});
