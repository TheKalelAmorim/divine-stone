import { describe, it, expect } from 'vitest';
import { priceJob, priceTakeoff, applyMarkup, slabsNeeded } from './pricingEngine';
import { takeoff, rotatePiece } from '../geometry';
import { defaultSettings, piece, newPricing } from '../seed';
import { jobThickness, thicknessOptions, rateFor } from '../types';

const s = defaultSettings();
const p = () => { const x = piece('A', 0, 0, 144, 24, { bottom: 'flat_polish', right: 'bullnose' }); x.cutouts.push({ id: '1', type: 'undermount', x: 50, y: 12 }); return [x]; };

describe('takeoff', () => {
  it('computes sq ft and edge LF per profile', () => {
    const t = takeoff(p());
    expect(t.totalSqFt).toBe(24);
    expect(t.edgeLF.flat_polish).toBe(12);
    expect(t.edgeLF.bullnose).toBe(2);
    expect(t.cutouts.undermount).toBe(1);
  });
  it('cutouts never reduce square footage (they are upcharges only)', () => {
    const x = piece('A', 0, 0, 120, 25.5, { bottom: 'flat_polish' });
    const bare = takeoff([x]).totalSqFt;
    x.cutouts.push({ id: '1', type: 'undermount', x: 60, y: 12 }, { id: '2', type: 'cooktop', x: 20, y: 12 }, { id: '3', type: 'outlet', x: 100, y: 2 });
    const t = takeoff([x]);
    expect(t.totalSqFt).toBe(bare);
    expect(t.cutouts.undermount + t.cutouts.cooktop + t.cutouts.outlet).toBe(3);
  });
  it('rounds sq ft and LF to 2 decimals', () => {
    const t = takeoff([piece('B', 0, 0, 100, 25.5, { bottom: 'flat_polish' })]);
    expect(t.totalSqFt).toBe(17.71); // 2550 / 144 = 17.7083…
    expect(t.edgeLF.flat_polish).toBe(8.33);
  });
  it('rotation keeps edges and area', () => {
    const r = rotatePiece(p()[0]);
    expect([r.w, r.d]).toEqual([24, 144]);
    expect(takeoff([r]).edgeLF).toEqual(takeoff(p()).edgeLF);
  });
});

describe('pricing', () => {
  it('markups', () => {
    expect(applyMarkup(100, { mode: 'pct', value: 25 })).toBe(125);
    expect(applyMarkup(100, { mode: 'flat', value: 40 })).toBe(140);
  });
  it('slab count with waste', () => { expect(slabsNeeded(24, 126, 63, 0.2)).toBe(1); expect(slabsNeeded(60, 126, 63, 0.2)).toBe(2); });
  it('Slab Cutters: cutting per slab by stone type + edge LF + cutouts', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'A' }, s); // m1 Quartz, 1 slab
    const fab = q.lines.find(l => l.key === 'fabrication')!;
    // $300 Quartz cutting + 12 LF flat polish/eased × $10 + bullnose (no rate yet) + 1 sink × $65
    expect(fab.cost).toBe(300 + 12 * 10 + 65);
    expect(q.missingRates).toEqual(['Bullnose edge']);
    expect(q.lines.find(l => l.key === 'material')!.cost).toBe(1150);
  });
  it('Slab Cutters never install: your installer is always added', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'A', fabOnly: false }, s);
    expect(q.fabOnly).toBe(true);
    expect(q.lines.find(l => l.key === 'installer')!.cost).toBe(24 * 8);
  });
  it('Slab Cutters: Quartzite rate, mitered edge, add-ons per slab', () => {
    const x = piece('A', 0, 0, 144, 24, { bottom: 'mitered' });
    x.cutouts.push({ id: '1', type: 'integrated', x: 50, y: 12 }, { id: '2', type: 'cooktop', x: 100, y: 12 }, { id: '3', type: 'outlet', x: 10, y: 2 });
    const q = priceJob([x], { ...newPricing(s), vendor: 'A', materialId: 'm3', slabOverride: 2,
      addOns: { templateTransfer: true, veinMatch: true, rendering: true } }, s);
    expect(q.lines.find(l => l.key === 'fabrication')!.cost).toBe(2 * 400 + 12 * 15 + 275 + 65 + 25 + 50 + 2 * 50 + 2 * 50);
    expect(q.missingRates).toEqual([]);
  });
  it('GMP: fabrication by stone type + installation, eased free, bullnose $20/LF, undermount', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'B', fabOnly: false, materialId: 'm1' }, s);
    const fab = rateFor(s.vendorB.fabSqft, s.materials.find(m => m.id === 'm1')!.type);
    expect(q.lines.find(l => l.key === 'fabrication')!.cost).toBe(24 * fab + 24 * 12 + 2 * 20 + 100);
  });
  it('GMP price list by stone type', () => {
    const B = s.vendorB;
    expect([rateFor(B.fabSqft, 'Granite'), rateFor(B.fabSqft, 'Marble'), rateFor(B.fabSqft, 'Porcelain'), rateFor(B.fabSqft, 'Quartz'), rateFor(B.fabSqft, 'Quartzite'), rateFor(B.fabSqft, 'Onyx')]).toEqual([14, 20, 45, 14, 25, 14]);
    expect([rateFor(B.undermount, 'Granite'), rateFor(B.undermount, 'Quartzite'), rateFor(B.undermount, 'Dekton'), rateFor(B.undermount, 'Porcelain')]).toEqual([100, 150, 200, 200]);
    expect([rateFor(B.cooktop, 'Quartz'), rateFor(B.cooktop, 'Dekton'), rateFor(B.cooktop, 'Porcelain'), rateFor(B.cooktop, 'Quartzite')]).toEqual([50, 100, 100, 100]);
    expect([rateFor(B.waterfall, 'Granite'), rateFor(B.waterfall, 'Porcelain'), rateFor(B.waterfall, 'Quartzite')]).toEqual([100, 150, 150]);
    expect([rateFor(B.applianceLF, 'Quartz'), rateFor(B.applianceLF, 'Porcelain')]).toEqual([0, 15]);
    expect(B.edgeLF).toMatchObject({ flat_polish: 0, bevel: 5, half_bullnose: 5, demi_bullnose: 10, double_bevel: 10, mitered: 15, bullnose: 20, reverse_bevel: 25, cove: 30, dupont: 30, lamination: 30, ogee: 30, ritz: 40 });
  });
  it('GMP: waterfalls, arcs, appliance edges and every cutout (Porcelain)', () => {
    const t = takeoff([piece('A', 0, 0, 144, 24, {})]);
    t.cutouts = { undermount: 1, topmount: 1, farmhouse: 1, integrated: 1, cooktop: 1, faucet: 2, outlet: 1 };
    Object.assign(t, { applianceLF: 3, waterfalls: 2, arcsOut: 1, arcsIn: 1 });
    const s2 = { ...s, materials: [{ id: 'p', name: 'Porc', type: 'Porcelain' as const, slabCost: 1000, slabW: 126, slabH: 63 }] };
    const q = priceTakeoff(t, { ...newPricing(s2), vendor: 'B', fabOnly: true, materialId: 'p' }, s2);
    expect(q.lines.find(l => l.key === 'fabrication')!.cost).toBe(24 * 45 + 3 * 15 + 2 * 150 + 100 + 100 + 200 + 50 + 50 + 1200 + 100);
  });
  it('GMP: Pure White quartz rate, sinks they sell and extras', () => {
    const pr = { ...newPricing(s), vendor: 'B' as const, fabOnly: false,
      gmp: { pureWhite: true, removal: true, electric: false, plumbing: true, sinks: { 'k-std-sq': 1, 'b-oval': 2 } } };
    const q = priceJob(p(), pr, s);
    expect(q.lines.find(l => l.key === 'fabrication')!.cost).toBe(24 * 39 + 2 * 20 + 100);
    expect(q.lines.find(l => l.key === 'gmp-sinks')!.cost).toBe(230 + 2 * 80);
    expect(q.lines.find(l => l.key === 'gmp-removal')!.cost).toBe(450);
    expect(q.lines.find(l => l.key === 'gmp-plumbing')!.cost).toBe(300);
    expect(q.lines.some(l => l.key === 'gmp-electric')).toBe(false);
  });
  it('GMP charges the Moraware measurement, rounded up to the next whole sq ft, or the sq ft typed in', () => {
    const t = { ...takeoff(p()), billedSqFt: 107.3 };
    const pr = { ...newPricing(s), vendor: 'B' as const, fabOnly: false, gmp: { pureWhite: true, removal: false, electric: false, plumbing: false, sinks: {} } };
    const q = priceTakeoff(t, pr, s);
    expect(q.gmpSqFt).toBe(108);
    expect(q.vendorLines[0].amount).toBe(108 * 39);
    expect(priceTakeoff({ ...t, billedSqFt: undefined, totalSqFt: 92.54 }, pr, s).gmpSqFt).toBe(93);
    expect(priceTakeoff(t, { ...pr, gmpSqFt: 110 }, s).gmpSqFt).toBe(110);
  });
  it('fab only routes install to independent installer with tear-out sq ft', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'B', fabOnly: true, includeTearOut: true, tearOutSqFt: 30, materialId: 'm1' }, s);
    const fab = rateFor(s.vendorB.fabSqft, s.materials.find(m => m.id === 'm1')!.type);
    expect(q.lines.find(l => l.key === 'fabrication')!.cost).toBe(24 * fab + 2 * 20 + 100);
    expect(q.lines.find(l => l.key === 'installer')!.cost).toBe(24 * 8 + 30 * 12);
  });
  it('totals, profit and margin', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'B', ancillary: [{ id: 'x', label: 'Drywall', cost: 200, markup: { mode: 'flat', value: 100 }, clientVisible: true }] }, s);
    expect(q.profit).toBeCloseTo(q.totalPrice - q.totalCost);
    expect(q.marginPct).toBeCloseTo((q.profit / q.totalPrice) * 100);
    expect(q.lines.at(-1)!.price).toBe(300);
  });
});

describe('slab thickness', () => {
  it('offers 2 / 3 cm for stone and thin sizes for porcelain', () => {
    expect(thicknessOptions('Quartz')).toEqual([20, 30]);
    expect(thicknessOptions('Porcelain')).toEqual([6, 12, 20]);
  });
  it('uses the job pick, then the material default, then the usual one for the type', () => {
    expect(jobThickness({ type: 'Granite' })).toBe(30);
    expect(jobThickness({ type: 'Porcelain' })).toBe(12);
    expect(jobThickness({ type: 'Granite', thicknessMm: 20 })).toBe(20);
    expect(jobThickness({ type: 'Granite', thicknessMm: 20 }, 30)).toBe(30);
    // a pick the type doesn't come in (1/4" granite) falls back
    expect(jobThickness({ type: 'Granite' }, 6)).toBe(30);
  });
});

describe('material on the quote', () => {
  const layout = [{ id: 'a', name: 'Slab A', used: true, charged: true }, { id: 'b', name: 'Slab B', used: true, charged: false }, { id: 'c', name: 'Spare', used: false, charged: true }];
  it('charges only the ticked Layout slabs', () => {
    const pr = { ...newPricing(s), vendor: 'A' as const, materialId: 'm3' };
    const q = priceTakeoff(takeoff(p()), pr, s, layout);
    const m = s.materials.find(x => x.id === 'm3')!;
    expect(q.materialSlabs).toBe(2);
    expect(q.lines.find(l => l.key === 'material')!.cost).toBe(2 * m.slabCost);
  });
  it('a slab count set by hand wins over the Layout', () => {
    const q = priceTakeoff(takeoff(p()), { ...newPricing(s), slabOverride: 4 }, s, layout);
    expect(q.materialSlabs).toBe(4);
  });
  it("this job's slab price overrides the material's", () => {
    const q = priceTakeoff(takeoff(p()), { ...newPricing(s), slabOverride: 3, slabCost: 500 }, s);
    expect(q.lines.find(l => l.key === 'material')!.cost).toBe(1500);
  });
  it('client supplies the stone: slab count still shown, material $0, cutting still priced per slab', () => {
    const pr = { ...newPricing(s), vendor: 'A' as const, includeMaterial: false, slabOverride: 2 };
    const q = priceTakeoff(takeoff(p()), pr, s, layout);
    const m = q.lines.find(l => l.key === 'material')!;
    expect([m.cost, m.price, m.note]).toEqual([0, 0, 'Client supplied']);
    expect(m.detail[0]).toBe('2 slabs needed · client supplied');
    expect(q.materialSlabs).toBe(0);
    expect(q.slabsShown).toBe(2);
    expect(q.clientSupplied).toBe(true);
    expect(q.vendorLines[0].label).toMatch(/^2 slabs/);
  });
});
