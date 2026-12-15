// Core data model. Dimensions are in inches; money is in USD.
export type EdgeProfile = 'none' | 'flat_polish' | 'bevel' | 'half_bullnose' | 'demi_bullnose' | 'double_bevel' | 'bullnose'
  | 'reverse_bevel' | 'cove' | 'dupont' | 'lamination' | 'ogee' | 'ritz' | 'mitered';
export const EDGE_LABELS: Record<EdgeProfile, string> = {
  none: 'Wall / seam (unfinished)', flat_polish: 'Eased / Square / 1/4 round', bevel: 'Bevel', half_bullnose: 'Half bullnose',
  demi_bullnose: 'Demi bullnose', double_bevel: 'Double bevel', bullnose: 'Bullnose', reverse_bevel: 'Reverse bevel',
  cove: 'Cove', dupont: 'DuPont', lamination: 'Lamination', ogee: 'Ogee', ritz: 'Ritz Carlton', mitered: 'Mitered',
};
export const FINISHED_EDGES: Exclude<EdgeProfile, 'none'>[] = ['flat_polish', 'bevel', 'half_bullnose', 'demi_bullnose', 'double_bevel',
  'bullnose', 'reverse_bevel', 'cove', 'dupont', 'lamination', 'ogee', 'ritz', 'mitered'];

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
  /** Usual thickness for this material (a job can pick another, see Pricing.thicknessMm). */
  thicknessMm?: ThicknessMm;
}

// Slab thickness, kept in millimetres (what a 3D view needs). Natural / engineered stone comes
// in 2 cm and 3 cm; porcelain-type (sintered) slabs also come thin: 1/4" (6 mm) and 1/2" (12 mm).
export type ThicknessMm = 6 | 12 | 20 | 30;
export const THICKNESS_LABEL: Record<ThicknessMm, string> = { 6: '1/4"', 12: '1/2"', 20: '2 cm', 30: '3 cm' };
const SINTERED: StoneType[] = ['Porcelain', 'Neolith', 'Dekton'];
/** The thicknesses a stone type comes in, thinnest first. */
export const thicknessOptions = (t: StoneType): ThicknessMm[] => SINTERED.includes(t) ? [6, 12, 20] : [20, 30];
/** Thickness for a job: its own pick if that type comes in it, else the material's usual one,
 *  else the most common for the type (3 cm stone, 1/2" porcelain). */
export function jobThickness(m: Pick<Material, 'type' | 'thicknessMm'>, picked?: ThicknessMm | null): ThicknessMm {
  const ok = thicknessOptions(m.type);
  if (picked && ok.includes(picked)) return picked;
  if (m.thicknessMm && ok.includes(m.thicknessMm)) return m.thicknessMm;
  return SINTERED.includes(m.type) ? 12 : 30;
}

/** Vendor A: cuts and fabricates only (never installs). */
export interface VendorA { name: string; perSlab: Record<StoneType, number>;
  edgeLF: Record<Exclude<EdgeProfile, 'none'>, number>; // 0 = rate not known yet
  sinkCutout: number; integratedSink: number; cooktopCutout: number; outletHole: number; faucetHole: number;
  templateTransfer: number; veinMatchPerSlab: number; renderingPerSlab: number }
/** A rate that can differ by stone type: the default, plus the types priced differently. */
export interface ByStone { def: number; by: Partial<Record<StoneType, number>> }
export const rateFor = (r: ByStone, t: StoneType) => r.by[t] ?? r.def;
export interface SinkItem { id: string; name: string; price: number }
/** Vendor B (GMP): per-square-foot fabrication by stone type, plus installation per square foot. */
export interface VendorB { name: string;
  fabSqft: ByStone; installSqft: number;
  edgeLF: Record<Exclude<EdgeProfile, 'none'>, number>;  // finished edges; eased / square is $0
  applianceLF: ByStone;                                   // appliance edges, per linear foot
  waterfall: ByStone;                                     // per waterfall installed
  arcOut: number; arcIn: number;                          // bump-out / bump-in arcs, each
  undermount: ByStone; dropIn: number; farm: number; faucet: number; cooktop: ByStone; outlet: number; integrated: number;
  sinks: SinkItem[];                                      // sinks they sell (customer sinks are $0)
  removal: number; electric: number; plumbing: number;    // optional job extras
  pureWhiteSqft: number;                                  // Pure White quartz, fabrication + installation per sq ft
}
export interface Installer { name: string; installRate: number; tearOutRate: number }
/** Your company's details for the quote / invoice header (all optional). */
export interface Business { phone: string; email: string; address: string; logo?: string }
export interface Settings { vendorA: VendorA; vendorB: VendorB; installer: Installer; materials: Material[]; wasteFactor: number; defaultMarkupPct: number;
  business?: Business; nextDocNo?: number }

export type Markup = { mode: 'pct' | 'flat'; value: number };
export interface AncillaryLine { id: string; label: string; cost: number; markup: Markup; clientVisible: boolean }

export interface Pricing {
  vendor: 'A' | 'B';
  fabOnly: boolean;          // true -> route install to independent installer
  materialId: string;
  /** Slab thickness for this job (null / missing = the material's usual one). */
  thicknessMm?: ThicknessMm | null;
  slabOverride: number | null;
  includeTearOut: boolean;
  tearOutSqFt: number | null; // null -> same as new sq ft
  markups: { material: Markup; fabrication: Markup; installer: Markup };
  ancillary: AncillaryLine[];
  /** Charge the client for the stone (off: the client buys it, no material line anywhere). */
  includeMaterial?: boolean;
  /** Which of the Layout's slabs are charged, by slab id (missing = charged when pieces sit on it). */
  slabPick?: Record<string, boolean>;
  /** This job's price per slab (null / missing = the material's price). */
  slabCost?: number | null;
  /** Granite & Marble Pro options for this job. */
  gmp?: GmpOptions;
  /** Square feet GMP charges on this job, typed in (null / missing = measured from the drawing). */
  gmpSqFt?: number | null;
  /** Slab Cutters add-ons (per job). */
  addOns?: { templateTransfer: boolean; veinMatch: boolean; rendering: boolean };
}

export interface GmpOptions { removal: boolean; electric: boolean; plumbing: boolean; pureWhite: boolean; sinks: Record<string, number> }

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
  /** Pieces, roles, cutouts, seams and slab placements for the 3D view (refreshed on every save). */
  render3d?: import('./dsc/bridge').Render3dData;
}
export interface Job {
  id: string; title: string; clientId: string; createdAt: string; status: JobStatus;
  pieces: Piece[]; pricing: Pricing; phases: Phase[];
  dsc?: DscData; notes: string;
  /** Quote / invoice number, given the first time the job is sent. */
  docNo?: number;
  /** The day the quote was first sent (ISO date). */
  sentAt?: string;
  /** The day the client approved (ISO date): counts toward that month's revenue. */
  approvedAt?: string;
}
