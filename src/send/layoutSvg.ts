// The countertop drawing for the client: each piece's outline with its dimensions, finished edges
// drawn heavier, mitered edges dashed, and cutouts. An SVG string, so the same picture goes on
// screen and (rasterized) into the PDF.
import type { R3Piece } from '../dsc/bridge';

interface P { x: number; y: number }

/** 96.5 -> 96 1/2"  (to the nearest 1/16") */
export function fmtIn(v: number): string {
  const n = Math.round(v * 16), whole = Math.floor(n / 16);
  let f = n % 16, d = 16;
  if (!f) return `${whole}"`;
  while (f % 2 === 0) { f /= 2; d /= 2; }
  return `${whole ? whole + ' ' : ''}${f}/${d}"`;
}
function inside(p: P, pts: P[]) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const edgeKind = (raw: unknown) => raw === 'finished' || raw === true ? 'finished' : raw === 'mitered' ? 'mitered' : raw === 'appliance' ? 'appliance' : 'unfinished';

export function hasDrawing(pieces: R3Piece[] | undefined) { return !!pieces && pieces.some(p => p.pts && p.pts.length > 2); }

export function layoutSvg(all: R3Piece[], opts: { width?: number; height?: number } = {}): string {
  const pieces = all.filter(p => p.pts && p.pts.length > 2);
  if (!pieces.length) return '';
  const pts = pieces.flatMap(p => p.pts);
  const minX = Math.min(...pts.map(p => p.x)), maxX = Math.max(...pts.map(p => p.x));
  const minY = Math.min(...pts.map(p => p.y)), maxY = Math.max(...pts.map(p => p.y));
  const span = Math.max(maxX - minX, maxY - minY, 24);
  const fs = Math.max(2.2, span / 42), pad = fs * 3.2, sw = span / 380;
  const vx = minX - pad, vy = minY - pad, vw = maxX - minX + pad * 2, vh = maxY - minY + pad * 2;
  const out: string[] = [];
  pieces.forEach(pc => {
    const P = pc.pts, n = P.length;
    out.push(`<polygon points="${P.map(q => `${q.x},${q.y}`).join(' ')}" fill="#F8FAFC" stroke="none"/>`);
    // cutouts
    (pc.cutouts || []).forEach(co => {
      const w = co.w || 30, d = co.d || 18, ang = ((co.ang || 0) * 180) / Math.PI;
      const shape = co.shape === 'oval' || co.shape === 'round'
        ? `<ellipse cx="0" cy="0" rx="${w / 2}" ry="${d / 2}"/>`
        : `<rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" rx="${Math.min(co.r || 0, w / 2, d / 2)}"/>`;
      const cook = co.type === 'coCook';
      out.push(`<g transform="translate(${co.x} ${co.y}) rotate(${ang})" fill="${cook ? '#E2E8F0' : '#fff'}" stroke="#64748B" stroke-width="${sw}">${shape}</g>`);
    });
    // edges, with their length outside each one
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y);
      const k = edgeKind(pc.edged?.[i]);
      const w = k === 'finished' || k === 'mitered' ? sw * 3.2 : sw * 1.3;
      const dash = k === 'mitered' ? ` stroke-dasharray="${sw * 6} ${sw * 3}"` : '';
      out.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#0F172A" stroke-width="${w}" stroke-linecap="round"${dash}/>`);
      if (L < 3) continue;
      let nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (inside({ x: m.x + nx * 0.5, y: m.y + ny * 0.5 }, P)) { nx = -nx; ny = -ny; }
      const off = fs * 1.05;
      let rot = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      if (rot > 90) rot -= 180; if (rot <= -90) rot += 180;
      const tx = m.x + nx * off, ty = m.y + ny * off;
      out.push(`<text x="${tx}" y="${ty}" transform="rotate(${rot} ${tx} ${ty})" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="#0F172A" font-family="Helvetica, Arial, sans-serif" font-weight="600">${fmtIn(L)}</text>`);
    }
    // piece name in the middle
    const c = { x: P.reduce((t, q) => t + q.x, 0) / n, y: P.reduce((t, q) => t + q.y, 0) / n };
    if (pc.name) out.push(`<text x="${c.x}" y="${c.y}" font-size="${fs * 0.85}" text-anchor="middle" dominant-baseline="central" fill="#64748B" font-family="Helvetica, Arial, sans-serif">${esc(pc.name)}</text>`);
  });
  const size = opts.width ? ` width="${opts.width}" height="${opts.height ?? Math.round((opts.width * vh) / vw)}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}"${size} preserveAspectRatio="xMidYMid meet">${out.join('')}</svg>`;
}

/** The drawing as a PNG (for the PDF), w px wide. */
export function layoutPng(pieces: R3Piece[], w = 1800): Promise<{ url: string; w: number; h: number } | null> {
  const svg = layoutSvg(pieces);
  if (!svg) return Promise.resolve(null);
  const vb = svg.match(/viewBox="([^"]+)"/)![1].split(' ').map(Number), h = Math.round((w * vb[3]) / vb[2]);
  return new Promise(res => {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
      res({ url: c.toDataURL('image/png'), w, h });
    };
    im.onerror = () => res(null);
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', `<svg width="${w}" height="${h}" `));
  });
}
