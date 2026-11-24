import { describe, it, expect } from 'vitest';
import { priceJob, applyMarkup, slabsNeeded } from './pricingEngine';
import { takeoff, rotatePiece } from '../geometry';
import { defaultSettings, piece, newPricing } from '../seed';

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
  it('Vendor A: per slab + edge LF + cutouts', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'A' }, s); // m1 Level 2, 1 slab
    const fab = q.lines.find(l => l.key === 'fabrication')!;
    expect(fab.cost).toBe(750 + 12 * 8 + 2 * 22 + 150);
    expect(q.lines.find(l => l.key === 'material')!.cost).toBe(1150);
  });
  it('Vendor B: flat polish included, specialty edges charged', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'B' }, s);
    expect(q.lines.find(l => l.key === 'fabrication')!.cost).toBe(24 * 45 + 2 * 18 + 175) // flat polish / eased is free;
  });
  it('fab only routes install to independent installer with tear-out sq ft', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'B', fabOnly: true, includeTearOut: true, tearOutSqFt: 30 }, s);
    expect(q.lines.find(l => l.key === 'fabrication')!.cost).toBe(24 * 32 + 2 * 18 + 175);
    expect(q.lines.find(l => l.key === 'installer')!.cost).toBe(24 * 8 + 30 * 12);
  });
  it('totals, profit and margin', () => {
    const q = priceJob(p(), { ...newPricing(s), vendor: 'B', ancillary: [{ id: 'x', label: 'Drywall', cost: 200, markup: { mode: 'flat', value: 100 }, clientVisible: true }] }, s);
    expect(q.profit).toBeCloseTo(q.totalPrice - q.totalCost);
    expect(q.marginPct).toBeCloseTo((q.profit / q.totalPrice) * 100);
    expect(q.lines.at(-1)!.price).toBe(300);
  });
});
