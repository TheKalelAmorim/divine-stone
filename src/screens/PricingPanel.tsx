import { Job, Settings, Pricing, AncillaryLine } from '../types';
import { quoteFor } from '../pricing';
import { uid } from '../seed';
import { Card, Label, Segmented, Toggle, NumInput, MarkupInput, Btn, money } from '../ui';

const PRESETS = ['Tear-out / removal', 'Bar-to-peninsula cutdown', 'Drywall work', 'Electrical work', 'Plumbing disconnect / reconnect', 'Custom item'];

export function PricingPanel({ job, settings, onChange }: { job: Job; settings: Settings; onChange: (p: Pricing) => void }) {
  const pr = job.pricing;
  const set = (patch: Partial<Pricing>) => onChange({ ...pr, ...patch });
  const q = quoteFor(job, settings, pr);
  const mat = settings.materials.find(m => m.id === pr.materialId) ?? settings.materials[0];
  const combos: [Pricing['vendor'], boolean][] = [['A', false], ['A', true], ['B', false], ['B', true]];
  const compare = combos.map(([vendor, fabOnly]) => ({ vendor, fabOnly, q: quoteFor(job, settings, { ...pr, vendor, fabOnly }) }));
  const lowest = Math.min(...compare.map(x => x.q.totalCost));
  const setLine = (l: AncillaryLine) => set({ ancillary: pr.ancillary.map(x => (x.id === l.id ? l : x)) });
  const markupRows: [keyof Pricing['markups'], string][] = [['material', 'Material / slab markup'], ['fabrication', 'Fabrication']];
  if (pr.fabOnly) markupRows.push(['installer', 'Installer labor']);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0 space-y-4">
        <Card className="space-y-3">
          <Label>Fabricator</Label>
          <Segmented value={pr.vendor} options={[{ v: 'A', label: settings.vendorA.name }, { v: 'B', label: settings.vendorB.name }]} onChange={vendor => set({ vendor })} />
          <Toggle on={pr.fabOnly} onChange={fabOnly => set({ fabOnly })} label="Vendor fab only"
            hint={`Send installation to ${settings.installer.name} (${money(settings.installer.installRate)}/sq ft)`} />
          {pr.fabOnly && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <Toggle on={pr.includeTearOut} onChange={includeTearOut => set({ includeTearOut })} label="Include tear-out"
                hint={`${money(settings.installer.tearOutRate)}/sq ft of existing top removed`} />
              {pr.includeTearOut && (
                <div>
                  <Label>Existing sq ft to remove</Label>
                  <NumInput id="tearout-sqft" value={pr.tearOutSqFt ?? Number(q.installSqFt.toFixed(1))} suffix="sq ft" onChange={tearOutSqFt => set({ tearOutSqFt })} />
                </div>
              )}
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <Label>Material</Label>
          <select id="material" value={pr.materialId} onChange={e => set({ materialId: e.target.value, slabOverride: null })}
            className="w-full rounded-xl border border-line bg-white px-3 py-2.5">
            {settings.materials.map(m => <option key={m.id} value={m.id}>{m.name} · {m.tier} · {money(m.slabCost)}/slab</option>)}
          </select>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Label>Slabs</Label>
              <NumInput id="slabs" value={q.slabs} suffix={pr.slabOverride == null ? 'auto' : 'set'} onChange={n => set({ slabOverride: Math.round(n) })} />
            </div>
            {pr.slabOverride != null && <Btn onClick={() => set({ slabOverride: null })}>Auto</Btn>}
          </div>
          {job.dsc && job.dsc.packedSlabs > 0 && job.dsc.packedSlabs !== q.slabs && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-mint-50 p-3 text-sm">
              <span>Your slab layout packs into <b>{job.dsc.packedSlabs}</b> slab{job.dsc.packedSlabs === 1 ? '' : 's'} ({job.dsc.slabSize[0]}″ × {job.dsc.slabSize[1]}″)</span>
              <Btn onClick={() => set({ slabOverride: job.dsc!.packedSlabs })}>Use</Btn>
            </div>
          )}
          <p className="text-xs text-slate-500">
            Auto uses {q.takeoff.totalSqFt.toFixed(1)} sq ft + {Math.round(settings.wasteFactor * 100)}% waste on a {mat.slabW}″ × {mat.slabH}″ slab.
          </p>
        </Card>

        <Card className="space-y-4">
          <Label>Your markup</Label>
          {markupRows.map(([k, l]) => (
            <div key={k}>
              <div className="mb-1 text-sm font-medium">{l}</div>
              <MarkupInput m={pr.markups[k]} onChange={m => set({ markups: { ...pr.markups, [k]: m } })} />
            </div>
          ))}
        </Card>

        <Card className="space-y-3">
          <Label>Extra work</Label>
          {pr.ancillary.map(l => (
            <div key={l.id} className="space-y-2 rounded-xl border border-line p-3">
              <div className="flex gap-2">
                <input value={l.label} onChange={e => setLine({ ...l, label: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 font-medium" />
                <button aria-label="Remove line" className="rounded-lg px-3 text-red-600" onClick={() => set({ ancillary: pr.ancillary.filter(x => x.id !== l.id) })}>✕</button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div><div className="mb-1 text-xs text-slate-500">Your cost</div><NumInput value={l.cost} prefix="$" onChange={cost => setLine({ ...l, cost })} /></div>
                <div><div className="mb-1 text-xs text-slate-500">Markup</div><MarkupInput m={l.markup} onChange={markup => setLine({ ...l, markup })} /></div>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {PRESETS.map(p => (
              <button key={p} className="rounded-full border border-dashed border-mint-500 px-3 py-1.5 text-sm text-mint-700"
                onClick={() => set({ ancillary: [...pr.ancillary, { id: uid(), label: p, cost: 0, markup: { mode: 'pct', value: settings.defaultMarkupPct }, clientVisible: true }] })}>
                + {p}
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <Card className="border-slate-900 bg-slate-900 text-white">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-mint-300">Job summary</span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">Internal only</span>
          </div>
          <div className="font-display text-3xl font-semibold tabular-nums">{money(q.totalPrice)}</div>
          <div className="text-sm text-slate-400">Client price from vendor cost + your markup</div>
          {job.dsc && job.dsc.clientTotal > 0 && (
            <div className="mt-3 flex justify-between rounded-lg bg-white/10 px-3 py-2 text-sm">
              <span className="text-slate-300">DSC Quoting total</span>
              <span className="tabular-nums font-semibold">{money(job.dsc.clientTotal, true)}</span>
            </div>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
            <div><div className="font-semibold tabular-nums">{money(q.totalCost)}</div><div className="text-xs text-slate-400">Job cost</div></div>
            <div><div className="font-semibold tabular-nums text-mint-300">{money(q.profit)}</div><div className="text-xs text-slate-400">Net profit</div></div>
            <div>
              <div className={`font-semibold tabular-nums ${q.marginPct < 20 ? 'text-amber-300' : 'text-mint-300'}`}>{q.marginPct.toFixed(1)}%</div>
              <div className="text-xs text-slate-400">Gross margin</div>
            </div>
          </div>
        </Card>

        <Card>
          <Label>Line items</Label>
          <div className="divide-y divide-line text-sm">
            <div className="flex justify-between pb-1.5 text-xs text-slate-400"><span>Item</span><span>Cost → Price</span></div>
            {q.lines.map(l => (
              <details key={l.key} className="py-2">
                <summary className="flex cursor-pointer list-none justify-between gap-2">
                  <span className="min-w-0">{l.label}</span>
                  <span className="shrink-0 tabular-nums"><span className="text-slate-400">{money(l.cost)}</span> → <b>{money(l.price)}</b></span>
                </summary>
                {l.detail.length > 0 && <ul className="mt-1 space-y-0.5 pl-2 text-xs capitalize text-slate-500">{l.detail.map((d, i) => <li key={i}>{d}</li>)}</ul>}
              </details>
            ))}
          </div>
        </Card>

        <Card>
          <Label>Vendor comparison (your cost)</Label>
          <div className="space-y-1.5 text-sm">
            {compare.map(c => {
              const cur = c.vendor === pr.vendor && c.fabOnly === pr.fabOnly;
              return (
                <button key={c.vendor + String(c.fabOnly)} onClick={() => set({ vendor: c.vendor, fabOnly: c.fabOnly })}
                  className={`flex w-full justify-between rounded-lg px-2 py-1.5 ${cur ? 'bg-mint-50 font-semibold text-mint-800' : ''}`}>
                  <span>Vendor {c.vendor} · {c.fabOnly ? 'fab + our installer' : 'fab + install'}</span>
                  <span className="tabular-nums">{money(c.q.totalCost)}{c.q.totalCost === lowest && <span className="ml-1.5 text-xs text-mint-700">lowest</span>}</span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
