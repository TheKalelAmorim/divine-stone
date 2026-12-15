import { describe, expect, it } from 'vitest';
import { box, emptyDrawing, Drawing } from './model';
import {
  areaIn, billedIn, edgeLength, fmtLength, interiorAngle, outlinePath, parseLength, rotateBy, setCornerAngle,
  setEdgeLength, pushEdge, sqft, snapBox, toWorld, worldBox, arch,
} from './geometry';
import { setEdgeType, toggleAttach, movePiece, deletePiece, findPiece } from './ops';
import { takeoff } from './outputs';

const near = (a: number, b: number, e = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(e);

describe('area', () => {
  it('box: 120 x 25.5 = 21.25 sq ft', () => expect(sqft(areaIn(box(0, 0, 120, 25.5)))).toBe(21.25));
  it('rounded corner removes r²(1 - π/4)', () => {
    const p = { ...box(0, 0, 60, 30), radii: [4, 0, 0, 0] };
    near(areaIn(p), 1800 - 16 * (1 - Math.PI / 4));
    expect(billedIn(p)).toBe(1800);
  });
  it('a semicircle arch adds πr²/2', () => {
    const p = box(0, 0, 40, 30); p.edges[2] = { ...p.edges[2], arch: 20 };
    near(areaIn(p), 1200 + Math.PI * 400 / 2);
    near(billedIn(p), 1200 + 40 * 20);
  });
  it('an inward arch subtracts and is not billed', () => {
    const p = box(0, 0, 40, 30); p.edges[0] = { ...p.edges[0], arch: -5 };
    near(areaIn(p), 1200 - arch(40, 5).area);
    expect(billedIn(p)).toBe(1200);
  });
  it('bumps out add, bumps in subtract', () => {
    const p = box(0, 0, 100, 25); p.edges[2] = { ...p.edges[2], bumps: [{ at: 50, len: 20, depth: 6, dir: 'out' }, { at: 20, len: 10, depth: 3, dir: 'in' }] };
    expect(areaIn(p)).toBe(2500 + 120 - 30);
    expect(billedIn(p)).toBe(2500 + 120);
  });
});

describe('edge length', () => {
  it('straight edge', () => expect(edgeLength(box(0, 0, 96, 25), 0)).toBe(96));
  it('a rounded corner is split between its edges', () => {
    const p = { ...box(0, 0, 60, 30), radii: [0, 4, 0, 0] };
    near(edgeLength(p, 0) + edgeLength(p, 1), 90 - 8 + 2 * Math.PI);
  });
  it('a semicircle arch follows the curve', () => {
    const p = box(0, 0, 40, 30); p.edges[0] = { ...p.edges[0], arch: 20 };
    near(edgeLength(p, 0), Math.PI * 20);
  });
  it('bumps add their two sides', () => {
    const p = box(0, 0, 100, 25); p.edges[0] = { ...p.edges[0], bumps: [{ at: 50, len: 20, depth: 6, dir: 'out' }] };
    expect(edgeLength(p, 0)).toBe(112);
  });
});

describe('edits', () => {
  it('typing a side length moves the far side', () => {
    const p = setEdgeLength(box(0, 0, 100, 25), 0, 110.5);
    expect(p.pts.map(q => q.x)).toEqual([0, 110.5, 110.5, 0]);
    expect(setEdgeLength(p, 1, 26).pts[2].y).toBe(26);
  });
  it('dragging a side pushes it out', () => {
    expect(pushEdge(box(0, 0, 100, 25), 1, 5).pts[1].x).toBe(105);
    expect(pushEdge(box(0, 0, 100, 25), 0, 2).pts[0].y).toBe(-2);
  });
  it('a box has 90° corners; an angled end can be set', () => {
    const p = box(0, 0, 100, 25);
    expect(p.pts.map((_, i) => Math.round(interiorAngle(p.pts, i)))).toEqual([90, 90, 90, 90]);
    const q = setCornerAngle(p, 0, 135)!;
    near(interiorAngle(q.pts, 0), 135);
    near(interiorAngle(q.pts, 3), 45);
    near(q.pts[3].x, -25);
    expect(setCornerAngle(p, 0, 0)).toBeNull();
  });
  it('rotating keeps the middle in place', () => {
    const p = box(0, 0, 100, 20), q = rotateBy(p, 90);
    const b = worldBox(q);
    near(b.minX, 40); near(b.maxX, 60); near(b.minY, -40); near(b.maxY, 60);
    near(toWorld(rotateBy(q, -90), { x: 0, y: 0 }).x, 0);
    near(rotateBy(p, 45).rot, 45);
  });
  it('outline path closes', () => expect(outlinePath({ ...box(0, 0, 10, 10), radii: [2, 0, 0, 0] })).toMatch(/^M .* Z$/));
});

describe('snapping and sizes', () => {
  it('snaps flush when close', () => {
    const o = worldBox(box(0, 0, 100, 25));
    expect(snapBox({ minX: 101, minY: 2, maxX: 126, maxY: 80 }, [o], 3)).toEqual({ x: -1, y: -2 });
    expect(snapBox({ minX: 110, minY: 40, maxX: 130, maxY: 80 }, [o], 3)).toEqual({ x: 0, y: 0 });
  });
  it('parses and formats fractions', () => {
    expect(['25', '25.5', '25 1/2', '25-1/2', '25 1/2"', "2' 1 1/2", "2'", '3/4', ' 108 ', '2ft 6'].map(parseLength))
      .toEqual([25, 25.5, 25.5, 25.5, 25.5, 25.5, 24, 0.75, 108, 30]);
    expect(['', 'abc', '1/0', "'"].map(parseLength)).toEqual([null, null, null, null]);
    expect([25.5, 25.0625, 0.75, 36, 25.49].map(fmtLength)).toEqual(['25 1/2', '25 1/16', '3/4', '36', '25 1/2']);
  });
});

describe('backsplash, waterfall and takeoff', () => {
  const kitchen = (): Drawing => {
    const run = box(0, 0, 120, 25.5, 'Counter 1'), leg = box(0, 25.5, 25.5, 60, 'Counter 2'), island = box(60, 60, 72, 36, 'Island');
    run.edges[0].type = 'wall'; run.edges[3].type = 'wall'; leg.edges[3].type = 'wall'; leg.edges[0].type = 'wall';
    run.cutouts.push({ id: 'c1', kind: 'sink', x: 60, y: 12, w: 30, h: 18 });
    island.cutouts.push({ id: 'c2', kind: 'cooktop', x: 36, y: 18, w: 30, h: 20 });
    return { ...emptyDrawing(), pieces: [run, leg, island] };
  };
  it('adds a backsplash flush to the edge and takes it off again', () => {
    let d = kitchen();
    const id = d.pieces[0].id;
    d = toggleAttach(d, id, 0, 'backsplash', 4);
    const s = d.pieces[3];
    expect(s.role).toBe('backsplash');
    const b = worldBox(s);
    near(b.minX, 0); near(b.maxX, 120); near(b.maxY, -3); near(b.minY, -7);
    expect(sqft(areaIn(s))).toBe(3.33);
    d = movePiece(d, id, 10, 0);
    near(worldBox(d.pieces[3]).minX, 10);
    d = toggleAttach(d, id, 0, 'backsplash', 4);
    expect(d.pieces).toHaveLength(3);
    expect(findPiece(d, id)!.edges[0].type).toBe('wall');
  });
  it('a waterfall miters the edge; deleting the counter deletes it', () => {
    let d = kitchen();
    const id = d.pieces[2].id;
    d = toggleAttach(d, id, 1, 'waterfall', 35);
    expect(findPiece(d, id)!.edges[1].type).toBe('mitered');
    d = setEdgeType(d, id, 1, 'finished');
    expect(d.pieces).toHaveLength(3);
    d = toggleAttach(d, id, 1, 'waterfall', 35);
    expect(deletePiece(d, id).pieces).toHaveLength(2);
  });
  it('takeoff', () => {
    let d = kitchen();
    d = toggleAttach(d, d.pieces[0].id, 0, 'backsplash', 4);
    d = toggleAttach(d, d.pieces[2].id, 1, 'waterfall', 35);
    d.pieces[2].edges[0] = { ...d.pieces[2].edges[0], arch: 6 };
    d = { ...d, pieces: d.pieces.map(p => (p.name === 'Island' ? { ...p, edges: p.edges.map((e, i) => (i === 3 ? { ...e, type: 'appliance' as const } : e)) } : p)) };
    const t = takeoff(d);
    const island = 72 * 36 + arch(72, 6).area;
    expect(t.counterSqFt).toBe(+((120 * 25.5 + 25.5 * 60 + island + 36 * 35) / 144).toFixed(2));
    expect(t.splashSqFt).toBe(3.33);
    expect(t.cutouts.undermount).toBe(1);
    expect(t.cutouts.cooktop).toBe(1);
    expect(t.waterfalls).toBe(1);
    expect(t.arcsOut).toBe(1);
    expect(t.applianceLF).toBe(3);
    expect(t.edgeLF.mitered).toBe(3); // the island edge only, not counted twice
    // Finished: run right + bottom, leg right + bottom, island arch + bottom, waterfall sides, splash top.
    const fin = (25.5 + 120 + 60 + 25.5 + arch(72, 6).arc + 72 + 35 * 2 + 120) / 12;
    expect(t.edgeLF.flat_polish).toBe(+fin.toFixed(2));
    expect(t.billedSqFt).toBeGreaterThan(t.totalSqFt);
  });
});
