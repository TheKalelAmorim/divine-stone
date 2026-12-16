import { PALETTES, brandId } from './brand-colors.mjs';

// "mint" is the accent: emerald for Divine Stone Concepts, slate blue for the GMP edition.
export default {
  content: ['./index.html', './studio.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {
    colors: { mint: PALETTES[brandId()], canvas: '#F8FAFC', ink: '#0F172A', line: '#E2E8F0' },
    fontFamily: { display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'] },
  } },
};
