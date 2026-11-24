// Core data model. Dimensions are in inches; money is in USD.
export type EdgeProfile = 'none' | 'flat_polish' | 'bevel' | 'bullnose' | 'ogee' | 'mitered';
export const EDGE_LABELS: Record<EdgeProfile, string> = {
  none: 'Wall / seam (unfinished)', flat_polish: 'Flat Polish / Eased', bevel: 'Bevel',
  bullnose: 'Bullnose', ogee: 'Ogee', mitered: 'Mitered',
};
export const FINISHED_EDGES: Exclude<EdgeProfile, 'none'>[] = ['flat_polish', 'bevel', 'bullnose', 'ogee', 'mitered'];

export type CutoutType = 'undermount' | 'topmount' | 'farmhouse' | 'integrated' | 'cooktop' | 'faucet' | 'outlet';
export const CUTOUT_LABELS: Record<CutoutType, string> = {
  undermount: 'Undermount sink', topmount: 'Top-mount sink', farmhouse: 'Farmhouse sink', integrated: 'Integrated sink',
  cooktop: 'Cooktop', faucet: 'Faucet hole', outlet: 'Outlet',
};
export const CUTOUT_SIZE: Record<CutoutType, [number, number]> = {
  undermount: [30, 18], topmount: [33, 22], farmhouse: [33, 20], integrated: [30, 18], cooktop: [30, 20], faucet: [1.5, 1.5], outlet: [3, 4.5],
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

// Stone types, in the groups Slab Cutters prices them by (per slab, blade only).
export const STONE_GROUPS: StoneType[][] = [
  ['Dolomite', 'Granite', 'Limestone', 'Marble', 'Quartz', 'Travertine'],
  ['Caesarstone', 'Neolith', 'Porcelain'],
  ['Dekton', 'Onyx', 'Quartzite'],
];
export type StoneType = 'Dolomite' | 'Granite' | 'Limestone' | 'Marble' | 'Quartz' | 'Travertine'
  | 'Caesarstone' | 'Neolith' | 'Porcelain' | 'Dekton' | 'Onyx' | 'Quartzite';
export const STONE_TYPES: StoneType[] = STONE_GROUPS.flat();
export interface Material {
  id: string; name: string; type: StoneType;
  slabCost: number; slabW: number; slabH: number; // slab cost to you
}

/** Vendor A: cuts and fabricates only (never installs). */
export interface VendorA { name: string; perSlab: Record<StoneType, number>;
  edgeLF: Record<Exclude<EdgeProfile, 'none'>, number>; // 0 = rate not known yet
  sinkCutout: number; integratedSink: number; cooktopCutout: number; outletHole: number; faucetHole: number;
  templateTransfer: number; veinMatchPerSlab: number; renderingPerSlab: number }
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
  /** Slab Cutters add-ons (per job). */
  addOns?: { templateTransfer: boolean; veinMatch: boolean; rendering: boolean };
}

export type JobStatus = 'Draft' | 'Sent' | 'Approved' | 'Deposit Paid' | 'Paid in Full' | 'Overdue';
export type PhaseKey = 'estimate' | 'waiting' | 'templating' | 'fabrication' | 'installation';
export interface Phase { key: PhaseKey; start: string; end: string } // ISO dates
export const REFERRALS = ['Church', 'Friend', 'Repeat', 'Other'] as const;
export type Referral = typeof REFERRALS[number] | '';
export interface Client { id: string; name: string; address: string; phone: string; email: string; referral: Referral; notes: string }
/** What the DSC Quoting tool last saved for this job. */
export interface DscData {
  state: unknown;                 // the tool's own save format (pieces, fields, units...)
  takeoff: import('./geometry').Takeoff;
  packedSlabs: number;            // slab count from the tool's slab packer
  slabSize: [number, number];
  clientTotal: number;            // the tool's own quote total
  profile: string;                // edge profile chosen in the tool
}
export interface Job {
  id: string; title: string; clientId: string; createdAt: string; status: JobStatus;
  pieces: Piece[]; pricing: Pricing; phases: Phase[];
  dsc?: DscData; notes: string;
}
