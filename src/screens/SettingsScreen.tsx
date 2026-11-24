import { useState } from 'react';
import { useStore } from '../store';
import { Settings, EDGE_LABELS, FINISHED_EDGES, MaterialTier, Material } from '../types';
import { uid } from '../seed';
import { Card, Label, NumInput, Btn } from '../ui';

const TIERS: MaterialTier[] = ['Level 1', 'Level 2', 'Level 3', 'Premium'];
const TYPES: Material['type'][] = ['Quartz', 'Granite', 'Marble', 'Quartzite', 'Porcelain'];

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
        <h1 className="font-display text-2xl font-semibold">Pricing setup</h1>
        <p className="text-sm text-slate-500">Your vendor rates. Every quote recalculates from these.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <input id="va-name" value={A.name} onChange={e => set({ vendorA: { ...A, name: e.target.value } })} className="mb-2 w-full rounded-lg border border-line px-3 py-2 font-semibold" />
          <Label>Per slab, fab + install</Label>
          {TIERS.map(t => <Row key={t} label={t}><NumInput prefix="$" value={A.perSlab[t]} onChange={v => set({ vendorA: { ...A, perSlab: { ...A.perSlab, [t]: v } } })} /></Row>)}
          <Row label="Fab-only discount / slab"><NumInput prefix="$" value={A.fabOnlyDiscountPerSlab} onChange={v => set({ vendorA: { ...A, fabOnlyDiscountPerSlab: v } })} /></Row>
          <div className="mt-3"><Label>Edges, per linear foot</Label></div>
          {FINISHED_EDGES.map(e => <Row key={e} label={EDGE_LABELS[e]}><NumInput prefix="$" value={A.edgeLF[e]} onChange={v => set({ vendorA: { ...A, edgeLF: { ...A.edgeLF, [e]: v } } })} /></Row>)}
          <div className="mt-3"><Label>Cutouts, each</Label></div>
          {([['sinkCutout', 'Sink'], ['cooktopCutout', 'Cooktop'], ['outletHole', 'Outlet'], ['faucetHole', 'Faucet hole']] as const).map(([k, l]) =>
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
          <Btn onClick={() => set({ materials: [...s.materials, { id: uid(), name: 'New material', type: 'Quartz', tier: 'Level 1', slabCost: 900, slabW: 126, slabH: 63 }] })}>+ Material</Btn></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-2 font-medium">Name</th><th>Type</th><th>Tier</th><th>Slab cost</th><th>Slab W × H (in)</th><th /></tr></thead>
            <tbody className="divide-y divide-line">
              {s.materials.map(m => {
                const up = (patch: Partial<Material>) => set({ materials: s.materials.map(x => x.id === m.id ? { ...x, ...patch } : x) });
                return (
                  <tr key={m.id}>
                    <td className="py-1.5 pr-2"><input value={m.name} onChange={e => up({ name: e.target.value })} className="w-full rounded-lg border border-line px-2 py-2" /></td>
                    <td className="pr-2"><select value={m.type} onChange={e => up({ type: e.target.value as Material['type'] })} className="rounded-lg border border-line bg-white px-2 py-2">{TYPES.map(t => <option key={t}>{t}</option>)}</select></td>
                    <td className="pr-2"><select value={m.tier} onChange={e => up({ tier: e.target.value as MaterialTier })} className="rounded-lg border border-line bg-white px-2 py-2">{TIERS.map(t => <option key={t}>{t}</option>)}</select></td>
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
