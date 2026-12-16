// Run drawing, as the original tool did it: drag a line, the counter grows along it at counter
// depth, and moving sideways turns a corner — so a straight run, an L or a U comes out of one drag.
// The line is the counter's centreline; each leg is offset half the depth to either side with
// square-mitred corners and closed into one polygon. Pure: unit-tested in run.test.ts.
import { Piece, Pt, edge, uid } from './model';
import { polyArea, selfIntersects } from './geometry';
export { selfIntersects };

/** Leg lengths snap to this many inches. */
export const SNAP = 3;
/** Sideways travel (inches) before a new leg locks in: never less than 24″, or 1.5 × depth. */
export const turnDist = (depth: number) => Math.max(24, depth * 1.5);

export function snapDir(dx: number, dy: number, stepDeg = 90): Pt | null {
  if (Math.hypot(dx, dy) < 1e-9) return null;
  const step = (stepDeg * Math.PI) / 180, a = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: Math.cos(a), y: Math.sin(a) };
}
/** Same, but the snap angles are measured off `ref`, so a leg at 45° turns square to itself. */
export function snapDirRelative(dx: number, dy: number, ref: Pt, stepDeg = 90): Pt | null {
  if (Math.hypot(dx, dy) < 1e-9) return null;
  const r = Math.atan2(ref.y, ref.x), step = (stepDeg * Math.PI) / 180;
  const a = r + Math.round((Math.atan2(dy, dx) - r) / step) * step;
  return { x: Math.cos(a), y: Math.sin(a) };
}
const snapLen = (v: number) => Math.round(v / SNAP) * SNAP;
/** The cursor pinned onto the locked direction from the last corner, at a length on the 3″ grid. */
export function projectTip(last: Pt, cur: Pt, dir: Pt): Pt {
  const along = snapLen((cur.x - last.x) * dir.x + (cur.y - last.y) * dir.y);
  return { x: last.x + dir.x * along, y: last.y + dir.y * along };
}
const alongPerp = (last: Pt, cur: Pt, dir: Pt) => {
  const dx = cur.x - last.x, dy = cur.y - last.y;
  return { along: dx * dir.x + dy * dir.y, perp: dx * -dir.y + dy * dir.x };
};

function dirs(P: Pt[]) {
  const u: Pt[] = [];
  for (let i = 0; i < P.length - 1; i++) { const dx = P[i + 1].x - P[i].x, dy = P[i + 1].y - P[i].y, L = Math.hypot(dx, dy) || 1; u.push({ x: dx / L, y: dy / L }); }
  return u;
}
export function cleanPath(P: Pt[]) {
  const out: Pt[] = [];
  P.forEach(p => { const l = out[out.length - 1]; if (!l || Math.abs(l.x - p.x) > 0.01 || Math.abs(l.y - p.y) > 0.01) out.push({ x: p.x, y: p.y }); });
  return out;
}

/** Which side of the line the counter body bends toward: set by the first turn, so a U wraps
 *  inward. A single leg sits centred, so the side only decides the vertex order. */
export function computeSide(P: Pt[]) {
  const u = dirs(P);
  if (u.length >= 2) return u[0].x * u[1].y - u[0].y * u[1].x >= 0 ? 1 : -1;
  const h = Math.abs(u[0].x) > Math.abs(u[0].y);
  return h ? (u[0].x >= 0 ? 1 : -1) : (u[0].y >= 0 ? -1 : 1);
}

/** Offset a path by h to side s; corners are where the two offset lines cross (true mitres). */
export function offsetOrtho(P: Pt[], h: number, s: number): Pt[] {
  const n = P.length - 1, u = dirs(P), nm = u.map(v => ({ x: -v.y * s, y: v.x * s }));
  const Q = [{ x: P[0].x + h * nm[0].x, y: P[0].y + h * nm[0].y }];
  for (let i = 1; i < n; i++) {
    const A = { x: P[i].x + h * nm[i - 1].x, y: P[i].y + h * nm[i - 1].y }, B = { x: P[i].x + h * nm[i].x, y: P[i].y + h * nm[i].y };
    const den = u[i - 1].x * u[i].y - u[i - 1].y * u[i].x;
    if (Math.abs(den) < 1e-9) { Q.push(A); continue; }
    const t = ((B.x - A.x) * u[i].y - (B.y - A.y) * u[i].x) / den;
    Q.push({ x: A.x + u[i - 1].x * t, y: A.y + u[i - 1].y * t });
  }
  Q.push({ x: P[n].x + h * nm[n - 1].x, y: P[n].y + h * nm[n - 1].y });
  return Q;
}

/** The counter outline for a drawn line (corners + tip). */
export function buildRun(line: Pt[], depth: number, forcedSide?: number | null) {
  const P = cleanPath(line);
  if (P.length < 2) return null;
  const side = forcedSide === 1 || forcedSide === -1 ? forcedSide : computeSide(P);
  const A = offsetOrtho(P, depth / 2, side), B = offsetOrtho(P, depth / 2, -side);
  const pts = A.concat(B.slice().reverse());
  if (!pts.every(p => isFinite(p.x) && isFinite(p.y))) return null;
  const ok = cleanPath(pts).length === pts.length && !selfIntersects(pts);
  return { pts, side, legs: P.length - 1, ok };
}

// ---------- the drag, one move at a time ----------
export interface RunState { path: Pt[]; axis: Pt | null; side: number | null; cur: Pt; good: Pt[] | null }

export const startRun = (p: Pt): RunState => ({ path: [p], axis: null, side: null, cur: p, good: null });

/** Feed the next cursor position (world inches). Returns the new state and the shape to preview. */
export function stepRun(st: RunState, cur: Pt, depth: number) {
  const s: RunState = { ...st, path: st.path.slice(), cur };
  let last = s.path[s.path.length - 1];
  if (!s.axis) {
    const ax = cur.x - last.x, ay = cur.y - last.y;
    if (Math.hypot(ax, ay) >= SNAP * 2) s.axis = snapDir(ax, ay, 90);
  }
  if (s.axis) {
    const ap = alongPerp(last, cur, s.axis);
    if (Math.abs(ap.perp) >= turnDist(depth) && Math.abs(ap.along) >= SNAP * 2) {
      const corner = projectTip(last, cur, s.axis);
      const nd = snapDirRelative(cur.x - corner.x, cur.y - corner.y, s.axis, 90);
      if (nd && Math.abs(nd.x * s.axis.x + nd.y * s.axis.y) < 0.999) { s.path.push(corner); s.axis = nd; last = corner; }
    }
  }
  const tip = s.axis ? projectTip(last, cur, s.axis) : null;
  const run = tip ? buildRun(s.path.concat([tip]), depth, s.side) : null;
  if (run) {
    if (s.side == null && run.legs >= 2) s.side = run.side;
    if (run.ok) s.good = run.pts;
  }
  return { st: s, run };
}

/** The outline to keep when the finger lifts: the current shape, or the last one that didn't cross itself. */
export function finishRun(st: RunState, depth: number): Pt[] | null {
  const last = st.path[st.path.length - 1];
  const tip = st.axis ? projectTip(last, st.cur, st.axis) : null;
  const run = tip ? buildRun(st.path.concat([tip]), depth, st.side) : null;
  if (run?.ok) return run.pts;
  return st.good;
}

/** A piece from a world outline: clockwise, origin at its top-left, every edge finished. */
export function runPiece(world: Pt[], name: string): Piece {
  let w = cleanPath(world);
  if (polyArea(w) < 0) w = w.slice().reverse();
  const x = Math.min(...w.map(p => p.x)), y = Math.min(...w.map(p => p.y));
  const pts = w.map(p => ({ x: p.x - x, y: p.y - y }));
  return { id: uid(), name, role: 'counter', x, y, rot: 0, pts, edges: pts.map(() => edge()), radii: pts.map(() => 0), cutouts: [] };
}
