// Keeps this device and the cloud in step. Each job, client and the settings is one record.
//
//   Pull: records changed in the cloud since the last pull come in. A record changed here and
//         not yet sent keeps this device's version (the newest save wins).
//   Push: records changed here since they were last in step are sent; deleted ones are sent as
//         "deleted" so other devices drop them too.
//
// The first time a device signs in, what's in the cloud wins over this device's copy of the same
// job (sample jobs, mostly), and everything only on this device is uploaded. So the jobs already
// on a phone or computer are kept, whichever signs in first.
import { Client, Job, Settings } from '../types';
import { BRAND } from '../brand';
import { defaultSettings, seedData } from '../seed';
import { Cloud, CloudError, Row } from './api';
import { packImages, sha256, unpackImages } from './images';

export interface Data { settings: Settings; clients: Client[]; jobs: Job[] }
type Kind = 'job' | 'client' | 'settings';
interface Rec { key: string; kind: Kind; id: string; obj: unknown }
interface Meta { uid: string; cursor: string; fp: Record<string, string>; at: Record<string, string>; up: string[] }

const META = BRAND.prefix + '-cloud-meta';
const keyOf = (kind: Kind, id: string) => kind + ':' + id;

function records(d: Data): Map<string, Rec> {
  const m = new Map<string, Rec>();
  m.set('settings:main', { key: 'settings:main', kind: 'settings', id: 'main', obj: d.settings });
  d.jobs.forEach(j => m.set(keyOf('job', j.id), { key: keyOf('job', j.id), kind: 'job', id: j.id, obj: j }));
  d.clients.forEach(c => m.set(keyOf('client', c.id), { key: keyOf('client', c.id), kind: 'client', id: c.id, obj: c }));
  return m;
}
/** A quick fingerprint of a record (FNV-1a over its JSON). */
function fp(v: unknown) {
  const s = JSON.stringify(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + '.' + s.length;
}
/** Rates and materials changed from the starting ones (so a fresh device doesn't overwrite them). */
function customized(s: Settings) {
  const pick = (x: Settings) => JSON.stringify({ a: x.vendorA, b: x.vendorB, i: x.installer, m: x.materials, w: x.wasteFactor, k: x.defaultMarkupPct, biz: x.business ?? null });
  return pick(s) !== pick(defaultSettings());
}
const tick = (ms: number) => new Promise(r => setTimeout(r, ms));

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'offline' | 'error';

export class SyncEngine {
  private meta: Meta;
  private same = new Map<string, unknown>();      // key -> object known to match the cloud (skips fingerprinting)
  private imgCache = new Map<string, string>();   // hash -> data URL
  private hashOf = new Map<string, string>();     // data URL -> hash (images that came from the cloud)
  private running = false; private again = false;

  constructor(private cloud: Cloud, private latest: () => Data | null,
    private apply: (fn: (d: Data) => Data) => void, private report: (s: SyncStatus, err?: string) => void) {
    const uid = cloud.session!.user.id;
    let m: Meta | null = null;
    try { m = JSON.parse(localStorage.getItem(META) || 'null'); } catch { /* */ }
    this.meta = m && m.uid === uid ? m : { uid, cursor: '', fp: {}, at: {}, up: [] };
  }
  private saveMeta() { try { localStorage.setItem(META, JSON.stringify(this.meta)); } catch { /* */ } }
  static forget() { try { localStorage.removeItem(META); } catch { /* */ } }

  private changed(r: Rec) {
    if (this.same.get(r.key) === r.obj) return false;
    const f = fp(r.obj);
    if (f === this.meta.fp[r.key]) { this.same.set(r.key, r.obj); return false; }
    return true;
  }

  /** Pull, then push. Calls while one is running fold into one more pass. */
  async run() {
    if (this.running) { this.again = true; return; }
    this.running = true;
    try {
      do {
        this.again = false;
        this.report('syncing');
        await this.pull();
        await this.push();
      } while (this.again);
      this.report('ok');
    } catch (e) {
      const m = (e as Error).message;
      this.report(m === 'offline' ? 'offline' : 'error', m === 'offline' ? undefined : m);
    } finally { this.running = false; }
  }

  private async fetchImg(hash: string) {
    let d = this.imgCache.get(hash);
    if (!d) { d = await this.cloud.downloadImage(hash); this.imgCache.set(hash, d); this.hashOf.set(d, hash); }
    return d;
  }
  private async storeImg(dataUrl: string) {
    const known = this.hashOf.get(dataUrl);
    if (known) return known;
    const h = await sha256(dataUrl);
    if (!this.meta.up.includes(h)) { await this.cloud.uploadImage(h, dataUrl); this.meta.up.push(h); this.saveMeta(); }
    this.hashOf.set(dataUrl, h);
    return h;
  }

  private async pull() {
    const first = !this.meta.cursor;
    // a few seconds of overlap: rows saved at the same moment are never missed (repeats are skipped)
    const since = first ? '' : new Date(Date.parse(this.meta.cursor) - 5000).toISOString();
    const rows = await this.cloud.changedSince(since);
    if (!rows.length) { if (first) { this.meta.cursor = new Date(0).toISOString(); this.saveMeta(); } return this.firstPush(first); }
    const local = records(this.latest()!);
    const take: { row: Row; obj: unknown }[] = [];
    for (const row of rows) {
      const key = keyOf(row.kind as Kind, row.id);
      const known = this.meta.at[key];
      if (known && Date.parse(row.updated_at) <= Date.parse(known)) continue;   // already have it
      const mine = local.get(key);
      if (mine && this.meta.fp[key] !== undefined && this.changed(mine)) continue; // edited here since: newer, gets pushed
      if (first && mine && key === 'settings:main' && !row.deleted && customized(mine.obj as Settings) && !customized(row.data as Settings)) continue;
      take.push({ row, obj: row.deleted ? null : await unpackImages(row.data, h => this.fetchImg(h)) });
    }
    if (take.length) {
      const del = new Set(take.filter(t => t.row.deleted).map(t => keyOf(t.row.kind as Kind, t.row.id)));
      const put = new Map(take.filter(t => !t.row.deleted).map(t => [keyOf(t.row.kind as Kind, t.row.id), t.obj]));
      const merge = <T extends { id: string }>(kind: Kind, list: T[]) => {
        const out = list.filter(x => !del.has(keyOf(kind, x.id))).map(x => (put.get(keyOf(kind, x.id)) as T) ?? x);
        const have = new Set(list.map(x => x.id));
        put.forEach((v, k) => { if (k.startsWith(kind + ':') && !have.has(k.slice(kind.length + 1))) out.unshift(v as T); });
        return out;
      };
      this.apply(d => ({ settings: (put.get('settings:main') as Settings) ?? d.settings, jobs: merge('job', d.jobs), clients: merge('client', d.clients) }));
      for (const t of take) {
        const key = keyOf(t.row.kind as Kind, t.row.id);
        this.meta.at[key] = t.row.updated_at;
        if (t.row.deleted) { delete this.meta.fp[key]; this.same.delete(key); }
        else { this.meta.fp[key] = fp(t.obj); this.same.set(key, t.obj); }
      }
      // wait for the app to show what came in before deciding what changed here
      for (let i = 0; i < 100; i++) {
        const now = records(this.latest()!);
        if ([...put.keys()].every(k => !now.has(k) || now.get(k)!.obj === put.get(k)) && [...del].every(k => !now.has(k))) break;
        await tick(20);
      }
    }
    this.meta.cursor = rows[rows.length - 1].server_at!;
    this.saveMeta();
    return this.firstPush(first);
  }

  /** First sign-in: sample jobs this device deleted stay deleted on the others too. */
  private async firstPush(first: boolean) {
    if (!first) return;
    const now = records(this.latest()!), s = seedData(defaultSettings());
    const gone: Row[] = [
      ...s.jobs.filter(j => !now.has(keyOf('job', j.id)) && !this.meta.at[keyOf('job', j.id)]).map(j => ({ kind: 'job', id: j.id })),
      ...s.clients.filter(c => !now.has(keyOf('client', c.id)) && !this.meta.at[keyOf('client', c.id)]).map(c => ({ kind: 'client', id: c.id })),
    ].map(r => ({ ...r, data: null, deleted: true, updated_at: new Date().toISOString() }));
    if (gone.length) { await this.cloud.upsert(gone); gone.forEach(r => { this.meta.at[keyOf(r.kind as Kind, r.id)] = r.updated_at; }); this.saveMeta(); }
  }

  private async push() {
    const d = this.latest();
    if (!d) return;
    const now = records(d);
    const out: { key: string; obj: unknown; row: Row }[] = [];
    for (const r of now.values()) {
      if (!this.changed(r)) continue;
      out.push({ key: r.key, obj: r.obj, row: { kind: r.kind, id: r.id, data: await packImages(r.obj, u => this.storeImg(u)), deleted: false, updated_at: new Date().toISOString() } });
    }
    for (const key of Object.keys(this.meta.fp)) {
      if (now.has(key)) continue;
      const [kind, ...rest] = key.split(':');
      out.push({ key, obj: null, row: { kind, id: rest.join(':'), data: null, deleted: true, updated_at: new Date().toISOString() } });
    }
    for (let i = 0; i < out.length; i += 10) {
      const batch = out.slice(i, i + 10);
      await this.cloud.upsert(batch.map(b => b.row));
      for (const b of batch) {
        this.meta.at[b.key] = b.row.updated_at;
        if (b.row.deleted) { delete this.meta.fp[b.key]; this.same.delete(b.key); }
        else { this.meta.fp[b.key] = fp(b.obj); this.same.set(b.key, b.obj); }
      }
      this.saveMeta();
    }
  }
}
export { CloudError };
