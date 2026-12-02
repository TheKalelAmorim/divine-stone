// Slab Squarer, built into Layout's + Slab (and a slab's "Edit photo").
//
// Ported from the standalone Slab Squarer tool (the warp, the auto-detect and the tone match are
// its code, unchanged), re-skinned to the app and trimmed to what a quote needs:
//   - photo stage: drag the 4 corners onto the slab's (grab just beside one to fine-tune it at a
//     quarter speed; a magnifier shows the corner), Auto-detect (runs by itself on a new photo),
//     Seed slab (tap the slab's face when auto-detect picks the wrong thing), Rotate 90° moves
//     the TOP marker (the slab's top edge), Reset corners
//   - size: width × height in inches (fractions are fine: 63 1/2), ⇄ swap; the last size is
//     remembered for the next slab
//   - tone: Adjust sliders (exposure, contrast, warmth, tint, highlights, shadows), Match
//     previous / reference (lighting + white balance of the slab before it, or the one set as
//     the job's reference) at 100% to start, with a strength slider to turn it down; hold the
//     preview (or "Hold for original") to compare
//   - several photos at once: each becomes its own slab, one after the other ("Save & next")
// The photo lives in the job only (nothing is saved to the phone). Each slab keeps its squared-up,
// toned photo (img, ≤1600px) and the original (src) with the corners (quad), TOP (rot) and tone,
// so it can be squared up again later. See model.js.
window.DSC_SQUARER = (function () {
// ======================= from Slab Squarer: warp, tone, geometry =======================
function warpPixels(src, sw, sh, H, out, ow, oh, ss, skipOutside, yStart, yEnd) {
  for (let y = yStart; y < yEnd; y++) {
    for (let x = 0; x < ow; x++) {
      let r = 0, g = 0, b = 0, a = 0, hits = 0;
      for (let j = 0; j < ss; j++) {
        for (let i = 0; i < ss; i++) {
          const px = x + (i + 0.5) / ss, py = y + (j + 0.5) / ss;
          const w = H[6] * px + H[7] * py + H[8];
          let sx = (H[0] * px + H[1] * py + H[2]) / w - 0.5;
          let sy = (H[3] * px + H[4] * py + H[5]) / w - 0.5;
          if (skipOutside && (sx < -0.5 || sy < -0.5 || sx > sw - 0.5 || sy > sh - 0.5)) continue;
          if (sx < 0) sx = 0; if (sy < 0) sy = 0;
          if (sx > sw - 1) sx = sw - 1; if (sy > sh - 1) sy = sh - 1;
          const x0 = sx | 0, y0 = sy | 0;
          const x1 = x0 + 1 < sw ? x0 + 1 : x0, y1 = y0 + 1 < sh ? y0 + 1 : y0;
          const fx = sx - x0, fy = sy - y0;
          const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          r += src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
          g += src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
          b += src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
          a += src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11;
          hits++;
        }
      }
      if (!hits) continue;
      const o = (y * ow + x) * 4, k = 1 / hits;
      out[o] = r * k; out[o + 1] = g * k; out[o + 2] = b * k;
      out[o + 3] = a * k * hits / (ss * ss);
    }
  }
}

// Non-destructive tone adjustments, applied to rendered pixels only (never to the stored photo).
// White balance and exposure act in linear light; contrast, highlights and shadows act on luminance
// so the stone's own hue is preserved.
function adjustPixels(px, P) {
  if (!P) return;
  const ex = P.exposure || 0, co = P.contrast || 0, te = P.temp || 0, ti = P.tint || 0, hi = P.highlights || 0, sh = P.shadows || 0;
  if (!ex && !co && !te && !ti && !hi && !sh) return;
  const dec = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; dec[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const N = 4096, enc = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) { const l = i / N; enc[i] = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055; }
  const K = 0.005;
  let rg = Math.pow(2, te * K), bg = Math.pow(2, -te * K), gg = Math.pow(2, -ti * K);
  const L = 0.2126 * rg + 0.7152 * gg + 0.0722 * bg;
  const e = Math.pow(2, ex / 50);
  rg *= e / L; gg *= e / L; bg *= e / L;
  const kc = Math.pow(2, co / 100);
  const curve = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    let v = 0.5 + (i / N - 0.5) * kc;
    v = v < 0 ? 0 : v > 1 ? 1 : v;
    v += (sh / 100) * 1.2 * v * (1 - v) * (1 - v);
    v += (hi / 100) * 1.2 * v * v * (1 - v);
    curve[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  for (let i = 0; i < px.length; i += 4) {
    let r = dec[px[i]] * rg, g = dec[px[i + 1]] * gg, b = dec[px[i + 2]] * bg;
    r = enc[r >= 1 ? N : (r * N) | 0]; g = enc[g >= 1 ? N : (g * N) | 0]; b = enc[b >= 1 ? N : (b * N) | 0];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const y2 = curve[y >= 1 ? N : (y * N) | 0];
    if (y > 0.002) { const q = y2 / y; r *= q; g *= q; b *= q; } else { const d = y2 - y; r += d; g += d; b += d; }
    px[i] = r * 255; px[i + 1] = g * 255; px[i + 2] = b * 255;
  }
}

// Solve the 3x3 homography mapping src points -> dst points.
function solveH(src, dst) {
  const A = [], B = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
    const d = A[c][c];
    if (Math.abs(d) < 1e-12) return null;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / d;
      if (!f) continue;
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      B[r] -= f * B[c];
    }
  }
  const h = B.map((v, i) => v / A[i][i]); h.push(1);
  return h;
}
const rectPts = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

function orderCorners(pts) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / 4, cy = pts.reduce((s, p) => s + p[1], 0) / 4;
  const s = pts.slice().sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx));
  let first = 0;
  for (let i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[first][0] + s[first][1]) first = i;
  return [0, 1, 2, 3].map(i => s[(first + i) % 4]);
}


// ======================= from Slab Squarer: auto-detect =======================
function boxBlur(a, w, h, r) {
  const t = new Float32Array(a.length);
  for (let y = 0; y < h; y++) {
    let s = 0; const o = y * w;
    for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      t[o + x] = s / (2 * r + 1);
      s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      a[y * w + x] = s / (2 * r + 1);
      s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x];
    }
  }
}
function morph(m, w, h, r, grow) {
  // separable square dilate (grow) or erode, sliding-window counts so cost doesn't grow with r
  const t = new Uint8Array(m.length), o = new Uint8Array(m.length), win = 2 * r + 1;
  const pass = (src, dst, len, count, stride, lineStride) => {
    for (let l = 0; l < count; l++) {
      const base = l * lineStride;
      let s = grow ? 0 : r;                       // out-of-range counts as 0 for grow, 1 for erode
      for (let k = 0; k <= r && k < len; k++) s += src[base + k * stride];
      if (!grow && r >= len) s += r + 1 - len;
      for (let i = 0; i < len; i++) {
        dst[base + i * stride] = grow ? (s > 0 ? 1 : 0) : (s === win ? 1 : 0);
        const add = i + r + 1, rem = i - r;
        s += add < len ? src[base + add * stride] : (grow ? 0 : 1);
        s -= rem >= 0 ? src[base + rem * stride] : (grow ? 0 : 1);
      }
    }
  };
  pass(m, t, w, h, 1, w);
  pass(t, o, h, w, w, 1);
  return o;
}
function convexHull(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop();
  return lo.concat(up);
}
function polyArea(q) { let a = 0; for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length]; a += p[0] * r[1] - r[0] * p[1]; } return Math.abs(a) / 2; }
function inQuad(q, x, y) {
  let sgn = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (c !== 0) { if (sgn && Math.sign(c) !== sgn) return false; sgn = Math.sign(c); }
  }
  return true;
}
function detectSlab(it) {
  const src = it.disp;
  const f = Math.min(1, 480 / Math.max(src.width, src.height));
  const w = Math.max(16, Math.round(src.width * f)), h = Math.max(16, Math.round(src.height * f));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const cx2 = cv.getContext("2d", { willReadFrequently: true });
  cx2.drawImage(src, 0, 0, w, h);
  const d = cx2.getImageData(0, 0, w, h).data;
  const n = w * h, mn = Math.min(w, h), R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) { R[i] = d[i * 4]; G[i] = d[i * 4 + 1]; B[i] = d[i * 4 + 2]; }

  // --- edge map: lightly smoothed grey, Sobel gradients (kept sharp for precise edges) ---
  const gray = new Float32Array(n);
  for (let i = 0; i < n; i++) gray[i] = 0.3 * R[i] + 0.59 * G[i] + 0.11 * B[i];
  boxBlur(gray, w, h, 1);
  const GX = new Float32Array(n), GY = new Float32Array(n), mags = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    GX[i] = gray[i - w + 1] + 2 * gray[i + 1] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - 1] - gray[i + w - 1];
    GY[i] = gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1];
    if ((x + y) % 7 === 0) mags.push(Math.hypot(GX[i], GY[i]));
  }
  mags.sort((a, b) => a - b);
  const clip = Math.max(40, mags[Math.floor(mags.length * 0.92)] || 40);
  const gAt = (x, y) => {                       // bilinear gradient sample
    if (x < 1 || y < 1 || x >= w - 2 || y >= h - 2) return [0, 0];
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
    const l = (A) => (A[i] * (1 - fx) + A[i + 1] * fx) * (1 - fy) + (A[i + w] * (1 - fx) + A[i + w + 1] * fx) * fy;
    return [l(GX), l(GY)];
  };

  // light-blurred colour for checking which side of an edge the slab is on
  const r1 = R.slice(), g1 = G.slice(), b1 = B.slice();
  for (const ch of [r1, g1, b1]) boxBlur(ch, w, h, 2);
  // --- colour map: heavy blur smears veins into the slab face ---
  const br = Math.max(3, Math.round(mn / 55));
  for (const ch of [R, G, B]) { boxBlur(ch, w, h, br); boxBlur(ch, w, h, br); boxBlur(ch, w, h, br); }
  // texture: local contrast. Speckled granite vs smooth asphalt/sky can share an average colour
  const TX = new Float32Array(n), gm = gray.slice(), g2 = new Float32Array(n);
  for (let i = 0; i < n; i++) g2[i] = gray[i] * gray[i];
  for (const ch of [gm, g2]) { boxBlur(ch, w, h, br); boxBlur(ch, w, h, br); }
  for (let i = 0; i < n; i++) TX[i] = Math.sqrt(Math.max(0, g2[i] - gm[i] * gm[i]));
  boxBlur(TX, w, h, br);
  const TW = 1.2;
  const win = Math.max(3, Math.round(mn * 0.035));
  const med = a => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
  const patch = (px, py) => {
    px = Math.min(w - 1, Math.max(0, Math.round(px))); py = Math.min(h - 1, Math.max(0, Math.round(py)));
    const rs = [], gs = [], bs = [], ts = [];
    for (let y = Math.max(0, py - win); y <= Math.min(h - 1, py + win); y++) for (let x = Math.max(0, px - win); x <= Math.min(w - 1, px + win); x++) { const i = y * w + x; rs.push(R[i]); gs.push(G[i]); bs.push(B[i]); ts.push(TX[i]); }
    return { c: [med(rs), med(gs), med(bs)], t: med(ts), x: px, y: py };
  };
  const cdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // --- colour hypotheses for the slab face ---
  const cur0 = orderCorners(it.corners.map(([u, v]) => [u * w, v * h]));
  const isDefault = it.corners.every((p, i) => Math.abs(p[0] - [0.12, 0.88, 0.88, 0.12][i]) < 1e-3 && Math.abs(p[1] - [0.12, 0.12, 0.88, 0.88][i]) < 1e-3);
  let probes, anchor;
  if (it.seed) {
    anchor = [it.seed[0] * w, it.seed[1] * h];
    const o = win * 2.2;
    probes = [[0, 0], [o, 0], [-o, 0], [0, o], [0, -o]].map(([dx, dy]) => patch(anchor[0] + dx, anchor[1] + dy));
  } else {
    probes = [];
    for (const v of [0.3, 0.5, 0.7]) for (const u of [0.3, 0.5, 0.7]) {
      const q = cur0;
      probes.push(patch(
        (1 - u) * (1 - v) * q[0][0] + u * (1 - v) * q[1][0] + u * v * q[2][0] + (1 - u) * v * q[3][0],
        (1 - u) * (1 - v) * q[0][1] + u * (1 - v) * q[1][1] + u * v * q[2][1] + (1 - u) * v * q[3][1]));
    }
  }
  // medoid first, then other clearly different colours (a probe that landed on the yard or a vein)
  const fdist = (p, q) => Math.hypot(cdist(p.c, q.c), TW * (p.t - q.t));
  const sumD = probes.map(p => probes.reduce((a, q) => a + fdist(p, q), 0));
  const orderIdx = probes.map((_, i) => i).sort((a, b) => sumD[a] - sumD[b]);
  const refs = [];
  for (const i of orderIdx) {
    if (refs.length >= (it.seed ? 2 : 4)) break;
    if (refs.every(r => fdist(r, probes[i]) > 18)) refs.push(probes[i]);
  }

  // --- segmentation candidates ---
  const mr2 = Math.max(1, Math.round(mn / 120)), perim = 2 * (w + h);
  const dist = new Float32Array(n);
  const cands = [];
  const quadFromComp = comp => {
    const pts = [];
    for (let y = 0; y < h; y++) {
      let l = -1, r = -1; const o = y * w;
      for (let x = 0; x < w; x++) if (comp[o + x]) { if (l < 0) l = x; r = x; }
      if (l >= 0) pts.push([l, y], [r + 1, y]);
    }
    let hull = convexHull(pts);
    if (hull.length < 4) return null;
    if (hull.length > 40) { const st = hull.length / 40; hull = Array.from({ length: 40 }, (_, k) => hull[Math.floor(k * st)]); }
    let quad = null, bestA = 0; const m = hull.length;
    for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) for (let c = b + 1; c < m; c++) for (let e = c + 1; e < m; e++) {
      const A = polyArea([hull[a], hull[b], hull[c], hull[e]]);
      if (A > bestA) { bestA = A; quad = [hull[a], hull[b], hull[c], hull[e]]; }
    }
    return quad && bestA > n * 0.015 ? orderCorners(quad.map(p => p.slice())) : null;
  };
  for (const ref of refs) {
    const [mr, mg, mb] = ref.c, mt = ref.t; let maxD = 1;
    for (let i = 0; i < n; i++) { const v = Math.hypot(R[i] - mr, G[i] - mg, B[i] - mb, TW * (TX[i] - mt)); dist[i] = v; if (v > maxD) maxD = v; }
    const hist = new Float64Array(256);
    for (let i = 0; i < n; i++) hist[Math.min(255, (dist[i] / maxD * 255) | 0)]++;
    let sumAll = 0; for (let i = 0; i < 256; i++) sumAll += i * hist[i];
    let wB = 0, sumB = 0, best = -1, thrBin = 40;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = n - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sumAll - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thrBin = t; }
    }
    const thr0 = (thrBin + 0.5) / 255 * maxD;
    const sx = Math.round(anchor ? anchor[0] : ref.x), sy = Math.round(anchor ? anchor[1] : ref.y);
    for (const k of [1.15, 0.9, 0.7]) {
      let mask = new Uint8Array(n);
      for (let i = 0; i < n; i++) mask[i] = dist[i] <= thr0 * k ? 1 : 0;
      mask = morph(morph(mask, w, h, mr2 * 2, true), w, h, mr2 * 2, false);  // close vein gaps
      mask = morph(morph(mask, w, h, mr2 * 3, false), w, h, mr2 * 3, true);  // break thin bridges to the yard
      let seed = -1, bd = Infinity; const sw = win * 2;
      for (let y = Math.max(0, sy - sw); y < Math.min(h, sy + sw); y++) for (let x = Math.max(0, sx - sw); x < Math.min(w, sx + sw); x++) {
        const i = y * w + x; if (mask[i]) { const dd = (x - sx) ** 2 + (y - sy) ** 2; if (dd < bd) { bd = dd; seed = i; } }
      }
      if (seed < 0) continue;
      const comp = new Uint8Array(n), stack = [seed]; comp[seed] = 1; let a = 0, border = 0;
      while (stack.length) {
        const i = stack.pop(); a++;
        const x = i % w, y = (i / w) | 0;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border++;
        if (x > 0 && mask[i - 1] && !comp[i - 1]) { comp[i - 1] = 1; stack.push(i - 1); }
        if (x < w - 1 && mask[i + 1] && !comp[i + 1]) { comp[i + 1] = 1; stack.push(i + 1); }
        if (y > 0 && mask[i - w] && !comp[i - w]) { comp[i - w] = 1; stack.push(i - w); }
        if (y < h - 1 && mask[i + w] && !comp[i + w]) { comp[i + w] = 1; stack.push(i + w); }
      }
      if (a < n * 0.015 || a > n * 0.995) continue;
      const quad = quadFromComp(comp);
      if (quad) cands.push({ quad, comp, border: border / perim });
    }
  }
  if (!isDefault) cands.push({ quad: cur0, comp: null, border: 0 });
  if (!cands.length) return null;

  // --- snap each side to the strongest straight edge near it ---
  const NS = 36;
  const sideScore = (P, Q) => {
    const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1, nx = (Q[1] - P[1]) / L, ny = -(Q[0] - P[0]) / L;
    let pos = 0, neg = 0;
    for (let k = 0; k < NS; k++) {
      const t = 0.08 + 0.84 * (k + 0.5) / NS, g = gAt(P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t);
      const v = g[0] * nx + g[1] * ny;
      if (v > 0) pos += v > clip ? clip : v; else neg -= v < -clip ? -clip : v;
    }
    // one consistent light/dark direction wins; veins (mixed directions) and an occluding
    // object with the opposite contrast count against it instead of adding up
    return (Math.max(pos, neg) - 0.6 * Math.min(pos, neg)) / NS / clip;
  };
  const intersect = (a, b) => {                   // lines given as [P, Q]
    const d1 = [a[1][0] - a[0][0], a[1][1] - a[0][1]], d2 = [b[1][0] - b[0][0], b[1][1] - b[0][1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-6) return null;
    const t = ((b[0][0] - a[0][0]) * d2[1] - (b[0][1] - a[0][1]) * d2[0]) / den;
    return [a[0][0] + d1[0] * t, a[0][1] + d1[1] * t];
  };
  const refine = (quad, radii) => {
    let q = quad.map(p => p.slice()), scores = [0, 0, 0, 0];
    for (const Rr of radii || [Math.max(6, mn * 0.06), Math.max(3, mn * 0.02)]) {
      const lines = [];
      for (let s = 0; s < 4; s++) {
        const P = q[s], Q = q[(s + 1) % 4];
        const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1, nx = (Q[1] - P[1]) / L, ny = -(Q[0] - P[0]) / L;
        const line = (d0, d1) => [[P[0] + nx * d0, P[1] + ny * d0], [Q[0] + nx * d1, Q[1] + ny * d1]];
        let best = sideScore(P, Q), b0 = 0, b1 = 0;
        const st = Math.max(1, Rr / 8);
        for (let d0 = -Rr; d0 <= Rr; d0 += st) for (let d1 = -Rr; d1 <= Rr; d1 += st) {
          const l = line(d0, d1), v = sideScore(l[0], l[1]);
          if (v > best) { best = v; b0 = d0; b1 = d1; }
        }
        for (const fs of [st / 2, st / 4, 0.25]) {
          let improved = true;
          while (improved) {
            improved = false;
            for (const [e0, e1] of [[fs, 0], [-fs, 0], [0, fs], [0, -fs], [fs, fs], [-fs, -fs]]) {
              const l = line(b0 + e0, b1 + e1), v = sideScore(l[0], l[1]);
              if (v > best + 1e-6) { best = v; b0 += e0; b1 += e1; improved = true; }
            }
          }
        }
        lines.push(line(b0, b1)); scores[s] = best;
      }
      const nq = [];
      for (let s = 0; s < 4; s++) {
        const c = intersect(lines[(s + 3) % 4], lines[s]);
        nq.push(c && Math.hypot(c[0] - q[s][0], c[1] - q[s][1]) < Rr * 3 ? c : q[s]);
      }
      q = nq;
    }
    return { q, scores };
  };
  const sizePrior = A => Math.min(1, 0.3 + 1.4 * A);
  const angleOk = q => {
    for (let i = 0; i < 4; i++) {
      const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
      const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
      const cos = (u[0] * v[0] + u[1] * v[1]) / ((Math.hypot(...u) * Math.hypot(...v)) || 1);
      if (cos > 0.906 || cos < -0.906) return false;   // corners between ~25° and ~155°
    }
    return true;
  };

  // --- straight-line candidates (Hough): catches slabs whose colour blends into the background ---
  const diag = Math.ceil(Math.hypot(w, h)), rhoN = 2 * diag + 1, TN = 180;
  const acc = new Float32Array(TN * rhoN), cosT = new Float32Array(TN), sinT = new Float32Array(TN);
  for (let t = 0; t < TN; t++) { cosT[t] = Math.cos(t * Math.PI / TN); sinT[t] = Math.sin(t * Math.PI / TN); }
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, gx = GX[i], gy = GY[i], m = Math.hypot(gx, gy);
    if (m < clip * 0.35) continue;
    let t0 = Math.round(Math.atan2(gy, gx) * TN / Math.PI); t0 = ((t0 % TN) + TN) % TN;
    const wgt = Math.min(m, clip);
    for (let dt = -2; dt <= 2; dt++) {
      let t = t0 + dt, flip = 1;
      if (t < 0) { t += TN; flip = -1; } else if (t >= TN) { t -= TN; flip = -1; }
      const rho = Math.round(x * cosT[t] + y * sinT[t]);
      acc[t * rhoN + rho + diag] += wgt;
    }
  }
  // real slab edges wobble a pixel or two: pool neighbouring distances so their votes add up
  { const row = new Float32Array(rhoN);
    for (let t = 0; t < TN; t++) {
      const o = t * rhoN; row.set(acc.subarray(o, o + rhoN));
      let s5 = 0; for (let r = 0; r < 3 && r < rhoN; r++) s5 += row[r];
      for (let r = 0; r < rhoN; r++) { acc[o + r] = s5; if (r + 3 < rhoN) s5 += row[r + 3]; if (r - 2 >= 0) s5 -= row[r - 2]; }
    } }
  const houghLines = [];
  let firstPeak = 0;
  for (let k = 0; k < 32; k++) {
    let bi = -1, bv = 0;
    for (let i = 0; i < acc.length; i++) if (acc[i] > bv) { bv = acc[i]; bi = i; }
    if (!firstPeak) firstPeak = bv;
    if (bi < 0 || bv < Math.max(mn * clip * 0.1, firstPeak * 0.12)) break;
    const t = (bi / rhoN) | 0, rho = (bi % rhoN) - diag;
    houghLines.push({ t, rho, v: bv });
    for (let dt = -6; dt <= 6; dt++) {
      let tt = t + dt, rr = rho;
      if (tt < 0) { tt += TN; rr = -rho; } else if (tt >= TN) { tt -= TN; rr = -rho; }
      for (let dr = -10; dr <= 10; dr++) { const ri = rr + dr + diag; if (ri >= 0 && ri < rhoN) acc[tt * rhoN + ri] = 0; }
    }
  }
  const lineOf = L => { const c = cosT[L.t], sn = sinT[L.t], x0 = c * L.rho, y0 = sn * L.rho; return [[x0 - sn * 1000, y0 + c * 1000], [x0 + sn * 1000, y0 - c * 1000]]; };
  const Hs = houghLines.filter(L => Math.abs(sinT[L.t]) > 0.7071).slice(0, 10).map(lineOf);
  const Vs = houghLines.filter(L => Math.abs(sinT[L.t]) <= 0.7071).slice(0, 10).map(lineOf);
  const hough = [];
  for (let a = 0; a < Hs.length; a++) for (let b = a + 1; b < Hs.length; b++)
    for (let c = 0; c < Vs.length; c++) for (let e = c + 1; e < Vs.length; e++) {
      const pts = [intersect(Hs[a], Vs[c]), intersect(Hs[a], Vs[e]), intersect(Hs[b], Vs[c]), intersect(Hs[b], Vs[e])];
      if (pts.some(p => !p || p[0] < -0.03 * w || p[0] > 1.03 * w || p[1] < -0.03 * h || p[1] > 1.03 * h)) continue;
      const q = orderCorners(pts);
      if (!angleOk(q) || polyArea(q) < n * 0.015) continue;
      if (anchor && !inQuad(q, anchor[0], anchor[1])) continue;
      const sc = [0, 1, 2, 3].map(s => sideScore(q[s], q[(s + 1) % 4]));
      const edge = 0.65 * sc.reduce((x, y) => x + y, 0) / 4 + 0.35 * Math.min(...sc);
      hough.push({ q, pre: edge * sizePrior(polyArea(q) / n) });
    }
  hough.sort((x, y) => y.pre - x.pre);

  // --- score every candidate: edge support × agreement with the colour region × size ---
  const comps = cands.filter(c => c.comp && c.border < 0.04).map(c => c.comp);
  const fillOf = (q, comp) => {
    let inn = 0, tot = 0, out = 0;
    const xs = q.map(p => p[0]), ys = q.map(p => p[1]);
    const x0 = Math.max(0, Math.min(...xs)), x1 = Math.min(w - 1, Math.max(...xs)), y0 = Math.max(0, Math.min(...ys)), y1 = Math.min(h - 1, Math.max(...ys));
    for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) {
      const insideQ = x >= x0 && x <= x1 && y >= y0 && y <= y1 && inQuad(q, x, y);
      if (insideQ) { tot++; inn += comp[y * w + x]; } else out += comp[y * w + x];
    }
    const precision = tot ? inn / tot : 0, leak = (inn + out) ? out / (inn + out) : 1;
    return precision * (1 - leak);
  };
  const colAt = (x, y) => { x = Math.min(w - 1, Math.max(0, Math.round(x))); y = Math.min(h - 1, Math.max(0, Math.round(y))); const i = y * w + x; return [r1[i], g1[i], b1[i]]; };
  const polarity = q => {
    // slab face colour = median inside the quad; each side should have it on the inside, not the outside
    const xs = q.map(p => p[0]), ys = q.map(p => p[1]), rs = [], gs = [], bs = [];
    const x0 = Math.max(0, Math.min(...xs)), x1 = Math.min(w - 1, Math.max(...xs)), y0 = Math.max(0, Math.min(...ys)), y1 = Math.min(h - 1, Math.max(...ys));
    const st = Math.max(2, Math.round(Math.min(x1 - x0, y1 - y0) / 24));
    for (let y = y0; y <= y1; y += st) for (let x = x0; x <= x1; x += st) if (inQuad(q, x, y)) { const c = colAt(x, y); rs.push(c[0]); gs.push(c[1]); bs.push(c[2]); }
    if (rs.length < 8) return [0, 0, 0, 0];
    const ref = [med(rs), med(gs), med(bs)], off = Math.max(2, mn * 0.012);
    return [0, 1, 2, 3].map(s => {
      const P = q[s], Q = q[(s + 1) % 4], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1, nx = (Q[1] - P[1]) / L, ny = -(Q[0] - P[0]) / L;
      let good = 0;
      for (let k = 0; k < 24; k++) {
        const t = 0.08 + 0.84 * (k + 0.5) / 24, x = P[0] + (Q[0] - P[0]) * t, y = P[1] + (Q[1] - P[1]) * t;
        const dIn = cdist(colAt(x - nx * off, y - ny * off), ref), dOut = cdist(colAt(x + nx * off, y + ny * off), ref);
        if (dOut > dIn + 6) good++;
      }
      return good / 24;
    });
  };
  const regionContrast = q => {
    // colour + texture just inside vs just outside each side; a line through the slab has slab on both sides
    const dd = Math.max(3, br);
    const fAt = (x, y) => { x = Math.min(w - 1, Math.max(0, Math.round(x))); y = Math.min(h - 1, Math.max(0, Math.round(y))); const i = y * w + x; return [r1[i], g1[i], b1[i], TW * TX[i]]; };
    return [0, 1, 2, 3].map(s => {
      const P = q[s], Q = q[(s + 1) % 4], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1, nx = (Q[1] - P[1]) / L, ny = -(Q[0] - P[0]) / L;
      const ins = [[], [], [], []], outs = [[], [], [], []];
      for (let k = 0; k < 24; k++) {
        const t = 0.08 + 0.84 * (k + 0.5) / 24, x = P[0] + (Q[0] - P[0]) * t, y = P[1] + (Q[1] - P[1]) * t;
        const a = fAt(x - nx * dd, y - ny * dd), b = fAt(x + nx * dd, y + ny * dd);
        for (let c = 0; c < 4; c++) { ins[c].push(a[c]); outs[c].push(b[c]); }
      }
      const mi = ins.map(med), mo = outs.map(med);
      return Math.min(1, Math.hypot(mi[0] - mo[0], mi[1] - mo[1], mi[2] - mo[2], mi[3] - mo[3]) / 45);
    });
  };
  const scoreQuad = (q, scores0, comp) => {
    const pol = polarity(q), rc = regionContrast(q);
    const scores = scores0.map((v, i) => v * (0.3 + 0.7 * pol[i]) * (0.35 + 0.65 * rc[i]));
    const edge = 0.65 * scores.reduce((a, b) => a + b, 0) / 4 + 0.35 * Math.min(...scores);
    let fill = 0.8;
    if (comp) fill = fillOf(q, comp);
    else if (comps.length) fill = Math.max(0.5, ...comps.map(cm => fillOf(q, cm)));
    return edge * (0.35 + 0.65 * fill) * sizePrior(polyArea(q) / n);
  };
  const dedup = [];
  let bestC = null;
  const consider = (quad, comp, radii) => {
    if (dedup.some(o => o.every((p, i) => Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1]) < 2))) return;
    dedup.push(quad);
    const { q, scores } = refine(quad, radii);
    if (!angleOk(q) || polyArea(q) < n * 0.015) return;
    if (anchor && !inQuad(q, anchor[0], anchor[1])) return;
    const score = scoreQuad(q, scores, comp);
    if (!bestC || score > bestC.score) bestC = { q, score };
  };
  for (const c of cands) consider(c.quad, c.comp);
  for (const hq of hough.slice(0, 10)) consider(hq.q, null, [Math.max(3, mn * 0.02)]);   // Hough lines are already close: small nudge only
  if (!bestC) return null;
  // gradients live on pixel indices; +0.5 moves them to true image positions
  return bestC.q.map(([x, y]) => [Math.min(1, Math.max(0, (x + 0.5) / w)), Math.min(1, Math.max(0, (y + 0.5) / h))]);
}

function toneStats(img, adj) {
  const w = img.width, h = img.height;
  const x0 = Math.floor(w * 0.04), x1 = Math.ceil(w * 0.96), y0 = Math.floor(h * 0.04), y1 = Math.ceil(h * 0.96);
  const px = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4);
  for (let y = y0, o = 0; y < y1; y++) { px.set(img.data.subarray((y * w + x0) * 4, (y * w + x1) * 4), o); o += (x1 - x0) * 4; }
  adjustPixels(px, adj);
  let sum = 0, sum2 = 0, n = 0, R = 0, G = 0, B = 0, nn = 0, Ra = 0, Ga = 0, Ba = 0;
  const lin = v => v * v * (0.6 + 0.4 * v);   // cheap sRGB to linear
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += y; sum2 += y * y; n++;
    const lr = lin(r), lg = lin(g), lb = lin(b);
    Ra += lr; Ga += lg; Ba += lb;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (y > 0.12 && mx < 0.97 && (mx - mn) / mx < 0.22) { R += lr; G += lg; B += lb; nn++; }
  }
  const mean = sum / n;
  if (nn < n * 0.05) { R = Ra; G = Ga; B = Ba; }
  return { mean, std: Math.sqrt(Math.max(1e-8, sum2 / n - mean * mean)), R: R + 1e-6, G: G + 1e-6, B: B + 1e-6 };
}

// ======================= the app's side: editor, batch, saving into the job =======================
var L = DSC_LAYOUT;
var $ = function (id) { return document.getElementById(id); };
var DISP_MAX = 2048, PREV_MAX = 900, STORE_MAX = 1600, OUT_MAX = 1600;
var GRAB_MOUSE = 48, GRAB_TOUCH = 70, GRAB_INNER_MOUSE = 14, GRAB_INNER_TOUCH = 20, SLOW_FACTOR = 1 / 4;
var DEF = [[0.12, 0.12], [0.88, 0.12], [0.88, 0.88], [0.12, 0.88]];
var ADJ_KEYS = [['exposure', 'Exposure'], ['contrast', 'Contrast'], ['temp', 'Warmth'], ['tint', 'Tint'], ['highlights', 'Highlights'], ['shadows', 'Shadows']];
var MATCH_KEYS = ['exposure', 'contrast', 'temp', 'tint'];
var KEY_SIZE = 'dsc-slab-size';
function zeroAdj() { return { exposure: 0, contrast: 0, temp: 0, tint: 0, highlights: 0, shadows: 0 }; }

/** Inches, with fractions: 63, 63.5, 63 1/2, 63-1/2, 1/2, 63" . */
function parseIn(str) {
  var s = String(str == null ? '' : str).trim().replace(/[″”"]/g, '').replace(/\s*(in|inch|inches)\s*$/i, '').trim();
  if (!s) return NaN;
  var m = s.match(/^(\d+(?:\.\d+)?)?(?:\s*-?\s*(\d+)\/(\d+))?$/);
  if (!m || (m[1] === undefined && m[2] === undefined) || (m[3] !== undefined && +m[3] === 0)) return NaN;
  return (m[1] ? +m[1] : 0) + (m[2] ? +m[2] / +m[3] : 0);
}
function fmtIn(v) { return String(Math.round(v * 100) / 100); }
function lastSize() { try { var v = JSON.parse(localStorage.getItem(KEY_SIZE) || 'null'); if (v && v[0] > 0 && v[1] > 0) return v; } catch (_) {} return null; }

// ---------- DOM ----------
var el = document.createElement('div');
el.id = 'sq'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'sqTitle');
el.innerHTML =
  '<div class="sqHead"><button type="button" id="sqCancel">Cancel</button>' +
    '<div class="sqTitleBox"><b id="sqTitle">Slab photo</b><span id="sqSub"></span></div>' +
    '<button type="button" id="sqSave" class="primary">Save</button></div>' +
  '<div class="sqBody">' +
    '<div class="sqWork">' +
      '<div class="sqStage" id="sqStage"><canvas id="sqCv" aria-label="Slab photo. Drag the four corners onto the slab\'s corners."></canvas><div id="sqBusy">Finding the slab…</div></div>' +
      '<div class="sqTools"><button type="button" id="sqAuto">Auto-detect</button><button type="button" id="sqSeed" aria-pressed="false">Seed slab</button>' +
        '<button type="button" id="sqRot">Rotate 90°</button><button type="button" id="sqReset">Reset corners</button></div>' +
      '<p class="sqHint" id="sqHint"></p>' +
    '</div>' +
    '<div class="sqPanel">' +
      '<section class="sqCard"><h3>Slab</h3>' +
        '<label class="sqF"><span>Name</span><input id="sqName" autocomplete="off"></label>' +
        '<div class="sqDims"><label class="sqF"><span>Width (in)</span><input id="sqW" inputmode="decimal" autocomplete="off"></label>' +
          '<button type="button" id="sqSwap" aria-label="Swap width and height" title="Swap width and height">⇄</button>' +
          '<label class="sqF"><span>Height (in)</span><input id="sqH" inputmode="decimal" autocomplete="off"></label></div>' +
        '<p class="sqErr" id="sqErr" hidden>Enter the width and height in inches. Fractions are fine: 63 1/2.</p>' +
      '</section>' +
      '<section class="sqCard"><div class="sqRowH"><h3>Tone</h3><button type="button" id="sqToneReset" class="sm">Reset</button></div>' +
        '<div class="sqPrevBox"><canvas id="sqPv" aria-label="The squared-up slab. Press and hold to see it without tone changes."></canvas></div>' +
        '<div class="sqRow"><button type="button" id="sqHold" class="sm">Hold for original</button><span class="sqDimsOut" id="sqDimsOut"></span></div>' +
        '<p class="sqNote" id="sqRefInfo"></p>' +
        '<div class="sqRefs" id="sqRefs" role="group" aria-label="Slab to match"></div>' +
        '<div class="sqRow"><button type="button" id="sqMatch" class="primary">Match previous</button><button type="button" id="sqPin" aria-pressed="false">Set as reference</button></div>' +
        '<div class="sqSlider" id="sqStrengthRow" hidden><label for="sqStrength">Match strength</label><output id="sqStrengthOut">100%</output>' +
          '<input type="range" id="sqStrength" min="0" max="100" step="1" value="100"></div>' +
        '<details class="sqAdj"><summary>Adjust</summary><div id="sqSliders"></div></details>' +
      '</section>' +
    '</div>' +
  '</div>';
($('lw') || document.body).appendChild(el);
var cv = $('sqCv'), g = cv.getContext('2d'), pvc = $('sqPv');

// ---------- state ----------
// item: {disp (canvas ≤2048), prevData, corners [[u,v]×4], rot, seed, a (width), b (height), name, adj,
//        matchFull, strength, pin, slab (when editing), srcKey (kept original), autoOriented}
var run = null;   // {items, i, opts, onDone, made: [slab ids], mode}
var view = null, drag = null, sel = -1, seeding = false, showOriginal = false;
function cur() { return run && run.items[run.i]; }

function scaledCanvas(src, w, h, maxSide) {
  var f = Math.min(1, maxSide / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * f)); c.height = Math.max(1, Math.round(h * f));
  var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function loadUrl(url) { return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = url; }); }
function loadFile(f) {
  return new Promise(function (res, rej) {
    var url = URL.createObjectURL(f);
    loadUrl(url).then(function (im) { URL.revokeObjectURL(url); res(im); }, function (e) { URL.revokeObjectURL(url); rej(e); });
  });
}
function makeItem(im, extra) {
  var disp = scaledCanvas(im, im.naturalWidth || im.width, im.naturalHeight || im.height, DISP_MAX);
  var pv = scaledCanvas(disp, disp.width, disp.height, PREV_MAX);
  var size = lastSize() || [126, 63];
  return Object.assign({ disp: disp, prevData: pv.getContext('2d').getImageData(0, 0, pv.width, pv.height),
    corners: DEF.map(function (p) { return p.slice(); }), rot: 0, seed: null, a: size[0], b: size[1], name: '',
    adj: zeroAdj(), matchFull: null, strength: 100, pin: false }, extra || {});
}

// ---------- geometry ----------
/** The corners in order (top-left first, as seen in the photo), then turned so TOP is the slab's top. */
function cornersPx(it, w, h) {
  var o = orderCorners(it.corners.map(function (p) { return [p[0] * w, p[1] * h]; }));
  return [0, 1, 2, 3].map(function (i) { return o[(i + it.rot) % 4]; });
}
function sideLens(c) { return { top: (dist(c[0], c[1]) + dist(c[3], c[2])) / 2, side: (dist(c[0], c[3]) + dist(c[1], c[2])) / 2 }; }
/** Flatten (part of) the photo into a w×h image: the slab, straight on, TOP up. */
function flatten(it, srcData, sw, sh, ow, oh, ss) {
  var H = solveH(rectPts(ow, oh), cornersPx(it, sw, sh)), out = new ImageData(ow, oh);
  if (H) warpPixels(srcData.data, sw, sh, H, out.data, ow, oh, ss, false, 0, oh);
  return out;
}
function flatSmall(it) {
  var key = JSON.stringify([it.corners, it.rot, it.a, it.b]);
  if (it._flat && it._flat.key === key) return it._flat.img;
  var sc = 240 / Math.max(it.a, it.b), ow = Math.max(2, Math.round(it.a * sc)), oh = Math.max(2, Math.round(it.b * sc));
  var img = flatten(it, it.prevData, it.prevData.width, it.prevData.height, ow, oh, 2);
  it._flat = { key: key, img: img };
  return img;
}

// ---------- the stage: photo + corners ----------
function layoutStage() {
  var it = cur(); if (!it) return;
  var box = $('sqStage').getBoundingClientRect(), pad = 22, dpr = Math.min(window.devicePixelRatio || 1, 3);
  var s = Math.min((box.width - 2 * pad) / it.disp.width, (box.height - 2 * pad) / it.disp.height);
  var w = it.disp.width * s, h = it.disp.height * s;
  view = { s: s, ox: (box.width - w) / 2, oy: (box.height - h) / 2, w: box.width, h: box.height, dpr: dpr };
  cv.style.width = box.width + 'px'; cv.style.height = box.height + 'px';
  cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr);
  draw();
}
function cornerCss(it, i) { return [view.ox + it.corners[i][0] * it.disp.width * view.s, view.oy + it.corners[i][1] * it.disp.height * view.s]; }
var AC = '#10B981', AC_DARK = '#059669';
function draw() {
  var it = cur(); if (!it || !view) return;
  var x = g, s = view.s;
  x.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  x.clearRect(0, 0, view.w, view.h);
  x.imageSmoothingQuality = 'high';
  x.drawImage(it.disp, view.ox, view.oy, it.disp.width * s, it.disp.height * s);
  var pts = [0, 1, 2, 3].map(function (i) { return cornerCss(it, i); }), ord = orderCorners(pts);
  x.save(); x.beginPath(); x.rect(0, 0, view.w, view.h);
  x.moveTo(ord[0][0], ord[0][1]); for (var i = 3; i >= 1; i--) x.lineTo(ord[i][0], ord[i][1]); x.closePath();
  x.fillStyle = 'rgba(15,23,42,0.5)'; x.fill('evenodd'); x.restore();
  x.lineWidth = 2; x.strokeStyle = AC;
  x.beginPath(); ord.forEach(function (p, k) { if (k) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.closePath(); x.stroke();
  // which edge becomes the top of the slab
  var c = [0, 1, 2, 3].map(function (k) { return ord[(k + it.rot) % 4]; }), mx = (c[0][0] + c[1][0]) / 2, my = (c[0][1] + c[1][1]) / 2;
  x.font = '700 11px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  var tw = x.measureText('TOP').width + 14;
  x.fillStyle = AC_DARK; x.beginPath(); if (x.roundRect) x.roundRect(mx - tw / 2, my - 10, tw, 20, 10); else x.rect(mx - tw / 2, my - 10, tw, 20); x.fill();
  x.fillStyle = '#fff'; x.fillText('TOP', mx, my + 0.5);
  pts.forEach(function (p, k) {
    x.beginPath(); x.arc(p[0], p[1], k === sel ? 14 : 12, 0, Math.PI * 2);
    x.fillStyle = 'rgba(16,185,129,0.3)'; x.fill();
    x.lineWidth = 2.5; x.strokeStyle = k === sel ? '#fff' : AC; x.stroke();
    x.beginPath(); x.arc(p[0], p[1], 2.4, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill();
  });
  if (it.seed) {
    var sx = view.ox + it.seed[0] * it.disp.width * s, sy = view.oy + it.seed[1] * it.disp.height * s;
    x.lineWidth = 3.5; x.strokeStyle = 'rgba(0,0,0,0.55)';
    x.beginPath(); x.arc(sx, sy, 7, 0, Math.PI * 2); x.moveTo(sx - 13, sy); x.lineTo(sx - 4, sy); x.moveTo(sx + 4, sy); x.lineTo(sx + 13, sy);
    x.moveTo(sx, sy - 13); x.lineTo(sx, sy - 4); x.moveTo(sx, sy + 4); x.lineTo(sx, sy + 13); x.stroke();
    x.lineWidth = 1.8; x.strokeStyle = AC; x.stroke();
  }
  if (drag) drawLoupe(it, pts);
}
/** Magnifier on the side away from the finger, so the corner can be put exactly on the slab's. */
function drawLoupe(it, pts) {
  var x = g, p = pts[drag.i], S = 136, R = S / 2, left = p[0] > view.w / 2;
  var cx = left ? R + 12 : view.w - R - 12, cy = R + 12;
  var zoom = Math.min(6, Math.max(2.5, view.s * 4)), dx = it.corners[drag.i][0] * it.disp.width, dy = it.corners[drag.i][1] * it.disp.height;
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.fillStyle = '#0F172A'; x.fill(); x.clip();
  x.translate(cx, cy); x.scale(zoom, zoom); x.translate(-dx, -dy);
  x.drawImage(it.disp, 0, 0);
  var ord = orderCorners(it.corners.map(function (q) { return [q[0] * it.disp.width, q[1] * it.disp.height]; }));
  x.lineWidth = 1.5 / zoom; x.strokeStyle = AC;
  x.beginPath(); ord.forEach(function (q, k) { if (k) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.closePath(); x.stroke();
  x.restore();
  x.strokeStyle = '#fff'; x.lineWidth = 1;
  x.beginPath(); x.moveTo(cx, cy - 14); x.lineTo(cx, cy + 14); x.moveTo(cx - 14, cy); x.lineTo(cx + 14, cy); x.stroke();
  x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.lineWidth = 3; x.strokeStyle = AC; x.stroke();
}
function evPt(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function nearest(p) {
  var it = cur(), best = -1, bd = Infinity;
  for (var i = 0; i < 4; i++) { var d = dist(p, cornerCss(it, i)); if (d < bd) { bd = d; best = i; } }
  return [best, bd];
}
cv.addEventListener('pointerdown', function (e) {
  var it = cur(); if (!it || !view) return;
  var p = evPt(e);
  if (seeding) {
    it.seed = [Math.min(1, Math.max(0, (p[0] - view.ox) / (it.disp.width * view.s))), Math.min(1, Math.max(0, (p[1] - view.oy) / (it.disp.height * view.s)))];
    setSeeding(false); e.preventDefault(); detect(it); return;
  }
  var n = nearest(p), i = n[0], d = n[1];
  if (d > (e.pointerType === 'mouse' ? GRAB_MOUSE : GRAB_TOUCH)) return;
  var c = cornerCss(it, i);
  // on the circle: follows 1:1; grabbed near it: fine-tune, the corner moves at a quarter of the finger's speed
  drag = { i: i, off: [p[0] - c[0], p[1] - c[1]], id: e.pointerId, slow: d > (e.pointerType === 'mouse' ? GRAB_INNER_MOUSE : GRAB_INNER_TOUCH), startP: p, startC: c };
  sel = i;
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  e.preventDefault(); draw();
});
cv.addEventListener('pointermove', function (e) {
  var it = cur(); if (!it || !drag || e.pointerId !== drag.id) return;
  var p = evPt(e);
  var tx = drag.slow ? drag.startC[0] + (p[0] - drag.startP[0]) * SLOW_FACTOR : p[0] - drag.off[0];
  var ty = drag.slow ? drag.startC[1] + (p[1] - drag.startP[1]) * SLOW_FACTOR : p[1] - drag.off[1];
  it.corners[drag.i] = [Math.min(1, Math.max(0, (tx - view.ox) / (it.disp.width * view.s))), Math.min(1, Math.max(0, (ty - view.oy) / (it.disp.height * view.s)))];
  it._flat = null; draw(); schedulePreview();
});
function endDrag(e) { if (drag && e.pointerId === drag.id) { drag = null; draw(); } }
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
['touchstart', 'touchmove'].forEach(function (t) { cv.addEventListener(t, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });

// ---------- auto-detect ----------
function setSeeding(on) { seeding = !!on; $('sqSeed').setAttribute('aria-pressed', String(seeding)); $('sqSeed').classList.toggle('on', seeding); hint(); }
function detect(it) {
  $('sqBusy').classList.add('on'); $('sqAuto').disabled = true;
  setTimeout(function () {                        // let the screen repaint before the heavy work
    var c = null;
    try { c = detectSlab(it); } catch (e) { c = null; }
    $('sqBusy').classList.remove('on'); $('sqAuto').disabled = false;
    if (cur() !== it) return;
    if (!c) { toast("Couldn't find the slab's edges. Drag the corners onto it by hand."); draw(); return; }
    it.corners = c; it._flat = null; sel = -1;
    if (!it.autoOriented) {                       // the long side of the slab on top when it's wider than tall
      it.autoOriented = true;
      var L = sideLens(cornersPx(it, it.disp.width, it.disp.height));
      if ((L.top < L.side) !== (it.a < it.b)) it.rot = (it.rot + 1) % 4;
    }
    draw(); schedulePreview();
  }, 30);
}

// ---------- fields ----------
function syncFields() {
  var it = cur(); if (!it) return;
  $('sqName').value = it.name || '';
  $('sqW').value = fmtIn(it.a); $('sqH').value = fmtIn(it.b);
  $('sqErr').hidden = true;
}
function onDim() {
  var it = cur(); if (!it) return;
  var a = parseIn($('sqW').value), b = parseIn($('sqH').value), ok = a >= 6 && a <= 240 && b >= 6 && b <= 240;
  $('sqErr').hidden = ok; if (!ok) return false;
  it.a = a; it.b = b; it._flat = null; schedulePreview(); return true;
}
$('sqW').addEventListener('input', onDim); $('sqH').addEventListener('input', onDim);
$('sqName').addEventListener('input', function () { var it = cur(); if (it) it.name = this.value; });
$('sqSwap').onclick = function () { var it = cur(); if (!it) return; var t = it.a; it.a = it.b; it.b = t; it.rot = (it.rot + 1) % 4; it._flat = null; syncFields(); draw(); schedulePreview(); };
el.querySelectorAll('input').forEach(function (i) { i.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') this.blur(); }); });

// ---------- tone ----------
var sliders = $('sqSliders');
ADJ_KEYS.forEach(function (kv) {
  var k = kv[0], d = document.createElement('div'); d.className = 'sqSlider';
  d.innerHTML = '<label for="sqAdj-' + k + '">' + kv[1] + '</label><output id="sqOut-' + k + '">0</output><input type="range" id="sqAdj-' + k + '" min="-100" max="100" step="1" value="0">';
  sliders.appendChild(d);
  d.querySelector('input').addEventListener('input', function () { var it = cur(); if (!it) return; it.adj[k] = +this.value; schedulePreview(); });
});
var fmtAdj = function (v) { return (v > 0 ? '+' : '') + Math.round(v); };
/** The slab whose look this one matches: the reference (if one is set) or the one before it. */
function refSlab(it) {
  var slabs = L.data.slabs.filter(function (s) { return s.img && L.data.images[s.img]; });
  var mine = it.slab && it.slab.id;
  var chosen = it.refId && slabs.find(function (s) { return s.id === it.refId && s.id !== mine; });
  if (chosen) return { slab: chosen, kind: L.data.toneRef === chosen.id ? 'reference' : 'chosen' };
  var pinned = slabs.find(function (s) { return s.id === L.data.toneRef && s.id !== mine; });
  if (pinned) return { slab: pinned, kind: 'reference' };
  var i = mine ? slabs.findIndex(function (s) { return s.id === mine; }) : slabs.length;
  return i > 0 ? { slab: slabs[i - 1], kind: 'previous' } : null;
}
var refCache = {};
/** A small copy of a saved slab's (already toned) photo, for matching. Loads once. */
function refImage(slab) {
  var c = refCache[slab.img];
  if (c) return c.img || null;
  refCache[slab.img] = {};
  loadUrl(L.data.images[slab.img]).then(function (im) {
    var k = 240 / Math.max(im.naturalWidth, im.naturalHeight), w = Math.max(2, Math.round(im.naturalWidth * k)), h = Math.max(2, Math.round(im.naturalHeight * k));
    var t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').drawImage(im, 0, 0, w, h);
    refCache[slab.img].img = t.getContext('2d').getImageData(0, 0, w, h);
    renderTone();
  });
  return null;
}
function refImageP(slab) {
  return loadUrl(L.data.images[slab.img]).then(function (im) {
    var k = 240 / Math.max(im.naturalWidth, im.naturalHeight), w = Math.max(2, Math.round(im.naturalWidth * k)), h = Math.max(2, Math.round(im.naturalHeight * k));
    var t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').drawImage(im, 0, 0, w, h);
    return t.getContext('2d').getImageData(0, 0, w, h);
  });
}
/** Match an item's tone to a reference image (replacing any earlier match), at full strength. */
function applyMatch(it, img) {
  var M2 = computeMatch(it, img);
  if (it.matchFull) MATCH_KEYS.forEach(function (k) { it.adj[k] -= it.matchFull[k] * it.strength / 100; });
  it.strength = 100;
  MATCH_KEYS.forEach(function (k) { it.adj[k] = Math.max(-100, Math.min(100, it.adj[k] + M2[k])); });
  it.matchFull = M2;
}
// Lighting + white-balance transfer (from Slab Squarer): solve exposure, contrast, warmth and tint so
// this slab looks lit like the reference. Contrast only partly matched, white balance clamped.
function computeMatch(it, refImg) {
  var tgt = flatSmall(it);
  var Rs = toneStats(refImg, zeroAdj()), S0 = toneStats(tgt, zeroAdj());
  var targetStd = S0.std * Math.sqrt(Rs.std / S0.std), a = zeroAdj();
  var lin = function (v) { return Math.pow(Math.max(v, 1e-4), 2.2); };
  var clamp = function (v, m) { return Math.max(-m, Math.min(m, v)); };
  var rb = function (s) { return s.R / s.B; }, gm = function (s) { return s.G / ((s.R + s.B) / 2); };
  for (var k = 0; k < 7; k++) {
    var S = toneStats(tgt, a);
    a.exposure = clamp(a.exposure + 0.9 * 50 * Math.log2(lin(Rs.mean) / lin(S.mean)), 100);
    a.contrast = clamp(a.contrast + 0.9 * 100 * Math.log2(targetStd / S.std), 50);
    a.temp = clamp(a.temp + 0.9 * Math.log2(rb(Rs) / rb(S)) / 0.01, 80);
    a.tint = clamp(a.tint - 0.9 * Math.log2(gm(Rs) / gm(S)) / 0.005, 60);
  }
  MATCH_KEYS.forEach(function (key) { a[key] = Math.round(a[key]); });
  return a;
}
$('sqMatch').onclick = function () {
  var it = cur(), ref = it && refSlab(it), img = ref && refImage(ref.slab);
  if (!it || !ref) return;
  if (!img) { toast('Loading the other slab… tap again in a moment.'); return; }
  applyMatch(it, img);                             // full match to start; turn it down if it's too much
  schedulePreview();
  toast('Matched to ' + ref.slab.name);
};
$('sqStrength').addEventListener('input', function () {
  var it = cur(); if (!it || !it.matchFull) return;
  var ns = +this.value, ds = (ns - it.strength) / 100;
  MATCH_KEYS.forEach(function (k) { it.adj[k] = Math.max(-100, Math.min(100, it.adj[k] + it.matchFull[k] * ds)); });
  it.strength = ns; schedulePreview();
});
$('sqPin').onclick = function () {
  var it = cur(); if (!it) return;
  if (it.slab) { L.data.toneRef = L.data.toneRef === it.slab.id ? null : it.slab.id; L.changed(); }
  else it.pin = !it.pin;
  renderTone();
};
$('sqToneReset').onclick = function () { var it = cur(); if (!it) return; it.adj = zeroAdj(); it.matchFull = null; it.strength = 100; schedulePreview(); };
function holdOriginal(on) { if (showOriginal === on) return; showOriginal = on; $('sqHold').setAttribute('aria-pressed', String(on)); renderPreview(); }
[$('sqHold'), pvc].forEach(function (b) {
  b.addEventListener('pointerdown', function (e) { e.preventDefault(); holdOriginal(true); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { b.addEventListener(t, function () { holdOriginal(false); }); });
  b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
});
function renderTone() {
  var it = cur(); if (!it) return;
  var ref = refSlab(it), pinned = it.slab ? L.data.toneRef === it.slab.id : it.pin;
  if (ref) refImage(ref.slab);
  $('sqPin').setAttribute('aria-pressed', String(!!pinned)); $('sqPin').classList.toggle('on', !!pinned);
  $('sqPin').textContent = pinned ? 'Reference ✓' : 'Set as reference';
  $('sqMatch').disabled = !ref;
  $('sqMatch').textContent = ref ? 'Match to ' + ref.slab.name : 'Match';
  $('sqRefInfo').textContent = ref ? 'Pick the slab to match, then tap Match. ' + (ref.kind === 'reference' ? ref.slab.name + ' is the reference.' : '')
    : pinned ? 'This slab is the reference: the others in this job match to it.' : 'The first slab with a photo: nothing to match yet. Set it as the reference so the rest match it.';
  renderRefs(it, ref);
  ADJ_KEYS.forEach(function (kv) {
    var v = Math.round(it.adj[kv[0]] || 0), inp = $('sqAdj-' + kv[0]);
    if (document.activeElement !== inp) inp.value = String(v);
    $('sqOut-' + kv[0]).textContent = fmtAdj(v);
  });
  $('sqStrengthRow').hidden = !it.matchFull;
  if (it.matchFull) { if (document.activeElement !== $('sqStrength')) $('sqStrength').value = String(it.strength); $('sqStrengthOut').textContent = Math.round(it.strength) + '%'; }
}

// The other slabs with photos, as thumbnails: tap one to match this slab to it.
var refsKey = '';
function renderRefs(it, ref) {
  var mine = it.slab && it.slab.id;
  var list = L.data.slabs.filter(function (s) { return s.img && L.data.images[s.img] && s.id !== mine; });
  var key = list.map(function (s) { return s.id + s.img + s.name; }).join('|') + '#' + (ref ? ref.slab.id : '') + '#' + L.data.toneRef;
  if (key === refsKey) return; refsKey = key;
  var box = $('sqRefs'); box.hidden = !list.length;
  box.innerHTML = list.map(function (s) {
    var on = ref && ref.slab.id === s.id;
    return '<button type="button" class="sqRef' + (on ? ' on' : '') + '" data-id="' + s.id + '" aria-pressed="' + !!on + '">'
      + '<img alt="" src="' + L.data.images[s.img] + '"><span>' + s.name.replace(/</g, '&lt;') + (L.data.toneRef === s.id ? ' ★' : '') + '</span></button>';
  }).join('');
}
$('sqRefs').addEventListener('click', function (e) {
  var b = e.target.closest('.sqRef'), it = cur(); if (!b || !it) return;
  it.refId = b.dataset.id; renderTone();
});

// ---------- preview: the squared-up slab, with its tone ----------
var pvQueued = false;
function schedulePreview() { if (pvQueued) return; pvQueued = true; requestAnimationFrame(function () { pvQueued = false; renderPreview(); }); }
function renderPreview() {
  var it = cur(); if (!it) return;
  var box = pvc.parentElement, maxW = Math.max(120, box.clientWidth - 20), maxH = 190;   // inside its padding
  var s = Math.min(maxW / it.a, maxH / it.b), dpr = Math.min(window.devicePixelRatio || 1, 2);
  var cssW = Math.max(1, Math.round(it.a * s)), cssH = Math.max(1, Math.round(it.b * s)), ow = Math.round(cssW * dpr), oh = Math.round(cssH * dpr);
  var img = flatten(it, it.prevData, it.prevData.width, it.prevData.height, ow, oh, 1);
  if (!showOriginal) adjustPixels(img.data, it.adj);
  pvc.style.width = cssW + 'px'; pvc.style.height = cssH + 'px'; pvc.width = ow; pvc.height = oh;
  pvc.getContext('2d').putImageData(img, 0, 0);
  $('sqDimsOut').textContent = fmtIn(it.a) + '″ × ' + fmtIn(it.b) + '″';
  renderTone(); hint();
}
function hint() {
  var it = cur(); if (!it) return;
  $('sqHint').textContent = seeding ? 'Tap the slab’s face (not a vein) and it’s found from there.'
    : 'Drag the 4 corners onto the slab’s corners — grab just beside one to fine-tune it. TOP marks the slab’s top edge (Rotate 90° moves it).';
}

// ---------- tools ----------
$('sqAuto').onclick = function () { var it = cur(); if (!it) return; setSeeding(false); detect(it); };
$('sqSeed').onclick = function () { if (!cur()) return; setSeeding(!seeding); };
$('sqRot').onclick = function () { var it = cur(); if (!it) return; it.rot = (it.rot + 1) % 4; it._flat = null; draw(); schedulePreview(); };
$('sqReset').onclick = function () { var it = cur(); if (!it) return; setSeeding(false); it.corners = DEF.map(function (p) { return p.slice(); }); it.seed = null; it._flat = null; draw(); schedulePreview(); };

// ---------- saving into the job ----------
/** The squared-up, toned photo at full quality (≤1600px on its long side), as a JPEG data URL. */
function renderOut(it) {
  var sw = it.disp.width, sh = it.disp.height;
  if (!it._src) it._src = it.disp.getContext('2d').getImageData(0, 0, sw, sh);
  var Ls = sideLens(cornersPx(it, sw, sh)), native = Math.max(Ls.top / it.a, Ls.side / it.b);
  var ppi = Math.min(OUT_MAX / Math.max(it.a, it.b), Math.max(4, native));
  var ow = Math.max(2, Math.round(it.a * ppi)), oh = Math.max(2, Math.round(it.b * ppi));
  var out = flatten(it, it._src, sw, sh, ow, oh, ow * oh <= 1600000 ? 2 : 1);
  adjustPixels(out.data, it.adj);
  var c = document.createElement('canvas'); c.width = ow; c.height = oh; c.getContext('2d').putImageData(out, 0, 0);
  return c.toDataURL('image/jpeg', 0.85);
}
function save() {
  var it = cur(); if (!it) return;
  if (onDim() === false) { $('sqW').focus(); return; }
  $('sqSave').disabled = true; $('sqSave').textContent = 'Saving…';
  setTimeout(function () {
    try {
      var img = L.addImage(renderOut(it));
      var src = it.srcKey || L.addImage(scaledCanvas(it.disp, it.disp.width, it.disp.height, STORE_MAX).toDataURL('image/jpeg', 0.8));
      var photo = { img: img, crop: null, src: src, quad: it.corners.map(function (p) { return { x: p[0], y: p[1] }; }), rot: it.rot,
        tone: { adj: Object.assign({}, it.adj), matchFull: it.matchFull, strength: it.strength }, flipX: false, flipY: false };
      var name = (it.name || '').trim();
      try { localStorage.setItem(KEY_SIZE, JSON.stringify([it.a, it.b])); } catch (_) {}
      var id;
      if (it.slab) {
        id = it.slab.id;
        L.updateSlab(id, Object.assign({ name: name || it.slab.name, w: it.a, h: it.b }, photo));
      } else {
        var s = L.addSlab(Object.assign({ name: name || undefined, w: it.a, h: it.b, material: run.opts.material, thick: run.opts.thick }, photo));
        id = s.id;
        if (it.pin) { L.data.toneRef = id; L.changed(); }
      }
      run.made.push(id);
    } catch (e) { toast("Couldn't save that photo: " + (e && e.message ? e.message : e)); }
    $('sqSave').disabled = false;
    next();
  }, 30);
}
function next() {
  if (!run) return;
  if (run.i + 1 < run.items.length) { run.i++; show(); return; }
  close(true);
}
function show() {
  var it = cur(); if (!it) return;
  var n = run.items.length;
  sel = -1; drag = null; setSeeding(false); showOriginal = false;
  $('sqTitle').textContent = it.slab ? 'Edit slab photo' : 'Slab photo';
  $('sqSub').textContent = n > 1 ? 'Photo ' + (run.i + 1) + ' of ' + n : (it.slab ? it.slab.name : '');
  $('sqSave').textContent = run.i + 1 < n ? 'Save & next' : 'Save';
  if (!it.slab && !it.name) it.name = 'Slab ' + (L.data.slabs.length + 1);
  syncFields();
  requestAnimationFrame(function () {
    layoutStage(); schedulePreview();
    if (it.autoDetect) { it.autoDetect = false; detect(it); }   // a new photo: find the slab right away
  });
}
function close(saved) {
  var r = run; run = null; drag = null; el.classList.remove('on');
  if (r && r.onDone) r.onDone(r.made, saved);
}
$('sqCancel').onclick = function () { close(false); };
$('sqSave').onclick = save;
window.addEventListener('resize', function () { if (run) { layoutStage(); schedulePreview(); } });
el.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') close(false); });
function toast(t) { if (window.DSC_LAYOUT_VIEW && DSC_LAYOUT_VIEW.toast) DSC_LAYOUT_VIEW.toast(t); else alert(t); }
function busy(on, t) { $('sqBusy').textContent = t || 'Finding the slab…'; $('sqBusy').classList.toggle('on', on); }

return {
  /** New slabs from photos (one or several): each is squared up and sized, then saved as a slab
   *  with the given material / thickness. onDone(ids of the slabs made, finished). */
  fromPhotos: function (files, opts, onDone) {
    files = Array.prototype.filter.call(files || [], function (f) { return f && (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name || '')); });
    if (!files.length) return;
    run = { items: [], i: 0, opts: opts || {}, onDone: onDone, made: [] };
    el.classList.add('on'); busy(true, 'Opening ' + (files.length > 1 ? files.length + ' photos' : 'the photo') + '…');
    var r = run, failed = 0;
    files.reduce(function (p, f) {
      return p.then(function () { return loadFile(f).then(function (im) { r.items.push(makeItem(im, { autoDetect: true })); }, function () { failed++; }); });
    }, Promise.resolve()).then(function () {
      if (run !== r) return;
      busy(false);
      if (failed) toast(failed === 1 ? "One photo couldn't be opened — try a JPEG." : failed + " photos couldn't be opened — try JPEG.");
      if (!r.items.length) { close(false); return; }
      show();
    });
  },
  /** Re-square / re-tone a slab's photo (from its original when kept), or give it a new photo. */
  edit: function (slab, onDone, file) {
    if (!slab) return;
    run = { items: [], i: 0, opts: {}, onDone: onDone, made: [] };
    el.classList.add('on'); busy(true, 'Opening the photo…');
    var r = run, keep = !file && slab.src && slab.quad && L.data.images[slab.src];
    var p = file ? loadFile(file) : loadUrl(L.data.images[keep ? slab.src : slab.img]);
    p.then(function (im) {
      if (run !== r) return;
      busy(false);
      var extra = { slab: slab, a: slab.w, b: slab.h, name: slab.name, srcKey: keep ? slab.src : null, autoDetect: !!file };
      if (keep) Object.assign(extra, { corners: slab.quad.map(function (q) { return [q.x, q.y]; }), rot: slab.rot || 0 });
      else if (!file) {   // a photo saved before the squarer: its frame (or the whole photo) is the slab
        var c = slab.crop; extra.corners = c ? [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]] : [[0, 0], [1, 0], [1, 1], [0, 1]];
        extra.autoOriented = true;
      }
      if (!file && slab.tone) Object.assign(extra, { adj: Object.assign(zeroAdj(), slab.tone.adj || {}), matchFull: slab.tone.matchFull || null, strength: slab.tone.strength == null ? 100 : slab.tone.strength });
      if (file) extra.autoOriented = false;
      r.items.push(makeItem(im, extra)); show();
    }, function () { close(false); toast("Couldn't open that photo — try a JPEG."); });
  },
  /** Give other slabs the look of slab refId: each is re-toned from its own photo to match it.
   *  onStep(done, total) after each; resolves with how many were matched. */
  matchSlabs: function (ids, refId, onStep) {
    var ref = L.slab(refId); if (!ref || !ref.img) return Promise.resolve(0);
    var done = 0;
    return refImageP(ref).then(function (refImg) {
      return ids.reduce(function (p, id) {
        return p.then(function () {
          var slab = L.slab(id); if (!slab || !slab.img || id === refId) return;
          var keep = slab.src && slab.quad && L.data.images[slab.src];
          return loadUrl(L.data.images[keep ? slab.src : slab.img]).then(function (im) {
            var c = slab.crop, extra = { slab: slab, a: slab.w, b: slab.h, name: slab.name };
            if (keep) Object.assign(extra, { corners: slab.quad.map(function (q) { return [q.x, q.y]; }), rot: slab.rot || 0 });
            else extra.corners = c ? [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]] : [[0, 0], [1, 0], [1, 1], [0, 1]];
            if (slab.tone) Object.assign(extra, { adj: Object.assign(zeroAdj(), slab.tone.adj || {}), matchFull: slab.tone.matchFull || null, strength: slab.tone.strength == null ? 100 : slab.tone.strength });
            var it = makeItem(im, extra);
            if (!keep) { // an older photo with no original kept: its saved image is the source, start untoned
              it.adj = zeroAdj(); it.matchFull = null;
            }
            applyMatch(it, refImg);
            var patch = { img: L.addImage(renderOut(it)), tone: { adj: Object.assign({}, it.adj), matchFull: it.matchFull, strength: it.strength } };
            if (!keep) patch.src = slab.img;   // keep the untoned one as the original from now on
            if (!keep) { patch.quad = it.corners.map(function (p) { return { x: p[0], y: p[1] }; }); patch.rot = 0; patch.crop = null; }
            L.updateSlab(id, patch);
            done++; if (onStep) onStep(done, ids.length);
          }, function () { /* photo couldn't be opened: skip it */ });
        });
      }, Promise.resolve());
    }).then(function () { return done; });
  },
  isOpen: function () { return !!run; },
  parseIn: parseIn,
  _cur: cur,
};
})();
