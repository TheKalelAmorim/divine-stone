// Photos (slab photos, logo) live inside jobs as data: URLs. In the cloud they're stored as files,
// and the record only holds a short reference ("dsc-img:<sha-256>"), so records stay small and
// the same photo is uploaded once.

const PREFIX = 'dsc-img:';
const IMG = /^data:image\//;
const MIN = 4000;   // small inline images (icons) can stay in the record

export const isImageRef = (v: unknown): v is string => typeof v === 'string' && v.startsWith(PREFIX);

export async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** `store` uploads the image if the cloud doesn't have it yet and gives back its hash. */
export async function packImages(v: unknown, store: (dataUrl: string) => Promise<string>): Promise<unknown> {
  if (typeof v === 'string') return v.length < MIN || !IMG.test(v) ? v : PREFIX + await store(v);
  if (Array.isArray(v)) { const out = []; for (const x of v) out.push(await packImages(x, store)); return out; }
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = await packImages(x, store);
    return out;
  }
  return v;
}

/** The reverse: references swapped back for the images (downloaded once, then cached). */
export async function unpackImages(v: unknown, fetchImg: (hash: string) => Promise<string>): Promise<unknown> {
  if (isImageRef(v)) return fetchImg(v.slice(PREFIX.length));
  if (Array.isArray(v)) { const out = []; for (const x of v) out.push(await unpackImages(x, fetchImg)); return out; }
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = await unpackImages(x, fetchImg);
    return out;
  }
  return v;
}
