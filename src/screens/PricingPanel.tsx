import { useState } from 'react';
import { BRAND } from '../brand';
import { Job, Settings, Pricing, AncillaryLine, Markup, THICKNESS_LABEL, ThicknessMm, thicknessOptions, jobThickness } from '../types';
import { quoteFor, jobSlabs, gmpMeasuredSqFt } from '../lib/pricingEngine';
import { uid } from '../seed';
import { Card, Label, Toggle, NumInput, MarkupInput, Btn, Segmented, money } from '../ui';

const PRESETS = ['Bar-to-Peninsula Cutdown', 'Drywall Repair', 'Electrical Rerouting', 'Plumbing Disconnect/Reconnect', 'Custom Misc'];
const sameMarkup = (a: Markup, b: Markup) => a.mode === b.mode && a.value === b.value;

export function PricingPanel({ job, settings, onChange }: { job: Job; settings: Settings; onChange: (p: Pricing) => void }) {
  const pr = job.pricing;
  const set = (patch: Partial<Pricing>) => onChange({ ...pr, ...patch });
  const q = quoteFor(job, settings, pr);
  const mat = settings.materials.find(m => m.id === pr.materialId) ?? settings.materials[0];

  const { material: mm, fabrication: mf, installer: mi } = pr.markups;
  const uniform = mm.mode === 'pct' && (BRAND.listPrices || sameMarkup(mm, mf)) && sameMarkup(mm, mi);
  const [customMarkup, setCustomMarkup] = useState(!uniform);
  const [editMaterial, setEditMaterial] = useState(false);
  const [addingExtra, setAddingExtra] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [showSinks, setShowSinks] = useState(false);
  const addOns = pr.addOns ?? { templateTransfer: false, veinMatch: false, rendering: false };
  const incMat = pr.includeMaterial !== false;
  const slabs = jobSlabs(job, pr);
  const g = pr.gmp ?? { removal: false, electric: false, plumbing: false, pureWhite: false, sinks: {} };
  const setG = (patch: Partial<typeof g>) => set({ gmp: { ...g, ...patch } });

  const options: { vendor: Pricing['vendor']; fabOnly: boolean; title: string; sub: string }[] = [
    { vendor: 'A', fabOnly: true, title: settings.vendorA.name, sub: `Cut + fab only · ${settings.installer.name} installs` },
    { vendor: 'B', fabOnly: false, title: settings.vendorB.name, sub: 'They fabricate + install' },
    { vendor: 'B', fabOnly: true, title: settings.vendorB.name, sub: `Fab only · ${settings.installer.name} installs` },
  ];
  const priced = options.filter(o => (BRAND.slabCutters || o.vendor !== 'A') && (BRAND.installer || !o.fabOnly)).map(o => ({ ...o, q: quoteFor(job, settings, { ...pr, vendor: o.vendor, fabOnly: o.fabOnly }) }));
  const best = Math.max(...priced.map(o => o.q.profit));

  const setLine = (l: AncillaryLine) => set({ ancillary: pr.ancillary.map(x => (x.id === l.id ? l : x)) });
  const markupRows: [keyof Pricing['markups'], string][] = [['material', 'Material / slabs'], ['fabrication', 'Fabrication'], ['installer', 'Installer labor']];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {/* The job's numbers live here (not on the drawing screens): client total, margin, profit */}
      <Card className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div>
          <div className="text-xs text-slate-500">Client total</div>
          <div id="quote-total" className="font-display text-2xl font-semibold tabular-nums">{money(q.totalPrice)}</div>
        </div>
        <div className={`rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums ${q.marginPct < 20 ? 'bg-amber-100 text-amber-800' : 'bg-mint-50 text-mint-700'}`}>{q.marginPct.toFixed(0)}% margin</div>
        <div className="text-sm text-slate-500 tabular-nums">{money(q.profit)} profit</div>
      </Card>
      {/* 1. Who builds it, and 2. the material (stone, who buys it, price per slab) */}
      <Card className="space-y-2">
        {priced.length > 1 && <Label>Who's building it</Label>}
        {priced.length > 1 && priced.map(o => {
          const on = o.vendor === pr.vendor && o.fabOnly === q.fabOnly;
          return (
            <button key={o.vendor + String(o.fabOnly)} onClick={() => set({ vendor: o.vendor, fabOnly: o.fabOnly })}
              className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${on ? 'border-mint-500 bg-mint-50 ring-1 ring-mint-500' : 'border-line bg-white'}`}>
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-mint-600' : 'border-slate-300'}`}>
                {on && <span className="h-2.5 w-2.5 rounded-full bg-mint-600" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{o.title}</span>
                <span className="block text-xs text-slate-500">{o.sub}</span>
              </span>
              <span className="text-right tabular-nums">
                <span className={`block font-semibold ${o.q.profit === best ? 'text-mint-700' : ''}`}>{money(o.q.profit)}</span>
                <span className="block text-xs text-slate-500">cost {money(o.q.totalCost)}</span>
              </span>
            </button>
          );
        })}
        {priced.length > 1 && <p className="text-xs text-slate-500">Right column is your profit at the current markup.</p>}
        {pr.vendor === 'A' && (
          <div className="space-y-1 rounded-xl bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-500">{settings.vendorA.name} add-ons</div>
            <Toggle on={!!addOns.templateTransfer} onChange={templateTransfer => set({ addOns: { ...addOns, templateTransfer } })} label="Template transfer"
              hint={`${money(settings.vendorA.templateTransfer)} per job`} />
            <Toggle on={!!addOns.veinMatch} onChange={veinMatch => set({ addOns: { ...addOns, veinMatch } })} label="Slab design / vein matching"
              hint={`${money(settings.vendorA.veinMatchPerSlab)} per slab × ${q.slabs}`} />
            <Toggle on={!!addOns.rendering} onChange={rendering => set({ addOns: { ...addOns, rendering } })} label="3D rendering of design"
              hint={`${money(settings.vendorA.renderingPerSlab)} per slab × ${q.slabs}`} />
          </div>
        )}
        {q.missingRates.length > 0 && (
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            No {pr.vendor === 'A' ? settings.vendorA.name : settings.vendorB.name} rate yet for: <b>{q.missingRates.join(', ')}</b>. Priced at $0. Add it under Rates.
          </div>
        )}
        {pr.vendor === 'B' && (
          <div className="space-y-1 rounded-xl bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-500">{settings.vendorB.name} options</div>
            <div className="flex items-center justify-between gap-3 py-1">
              <span className="min-w-0 text-sm">
                <span className="block font-medium">Square feet they charge</span>
                <span className="block text-xs text-slate-500">
                  {pr.gmpSqFt == null ? 'Measured like Moraware, rounded up' : `Typed in · measured: ${gmpMeasuredSqFt(q.takeoff)}`} · exact drawing {q.takeoff.totalSqFt.toFixed(1)}
                </span>
                {pr.gmpSqFt != null && <button className="min-h-[44px] text-xs font-medium text-mint-700" onClick={() => set({ gmpSqFt: null })}>Use measured ({gmpMeasuredSqFt(q.takeoff)})</button>}
              </span>
              <div className="w-32 shrink-0"><NumInput id="gmp-sqft" value={q.gmpSqFt} suffix="sq ft" onChange={n => set({ gmpSqFt: n })} /></div>
            </div>
            <Toggle on={g.pureWhite} onChange={pureWhite => setG({ pureWhite })} label="Pure White quartz price"
              hint={`${money(settings.vendorB.pureWhiteSqft)}/sq ft, fabrication + installation`} />
            <Toggle on={g.removal} onChange={removal => setG({ removal })} label="Removal & disposal" hint={money(settings.vendorB.removal)} />
            <Toggle on={g.electric} onChange={electric => setG({ electric })} label="Electrical move" hint={money(settings.vendorB.electric)} />
            <Toggle on={g.plumbing} onChange={plumbing => setG({ plumbing })} label="Plumbing hook-up" hint={money(settings.vendorB.plumbing)} />
            {(() => { const n = Object.values(g.sinks).reduce((a, x) => a + x, 0); return (
              <button className="flex min-h-[44px] w-full items-center justify-between text-left text-sm" onClick={() => setShowSinks(!showSinks)}>
                <span className="font-medium">Sinks they supply{n ? ` · ${n}` : ''} <span className="font-normal text-slate-500">(customer sinks: none)</span></span>
                <span className="text-mint-700">{showSinks ? 'Done' : n ? 'Change' : 'Add'}</span>
              </button>); })()}
            {settings.vendorB.sinks.filter(k => showSinks || (g.sinks[k.id] ?? 0) > 0).map(k => {
              const n = g.sinks[k.id] ?? 0, put = (v: number) => setG({ sinks: { ...g.sinks, [k.id]: Math.max(0, v) } });
              return (
                <div key={k.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1">{k.name} <span className="text-slate-500">· {money(k.price)}</span></span>
                  <button aria-label={`One less ${k.name}`} disabled={!n} onClick={() => put(n - 1)} className="h-11 w-11 rounded-lg border border-line bg-white text-lg disabled:opacity-40">−</button>
                  <span className="w-6 text-center tabular-nums">{n}</span>
                  <button aria-label={`One more ${k.name}`} onClick={() => put(n + 1)} className="h-11 w-11 rounded-lg border border-line bg-white text-lg">+</button>
                </div>
              );
            })}
          </div>
        )}
        {q.fabOnly && (
          <div className="space-y-2 rounded-xl bg-slate-50 p-3">
            <Toggle on={pr.includeTearOut} onChange={includeTearOut => set({ includeTearOut })} label="Include tear-out"
              hint={`${money(settings.installer.tearOutRate)}/sq ft of existing top removed`} />
            {pr.includeTearOut && (
              <NumInput id="tearout-sqft" value={pr.tearOutSqFt ?? Number(q.installSqFt.toFixed(1))} suffix="sq ft to remove" onChange={tearOutSqFt => set({ tearOutSqFt })} />
            )}
          </div>
        )}

        {/* Material: the stone, who buys it, the price per slab, and which of the Layout's slabs */}
        <div id="material-section" className="space-y-2 border-t border-line pt-3">
          <div className="flex items-center justify-between gap-2">
            <Label>Material</Label>
            <button className="min-h-[44px] shrink-0 text-sm font-medium text-mint-700" onClick={() => setEditMaterial(!editMaterial)}>{editMaterial ? 'Done' : 'Change stone'}</button>
          </div>
          <div className="text-sm">
            <span className="font-medium">{mat.name}</span>
            <span className="text-slate-500"> · {mat.type} · {THICKNESS_LABEL[jobThickness(mat, pr.thicknessMm)]} · {q.takeoff.totalSqFt.toFixed(1)} sq ft</span>
          </div>
          {editMaterial && (
            <div className="space-y-2">
              <select id="material" value={pr.materialId} onChange={e => set({ materialId: e.target.value, slabOverride: null, slabCost: null })}
                className="w-full rounded-xl border border-line bg-white px-3 py-2.5">
                {settings.materials.map(m => <option key={m.id} value={m.id}>{m.name} · {m.type} · {money(m.slabCost)}/slab</option>)}
              </select>
              {/* thickness: what this stone type comes in (doesn't change price) */}
              <div>
                <div className="mb-1 text-xs text-slate-500">Thickness · {mat.type}</div>
                <Segmented value={String(jobThickness(mat, pr.thicknessMm))}
                  options={thicknessOptions(mat.type).map(t => ({ v: String(t), label: THICKNESS_LABEL[t] }))}
                  onChange={v => set({ thicknessMm: +v as ThicknessMm })} />
              </div>
            </div>
          )}
          <Toggle on={!incMat} onChange={sup => set({ includeMaterial: !sup })} label="Client supplies the slabs"
            hint={incMat ? 'You buy the slabs and charge for them' : `The quote shows ${q.slabsShown} slab${q.slabsShown === 1 ? '' : 's'} needed, at $0`} />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 text-xs text-slate-500">Slabs {incMat ? 'charged' : 'needed'}{pr.slabOverride == null ? (slabs.length ? ' (from Layout)' : ' (estimate)') : ' (set)'}</div>
              <NumInput id="slabs" value={q.slabsShown} suffix="slabs" onChange={n => set({ slabOverride: Math.round(n) })} />
            </div>
            {incMat && (
              <div>
                <div className="mb-1 text-xs text-slate-500">Price per slab{pr.slabCost == null ? '' : ' (this job)'}</div>
                <NumInput id="slab-cost" value={pr.slabCost ?? mat.slabCost} prefix="$" onChange={slabCost => set({ slabCost })} />
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pr.slabOverride != null && <Btn onClick={() => set({ slabOverride: null })}>{slabs.length ? 'Use Layout' : 'Auto'}</Btn>}
            {!slabs.length && job.dsc && job.dsc.packedSlabs > 0 && job.dsc.packedSlabs !== q.slabs && (
              <Btn onClick={() => set({ slabOverride: job.dsc!.packedSlabs })}>Use layout ({job.dsc.packedSlabs})</Btn>
            )}
            {incMat && pr.slabCost != null && <Btn onClick={() => set({ slabCost: null })}>Use {money(mat.slabCost)} (Rates)</Btn>}
            {incMat && <span className="ml-auto text-sm tabular-nums text-slate-500">Your cost {money(q.lines.find(l => l.key === 'material')?.cost ?? 0)}</span>}
          </div>
          {slabs.length > 0 && pr.slabOverride == null && (
            <div className="space-y-1.5">
              <div className="text-xs text-slate-500">Slabs from the Layout</div>
              {slabs.map(sl => (
                <label key={sl.id} className="flex min-h-[44px] items-center gap-3 rounded-xl border border-line px-3 text-sm">
                  <input type="checkbox" checked={sl.charged} className="h-5 w-5 accent-mint-600"
                    onChange={e => set({ slabPick: { ...(pr.slabPick ?? {}), [sl.id]: e.target.checked } })} />
                  <span className="flex-1 font-medium">{sl.name}</span>
                  <span className="text-xs text-slate-500">{sl.used ? 'pieces on it' : 'empty'}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* 3. Markup: the price adjustment on top of your costs */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Markup (price adjustment)</Label>
          <button className="text-sm font-medium text-mint-700" onClick={() => {
            if (customMarkup) { const m = { mode: 'pct' as const, value: mm.mode === 'pct' ? mm.value : settings.defaultMarkupPct }; set({ markups: { material: m, fabrication: BRAND.listPrices ? mf : m, installer: m } }); }
            setCustomMarkup(!customMarkup);
          }}>{customMarkup ? 'Use one markup' : 'Customize per category'}</button>
        </div>
        {customMarkup ? (
          markupRows.filter(([k]) => (k !== 'installer' || q.fabOnly) && !(BRAND.listPrices && k === 'fabrication')).map(([k, l]) => (
            <div key={k}>
              <div className="mb-1 text-sm font-medium">{l}</div>
              <MarkupInput m={pr.markups[k]} onChange={m => set({ markups: { ...pr.markups, [k]: m } })} />
            </div>
          ))
        ) : (
          <NumInput id="markup" value={mm.value} prefix="+" suffix={BRAND.listPrices ? (q.fabOnly ? '% on slabs & installer' : '% on slabs') : '% on everything'} onChange={value => {
            const m = { mode: 'pct' as const, value }; set({ markups: { material: m, fabrication: BRAND.listPrices ? mf : m, installer: m } });
          }} />
        )}
        {BRAND.listPrices && <p className="text-xs text-slate-500">Your price list is the selling price, so {BRAND.name} work has no markup.</p>}

      </Card>

      {/* 4. Extra work */}
      <Card className="space-y-2">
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
        {addingExtra ? (
          <div className="flex flex-wrap gap-2">
            {PRESETS.map(p => (
              <button key={p} className="rounded-full border border-line bg-white px-3 py-1.5 text-sm"
                onClick={() => { setAddingExtra(false); set({ ancillary: [...pr.ancillary, { id: uid(), label: p, cost: 0, markup: { mode: 'pct', value: settings.defaultMarkupPct }, clientVisible: true }] }); }}>
                {p}
              </button>
            ))}
            <button className="px-2 text-sm text-slate-500" onClick={() => setAddingExtra(false)}>Cancel</button>
          </div>
        ) : (
          <button className="w-full rounded-xl border border-dashed border-mint-500 py-2.5 text-sm font-medium text-mint-700" onClick={() => setAddingExtra(true)}>+ Add extra work</button>
        )}
      </Card>

      {/* Breakdown, collapsed */}
      <div className="text-center">
        <button className="text-sm font-medium text-mint-700" onClick={() => setShowBreakdown(!showBreakdown)}>{showBreakdown ? 'Hide breakdown' : 'See breakdown'}</button>
      </div>
      {showBreakdown && (
        <Card>
          <div className="divide-y divide-line text-sm">
            <div className="flex justify-between pb-1.5 text-xs text-slate-400"><span>Item</span><span>Your cost → Client price</span></div>
            {q.lines.map(l => (
              <div key={l.key} className="py-2">
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">{l.label}</span>
                  <span className="shrink-0 tabular-nums">{l.note ? <span className="text-slate-500">{l.note}</span> : <><span className="text-slate-400">{money(l.cost)}</span> → <b>{money(l.price)}</b></>}</span>
                </div>
                {l.detail.length > 0 && <ul className="mt-1 space-y-0.5 pl-2 text-xs text-slate-500">{l.detail.map((d, i) => <li key={i}>{d}</li>)}</ul>}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
