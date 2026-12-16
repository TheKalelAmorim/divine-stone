import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { brandId, recolor, PALETTES } from './brand-colors.mjs';
import { ICON as GMP_ICON } from './src/brand-gmp';

// The Granite & Marble Pro edition (npm run build:gmp): GMP name, icon and colors.
function gmpEdition(): Plugin {
  return {
    name: 'gmp-edition', enforce: 'post',
    transform(code, id) { return /\.(tsx?|jsx?|css|html|mjs)(\?|$)|\?raw/.test(id) && !id.includes('node_modules') ? { code: recolor(code), map: null } : null; },
    transformIndexHtml(html) {
      return recolor(html)
        .replace(/<title>[^<]*<\/title>/, '<title>Granite &amp; Marble Pro</title>')
        .replace(/(<link rel="(?:apple-touch-icon|icon)" href=")[^"]*/g, '$1' + GMP_ICON)
        .replace(/(<meta name="theme-color" content=")[^"]*/, '$1' + PALETTES.gmp[600]);
    },
  };
}

// jsPDF pulls in html2canvas / DOMPurify / canvg for its HTML and SVG features; the PDFs here are
// drawn directly, so those are replaced with an empty module to keep the single-file app small.
const empty = fileURLToPath(new URL('./src/stubs/empty.ts', import.meta.url));
// Countertop studio (npm run build:studio): the drawing + 3D tools on their own page, from studio.html.
const studio = process.env.VITE_APP === 'studio';
export default defineConfig({
  plugins: [react(), viteSingleFile(), ...(brandId() === 'gmp' && !studio ? [gmpEdition()] : [])],
  build: studio ? { outDir: 'dist-studio', rollupOptions: { input: 'studio.html' } } : brandId() === 'gmp' ? { outDir: 'dist-gmp' } : undefined,
  resolve: { alias: { html2canvas: empty, dompurify: empty, canvg: empty } },
});
