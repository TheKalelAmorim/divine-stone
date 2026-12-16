// Pure geometry for the Draw/Layout tool: no React, no DOM. Unit-tested in geometry.test.ts.
// Local coordinates are y-down with vertices clockwise on screen, so signed area is positive
// and an edge's outward normal is (u.y, -u.x).
import type { Bump, Piece, Pt } from './model';

export const r2 = (n: number) => Math.round(n * 100) / 100;
const TAU = Math.PI * 2;

export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
export const len = (a: Pt) => Math.hypot(a.x, a.y);
export const unit = (a: Pt): Pt => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };
export const rotV = (a: Pt, rad: number): Pt => ({ x: a.x * Math.cos(rad) - a.y * Math.sin(rad), y: a.x * Math.sin(rad) + a.y * Math.cos(rad) });
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;

const at = <T,>(a: T[], i: number) => a[((i % a.length) + a.length) % a.length];

// ---------- placement ----------
export const toWorld = (p: Piece, q: Pt): Pt => add({ x: p.x, y: p.y }, rotV(q, rad(p.rot)));
export const toLocal = (p: Piece, q: Pt): Pt => rotV(sub(q, { x: p.x, y: p.y }), -rad(p.rot));
export const worldPts = (p: Piece) => p.pts.map(q => toWorld(p, q));

export interface Box { minX: number; minY: number; maxX: number; maxY: number }
export function bbox(pts: Pt[]): Box {
  const xs = pts.map(q => q.x), ys = pts.map(q => q.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}
export const worldBox = (p: Piece) => bbox(worldPts(p));
export function unionBox(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  return boxes.reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }));
}
export const localCenter = (p: Piece): Pt => { const b = bbox(p.pts); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; };

// ---------- polygon basics ----------
export function polyArea(pts: Pt[]) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) s += cross(pts[i], at(pts, i + 1));
  return s / 2;
}
export const edgeVec = (pts: Pt[], i: number) => sub(at(pts, i + 1), at(pts, i));
export const chord = (p: Piece, i: number) => len(edgeVec(p.pts, i));
export const outward = (u: Pt): Pt => ({ x: u.y, y: -u.x });

/** Signed turn at vertex i, radians: positive = convex corner. */
export function turn(pts: Pt[], i: number) {
  i = ((i % pts.length) + pts.length) % pts.length;
  const a = unit(sub(pts[i], at(pts, i - 1))), b = unit(sub(at(pts, i + 1), pts[i]));
  return Math.atan2(cross(a, b), dot(a, b));
}
/** Interior angle at vertex i, degrees (90 for a box corner, 270 for the inside of an L). */
export const interiorAngle = (pts: Pt[], i: number) => deg(Math.PI - turn(pts, i));

// ---------- curves ----------
/** Corner radius actually used: none where an arched edge meets, and never more than fits. */
export function cornerRadius(p: Piece, i: number) {
  i = ((i % p.pts.length) + p.pts.length) % p.pts.length;
  const r = p.radii[i] || 0;
  if (r <= 0 || p.edges[i].arch || at(p.edges, i - 1).arch) return 0;
  const a = Math.abs(turn(p.pts, i));
  if (a < 1e-6) return 0;
  const room = Math.min(chord(p, i), chord(p, i - 1 + p.pts.length)) / 2;
  return Math.min(r, room / Math.tan(a / 2));
}
const tangent = (p: Piece, i: number) => cornerRadius(p, i) * Math.tan(Math.abs(turn(p.pts, i)) / 2);

/** An arch of height s on chord c: radius, central angle, arc length and segment area. */
export function arch(c: number, s: number) {
  const h = Math.min(Math.abs(s), c / 2);
  if (h < 1e-9) return { h: 0, R: Infinity, theta: 0, arc: c, area: 0 };
  const R = (c * c / 4 + h * h) / (2 * h), theta = 4 * Math.atan((2 * h) / c);
  return { h, R, theta, arc: R * theta, area: (R * R / 2) * (theta - Math.sin(theta)) };
}

/** Bumps on edge i, kept inside the straight part of the edge, sorted. */
export function bumpsOn(p: Piece, i: number): Bump[] {
  const e = p.edges[i];
  if (e.arch || !e.bumps.length) return [];
  const c = chord(p, i), t0 = tangent(p, i), t1 = tangent(p, i + 1);
  return e.bumps
    .map(b => { const l = Math.min(b.len, c - t0 - t1); return { ...b, len: l, at: Math.min(Math.max(b.at, t0 + l / 2), c - t1 - l / 2) }; })
    .filter(b => b.len > 0 && b.depth > 0)
    .sort((a, b) => a.at - b.at);
}

// ---------- measurements ----------
/** True area in square inches: corners rounded, arches and bumps in or out. */
export function areaIn(p: Piece) {
  let a = polyArea(p.pts);
  p.pts.forEach((_, i) => {
    const r = cornerRadius(p, i), t = Math.abs(turn(p.pts, i));
    if (r) a -= Math.sign(turn(p.pts, i)) * r * r * (Math.tan(t / 2) - t / 2);
    const e = p.edges[i];
    if (e.arch) a += Math.sign(e.arch) * arch(chord(p, i), e.arch).area;
    bumpsOn(p, i).forEach(b => { a += (b.dir === 'out' ? 1 : -1) * b.len * b.depth; });
  });
  return a;
}
/** Billed the Moraware way: rounded corners, arches in and bumps in don't reduce it; outward
 *  arches count as their bounding rectangle. */
export function billedIn(p: Piece) {
  let a = polyArea(p.pts);
  p.pts.forEach((_, i) => {
    const e = p.edges[i];
    if (e.arch > 0) a += chord(p, i) * arch(chord(p, i), e.arch).h;
    bumpsOn(p, i).forEach(b => { if (b.dir === 'out') a += b.len * b.depth; });
  });
  return a;
}
export const sqft = (sqIn: number) => r2(sqIn / 144);

/** Length of stone edge along edge i in inches, following arches and bumps; each rounded corner
 *  is split between its two edges. */
export function edgeLength(p: Piece, i: number) {
  const e = p.edges[i], c = chord(p, i);
  if (e.arch) return arch(c, e.arch).arc;
  const j = (i + 1) % p.pts.length;
  const half = (k: number) => { const r = cornerRadius(p, k); return r ? r * Math.abs(turn(p.pts, k)) / 2 - tangent(p, k) : 0; };
  return c + half(i) + half(j) + bumpsOn(p, i).reduce((s, b) => s + 2 * b.depth, 0);
}

// ---------- SVG paths (local coordinates) ----------
const f = (n: number) => +n.toFixed(3);
const P = (q: Pt) => `${f(q.x)} ${f(q.y)}`;
const startOf = (p: Piece, i: number) => add(p.pts[i], mul(unit(edgeVec(p.pts, i)), tangent(p, i)));
const endOf = (p: Piece, i: number) => sub(at(p.pts, i + 1), mul(unit(edgeVec(p.pts, i)), tangent(p, i + 1)));

/** Path commands for edge i from its start (after the corner curve) to its end. */
function edgeCmds(p: Piece, i: number) {
  const e = p.edges[i], u = unit(edgeVec(p.pts, i)), n = outward(u), a = p.pts[i], end = endOf(p, i);
  if (e.arch) { const g = arch(chord(p, i), e.arch); return `A ${f(g.R)} ${f(g.R)} 0 0 ${e.arch > 0 ? 1 : 0} ${P(end)}`; }
  let s = '';
  for (const b of bumpsOn(p, i)) {
    const o = mul(n, b.dir === 'out' ? b.depth : -b.depth);
    const b0 = add(a, mul(u, b.at - b.len / 2)), b1 = add(a, mul(u, b.at + b.len / 2));
    s += `L ${P(b0)} L ${P(add(b0, o))} L ${P(add(b1, o))} L ${P(b1)} `;
  }
  return s + `L ${P(end)}`;
}
/** The rounded corner at vertex i (empty when sharp). */
function cornerCmds(p: Piece, i: number) {
  const r = cornerRadius(p, i);
  return r ? `A ${f(r)} ${f(r)} 0 0 ${turn(p.pts, i) > 0 ? 1 : 0} ${P(startOf(p, i))}` : '';
}
export function outlinePath(p: Piece) {
  let s = `M ${P(startOf(p, 0))} `;
  p.pts.forEach((_, i) => { s += edgeCmds(p, i) + ' ' + cornerCmds(p, (i + 1) % p.pts.length) + ' '; });
  return s + 'Z';
}
/** One edge, for colouring and tapping. */
export const edgePath = (p: Piece, i: number) => `M ${P(startOf(p, i))} ${edgeCmds(p, i)}`;

// ---------- edits ----------
/** Change edge i's length by stretching the piece along that edge. The piece is cut across at the
 *  widest empty gap between the edge's two ends, and everything past the cut (corners and cutouts)
 *  slides together: a box moves its far side, an L or U moves the whole leg beyond. A change that
 *  would make the outline cross itself is refused. */
export function setEdgeLength(p: Piece, i: number, length: number): Piece {
  const c = chord(p, i);
  if (!(length > 0) || Math.abs(length - c) < 1e-9) return p;
  const u = unit(edgeVec(p.pts, i)), d = mul(u, length - c);
  const s0 = dot(at(p.pts, i), u), s1 = dot(at(p.pts, i + 1), u);
  const marks = [s0, s1, ...p.pts.map(q => dot(q, u)).filter(v => v > s0 + 1e-6 && v < s1 - 1e-6)].sort((a, b) => a - b);
  let cut = (s0 + s1) / 2, gap = -1;
  for (let k = 0; k < marks.length - 1; k++) if (marks[k + 1] - marks[k] > gap) { gap = marks[k + 1] - marks[k]; cut = (marks[k] + marks[k + 1]) / 2; }
  const past = (q: Pt) => dot(q, u) > cut;
  const pts = p.pts.map(q => (past(q) ? add(q, d) : q));
  if (polyArea(pts) <= 0 || selfIntersects(pts)) return p;
  return { ...p, pts, cutouts: p.cutouts.map(o => (past(o) ? { ...o, x: o.x + d.x, y: o.y + d.y } : o)) };
}

const orient = (a: Pt, b: Pt, c: Pt) => { const v = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); return v > 1e-9 ? 1 : v < -1e-9 ? -1 : 0; };
const onSeg = (a: Pt, b: Pt, c: Pt) => orient(a, b, c) === 0 && Math.min(a.x, b.x) - 1e-9 <= c.x && c.x <= Math.max(a.x, b.x) + 1e-9 && Math.min(a.y, b.y) - 1e-9 <= c.y && c.y <= Math.max(a.y, b.y) + 1e-9;
function segInt(p1: Pt, p2: Pt, p3: Pt, p4: Pt) {
  const o1 = orient(p1, p2, p3), o2 = orient(p1, p2, p4), o3 = orient(p3, p4, p1), o4 = orient(p3, p4, p2);
  return (o1 !== o2 && o3 !== o4) || (o1 === 0 && onSeg(p1, p2, p3)) || (o2 === 0 && onSeg(p1, p2, p4)) || (o3 === 0 && onSeg(p3, p4, p1)) || (o4 === 0 && onSeg(p3, p4, p2));
}
/** True when any two non-neighbouring sides touch or cross. */
export function selfIntersects(pts: Pt[]) {
  const n = pts.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    if (segInt(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
  }
  return false;
}

/** Push edge i outward by `by` inches (negative pulls it in). */
export function pushEdge(p: Piece, i: number, by: number): Piece {
  const d = mul(outward(unit(edgeVec(p.pts, i))), by), j = (i + 1) % p.pts.length;
  return { ...p, pts: p.pts.map((q, m) => (m === i || m === j ? add(q, d) : q)) };
}
/** Set the interior angle at vertex i by swinging the edge before it; the vertex before slides
 *  along its other edge. Returns null when the angle can't be made. */
export function setCornerAngle(p: Piece, i: number, degrees: number): Piece | null {
  const N = p.pts.length;
  if (N < 4 || !(degrees > 0 && degrees < 360)) return null;
  const prev = (i - 1 + N) % N, prev2 = (i - 2 + N) % N, v = p.pts[i];
  const dOut = unit(edgeVec(p.pts, i)), dIn = rotV(dOut, -(Math.PI - rad(degrees)));
  // Line 1: v - s*dIn (s > 0). Line 2: through pts[prev2] and pts[prev].
  const a = p.pts[prev2], b = p.pts[prev], d2 = sub(b, a), den = cross(mul(dIn, -1), d2);
  if (Math.abs(den) < 1e-9) return null;
  const s = cross(sub(a, v), d2) / den;
  if (!(s > 0.5)) return null;
  const q = add(v, mul(dIn, -s));
  const np = { ...p, pts: p.pts.map((o, m) => (m === prev ? q : o)) };
  return polyArea(np.pts) > 0 ? np : null;
}
/** Rotate by `by` degrees about the piece's middle. */
export function rotateBy(p: Piece, by: number): Piece {
  const c = localCenter(p), w = toWorld(p, c), rot = ((((p.rot + by) % 360) + 540) % 360) - 180;
  const o = sub(w, rotV(c, rad(rot)));
  return { ...p, rot: Math.abs(rot + 180) < 1e-9 ? 180 : rot, x: o.x, y: o.y };
}

/** Where along edge i (inches from its start) a local point falls. */
export const alongEdge = (p: Piece, i: number, q: Pt) => dot(sub(q, p.pts[i]), unit(edgeVec(p.pts, i)));

// ---------- snapping ----------
/** Snap a value to the nearest candidate within tol, else return it unchanged. */
export function snapTo(v: number, cands: number[], tol: number) {
  let best = v, d = tol;
  for (const c of cands) if (Math.abs(c - v) <= d) { d = Math.abs(c - v); best = c; }
  return best;
}
/** Offset that makes box b flush with, or lined up with, one of the others (within tol). */
export function snapBox(b: Box, others: Box[], tol: number): Pt {
  const xs = others.flatMap(o => [o.minX, o.maxX]), ys = others.flatMap(o => [o.minY, o.maxY]);
  const pick = (vals: number[], cands: number[]) => {
    let best = 0, d = tol;
    for (const v of vals) for (const c of cands) if (Math.abs(c - v) <= d) { d = Math.abs(c - v); best = c - v; }
    return best;
  };
  return { x: pick([b.minX, b.maxX], xs), y: pick([b.minY, b.maxY], ys) };
}

// ---------- sizes as text ----------
/** Inches as text, to the nearest 1/16: 25.5 -> "25 1/2". */
export function fmtLength(n: number) {
  const s = Math.round(Math.abs(n) * 16), whole = Math.floor(s / 16);
  let num = s % 16, den = 16;
  while (num && num % 2 === 0) { num /= 2; den /= 2; }
  const t = num ? (whole ? `${whole} ${num}/${den}` : `${num}/${den}`) : `${whole}`;
  return n < 0 && s ? '-' + t : t;
}
/** Parse "25", "25.5", "25 1/2", "25-1/2", "2' 1 1/2", "2ft", 25" etc. into inches. */
export function parseLength(text: string): number | null {
  const s = text.trim().toLowerCase().replace(/["″]|in(ches)?\b/g, ' ').replace(/[′’]|ft\b|feet\b/g, "'");
  if (!s.trim()) return null;
  const m = s.match(/^\s*(?:(\d+(?:\.\d+)?)\s*')?\s*(.*)$/);
  if (!m) return null;
  const feet = m[1] ? parseFloat(m[1]) : 0, rest = m[2].trim();
  if (!rest) return m[1] ? feet * 12 : null;
  const r = rest.match(/^(\d+(?:\.\d+)?)?(?:(?:\s+|-)?(\d+)\/(\d+))?$/);
  if (!r || (!r[1] && !r[2])) return null;
  const whole = r[1] ? parseFloat(r[1]) : 0, frac = r[2] ? +r[2] / +r[3] : 0;
  if (r[3] && +r[3] === 0) return null;
  return feet * 12 + whole + frac;
}

export const normDeg = (a: number) => ((a % 360) + 360) % 360;
export { TAU };

// ---------- leg depths, corner removal, hit testing ----------
/** How far a ray from `o` along `dir` travels before leaving the polygon (its thickness there). */
export function thickness(pts: Pt[], o: Pt, dir: Pt) {
  let best = Infinity;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = at(pts, k + 1), e = sub(b, a), den = dir.x * e.y - dir.y * e.x;
    if (Math.abs(den) < 1e-9) continue;
    const w = sub(a, o), t = (w.x * e.y - w.y * e.x) / den, u = (w.x * dir.y - w.y * dir.x) / den;
    if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.min(best, t);
  }
  return isFinite(best) ? best : 0;
}
export function inside(pts: Pt[], q: Pt) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
export function distToSeg(q: Pt, a: Pt, b: Pt) {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(q, a), ab) / (dot(ab, ab) || 1)));
  return len(sub(q, add(a, mul(ab, t))));
}

/** A leg's depth measured between two facing sides that no single side joins — the middle of a
 *  U has one. `a` is the side that stays, `b` the side that moves; `from`/`to` span the leg. */
export interface DepthDim { a: number; b: number; t: number; from: Pt; to: Pt }
export function depthDims(p: Piece): DepthDim[] {
  const N = p.pts.length, out: DepthDim[] = [];
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
    if ((a + 2) % N === b || (b + 2) % N === a) continue;
    const ua = unit(edgeVec(p.pts, a)), ub = unit(edgeVec(p.pts, b));
    if (dot(ua, ub) > -0.9999) continue; // must run opposite ways
    const n = outward(ua), t = -dot(sub(p.pts[b], p.pts[a]), n);
    if (!(t > 0.5)) continue; // b must lie inside a
    // Overlap of the two sides along a.
    const s = (q: Pt) => dot(sub(q, p.pts[a]), ua);
    const lo = Math.max(0, Math.min(s(p.pts[b]), s(at(p.pts, b + 1)))), hi = Math.min(chord(p, a), Math.max(s(p.pts[b]), s(at(p.pts, b + 1))));
    if (hi - lo < 1) continue;
    const from = add(p.pts[a], mul(ua, lo + (hi - lo) * 0.25));
    if (Math.abs(thickness(p.pts, add(from, mul(n, -1e-6)), mul(n, -1)) - t) > 1e-3) continue; // nothing in between
    // Keep the longer side fixed.
    const [fa, fb] = chord(p, a) >= chord(p, b) ? [a, b] : [b, a];
    const nf = outward(unit(edgeVec(p.pts, fa))), sf = (q: Pt) => dot(sub(q, p.pts[fa]), unit(edgeVec(p.pts, fa)));
    const lo2 = Math.max(0, Math.min(sf(p.pts[fb]), sf(at(p.pts, fb + 1)))), hi2 = Math.min(chord(p, fa), Math.max(sf(p.pts[fb]), sf(at(p.pts, fb + 1))));
    const f2 = add(p.pts[fa], mul(unit(edgeVec(p.pts, fa)), lo2 + (hi2 - lo2) * 0.25));
    out.push({ a: fa, b: fb, t, from: f2, to: add(f2, mul(nf, -t)) });
  }
  return out;
}
/** Set a leg's depth by moving its inner side. Null when the outline would break. */
export function setDepth(p: Piece, dim: DepthDim, t: number): Piece | null {
  if (!(t > 0)) return null;
  const np = pushEdgeClean(p, dim.b, t - dim.t);
  return np && np.pts.length === p.pts.length ? np : null;
}

/** Drop repeated points and straight-through corners (a side dragged back onto a corner). */
export function simplify(p: Piece): Piece {
  let pts = p.pts.slice(), edges = p.edges.slice(), radii = p.radii.slice();
  for (let changed = true; changed && pts.length > 3;) {
    changed = false;
    for (let k = 0; k < pts.length && pts.length > 3; k++) {
      const prev = at(pts, k - 1), q = pts[k], next = at(pts, k + 1);
      const a = sub(q, prev), b = sub(next, q);
      const dup = len(a) < 1e-6, straight = !dup && len(b) > 1e-6 && Math.abs(cross(unit(a), unit(b))) < 1e-6 && dot(a, b) > 0;
      if (!dup && !straight) continue;
      // Removing vertex k: the side into k now runs on to k + 1. A zero side keeps the one after it.
      const keep = dup ? edges[k] : at(edges, k - 1), km1 = (k - 1 + pts.length) % pts.length;
      pts.splice(k, 1); radii.splice(k, 1); edges.splice(k, 1);
      edges[k === 0 ? edges.length - 1 : km1 > k ? km1 - 1 : km1] = keep;
      changed = true; break;
    }
  }
  return pts.length === p.pts.length ? p : { ...p, pts, edges, radii };
}

/** Push side i by `by`, stopping where a neighbouring side shrinks to nothing; that corner is
 *  then removed. Null when the outline would break. */
export function pushEdgeClean(p: Piece, i: number, by: number): Piece | null {
  const N = p.pts.length, n = outward(unit(edgeVec(p.pts, i)));
  let lim = by;
  for (const k of [(i - 1 + N) % N, (i + 1) % N]) {
    const v = edgeVec(p.pts, k), L = len(v), u = unit(v);
    // The side before i ends at the moving point; the side after starts at it.
    const rate = k === (i - 1 + N) % N ? dot(n, u) : -dot(n, u);
    if (Math.abs(rate) < 1e-9) continue;
    const zero = -L / rate; // `by` at which this side vanishes
    if (Math.sign(zero) === Math.sign(by) && Math.abs(zero) <= Math.abs(lim)) lim = zero;
  }
  let np = pushEdge(p, i, lim);
  if (lim !== by) np = simplify(np);
  if (np.pts.length < 3 || !(polyArea(np.pts) > 1) || selfIntersects(np.pts) || np.pts.some((_, k) => chord(np, k) < 0.5)) return null;
  return np;
}
