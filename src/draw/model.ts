// Data model for the Draw/Layout tool. All lengths are in inches; angles in degrees.
// A piece is a polygon in its own local coordinates (y down, vertices clockwise on screen),
// placed in the drawing by (x, y) and rotated by `rot` about its local origin.
import type { CutoutType, EdgeProfile } from '../types';

export interface Pt { x: number; y: number }

/** What an edge is. Backsplash and waterfall are pieces attached to an edge, not edge types. */
export type EdgeType = 'finished' | 'wall' | 'appliance' | 'mitered';

/** A rectangular bump on an edge: `at` is the distance from the edge's start to the bump's middle. */
export interface Bump { at: number; len: number; depth: number; dir: 'out' | 'in' }

export interface Edge {
  type: EdgeType;
  /** Arch height (sagitta): positive bulges out, negative curves in. 0 = straight. */
  arch: number;
  bumps: Bump[];
}

export type CutoutKind = 'sink' | 'bath' | 'farmhouse' | 'dropin' | 'integrated' | 'cooktop' | 'faucet' | 'outlet';

export interface Cutout {
  id: string; kind: CutoutKind;
  /** Centre, in the piece's local coordinates. */
  x: number; y: number;
  w: number; h: number;
}

export type Role = 'counter' | 'backsplash' | 'waterfall';

export interface Piece {
  id: string; name: string; role: Role;
  x: number; y: number; rot: number;
  pts: Pt[];
  /** edges[i] runs from pts[i] to pts[i + 1]. */
  edges: Edge[];
  /** Corner radius at each vertex (0 = sharp). */
  radii: number[];
  cutouts: Cutout[];
  /** Backsplash / waterfall: the counter edge it stands on. Its own edge 0 meets that edge. */
  attach?: { piece: string; edge: number };
  /** Backsplash / waterfall height. */
  h?: number;
}

export interface Drawing { v: 1; pieces: Piece[]; profile: EdgeProfile }

export const emptyDrawing = (): Drawing => ({ v: 1, pieces: [], profile: 'flat_polish' });

export const CUTOUTS: Record<CutoutKind, { label: string; w: number; h: number; type: CutoutType; round?: 'oval' | 'circle' }> = {
  sink: { label: 'Sink', w: 30, h: 18, type: 'undermount' },
  bath: { label: 'Bath sink', w: 17, h: 14, type: 'undermount', round: 'oval' },
  farmhouse: { label: 'Farmhouse', w: 33, h: 20, type: 'farmhouse' },
  dropin: { label: 'Drop-in', w: 33, h: 22, type: 'topmount' },
  integrated: { label: 'Integrated', w: 30, h: 18, type: 'integrated' },
  cooktop: { label: 'Cooktop', w: 30, h: 20, type: 'cooktop' },
  faucet: { label: 'Faucet', w: 1.5, h: 1.5, type: 'faucet', round: 'circle' },
  outlet: { label: 'Outlet', w: 3, h: 4.5, type: 'outlet' },
};
export const CUTOUT_KINDS = Object.keys(CUTOUTS) as CutoutKind[];

export const EDGE_TYPES: { v: EdgeType; label: string; color: string }[] = [
  { v: 'finished', label: 'Finished', color: '#059669' },
  { v: 'wall', label: 'Wall', color: '#94A3B8' },
  { v: 'appliance', label: 'Appliance', color: '#F59E0B' },
  { v: 'mitered', label: 'Mitered', color: '#8B5CF6' },
];
export const ROLE_FILL: Record<Role, string> = { counter: '#ECFDF5', backsplash: '#E0F2FE', waterfall: '#EDE9FE' };
export const ROLE_COLOR: Record<'backsplash' | 'waterfall', string> = { backsplash: '#0EA5E9', waterfall: '#7C3AED' };

let n = 0;
export const uid = (p = 'p') => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;

export const edge = (type: EdgeType = 'finished'): Edge => ({ type, arch: 0, bumps: [] });

/** A w × d box with its top-left corner at (x, y). Edges: 0 top, 1 right, 2 bottom, 3 left. */
export function box(x: number, y: number, w: number, d: number, name = 'Counter'): Piece {
  return {
    id: uid(), name, role: 'counter', x, y, rot: 0,
    pts: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }],
    edges: [edge(), edge(), edge(), edge()], radii: [0, 0, 0, 0], cutouts: [],
  };
}

/** Load a saved drawing, falling back to an empty one if it's missing or malformed. */
export function parseDrawing(raw: unknown): Drawing {
  const d = raw as Drawing;
  if (!d || d.v !== 1 || !Array.isArray(d.pieces)) return emptyDrawing();
  const ok = d.pieces.every(p => p && Array.isArray(p.pts) && p.pts.length >= 3 && Array.isArray(p.edges)
    && p.edges.length === p.pts.length && Array.isArray(p.radii) && Array.isArray(p.cutouts));
  return ok ? d : emptyDrawing();
}
