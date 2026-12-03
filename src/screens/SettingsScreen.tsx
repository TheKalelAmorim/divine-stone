import { useState } from 'react';
import { useStore } from '../store';
import { Settings, EDGE_LABELS, FINISHED_EDGES, Material, StoneType, STONE_GROUPS, STONE_TYPES, THICKNESS_LABEL, ThicknessMm, thicknessOptions, jobThickness } from '../types';
import { uid } from '../seed';
import { Card, Label, NumInput, Btn } from '../ui';


function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-1.5"><span className="text-sm">{label}</span><div className="w-36 shrink-0">{children}</div></div>;
}

export function SettingsScreen() {
  const { settings: s, setSettings, reset } = useStore();
  const [confirmReset, setConfirmReset] = useState(false);
  const set = (patch: Partial<Settings>) => setSettings({ ...s, ...patch });
  const A = s.vendorA, B = s.vendorB, I = s.installer;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold">Rates</h1>
        <p className="text-sm text-slate-500">Your vendor rates. Every quote recalculates from these.</p>
      </div>
      <BusinessCard s={s} set={set} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <input id="va-name" value={A.name} onChange={e => set({ vendorA: { ...A, name: e.target.value } })} className="mb-2 w-full rounded-lg border border-line px-3 py-2 font-semibold" />
          <p className="mb-2 text-xs text-slate-500">Cuts and fabricates only. Your installer always installs.</p>
          <Label>Cutting, per slab (blade only)</Label>
          {STONE_GROUPS.map(g => (
            <Row key={g[0]} label={g.join(', ')}>
              <NumInput prefix="$" value={A.perSlab[g[0]]} onChange={v => set({ vendorA: { ...A, perSlab: { ...A.perSlab, ...Object.fromEntries(g.map(t => [t, v])) } } })} />
            </Row>
          ))}
          <div className="mt-3"><Label>Edges, per linear foot</Label></div>
          <p className="mb-1 text-xs text-slate-500">$0 means not known yet. Jobs using it get flagged.</p>
          {FINISHED_EDGES.map(e => <Row key={e} label={EDGE_LABELS[e]}><NumInput prefix="$" value={A.edgeLF[e]} onChange={v => set({ vendorA: { ...A, edgeLF: { ...A.edgeLF, [e]: v } } })} /></Row>)}
          <div className="mt-3"><Label>Cutouts, each</Label></div>
          {([['sinkCutout', 'Sink'], ['integratedSink', 'Integrated sink'], ['cooktopCutout', 'Cooktop'], ['outletHole', 'Outlet'], ['faucetHole', 'Faucet hole']] as const).map(([k, l]) =>
            <Row key={k} label={l}><NumInput prefix="$" value={A[k]} onChange={v => set({ vendorA: { ...A, [k]: v } })} /></Row>)}
          <div className="mt-3"><Label>Add-ons</Label></div>
          {([['templateTransfer', 'Template transfer (per job)'], ['veinMatchPerSlab', 'Vein matching (per slab)'], ['renderingPerSlab', '3D rendering (per slab)']] as const).map(([k, l]) =>
            <Row key={k} label={l}><NumInput prefix="$" value={A[k]} onChange={v => set({ vendorA: { ...A, [k]: v } })} /></Row>)}
        </Card>

        <Card>
          <input id="vb-name" value={B.name} onChange={e => set({ vendorB: { ...B, name: e.target.value } })} className="mb-2 w-full rounded-lg border border-line px-3 py-2 font-semibold" />
          <Label>Per square foot</Label>
          <Row label="Fab + install"><NumInput prefix="$" value={B.sqftFabInstall} onChange={v => set({ vendorB: { ...B, sqftFabInstall: v } })} /></Row>
          <Row label="Fab only"><NumInput prefix="$" value={B.sqftFabOnly} onChange={v => set({ vendorB: { ...B, sqftFabOnly: v } })} /></Row>
          <div className="mt-3"><Label>Specialty edges, per linear foot</Label></div>
          <p className="mb-1 text-xs text-slate-500">Flat Polish is included in the sq ft rate.</p>
          {FINISHED_EDGES.filter(e => e !== 'flat_polish').map(e =>
            <Row key={e} label={EDGE_LABELS[e]}><NumInput prefix="$" value={B.edgeLF[e]} onChange={v => set({ vendorB: { ...B, edgeLF: { ...B.edgeLF, [e]: v } } })} /></Row>)}
          <Row label="Sink cutout"><NumInput prefix="$" value={B.sinkCutout} onChange={v => set({ vendorB: { ...B, sinkCutout: v } })} /></Row>
        </Card>

        <div className="space-y-4">
          <Card>
            <input id="inst-name" value={I.name} onChange={e => set({ installer: { ...I, name: e.target.value } })} className="mb-2 w-full rounded-lg border border-line px-3 py-2 font-semibold" />
            <Row label="Installation"><NumInput prefix="$" suffix="/sq ft" value={I.installRate} onChange={v => set({ installer: { ...I, installRate: v } })} /></Row>
            <Row label="Tear-out / removal"><NumInput prefix="$" suffix="/sq ft" value={I.tearOutRate} onChange={v => set({ installer: { ...I, tearOutRate: v } })} /></Row>
          </Card>
          <Card>
            <Label>Defaults</Label>
            <Row label="Slab waste factor"><NumInput suffix="%" value={Math.round(s.wasteFactor * 100)} onChange={v => set({ wasteFactor: v / 100 })} /></Row>
            <Row label="Default markup"><NumInput suffix="%" value={s.defaultMarkupPct} onChange={v => set({ defaultMarkupPct: v })} /></Row>
          </Card>
        </div>
      </div>

      <Card>
        <div className="mb-2 flex items-center justify-between"><Label>Materials</Label>
          <Btn onClick={() => set({ materials: [...s.materials, { id: uid(), name: 'New material', type: 'Quartz', slabCost: 900, slabW: 126, slabH: 63 }] })}>+ Material</Btn></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-2 font-medium">Name</th><th>Stone type</th><th>Thickness</th><th>Slab cost</th><th>Slab W × H (in)</th><th /></tr></thead>
            <tbody className="divide-y divide-line">
              {s.materials.map(m => {
                const up = (patch: Partial<Material>) => set({ materials: s.materials.map(x => x.id === m.id ? { ...x, ...patch } : x) });
                return (
                  <tr key={m.id}>
                    <td className="py-1.5 pr-2"><input value={m.name} onChange={e => up({ name: e.target.value })} className="w-full rounded-lg border border-line px-2 py-2" /></td>
                    <td className="pr-2"><select value={m.type} onChange={e => up({ type: e.target.value as StoneType })} className="rounded-lg border border-line bg-white px-2 py-2">{STONE_TYPES.map(t => <option key={t}>{t}</option>)}</select></td>
                    <td className="pr-2"><select aria-label="Usual thickness" value={jobThickness(m)} onChange={e => up({ thicknessMm: +e.target.value as ThicknessMm })} className="rounded-lg border border-line bg-white px-2 py-2">{thicknessOptions(m.type).map(t => <option key={t} value={t}>{THICKNESS_LABEL[t]}</option>)}</select></td>
                    <td className="w-28 pr-2"><NumInput prefix="$" value={m.slabCost} onChange={slabCost => up({ slabCost })} /></td>
                    <td className="pr-2"><div className="flex w-40 gap-1"><NumInput value={m.slabW} onChange={slabW => up({ slabW })} /><NumInput value={m.slabH} onChange={slabH => up({ slabH })} /></div></td>
                    <td>{s.materials.length > 1 && <button aria-label="Remove material" className="px-2 text-red-600" onClick={() => set({ materials: s.materials.filter(x => x.id !== m.id) })}>✕</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Sample data: 3 example jobs and clients (not real people).</p>
        {confirmReset ? (
          <div className="flex gap-2"><Btn kind="danger" onClick={() => { reset(); setConfirmReset(false); }}>Erase everything and reload samples</Btn><Btn onClick={() => setConfirmReset(false)}>Cancel</Btn></div>
        ) : <Btn onClick={() => setConfirmReset(true)}>Reset to sample data</Btn>}
      </Card>
    </div>
  );
}

/** Your details for the quote / invoice header, and your logo. */
function BusinessCard({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const b = s.business ?? { phone: '', email: '', address: '' };
  const put = (patch: Partial<typeof b>) => set({ business: { ...b, ...patch } });
  const pickLogo = (f?: File) => {
    if (!f) return;
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 600 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); put({ logo: c.toDataURL('image/png') });
    };
    im.src = url;
  };
  const field = (k: 'phone' | 'email' | 'address', label: string, type = 'text') => (
    <label className="block text-sm">
      <span className="mb-1 block text-xs text-slate-500">{label}</span>
      <input type={type} value={b[k]} onChange={e => put({ [k]: e.target.value })} className="w-full rounded-xl border border-line px-3 py-2.5 text-base" />
    </label>
  );
  return (
    <Card className="space-y-3">
      <Label>Your business (on quotes and invoices)</Label>
      <div className="grid gap-3 sm:grid-cols-3">{field('phone', 'Phone', 'tel')}{field('email', 'Email', 'email')}{field('address', 'Address')}</div>
      <div className="flex flex-wrap items-center gap-3">
        {b.logo ? <img src={b.logo} alt="Your logo" className="h-12 w-auto max-w-[180px] rounded border border-line object-contain p-1" /> : <span className="text-sm text-slate-500">No logo yet: the company name is shown instead.</span>}
        <label className="cursor-pointer rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700">
          {b.logo ? 'Change logo' : 'Add logo'}<input type="file" accept="image/*" className="hidden" onChange={e => pickLogo(e.target.files?.[0])} />
        </label>
        {b.logo && <Btn onClick={() => put({ logo: undefined })}>Remove</Btn>}
      </div>
    </Card>
  );
}
