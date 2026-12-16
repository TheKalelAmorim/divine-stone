// The studio's own small types (a copy, so it never depends on the DSC app).
export type CutoutType = 'undermount' | 'topmount' | 'farmhouse' | 'integrated' | 'cooktop' | 'faucet' | 'outlet';
export interface Takeoff {
  counterSqFt: number; splashSqFt: number; totalSqFt: number;
  edgeLF: Partial<Record<string, number>>; totalEdgeLF: number;
  cutouts: Record<CutoutType, number>;
  billedSqFt?: number; applianceLF?: number; waterfalls?: number; arcsOut?: number; arcsIn?: number;
}
export const STONE_TYPES = ['Quartz', 'Granite', 'Marble', 'Quartzite', 'Dolomite', 'Limestone', 'Travertine', 'Onyx', 'Caesarstone', 'Porcelain', 'Neolith', 'Dekton'] as const;
export const THICKNESSES: { mm: number; label: string }[] = [{ mm: 20, label: '2 cm' }, { mm: 30, label: '3 cm' }, { mm: 12, label: '1/2"' }, { mm: 6, label: '1/4"' }];
export interface Stone { type: string; mm: number }
