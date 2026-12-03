import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

// jsPDF pulls in html2canvas / DOMPurify / canvg for its HTML and SVG features; the PDFs here are
// drawn directly, so those are replaced with an empty module to keep the single-file app small.
const empty = fileURLToPath(new URL('./src/stubs/empty.ts', import.meta.url));
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  resolve: { alias: { html2canvas: empty, dompurify: empty, canvg: empty } },
});
