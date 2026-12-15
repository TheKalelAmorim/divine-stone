// Send: Quote · Invoice · Layout. A live preview of exactly what the client gets, then Share PDF
// (the iPhone share sheet: Messages, Mail, WhatsApp, Files, Print).
import { useEffect, useMemo, useState } from 'react';
import { Client, Job, JobStatus, Settings } from '../types';
import { Card, Label, Segmented, Toggle, money } from '../ui';
import { statusPatch } from '../lib/quotes';
import { buildDoc, docFileName, DocKind, DocModel, PAYMENT_METHODS, VALID_DAYS } from './doc';
import { hasDrawing, layoutPng, layoutSvg } from './layoutSvg';

const STATUSES: JobStatus[] = ['Draft', 'Sent', 'Approved', 'Deposit Paid', 'Paid in Full', 'Overdue'];

export function SendTab({ job, client, settings, save, setSettings }: {
  job: Job; client?: Client; settings: Settings; save: (p: Partial<Job>) => void; setSettings: (s: Settings) => void;
}) {
  const approved = ['Approved', 'Deposit Paid', 'Paid in Full', 'Overdue'].includes(job.status);
  const [kind, setKind] = useState<DocKind>(approved ? 'invoice' : 'quote');
  const [withLayout, setWithLayout] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const pieces = job.dsc?.render3d?.pieces;
  const drawn = hasDrawing(pieces);

  // A quote / invoice number the first time the job is sent (one number per job: Q-1001, INV-1001).
  useEffect(() => {
    if (job.docNo) return;
    const no = settings.nextDocNo ?? 1001;
    setSettings({ ...settings, nextDocNo: no + 1 });
    save({ docNo: no });
  }, [job.docNo]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = useMemo(() => buildDoc(kind, job, client, settings, { withLayout: withLayout && drawn }), [kind, job, client, settings, withLayout, drawn]);
  const svg = useMemo(() => (d.withLayout && pieces ? layoutSvg(pieces) : ''), [d.withLayout, pieces]);

  async function share() {
    setBusy(true); setNote('');
    try {
      const { buildPdf } = await import('./pdf');
      const img = d.withLayout && pieces ? await layoutPng(pieces) : null;
      const blob = await buildPdf(d, img);
      const name = docFileName(d), file = new File([blob], name, { type: 'application/pdf' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try { await nav.share({ files: [file], title: name }); } catch (e) { if ((e as Error).name === 'AbortError') return; throw e; }
      } else {
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        setNote('Saved as ' + name);
      }
      if (kind === 'quote' && job.status === 'Draft') save(statusPatch(job, 'Sent'));
    } catch (e) {
      setNote("Couldn't make the PDF: " + ((e as Error).message || e));
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Card className="space-y-3">
        <Segmented value={kind} onChange={setKind} options={[{ v: 'quote', label: 'Quote' }, { v: 'invoice', label: 'Invoice' }, { v: 'layout', label: 'Layout' }]} />
        {kind !== 'layout' && (
          drawn ? <Toggle on={withLayout} onChange={setWithLayout} label="Include layout drawing" />
            : <p className="text-xs text-slate-500">Draw the countertops to add a layout drawing.</p>
        )}
        <button onClick={share} disabled={busy || (kind === 'layout' && !drawn)}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-mint-600 px-4 font-semibold text-white active:bg-mint-700 disabled:opacity-50">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
          {busy ? 'Making PDF…' : `Share ${d.title} PDF`}
        </button>
        {note && <p className="text-sm text-slate-600">{note}</p>}
      </Card>

      <DocPreview d={d} svg={svg} />

      <Card className="space-y-3">
        <Label>Status</Label>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map(s => (
            <button key={s} onClick={() => save(statusPatch(job, s))} className={`min-h-[44px] rounded-full px-3 text-sm ${job.status === s ? 'bg-mint-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{s}</button>
          ))}
        </div>
        <p className="text-xs text-slate-500">Invoices show the deposit as received once the job is Deposit Paid.</p>
      </Card>
    </div>
  );
}

/** The page as the client will see it (same content as the PDF). */
export function DocPreview({ d, svg }: { d: DocModel; svg: string }) {
  const m = (n: number) => money(n, true);
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white p-5 text-[13px] leading-snug text-ink shadow-sm sm:p-8" aria-label={`${d.title} preview`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {d.company.logo ? <img src={d.company.logo} alt={d.company.name} className="mb-1 h-16 w-auto max-w-[180px] object-contain" />
            : <div className="font-display text-base font-bold uppercase tracking-wide">{d.company.name}</div>}
          {[d.company.phone, d.company.email, d.company.address].filter(Boolean).map(t => <div key={t} className="text-xs text-slate-500">{t}</div>)}
        </div>
        <div className="shrink-0 text-right">
          <div className="font-display text-xl font-bold uppercase text-mint-600">{d.title}</div>
          {d.no && <div>{d.no}</div>}
          <div className="text-slate-500">{d.date}</div>
          {d.kind === 'quote' && <div className="text-xs text-slate-500">Valid until {d.validUntil}</div>}
        </div>
      </div>
      <div className="my-4 h-0.5 bg-mint-600" />
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{d.kind === 'invoice' ? 'Bill to' : 'Prepared for'}</div>
      {d.job && <div className="mt-1 text-[15px] font-semibold">{d.job}</div>}
      {[d.client.name, d.client.phone, d.client.email, d.client.address].filter(Boolean).map(t => <div key={t}>{t}</div>)}
      {d.stone && <div className="mt-1 text-slate-500">Stone: {d.stone}</div>}

      {d.kind !== 'layout' && (
        <div className="mt-5">
          <div className="divide-y divide-line border-y border-line">
            {d.lines.map(l => <div key={l.label} className="flex justify-between gap-3 py-2.5"><span>{l.label}</span>{l.note ? <span className="shrink-0 text-slate-500">{l.note}</span> : <span className="tabular-nums">{m(l.amount)}</span>}</div>)}
            {d.extras.length > 0 && (
              <div className="py-2.5">
                <div>Extras</div>
                {d.extras.map(l => <div key={l.label} className="flex justify-between gap-3 pl-3 pt-1 text-slate-500"><span>{l.label}</span><span className="tabular-nums">{m(l.amount)}</span></div>)}
              </div>
            )}
          </div>
          <div className="flex justify-between py-3 font-display text-lg font-bold"><span>Total</span><span className="tabular-nums">{m(d.total)}</span></div>
          <div className="space-y-1 rounded-xl bg-mint-50 px-3 py-2.5">
            <div className="flex justify-between gap-3"><span>Deposit (50%) · {d.kind === 'invoice' && d.depositPaid ? 'received ✓' : 'due at signing'}</span><span className="tabular-nums">{m(d.deposit)}</span></div>
            <div className="flex justify-between gap-3"><span>Balance (50%) · {d.kind === 'invoice' && d.paidInFull ? 'received ✓' : 'due at installation'}</span><span className="tabular-nums">{m(d.balance)}</span></div>
          </div>
          {d.kind === 'invoice' && (
            <div className="flex justify-between pt-3 font-semibold"><span>Balance due</span><span className="tabular-nums">{m(d.paidInFull ? 0 : d.depositPaid ? d.balance : d.total)}</span></div>
          )}
          <p className="mt-3 text-xs text-slate-500">We accept {PAYMENT_METHODS}.{d.kind === 'quote' ? ` This quote is valid for ${VALID_DAYS} days.` : ''}</p>
        </div>
      )}

      {svg && <div className="mt-4 w-full [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />}
      {d.kind === 'layout' && svg && <p className="mt-1 text-[11px] text-slate-500">Heavy line: finished edge · Dashed: mitered edge · Thin: wall / unfinished</p>}
      {d.kind === 'layout' && !svg && <p className="mt-6 text-center text-slate-400">No drawing yet</p>}

      {(d.kind === 'quote' || d.kind === 'layout') && (
        <div className="mt-8 flex gap-6 text-[11px] text-slate-500">
          <div className="flex-1 border-t border-ink pt-1">{d.kind === 'layout' ? 'Layout approved by' : 'Accepted by'}</div>
          <div className="w-28 border-t border-ink pt-1">Date</div>
        </div>
      )}
    </div>
  );
}
