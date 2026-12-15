// Which company this build is for. The same app ships as two editions:
//   Divine Stone Concepts  (npm run build)      every vendor: Slab Cutters, GMP, independent installer
//   Granite & Marble Pro   (npm run build:gmp)  GMP only, GMP logo and colors
// Each edition keeps its own saved jobs (on the device and in the cloud), even on the same website.
import * as dsc from './brand-dsc';
import * as gmp from './brand-gmp';

export type BrandId = 'dsc' | 'gmp';
export const BRAND_ID: BrandId = import.meta.env.VITE_BRAND === 'gmp' ? 'gmp' : 'dsc';

interface Brand {
  id: BrandId;
  name: string;
  /** Documents and header */ logo: string; mark: string;
  /** Primary color on PDFs (RGB) */ pdfColor: [number, number, number];
  /** Slab Cutters as a vendor option */ slabCutters: boolean;
  /** "Fab only, independent installer installs" as an option */ installer: boolean;
  /** The vendor price list is the selling price (no markup on that work) */ listPrices: boolean;
  /** Where this edition's data is kept */ dbName: string; storeKey: string; cloudTable: string; prefix: string;
}

export const BRAND: Brand = BRAND_ID === 'gmp'
  ? { id: 'gmp', name: 'Granite & Marble Pro', logo: gmp.LOGO, mark: gmp.MARK, pdfColor: [68, 84, 106], slabCutters: false, listPrices: true, installer: false,
      dbName: 'gmp-app', storeKey: 'gmp-app:v2', cloudTable: 'gmp_records', prefix: 'gmp' }
  : { id: 'dsc', name: 'Divine Stone Concepts', logo: dsc.LOGO, mark: dsc.MARK, pdfColor: [5, 150, 105], slabCutters: true, listPrices: false, installer: true,
      dbName: 'divine-stone', storeKey: 'divine-stone:v2', cloudTable: 'dsc_records', prefix: 'dsc' };

export const LOGO = BRAND.logo;
export const MARK = BRAND.mark;
