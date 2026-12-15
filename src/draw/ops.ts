// Drawing-level edits. Every function returns a new Drawing; attached backsplashes and
// waterfalls are re-placed against their counter edge after each change (relayout).
import { Drawing, EdgeType, Piece, Role, edge, uid } from './model';
import { add, deg, len, mul, outward, sub, toWorld, unit } from './geometry';

/** Gap shown between a counter and a backsplash / waterfall laid flat beside it. */
export const GAP = 3;

export const findPiece = (d: Drawing, id: string | null | undefined) => d.pieces.find(p => p.id === id);
export const childOn = (d: Drawing, id: string, i: number) => d.pieces.find(p => p.attach?.piece === id && p.attach.edge === i);

/** Next free "Counter N" name. */
export function nextName(d: Drawing) {
  const used = new Set(d.pieces.map(p => p.name));
  let k = d.pieces.filter(p => p.role === 'counter').length + 1;
  while (used.has(`Counter ${k}`)) k++;
  return `Counter ${k}`;
}

export function relayout(d: Drawing): Drawing {
  const byId = new Map(d.pieces.map(p => [p.id, p]));
  const pieces: Piece[] = [];
  for (const p of d.pieces) {
    if (!p.attach) { pieces.push(p); continue; }
    const parent = byId.get(p.attach.piece);
    if (!parent || parent.attach || p.attach.edge >= parent.pts.length) continue; // orphan: drop it
    const i = p.attach.edge, A = toWorld(parent, parent.pts[i]), B = toWorld(parent, parent.pts[(i + 1) % parent.pts.length]);
    const L = len(sub(B, A)), u = unit(sub(B, A)), o = add(B, mul(outward(u), GAP)), h = p.h ?? 4;
    const same = p.pts.length === 4 && Math.abs(p.pts[1].x - L) < 1e-9 && Math.abs(p.pts[2].y - h) < 1e-9;
    pieces.push({
      ...p, x: o.x, y: o.y, rot: deg(Math.atan2(-u.y, -u.x)),
      pts: same ? p.pts : [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: h }, { x: 0, y: h }],
      edges: p.edges.length === 4 ? p.edges : [edge(), edge(), edge(), edge()],
      radii: p.radii.length === 4 ? p.radii : [0, 0, 0, 0],
    });
  }
  return { ...d, pieces };
}

export const addPiece = (d: Drawing, p: Piece): Drawing => ({ ...d, pieces: [...d.pieces, p] });

export function updatePiece(d: Drawing, id: string, fn: (p: Piece) => Piece | null): Drawing {
  let changed = false;
  const pieces = d.pieces.map(p => { if (p.id !== id) return p; const n = fn(p); if (n && n !== p) { changed = true; return n; } return p; });
  return changed ? relayout({ ...d, pieces }) : d;
}

export function deletePiece(d: Drawing, id: string): Drawing {
  return relayout({ ...d, pieces: d.pieces.filter(p => p.id !== id && p.attach?.piece !== id) });
}

export const movePiece = (d: Drawing, id: string, dx: number, dy: number) => updatePiece(d, id, p => (p.attach ? p : { ...p, x: p.x + dx, y: p.y + dy }));

/** Mark edge i of a piece. A backsplash / waterfall standing on that edge is removed. */
export function setEdgeType(d: Drawing, id: string, i: number, type: EdgeType): Drawing {
  const kid = childOn(d, id, i);
  const base = kid ? { ...d, pieces: d.pieces.filter(p => p !== kid) } : d;
  const p = findPiece(base, id);
  if (!p || (p.edges[i].type === type && !kid)) return d;
  return updatePiece(base, id, q => ({ ...q, edges: q.edges.map((e, k) => (k === i ? { ...e, type } : e)) }));
}

/** Tap an edge with Backsplash or Waterfall: add one standing on it, or take it off again. */
export function toggleAttach(d: Drawing, id: string, i: number, role: Exclude<Role, 'counter'>, h: number): Drawing {
  const parent = findPiece(d, id);
  if (!parent || parent.attach) return d;
  const kid = childOn(d, id, i);
  let next: Drawing = kid ? { ...d, pieces: d.pieces.filter(p => p !== kid) } : d;
  if (kid?.role === role) {
    // Taking it off: a waterfall's mitered edge goes back to finished; a backsplash's wall edge stays.
    return role === 'waterfall' ? updatePiece(next, id, q => ({ ...q, edges: q.edges.map((e, k) => (k === i ? { ...e, type: 'finished' } : e)) })) : relayout(next);
  }
  const splash = role === 'backsplash';
  const near: EdgeType = splash ? 'wall' : 'mitered', side: EdgeType = splash ? 'wall' : 'finished', far: EdgeType = splash ? 'finished' : 'wall';
  next = addPiece(next, {
    id: uid(), name: splash ? 'Backsplash' : 'Waterfall', role, x: 0, y: 0, rot: 0, pts: [],
    edges: [edge(near), edge(side), edge(far), edge(side)], radii: [0, 0, 0, 0], cutouts: [], attach: { piece: id, edge: i }, h,
  });
  return updatePiece(next, id, q => ({ ...q, edges: q.edges.map((e, k) => (k === i ? { ...e, type: near, arch: 0, bumps: [] } : e)) }));
}
