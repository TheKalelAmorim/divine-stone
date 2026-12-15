// Talks to Supabase (free plan): sign-in, the records table, and photo storage.
// Plain fetch calls, no SDK, to keep the app small. The project URL and the public
// "anon" key are not secrets: each person only reaches their own rows (row level
// security in supabase/cloud-sync.sql).

import { BRAND } from '../brand';
export interface CloudConfig { url: string; anonKey: string }
export interface Session { access_token: string; refresh_token: string; expires_at: number; user: { id: string; email: string } }
export interface Row { owner_id?: string; kind: string; id: string; data: unknown; deleted: boolean; updated_at: string; server_at?: string }

/** Built in once the Supabase project exists, so every device connects with no typing. */
export const BUILT_IN: CloudConfig = { url: 'https://yavjqxowsknsyqsgfskf.supabase.co', anonKey: 'sb_publishable_oa4agvWtoIGbu9kuiQvjNw_r_dDo7mW' };
const CFG = BRAND.prefix + '-cloud-config', SES = BRAND.prefix + '-cloud-session';
const TABLE = BRAND.cloudTable;
export const BUCKET = 'photos';

export function normalizeUrl(u: string) {
  u = u.trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//.test(u)) u = 'https://' + u;
  return u;
}
export function loadConfig(): (CloudConfig & { builtIn: boolean }) | null {
  if (BUILT_IN.url && BUILT_IN.anonKey) return { ...BUILT_IN, builtIn: true };
  try { const c = JSON.parse(localStorage.getItem(CFG) || 'null'); if (c?.url && c?.anonKey) return { ...c, builtIn: false }; } catch { /* */ }
  return null;
}
export function saveConfig(c: CloudConfig | null) {
  try { if (c) localStorage.setItem(CFG, JSON.stringify({ url: normalizeUrl(c.url), anonKey: c.anonKey.trim() })); else localStorage.removeItem(CFG); } catch { /* */ }
}

export class CloudError extends Error { constructor(msg: string, public status = 0) { super(msg); } }
const errText = async (r: Response) => {
  try { const j = await r.json(); return j.error_description || j.msg || j.message || j.error || `Error ${r.status}`; } catch { return `Error ${r.status}`; }
};
/** Supabase's wording, in plainer words where it helps. */
function friendly(m: string) {
  if (/invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/already registered|already been registered/i.test(m)) return 'That email already has an account: sign in instead.';
  if (/email not confirmed/i.test(m)) return 'Confirm your email first (check your inbox), or turn off "Confirm email" in Supabase.';
  if (/password should be at least/i.test(m)) return 'Use a password of at least 6 characters.';
  return m;
}

export class Cloud {
  session: Session | null;
  constructor(public cfg: CloudConfig) {
    let s: Session | null = null;
    try { s = JSON.parse(localStorage.getItem(SES) || 'null'); } catch { /* */ }
    this.session = s;
  }
  private setSession(s: Session | null) {
    this.session = s;
    try { if (s) localStorage.setItem(SES, JSON.stringify(s)); else localStorage.removeItem(SES); } catch { /* */ }
  }
  private takeSession(j: { access_token: string; refresh_token: string; expires_in?: number; expires_at?: number; user: { id: string; email: string } }) {
    this.setSession({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at ?? Math.floor(Date.now() / 1000) + (j.expires_in ?? 3600),
      user: { id: j.user.id, email: j.user.email } });
  }
  private async auth(path: string, body: unknown) {
    let r: Response;
    try { r = await fetch(this.cfg.url + '/auth/v1/' + path, { method: 'POST', headers: { apikey: this.cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
    catch { throw new CloudError("Can't reach the cloud. Check the internet connection."); }
    if (!r.ok) throw new CloudError(friendly(await errText(r)), r.status);
    return r.json();
  }
  async signIn(email: string, password: string) { this.takeSession(await this.auth('token?grant_type=password', { email: email.trim(), password })); }
  async signUp(email: string, password: string) {
    const j = await this.auth('signup', { email: email.trim(), password });
    if (!j.access_token) throw new CloudError('Account made. Confirm it from the email Supabase sent, then sign in (or turn off "Confirm email" in Supabase).');
    this.takeSession(j);
  }
  signOut() { this.setSession(null); }
  private async token() {
    const s = this.session;
    if (!s) throw new CloudError('Signed out', 401);
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    try { this.takeSession(await this.auth('token?grant_type=refresh_token', { refresh_token: s.refresh_token })); }
    catch (e) { if ((e as CloudError).status >= 400 && (e as CloudError).status < 500) this.setSession(null); throw e; }
    return this.session!.access_token;
  }
  private async call(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const headers = { apikey: this.cfg.anonKey, Authorization: 'Bearer ' + await this.token(), ...(init.headers as Record<string, string>) };
    let r: Response;
    try { r = await fetch(this.cfg.url + path, { ...init, headers }); }
    catch { throw new CloudError('offline'); }
    if (r.status === 401 && retry && this.session) { this.session = { ...this.session, expires_at: 0 }; return this.call(path, init, false); }
    if (!r.ok) throw new CloudError(await errText(r), r.status);
    return r;
  }

  /** Rows changed on the server after `since` (oldest first). */
  async changedSince(since: string): Promise<Row[]> {
    const out: Row[] = [];
    let cur = since;
    for (;;) {
      const q = `/rest/v1/${TABLE}?select=kind,id,data,deleted,updated_at,server_at&order=server_at.asc&limit=200${cur ? '&server_at=gt.' + encodeURIComponent(cur) : ''}`;
      const rows: Row[] = await (await this.call(q)).json();
      out.push(...rows);
      if (rows.length < 200) return out;
      cur = rows[rows.length - 1].server_at!;
    }
  }
  async upsert(rows: Row[]) {
    const uid = this.session!.user.id;
    await this.call(`/rest/v1/${TABLE}?on_conflict=owner_id,kind,id`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.map(r => ({ ...r, owner_id: uid }))),
    });
  }
  async uploadImage(hash: string, dataUrl: string) {
    const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(dataUrl);
    if (!m) return;
    const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    await this.call(`/storage/v1/object/${BUCKET}/${this.session!.user.id}/${hash}`, {
      method: 'POST', headers: { 'Content-Type': m[1], 'x-upsert': 'true', 'cache-control': '31536000' }, body: bytes,
    });
  }
  async downloadImage(hash: string): Promise<string> {
    const blob = await (await this.call(`/storage/v1/object/authenticated/${BUCKET}/${this.session!.user.id}/${hash}`)).blob();
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
  }
}
