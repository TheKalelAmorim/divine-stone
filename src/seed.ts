import { Settings, Job, Client, Piece, Side, EdgeProfile, Pricing, CutoutType, DscData } from './types';
import { takeoff } from './geometry';

export const uid = () => Math.random().toString(36).slice(2, 10);

export const defaultSettings = (): Settings => ({
  vendorA: { name: 'Vendor A (per slab)', perSlab: { 'Level 1': 650, 'Level 2': 750, 'Level 3': 875, Premium: 1050 }, fabOnlyDiscountPerSlab: 200,
    edgeLF: { flat_polish: 8, eased: 8, bevel: 14, bullnose: 22, ogee: 35, mitered: 45 }, sinkCutout: 150, cooktopCutout: 100, outletHole: 25, faucetHole: 15 },
  vendorB: { name: 'Vendor B (per sq ft)', sqftFabInstall: 45, sqftFabOnly: 32,
    edgeLF: { flat_polish: 0, eased: 6, bevel: 12, bullnose: 18, ogee: 30, mitered: 40 }, sinkCutout: 175 },
  installer: { name: 'Independent installer', installRate: 8, tearOutRate: 12 },
  materials: [
    { id: 'm1', name: 'Calacatta Laza (Quartz)', type: 'Quartz', tier: 'Level 2', slabCost: 1150, slabW: 126, slabH: 63 },
    { id: 'm2', name: 'Alaska White (Granite)', type: 'Granite', tier: 'Level 1', slabCost: 750, slabW: 120, slabH: 70 },
    { id: 'm3', name: 'Taj Mahal (Quartzite)', type: 'Quartzite', tier: 'Premium', slabCost: 2400, slabW: 126, slabH: 75 },
    { id: 'm4', name: 'Carrara (Marble)', type: 'Marble', tier: 'Level 2', slabCost: 1300, slabW: 120, slabH: 65 },
    { id: 'm5', name: 'Pure White (Quartz)', type: 'Quartz', tier: 'Level 1', slabCost: 850, slabW: 120, slabH: 56 },
  ],
  wasteFactor: 0.2, defaultMarkupPct: 25,
});

export const piece = (name: string, x: number, y: number, w: number, d: number,
  edges: Partial<Record<Side, EdgeProfile>> = { bottom: 'eased' }, kind: Piece['kind'] = 'counter'): Piece => ({
  id: uid(), name, kind, x, y, w, d,
  edges: { top: 'none', right: 'none', bottom: 'none', left: 'none', ...edges }, cutouts: [],
});

export const newPricing = (s: Settings): Pricing => ({
  vendor: 'A', fabOnly: false, materialId: s.materials[0].id, slabOverride: null, includeTearOut: false, tearOutSqFt: null,
  markups: { material: { mode: 'pct', value: 20 }, fabrication: { mode: 'pct', value: s.defaultMarkupPct }, installer: { mode: 'pct', value: s.defaultMarkupPct } },
  ancillary: [],
});

// The DSC Quoting tool's edge profile list, in its order (EDGES in dsc-quoting.html).
const DSC_EDGES = ['Eased / Flat', 'Bullnose', 'Half Bullnose', 'Ogee', 'Bevel', 'Mitered 2"', 'Custom'];
const DSC_CUTOUT: Record<CutoutType, string | null> = { undermount: 'coUnder', topmount: 'coDrop', farmhouse: 'coFarm', cooktop: 'coCook', faucet: 'coFauc', outlet: null };

/** Turn simple rectangles into a saved DSC Quoting drawing (polygon pieces with typed edges). */
export function toDsc(pieces: Piece[], edgeIdx: number, fields: Record<string, string> = {}): DscData {
  let cid = 1000; // well clear of the ids the tool hands out
  const dscPieces = pieces.map((p, i) => ({
    id: i + 1, name: p.name,
    pts: [{ x: p.x, y: p.y }, { x: p.x + p.w, y: p.y }, { x: p.x + p.w, y: p.y + p.d }, { x: p.x, y: p.y + p.d }],
    edged: (['top', 'right', 'bottom', 'left'] as Side[]).map(s => p.edges[s] === 'none' ? false : p.edges[s] === 'mitered' ? 'mitered' : 'finished'),
    cutouts: p.cutouts.filter(c => DSC_CUTOUT[c.type]).map(c => ({ id: cid++, type: DSC_CUTOUT[c.type], x: p.x + c.x, y: p.y + c.y })),
  }));
  const bs = (+(fields.bsLf ?? 0)) * (+(fields.bsH ?? 4) / 12);
  const t = takeoff(pieces);
  return {
    state: { pieces: dscPieces, nextId: pieces.length + 1, units: 'ftin', magnetMode: 'both', matIdx: 1, edgeIdx, fields: { matRate: '55', edgeRate: '0', ...fields } },
    takeoff: { ...t, splashSqFt: bs, totalSqFt: t.counterSqFt + bs },
    packedSlabs: 0, slabSize: [126, 63], clientTotal: 0, profile: DSC_EDGES[edgeIdx],
  };
}

const day = (offset: number) => { const d = new Date('2026-11-24T12:00:00'); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };

export function seedData(s: Settings): { clients: Client[]; jobs: Job[] } {
  const clients: Client[] = [
    { id: 'c1', name: 'Maria Hernandez', address: '1418 Willow Bend Dr', phone: '(555) 201-3344', email: 'maria.h@example.com', referral: 'Church', notes: 'Prefers texts after 5pm.' },
    { id: 'c2', name: 'David Okafor', address: '87 Ridgecrest Ct', phone: '(555) 418-9920', email: 'd.okafor@example.com', referral: 'Friend', notes: '' },
    { id: 'c3', name: 'Janet & Paul Bennett', address: '2203 Harbor Pointe Ln', phone: '(555) 733-0182', email: 'bennettfam@example.com', referral: 'Repeat', notes: 'Second job with us. Dog on site.' },
  ];
  // Job 1: L-shaped kitchen + island, Vendor A, flat/eased edges
  const k1 = piece('Sink run', 0, 0, 120, 25.5, { bottom: 'flat_polish', right: 'flat_polish' });
  k1.cutouts.push({ id: uid(), type: 'undermount', x: 60, y: 12.75 }, { id: uid(), type: 'faucet', x: 60, y: 2.5 });
  const k2 = piece('Range wall', 0, 25.5, 25.5, 84, { right: 'flat_polish', bottom: 'flat_polish' });
  k2.cutouts.push({ id: uid(), type: 'cooktop', x: 12.75, y: 45 });
  const k3 = piece('Island', 50, 50, 84, 42, { top: 'flat_polish', right: 'flat_polish', bottom: 'flat_polish', left: 'flat_polish' });
  // Job 2: bath vanity + 4" splash, Vendor B
  const v1 = piece('Double vanity', 0, 0, 72, 22, { bottom: 'flat_polish', left: 'flat_polish', right: 'flat_polish' });
  v1.cutouts.push({ id: uid(), type: 'undermount', x: 18, y: 11 }, { id: uid(), type: 'undermount', x: 54, y: 11 });
  // Job 3: remodel with bar cutdown, Vendor B fab-only + independent installer, bevel edges
  const b1 = piece('Perimeter', 0, 0, 144, 25.5, { bottom: 'bevel' });
  b1.cutouts.push({ id: uid(), type: 'farmhouse', x: 72, y: 12.75 });
  const b2 = piece('Peninsula', 100, 40, 78, 40, { left: 'bevel', bottom: 'bevel', top: 'bevel' });

  const job = (id: string, title: string, clientId: string, status: Job['status'], dsc: DscData, pricing: Pricing, phases: Job['phases']): Job =>
    ({ id, title, clientId, status, pieces: [], dsc, pricing, phases, createdAt: phases[0].start, notes: '' });
  const jobs: Job[] = [
    job('j1', 'Hernandez kitchen', 'c1', 'Approved', toDsc([k1, k2, k3], 0), newPricing(s), [
      { key: 'estimate', start: day(-14), end: day(-10) }, { key: 'waiting', start: day(-10), end: day(-1) },
      { key: 'templating', start: day(0), end: day(0) }, { key: 'fabrication', start: day(3), end: day(8) }, { key: 'installation', start: day(10), end: day(10) }]),
    job('j2', 'Okafor primary bath', 'c2', 'Draft', toDsc([v1], 0, { bsLf: '6', bsH: '4' }), { ...newPricing(s), vendor: 'B', materialId: 'm5' },
      [{ key: 'estimate', start: day(-2), end: day(3) }]),
    job('j3', 'Bennett kitchen remodel', 'c3', 'Deposit Paid', toDsc([b1, b2], 4, { remSf: '48' }),
      { ...newPricing(s), vendor: 'B', fabOnly: true, materialId: 'm2', includeTearOut: true, tearOutSqFt: 48,
        ancillary: [
          { id: uid(), label: 'Bar-to-peninsula cutdown', cost: 450, markup: { mode: 'flat', value: 300 }, clientVisible: true },
          { id: uid(), label: 'Drywall patch & texture', cost: 220, markup: { mode: 'pct', value: 40 }, clientVisible: true },
          { id: uid(), label: 'Electrical: relocate outlet', cost: 180, markup: { mode: 'flat', value: 120 }, clientVisible: true },
        ] }, [
      { key: 'estimate', start: day(-30), end: day(-25) }, { key: 'waiting', start: day(-25), end: day(-15) },
      { key: 'templating', start: day(-14), end: day(-14) }, { key: 'fabrication', start: day(-10), end: day(2) }, { key: 'installation', start: day(4), end: day(5) }]),
  ];
  return { clients, jobs };
}
