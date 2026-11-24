// Core data model. Dimensions are in inches; money is in USD.
export type EdgeProfile = 'none' | 'flat_polish' | 'eased' | 'bevel' | 'bullnose' | 'ogee' | 'mitered';
export const EDGE_LABELS: Record<EdgeProfile, string> = {
  none: 'Wall / seam (unfinished)', flat_polish: 'Flat Polish', eased: 'Eased', bevel: 'Bevel',
  bullnose: 'Bullnose', ogee: 'Ogee', mitered: 'Mitered',
};
export const FINISHED_EDGES: Exclude<EdgeProfile, 'none'>[] = ['flat_polish', 'eased', 'bevel', 'bullnose', 'ogee', 'mitered'];

export type CutoutType = 'undermount' | 'topmount' | 'farmhouse' | 'cooktop' | 'faucet' | 'outlet';
export const CUTOUT_LABELS: Record<CutoutType, string> = {
  undermount: 'Undermount sink', topmount: 'Top-mount sink', farmhouse: 'Farmhouse sink',
  cooktop: 'Cooktop', faucet: 'Faucet hole', outlet: 'Outlet',
};
export const CUTOUT_SIZE: Record<CutoutType, [number, number]> = {
  undermount: [30, 18], topmount: [33, 22], farmhouse: [33, 20], cooktop: [30, 20], faucet: [1.5, 1.5], outlet: [3, 4.5],
};
export const isSink = (t: CutoutType) => t === 'undermount' || t === 'topmount' || t === 'farmhouse';

export type Side = 'top' | 'right' | 'bottom' | 'left';
export interface Cutout { id: string; type: CutoutType; x: number; y: number } // centre, relative to piece
export interface Piece {
  id: string; name: string; kind: 'counter' | 'splash';
  x: number; y: number; w: number; d: number; // position + width (x) + depth (y), inches
  edges: Record<Side, EdgeProfile>;
  cutouts: Cutout[];
}

export type MaterialTier = 'Level 1' | 'Level 2' | 'Level 3' | 'Premium';
export interface Material {
  id: string; name: string; type: 'Quartz' | 'Granite' | 'Marble' | 'Quartzite' | 'Porcelain';
  tier: MaterialTier; slabCost: number; slabW: number; slabH: number; // slab cost to you
}

export interface VendorA { name: string; perSlab: Record<MaterialTier, number>; fabOnlyDiscountPerSlab: number;
  edgeLF: Record<Exclude<EdgeProfile, 'none'>, number>; sinkCutout: number; cooktopCutout: number; outletHole: number; faucetHole: number }
export interface VendorB { name: string; sqftFabInstall: number; sqftFabOnly: number;
  edgeLF: Record<Exclude<EdgeProfile, 'none'>, number>; sinkCutout: number } // flat_polish = 0 (included)
export interface Installer { name: string; installRate: number; tearOutRate: number }
export interface Settings { vendorA: VendorA; vendorB: VendorB; installer: Installer; materials: Material[]; wasteFactor: number; defaultMarkupPct: number }

export type Markup = { mode: 'pct' | 'flat'; value: number };
export interface AncillaryLine { id: string; label: string; cost: number; markup: Markup; clientVisible: boolean }

export interface Pricing {
  vendor: 'A' | 'B';
  fabOnly: boolean;          // true -> route install to independent installer
  materialId: string;
  slabOverride: number | null;
  includeTearOut: boolean;
  tearOutSqFt: number | null; // null -> same as new sq ft
  markups: { material: Markup; fabrication: Markup; installer: Markup };
  ancillary: AncillaryLine[];
}

export type JobStatus = 'Draft' | 'Sent' | 'Approved' | 'Deposit Paid' | 'Paid in Full' | 'Overdue';
export type PhaseKey = 'estimate' | 'waiting' | 'templating' | 'fabrication' | 'installation';
export interface Phase { key: PhaseKey; start: string; end: string } // ISO dates
export interface Client { id: string; name: string; address: string; phone: string; email: string; referral: string; notes: string }
export interface SlabImage { id: string; photoId: string | null; w: number; h: number; label: string }
export interface Placement { pieceId: string; slabId: string; x: number; y: number; rot: 0 | 90 }
export interface Job {
  id: string; title: string; clientId: string; createdAt: string; status: JobStatus;
  pieces: Piece[]; pricing: Pricing; phases: Phase[];
  slabs: SlabImage[]; placements: Placement[]; notes: string;
}
