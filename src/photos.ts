// Slab/job photos live in IndexedDB (localStorage is too small). Phase 2 swaps this for Supabase Storage.
import { useEffect, useState } from 'react';

const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open('divine-stone-photos', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photos');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => { const q = fn(db.transaction('photos', mode).objectStore('photos')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
export const putPhoto = (id: string, dataUrl: string) => tx('readwrite', s => s.put(dataUrl, id));
export const getPhoto = (id: string) => tx<string | undefined>('readonly', s => s.get(id));

/** Downscale + JPEG-compress an image file for fast storage/upload. */
export function compressImage(file: File, maxDim = 1800, quality = 0.82): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = rej; img.src = url;
  });
}

export function usePhoto(id: string | null) {
  const [src, setSrc] = useState<string | undefined>();
  useEffect(() => { let live = true; setSrc(undefined); if (id) getPhoto(id).then(v => live && setSrc(v)).catch(() => {}); return () => { live = false; }; }, [id]);
  return src;
}
