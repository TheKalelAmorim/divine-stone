// Colors per edition. Divine Stone Concepts is emerald (CLAUDE.md). The Granite & Marble Pro
// edition swaps every emerald for the slate blue of the GMP logo, at build time, in the app, the
// drawing tool and the PDFs (see vite.config.ts and tailwind.config.js).
export const brandId = () => (process.env.VITE_BRAND === 'gmp' ? 'gmp' : 'dsc');

export const PALETTES = {
  dsc: { 50: '#ECFDF5', 300: '#6EE7B7', 500: '#10B981', 600: '#059669', 700: '#047857', 800: '#065F46' },
  gmp: { 50: '#EEF2F6', 300: '#A3B1C4', 500: '#5B6E87', 600: '#44546A', 700: '#36445A', 800: '#2A3647' },
};

/** Emerald → GMP slate blue, for colors written straight into the code (hex or rgb triples). */
const SWAP = [
  ['#10B981', '#5B6E87'], ['#059669', '#44546A'], ['#047857', '#36445A'], ['#065F46', '#2A3647'],
  ['#ECFDF5', '#EEF2F6'], ['#6EE7B7', '#A3B1C4'], ['#A7F3D0', '#C3CEDB'], ['#D1FAE5', '#DDE4ED'],
  ['16,185,129', '91,110,135'], ['5,150,105', '68,84,106'], ['236,253,245', '238,242,246'], ['4,120,87', '54,68,90'],
];
const RE = new RegExp(SWAP.map(([a]) => a.startsWith('#') ? a + '(?![0-9a-f])' : a.replace(/,/g, ',\\s*')).join('|'), 'gi');
const norm = s => s.replace(/\s+/g, '').toUpperCase();
const MAP = new Map(SWAP.map(([a, b]) => [norm(a), b]));

export function recolor(code) {
  return code.replace(RE, m => MAP.get(norm(m)) ?? m);
}
