import { useState } from 'react';
import { BRAND } from '../brand';
import { useStore } from '../store';
import { Settings, VendorB, ByStone, EDGE_LABELS, FINISHED_EDGES, Material, StoneType, STONE_GROUPS, STONE_TYPES, THICKNESS_LABEL, ThicknessMm, thicknessOptions, jobThickness } from '../types';
import { uid } from '../seed';
import { Card, Label, NumInput, Btn } from '../ui';


function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-1.5"><span className="text-sm">{label}</span><div className="w-36 shrink-0">{children}</div></div>;
}

export function SettingsScreen() {
  const { settings: s, setSettings, reset, cloud } = useStore();
  const [confirmReset, setConfirmReset] = useState(false);
  const set = (patch: Partial<Settings>) => setSettings({ ...s, ...patch });
  const A = s.vendorA, B = s.vendorB, I = s.installer;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold">Rates</h1>
        <p className="text-sm text-slate-500">Your vendor rates. Every quote recalculates from these.</p>
      </div>
      <CloudCard />
      <BusinessCard s={s} set={set} />
      <div className={`grid gap-4 ${BRAND.slabCutters ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        {BRAND.slabCutters && <Card>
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
        </Card>}

        <GmpCard B={B} set={vendorB => set({ vendorB })} />

        <div className="space-y-4">
          {BRAND.installer && <Card>
            <input id="inst-name" value={I.name} onChange={e => set({ installer: { ...I, name: e.target.value } })} className="mb-2 w-full rounded-lg border border-line px-3 py-2 font-semibold" />
            <Row label="Installation"><NumInput prefix="$" suffix="/sq ft" value={I.installRate} onChange={v => set({ installer: { ...I, installRate: v } })} /></Row>
            <Row label="Tear-out / removal"><NumInput prefix="$" suffix="/sq ft" value={I.tearOutRate} onChange={v => set({ installer: { ...I, tearOutRate: v } })} /></Row>
          </Card>}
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
          <div className="flex gap-2"><Btn kind="danger" onClick={() => { reset(); setConfirmReset(false); }}>{cloud.email ? 'Erase everything on every device' : 'Erase everything and reload samples'}</Btn><Btn onClick={() => setConfirmReset(false)}>Cancel</Btn></div>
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
        {b.logo ? <img src={b.logo} alt="Your logo" className="h-12 w-auto max-w-[180px] rounded border border-line object-contain p-1" /> : <span className="text-sm text-slate-500">Using the {BRAND.name} logo.</span>}
        <label className="cursor-pointer rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700">
          {b.logo ? 'Change logo' : 'Use a different logo'}<input type="file" accept="image/*" className="hidden" onChange={e => pickLogo(e.target.files?.[0])} />
        </label>
        {b.logo && <Btn onClick={() => put({ logo: undefined })}>Back to the standard logo</Btn>}
      </div>
    </Card>
  );
}

/** A rate with a default and the stone types priced differently. */
function ByStoneRow({ label, r, onChange, suffix }: { label: string; r: ByStone; onChange: (r: ByStone) => void; suffix?: string }) {
  const types = Object.keys(r.by) as StoneType[];
  const unused = STONE_TYPES.filter(t => !(t in r.by));
  return (
    <div className="border-b border-line py-1.5 last:border-0">
      <Row label={label}><NumInput prefix="$" suffix={suffix} value={r.def} onChange={def => onChange({ ...r, def })} /></Row>
      {types.map(t => (
        <div key={t} className="flex items-center justify-between gap-2 py-1 pl-3">
          <span className="flex items-center gap-1 text-sm text-slate-500">
            <button aria-label={`Remove ${t} rate`} className="flex h-11 w-9 items-center justify-center text-slate-400" onClick={() => { const by = { ...r.by }; delete by[t]; onChange({ ...r, by }); }}>✕</button>{t}
          </span>
          <div className="w-36 shrink-0"><NumInput prefix="$" suffix={suffix} value={r.by[t] ?? 0} onChange={v => onChange({ ...r, by: { ...r.by, [t]: v } })} /></div>
        </div>
      ))}
      {unused.length > 0 && (
        <select aria-label={`Add a stone type for ${label}`} value="" onChange={e => e.target.value && onChange({ ...r, by: { ...r.by, [e.target.value]: r.def } })}
          className="ml-3 mt-1 min-h-[44px] rounded-lg border border-dashed border-line bg-white px-2 text-sm text-slate-500">
          <option value="">+ Different price for…</option>{unused.map(t => <option key={t}>{t}</option>)}
        </select>
      )}
    </div>
  );
}

/** Granite & Marble Pro's contractor price list. */
function GmpCard({ B, set }: { B: VendorB; set: (b: VendorB) => void }) {
  const put = (patch: Partial<VendorB>) => set({ ...B, ...patch });
  const num = (k: 'installSqft' | 'arcOut' | 'arcIn' | 'dropIn' | 'farm' | 'faucet' | 'outlet' | 'integrated' | 'removal' | 'electric' | 'plumbing' | 'pureWhiteSqft', l: string, suffix?: string) =>
    <Row key={k} label={l}><NumInput prefix="$" suffix={suffix} value={B[k]} onChange={v => put({ [k]: v })} /></Row>;
  return (
    <Card>
      <input id="vb-name" value={B.name} onChange={e => put({ name: e.target.value })} className="mb-2 w-full rounded-lg border border-line px-3 py-2 font-semibold" />
      <p className="mb-2 text-xs text-slate-500">Contractor price list. Material is not included: slabs are bought separately.</p>
      <Label>Fabrication &amp; installation, per sq ft</Label>
      <ByStoneRow label="Fabrication" r={B.fabSqft} onChange={fabSqft => put({ fabSqft })} />
      {num('installSqft', 'Installation')}
      {num('pureWhiteSqft', 'Pure White quartz (fab + install)')}
      <div className="mt-3"><Label>Finished edges, per linear foot</Label></div>
      <p className="mb-1 text-xs text-slate-500">Eased / square / 1/4 round is included.</p>
      {FINISHED_EDGES.filter(e => e !== 'flat_polish').map(e =>
        <Row key={e} label={EDGE_LABELS[e]}><NumInput prefix="$" value={B.edgeLF[e]} onChange={v => put({ edgeLF: { ...B.edgeLF, [e]: v } })} /></Row>)}
      <ByStoneRow label="Appliance edge" r={B.applianceLF} onChange={applianceLF => put({ applianceLF })} />
      <div className="mt-3"><Label>Waterfalls &amp; curves, each</Label></div>
      <ByStoneRow label="Waterfall" r={B.waterfall} onChange={waterfall => put({ waterfall })} />
      {num('arcOut', 'Bump-out arc')}{num('arcIn', 'Bump-in arc')}
      <div className="mt-3"><Label>Cutouts, each</Label></div>
      <ByStoneRow label="Undermount sink" r={B.undermount} onChange={undermount => put({ undermount })} />
      {num('dropIn', 'Drop-in sink')}{num('farm', 'Farmhouse sink')}
      <ByStoneRow label="Cooktop" r={B.cooktop} onChange={cooktop => put({ cooktop })} />
      {num('faucet', 'Faucet hole')}{num('outlet', 'Outlet')}{num('integrated', 'Integrated sink')}
      <div className="mt-3"><Label>Sinks they sell</Label></div>
      {B.sinks.map(k => (
        <div key={k.id} className="flex items-center gap-2 py-1">
          <input aria-label="Sink name" value={k.name} onChange={e => put({ sinks: B.sinks.map(x => x.id === k.id ? { ...x, name: e.target.value } : x) })} className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-line px-2 text-sm" />
          <div className="w-28 shrink-0"><NumInput prefix="$" value={k.price} onChange={price => put({ sinks: B.sinks.map(x => x.id === k.id ? { ...x, price } : x) })} /></div>
          <button aria-label={`Remove ${k.name}`} className="flex h-11 w-9 items-center justify-center text-slate-400" onClick={() => put({ sinks: B.sinks.filter(x => x.id !== k.id) })}>✕</button>
        </div>
      ))}
      <Btn onClick={() => put({ sinks: [...B.sinks, { id: uid(), name: 'New sink', price: 0 }] })}>+ Sink</Btn>
      <p className="mt-1 text-xs text-slate-500">Customer sinks are $0.</p>
      <div className="mt-3"><Label>Extras (off unless picked on the job)</Label></div>
      {num('removal', 'Removal & disposal')}{num('electric', 'Electrical move')}{num('plumbing', 'Plumbing hook-up')}
    </Card>
  );
}

/** Cloud sync: the same jobs on the phone, iPad and computer. */
function CloudCard() {
  const { cloud } = useStore();
  const [email, setEmail] = useState(''), [pw, setPw] = useState('');
  const [url, setUrl] = useState(''), [key, setKey] = useState('');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const input = 'w-full rounded-xl border border-line px-3 py-2.5 text-base';
  const act = async (f: () => Promise<void>) => { setBusy(true); setMsg(''); try { await f(); setPw(''); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };
  const when = (d: Date | null) => !d ? '' : (Date.now() - d.getTime() < 60000 ? 'just now' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  const line = cloud.status === 'syncing' ? 'Syncing…' : cloud.status === 'offline' ? 'No connection: changes are saved here and sync when you’re back online'
    : cloud.status === 'error' ? `Couldn’t sync: ${cloud.error}` : cloud.lastSync ? `Synced ${when(cloud.lastSync)}` : 'Connecting…';

  return (
    <Card className="space-y-3">
      <Label>Cloud sync</Label>
      {!cloud.configured ? (
        <>
          <p className="text-sm text-slate-600">Connect your free Supabase project to see the same jobs on your phone, iPad and computer. Paste the two values from Supabase → Project Settings → API.</p>
          <input aria-label="Project URL" placeholder="Project URL (https://….supabase.co)" value={url} onChange={e => setUrl(e.target.value)} className={input} autoCapitalize="off" autoCorrect="off" />
          <input aria-label="Anon public key" placeholder="anon public key" value={key} onChange={e => setKey(e.target.value)} className={input} autoCapitalize="off" autoCorrect="off" />
          <Btn kind="primary" onClick={() => url.trim() && key.trim() && cloud.connect({ url, anonKey: key })}>Connect</Btn>
        </>
      ) : !cloud.email ? (
        <>
          <p className="text-sm text-slate-600">Sign in with the same email and password on each device. Jobs already on this device are kept and uploaded.</p>
          <input aria-label="Email" type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} className={input} autoCapitalize="off" autoComplete="username" />
          <input aria-label="Password" type="password" placeholder="Password" value={pw} onChange={e => setPw(e.target.value)} className={input} autoComplete="current-password" />
          <div className="flex flex-wrap gap-2">
            <Btn kind="primary" onClick={() => act(() => cloud.signIn(email, pw))}>{busy ? 'Signing in…' : 'Sign in'}</Btn>
            <Btn onClick={() => act(() => cloud.signUp(email, pw))}>Create account</Btn>
            {!cloud.builtIn && <Btn onClick={cloud.disconnect}>Change project</Btn>}
          </div>
          {msg && <p className="text-sm text-red-700">{msg}</p>}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`h-2.5 w-2.5 rounded-full ${cloud.status === 'error' ? 'bg-red-500' : cloud.status === 'offline' ? 'bg-amber-500' : 'bg-mint-500'}`} aria-hidden="true" />
            <span id="cloud-status" className="min-w-0 flex-1">{line}</span>
          </div>
          <p className="text-xs text-slate-500">Signed in as {cloud.email}. Jobs, clients, rates and photos sync to every device signed in to this account.</p>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={cloud.syncNow}>Sync now</Btn>
            <Btn onClick={cloud.signOut}>Sign out</Btn>
          </div>
        </>
      )}
    </Card>
  );
}
