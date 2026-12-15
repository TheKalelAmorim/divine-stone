// The client document as a one-page (letter) PDF, drawn from the same DocModel as the preview.
import { jsPDF } from 'jspdf';
import { BRAND } from '../brand';
import { DocModel, PAYMENT_METHODS, VALID_DAYS } from './doc';

const INK: [number, number, number] = [15, 23, 42], MUTED: [number, number, number] = [100, 116, 139];
const LINE: [number, number, number] = [226, 232, 240], MINT: [number, number, number] = BRAND.pdfColor;
const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

function imgSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise(res => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res({ w: 1, h: 1 }); i.src = url; });
}

export async function buildPdf(d: DocModel, drawing: { url: string; w: number; h: number } | null): Promise<Blob> {
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = 612, H = 792, M = 50, R = W - M;
  let y = M;
  const text = (t: string, x: number, yy: number, o: { size?: number; bold?: boolean; color?: [number, number, number]; align?: 'left' | 'right' | 'center' } = {}) => {
    pdf.setFont('helvetica', o.bold ? 'bold' : 'normal'); pdf.setFontSize(o.size ?? 10); pdf.setTextColor(...(o.color ?? INK));
    pdf.text(t, x, yy, { align: o.align ?? 'left' });
  };
  const rule = (yy: number, c = LINE, w = 0.8) => { pdf.setDrawColor(...c); pdf.setLineWidth(w); pdf.line(M, yy, R, yy); };

  // --- header: logo / company on the left, document title on the right
  let left = y;
  if (d.company.logo) {
    const s = await imgSize(d.company.logo), h = 72, w = Math.min(180, (s.w / s.h) * h);
    pdf.addImage(d.company.logo, /^data:image\/png/i.test(d.company.logo) ? 'PNG' : 'JPEG', M, y - 8, w, w / (s.w / s.h));
    left = y - 8 + w / (s.w / s.h) + 14;
  } else { text(d.company.name.toUpperCase(), M, y + 6, { size: 15, bold: true }); left = y + 24; }
  [d.company.phone, d.company.email, d.company.address].filter(Boolean).forEach(t => { text(t, M, left, { size: 9, color: MUTED }); left += 12; });
  text(d.title.toUpperCase(), R, y + 6, { size: 20, bold: true, color: MINT, align: 'right' });
  let ry = y + 24;
  if (d.no) { text(d.no, R, ry, { size: 10, align: 'right' }); ry += 13; }
  text(d.date, R, ry, { size: 10, color: MUTED, align: 'right' }); ry += 13;
  if (d.kind === 'quote') { text(`Valid until ${d.validUntil}`, R, ry, { size: 9, color: MUTED, align: 'right' }); ry += 13; }
  y = Math.max(left, ry) + 12;
  rule(y, MINT, 1.6); y += 26;

  // --- client
  text(d.kind === 'invoice' ? 'BILL TO' : 'PREPARED FOR', M, y, { size: 8, bold: true, color: MUTED }); y += 15;
  if (d.job) { text(d.job, M, y, { size: 12, bold: true }); y += 15; }
  [d.client.name, d.client.phone, d.client.email, d.client.address].filter(Boolean).forEach(t => { text(t, M, y, { size: 10 }); y += 13; });
  if (d.stone) { y += 4; text(`Stone: ${d.stone}`, M, y, { size: 10, color: MUTED }); y += 13; }
  y += 14;

  if (d.kind !== 'layout') {
    // --- prices
    rule(y); y += 20;
    d.lines.forEach(l => { text(l.label, M, y, { size: 11 }); text(l.note ?? usd(l.amount), R, y, { size: 11, align: 'right', ...(l.note ? { color: MUTED } : {}) }); y += 22; });
    if (d.extras.length) {
      text('Extras', M, y, { size: 11 }); y += 18;
      d.extras.forEach(l => { text(l.label, M + 14, y, { size: 10, color: MUTED }); text(usd(l.amount), R, y, { size: 10, align: 'right' }); y += 16; });
      y += 6;
    }
    rule(y - 6, INK, 1); y += 14;
    text('Total', M, y, { size: 14, bold: true }); text(usd(d.total), R, y, { size: 14, bold: true, align: 'right' }); y += 28;

    // --- 50 / 50 payments
    pdf.setFillColor(236, 253, 245); pdf.roundedRect(M, y - 14, R - M, 50, 6, 6, 'F');
    const dep = d.kind === 'invoice' && d.depositPaid ? 'Deposit (50%) - received' : 'Deposit (50%) - due at signing';
    const bal = d.kind === 'invoice' && d.paidInFull ? 'Balance (50%) - received' : 'Balance (50%) - due at installation';
    text(dep, M + 12, y + 2, { size: 10 }); text(usd(d.deposit), R - 12, y + 2, { size: 10, align: 'right' });
    text(bal, M + 12, y + 22, { size: 10 }); text(usd(d.balance), R - 12, y + 22, { size: 10, align: 'right' });
    y += 54;
    if (d.kind === 'invoice') {
      const due = d.paidInFull ? 0 : d.depositPaid ? d.balance : d.total;
      text('Balance due', M, y, { size: 12, bold: true }); text(usd(due), R, y, { size: 12, bold: true, align: 'right' }); y += 22;
    }
    text(`We accept ${PAYMENT_METHODS}.`, M, y, { size: 9, color: MUTED }); y += 13;
    if (d.kind === 'quote') { text(`This quote is valid for ${VALID_DAYS} days.`, M, y, { size: 9, color: MUTED }); y += 13; }
    y += 10;
  }

  // --- drawing (layout sheet: the main thing; quote / invoice: when asked for)
  const sign = d.kind === 'quote' || d.kind === 'layout';
  if (drawing && d.withLayout) {
    const room = H - M - y - (sign ? 60 : 10);
    if (room < 160) { pdf.addPage(); y = M; }
    const avail = (room < 160 ? H - 2 * M - (sign ? 60 : 10) : room);
    const k = Math.min((R - M) / drawing.w, avail / drawing.h);
    const w = drawing.w * k, h = drawing.h * k;
    pdf.addImage(drawing.url, 'PNG', M + (R - M - w) / 2, y, w, h);
    y += h + 8;
    if (d.kind === 'layout') { text('Heavy line: finished edge   Dashed: mitered edge   Thin: wall / unfinished', M, y + 4, { size: 8, color: MUTED }); y += 16; }
  }

  // --- signature
  if (sign) {
    const sy = Math.max(y + 34, d.kind === 'layout' ? H - M - 10 : y + 34);
    pdf.setDrawColor(...INK); pdf.setLineWidth(0.6);
    pdf.line(M, sy, M + 250, sy); pdf.line(R - 140, sy, R, sy);
    text(d.kind === 'layout' ? 'Layout approved by' : 'Accepted by', M, sy + 12, { size: 8, color: MUTED });
    text('Date', R - 140, sy + 12, { size: 8, color: MUTED });
  }
  return pdf.output('blob');
}
