// What goes on a client document (quote, invoice, layout sheet): only what the client needs.
// No square feet, linear feet, vendor names, costs or markup. Built once, drawn twice: on screen
// (DocPreview) and as a PDF (pdf.ts), so the two always match.
import { Client, Job, Settings, THICKNESS_LABEL, jobThickness } from '../types';
import { quoteFor } from '../lib/pricingEngine';
import { LOGO } from '../brand';

export type DocKind = 'quote' | 'invoice' | 'layout';
export const DOC_TITLE: Record<DocKind, string> = { quote: 'Quote', invoice: 'Invoice', layout: 'Layout' };
export const COMPANY = 'Divine Stone Concepts';
export const PAYMENT_METHODS = 'Zelle, check, card or cash';
export const VALID_DAYS = 30;

export interface DocLine { label: string; amount: number; /** shown instead of the amount */ note?: string }
export interface DocModel {
  kind: DocKind; title: string; no: string; date: string; validUntil: string;
  company: { name: string; phone: string; email: string; address: string; logo?: string };
  job: string; client: { name: string; phone: string; email: string; address: string };
  stone: string;
  lines: DocLine[]; extras: DocLine[]; total: number;
  deposit: number; balance: number; depositPaid: boolean; paidInFull: boolean;
  withLayout: boolean;
}

const fmtDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildDoc(kind: DocKind, job: Job, client: Client | undefined, s: Settings, opts: { withLayout: boolean; today?: Date }): DocModel {
  const q = quoteFor(job, s);
  const mat = s.materials.find(m => m.id === job.pricing.materialId) ?? s.materials[0];
  const stone = mat ? `${mat.name}, ${THICKNESS_LABEL[jobThickness(mat, job.pricing.thicknessMm)]}` : '';
  // Client lines: material, fabrication (& installation), installation. Extras listed under them.
  // An extra marked not-for-the-client is folded into fabrication, so the lines add up to the total.
  const isMain = (k: string) => k === 'material' || k === 'fabrication' || k === 'installer';
  const hidden = q.lines.filter(l => !isMain(l.key) && !l.clientVisible).reduce((a, l) => a + l.price, 0);
  const lines: DocLine[] = q.lines.filter(l => isMain(l.key)).map(l => ({
    label: l.key === 'material' ? `Material: ${stone} · ${q.slabsShown} slab${q.slabsShown === 1 ? '' : 's'}` : l.label,
    amount: r2(l.price + (l.key === 'fabrication' ? hidden : 0)),
    ...(l.note ? { note: l.note } : {}),
  }));
  const extras = q.lines.filter(l => !isMain(l.key) && l.clientVisible && l.price).map(l => ({ label: l.label, amount: l.price }));
  const total = q.totalPrice, deposit = r2(total / 2);
  const today = opts.today ?? new Date(), valid = new Date(today); valid.setDate(valid.getDate() + VALID_DAYS);
  const b = s.business;
  const no = String(job.docNo ?? '');
  return {
    kind, title: DOC_TITLE[kind], no: no ? (kind === 'invoice' ? 'INV-' : kind === 'quote' ? 'Q-' : 'L-') + no : '',
    date: fmtDate(today), validUntil: fmtDate(valid),
    company: { name: COMPANY, phone: b?.phone ?? '', email: b?.email ?? '', address: b?.address ?? '', logo: b?.logo || LOGO },
    job: job.title, client: { name: client?.name ?? '', phone: client?.phone ?? '', email: client?.email ?? '', address: client?.address ?? '' },
    stone, lines, extras, total, deposit, balance: r2(total - deposit),
    depositPaid: job.status === 'Deposit Paid' || job.status === 'Paid in Full', paidInFull: job.status === 'Paid in Full',
    withLayout: kind === 'layout' || opts.withLayout,
  };
}

/** File name for the PDF: "Quote Q-1001 - Hernandez kitchen.pdf" */
export const docFileName = (d: DocModel) => `${d.title}${d.no ? ' ' + d.no : ''} - ${d.job || d.client.name || 'job'}`.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.pdf';
