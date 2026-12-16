// Client-facing 3D view of the job: the countertops assembled in space, floating on a clean
// background (no cabinets or walls), with no prices anywhere.
//
//   Tops         every piece that isn't a backsplash / waterfall / miter apron, at its Drawing
//                position and angle (not its slab position), its true slab thickness thick, the
//                top surface at 36". Seamed pieces are built part by part, so each part carries
//                its own slab veining; a hairline groove marks the seam.
//   Backsplash   stood up on the nearest parallel top edge, flush with it, rising from the surface.
//   Waterfall    stood down from the nearest parallel top edge, toward the floor.
//   Miter apron  the Edges › Mitered return piece (pc.miterOf): hangs from its top's edge, its
//                drawn width = the drop height. Unmitered edges and cutout walls stay at slab
//                thickness.
//   Cutouts      sinks, faucet holes, outlets: open holes. Cooktops: a black glass top, slightly
//                raised. Shapes come straight from the drawing (bumps, radii, fillets, arches).
//   Texture      each part's patch of its slab photo, exactly as placed and turned in Layout
//                (crop included); no photo / not on a slab: a generated stone texture for the
//                job's material type.
//
// Light: soft studio light (sky + one soft-shadow sun) with a shadow catcher below. Renders only
// when something changes (camera move, texture loaded): nothing runs while you just look.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Render3dData, R3Piece, R3Part, R3Point, R3Cutout } from '../dsc/bridge';

export interface LayoutSlab {
  id: string; w: number; h: number; img?: string | null; crop?: { x: number; y: number; w: number; h: number } | null;
  /** Stone type and thickness (mm) set on the slab in Layout; flips mirror its photo (bookmatching). */
  material?: string; thick?: number; flipX?: boolean; flipY?: boolean;
}
export interface SceneInput {
  data: Render3dData;
  layout: { slabs?: LayoutSlab[]; images?: Record<string, string> } | null;
  thicknessIn: number;      // slab thickness, inches
  stoneType: string;        // Quartz, Marble, Granite, Quartzite, Porcelain…
}
export interface SceneHandle {
  reset(): void; dispose(): void;
  stats(): { meshes: number; textured: number; procedural: number; vertical: number; mitered: number; attached: string[]; raised: string[]; levels: string[] };
  /** Look from a direction (x, y, z), at a fraction of the reset distance (for checks / presets). */
  look(dir: [number, number, number], zoom?: number, at?: [number, number, number]): void;
}

const TOP = 36;             // counter surface height (in)
const PAD = 0.01;

// ---------- 2D helpers ----------
type P = R3Point;
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y;
const len = (a: P) => Math.hypot(a.x, a.y);
function pointIn(p: P, pts: P[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function centroid(pts: P[]): P {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j].x * pts[i].y - pts[i].x * pts[j].y; a += f; cx += (pts[j].x + pts[i].x) * f; cy += (pts[j].y + pts[i].y) * f;
  }
  if (Math.abs(a) < 1e-9) return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  return { x: cx / (3 * a), y: cy / (3 * a) };
}
/** A cutout's outline in drawing inches (same shapes as the drawing tool). */
function cutoutOutline(co: R3Cutout): P[] {
  const w = co.w, d = co.shape === 'round' ? co.w : co.d, out: P[] = [];
  if (co.shape === 'round' || co.shape === 'oval') {
    for (let k = 0; k < 40; k++) { const t = (k / 40) * Math.PI * 2; out.push({ x: Math.cos(t) * w / 2, y: Math.sin(t) * d / 2 }); }
  } else {
    const r = Math.min(Math.max(0, co.r || 0), w / 2, d / 2), hx = w / 2 - r, hy = d / 2 - r;
    const corners: [number, number, number][] = [[hx, hy, 0], [-hx, hy, Math.PI / 2], [-hx, -hy, Math.PI], [hx, -hy, Math.PI * 1.5]];
    corners.forEach(([cx, cy, a0]) => {
      if (r < 1e-6) { out.push({ x: cx, y: cy }); return; }
      for (let k = 0; k <= 6; k++) { const t = a0 + (k / 6) * Math.PI / 2; out.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r }); }
    });
  }
  const c = Math.cos(co.ang || 0), s = Math.sin(co.ang || 0);
  return out.map(p => ({ x: co.x + p.x * c - p.y * s, y: co.y + p.x * s + p.y * c }));
}

// ---------- stone textures (no slab photo) ----------
function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
const STONE_LOOK: Record<string, { base: string; vein?: string; veins?: number; width?: number; speck?: string[]; specks?: number }> = {
  Quartz: { base: '#F2F0EB', speck: ['#D9D5CC', '#C8C3B8', '#FFFFFF'], specks: 9000, vein: 'rgba(150,145,138,.35)', veins: 3, width: 1.2 },
  Quartzite: { base: '#E9E4DA', vein: 'rgba(120,108,92,.42)', veins: 7, width: 5 },
  Marble: { base: '#F3F3F1', vein: 'rgba(110,112,118,.55)', veins: 9, width: 1.6 },
  Granite: { base: '#BDB6AA', speck: ['#2B2B2B', '#5A5550', '#E8E3D8', '#8E857A', '#D9CFC0'], specks: 60000 },
  Porcelain: { base: '#F6F6F4', vein: 'rgba(90,92,98,.6)', veins: 6, width: 2.4 },
  Dolomite: { base: '#F1F1EE', vein: 'rgba(125,128,134,.45)', veins: 8, width: 1.8 },
  Limestone: { base: '#E6DECD', speck: ['#D6CCB8', '#EFE8DA'], specks: 12000 },
  Travertine: { base: '#E3D6BF', vein: 'rgba(170,150,118,.35)', veins: 14, width: 1.2 },
  Onyx: { base: '#E9D3A8', vein: 'rgba(170,120,60,.4)', veins: 10, width: 6 },
};
const LOOK_ALIAS: Record<string, string> = { Caesarstone: 'Quartz', Neolith: 'Porcelain', Dekton: 'Porcelain' };
function stoneCanvas(type: string): HTMLCanvasElement {
  const look = STONE_LOOK[LOOK_ALIAS[type] || type] || STONE_LOOK.Quartz;
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!, r = rng(type.split('').reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7) % 2147483646 + 1);
  g.fillStyle = look.base; g.fillRect(0, 0, S, S);
  if (look.speck) for (let i = 0; i < (look.specks || 0); i++) { g.fillStyle = look.speck[Math.floor(r() * look.speck.length)]; const s = 0.6 + r() * 2.2; g.fillRect(r() * S, r() * S, s, s); }
  if (look.vein) {
    g.strokeStyle = look.vein; g.lineCap = 'round';
    for (let v = 0; v < (look.veins || 0); v++) {   // wandering veins that wrap (tile) seamlessly
      let x = r() * S, y = r() * S, a = r() * Math.PI * 2; g.lineWidth = (look.width || 1.5) * (0.5 + r());
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 160; k++) {
        a += (r() - 0.5) * 0.5; x += Math.cos(a) * 9; y += Math.sin(a) * 9;
        if (x < 0 || x > S || y < 0 || y > S) { g.stroke(); x = (x + S) % S; y = (y + S) % S; g.beginPath(); g.moveTo(x, y); } else g.lineTo(x, y);
        if (r() < 0.02) { g.stroke(); g.lineWidth = (look.width || 1.5) * (0.3 + r()); g.beginPath(); g.moveTo(x, y); }
      }
      g.stroke();
    }
  }
  return c;
}

// ---------- the scene ----------
export function mountScene(el: HTMLElement, input: SceneInput): SceneHandle {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block'; renderer.domElement.style.touchAction = 'none';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 20000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;          // no per-frame loop: render only on change
  controls.screenSpacePanning = true;
  controls.maxPolarAngle = Math.PI * 0.495;
  let queued = false;
  const render = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; renderer.render(scene, camera); }); };
  controls.addEventListener('change', render);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd6dbe3, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  const root = new THREE.Group(); scene.add(root);
  const disposables: { dispose(): void }[] = [];
  const stats = { meshes: 0, textured: 0, procedural: 0, vertical: 0, mitered: 0, attached: [] as string[], raised: [] as string[], levels: [] as string[] };
  const T = Math.max(0.2, input.thicknessIn);
  const { data } = input;
  const slabs: Record<string, LayoutSlab> = {};
  (input.layout?.slabs || []).forEach(s => { slabs[s.id] = s; });
  const images = input.layout?.images || {};

  // materials: one per slab photo (loaded async), one shared stone look
  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const slabMats: Record<string, THREE.MeshStandardMaterial> = {};
  function slabMaterial(slab: LayoutSlab): THREE.MeshStandardMaterial | null {
    if (!slab.img || !images[slab.img]) return null;
    if (!slabMats[slab.img]) {
      const tex = loader.load(images[slab.img], render);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
      tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;   // past the photo's edge: mirrored stone, not smeared edge pixels
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.32, metalness: 0, side: THREE.DoubleSide });
      slabMats[slab.img] = m; disposables.push(tex, m);
    }
    return slabMats[slab.img];
  }
  // generated stone, one look per stone type (a slab's own material in Layout, else the job's)
  const stoneMats: Record<string, THREE.MeshStandardMaterial> = {};
  function stoneFor(type: string): THREE.MeshStandardMaterial {
    if (!stoneMats[type]) {
      const tex = new THREE.CanvasTexture(stoneCanvas(type));
      tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = maxAniso;
      stoneMats[type] = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0, side: THREE.DoubleSide });
      disposables.push(tex, stoneMats[type]);
    }
    return stoneMats[type];
  }
  const isStone = (m: THREE.Material) => Object.values(stoneMats).includes(m as THREE.MeshStandardMaterial);

  /** Texture coordinate of a drawing point on a part: its spot on the slab photo, or tiled stone. */
  function uvOf(q: P, part: R3Part | null): [number, number] {
    const slab = part && part.slab ? slabs[part.slab] : null;
    if (part && slab && slab.img && images[slab.img]) {
      const c = Math.cos(part.ang), s = Math.sin(part.ang), dx = q.x - part.c.x, dy = q.y - part.c.y;
      let sx = dx * c - dy * s + part.x, sy = dx * s + dy * c + part.y;
      if (slab.flipX) sx = slab.w - sx;   // mirrored photo, as on the Layout slab
      if (slab.flipY) sy = slab.h - sy;
      const cr = slab.crop || { x: 0, y: 0, w: 1, h: 1 };
      return [cr.x + (sx / slab.w) * cr.w, 1 - (cr.y + (sy / slab.h) * cr.h)];
    }
    return [q.x / 110, -q.y / 110];
  }

  const PROFILE = (input.data.profile || '').toLowerCase();
  const bevel = PROFILE.includes('bullnose') ? Math.min(T * 0.45, 0.6) : PROFILE.includes('bevel') ? Math.min(T * 0.3, 0.25) : 0.05;
  const bevelSegs = PROFILE.includes('bullnose') ? 4 : 1;

  type V3 = [number, number, number];
  /** Clip a triangle to one side of a line (in the shape plane); fan the piece back into triangles. */
  function clipSide(t: V3[], o: P, n: P, keep: 1 | -1): V3[][] {
    const d = (v: V3) => ((v[0] - o.x) * n.x + (v[1] - o.y) * n.y) * keep;
    const out: V3[] = [];
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3], da = d(a), db = d(b);
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) { const k = da / (da - db); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]); }
    }
    const tris: V3[][] = [];
    for (let i = 1; i + 1 < out.length; i++) tris.push([out[0], out[i], out[i + 1]]);
    return tris;
  }
  /**
   * A whole piece as one body: its exact outline and every hole, then sliced along its seam lines
   * so each sliver can take the veining of the slab part it belongs to (a sink straddling a seam
   * shows each side's own slab). `toShape` / `toPlan` go between drawing inches and the piece's
   * own 2D frame; `place` puts the body in the world.
   */
  function buildPiece(pc: R3Piece, toShape: (p: P) => P, toPlan: (p: P) => P, place: THREE.Matrix4, cutouts: R3Cutout[], deform?: (v: V3) => V3) {
    const parts = data.parts.filter(p => p.pieceId === pc.id);
    const fitsPiece = (h: P[]) => h.every(q => pointIn(q, pc.pts));
    const holes = cutouts.filter(co => co.type !== 'coCook').map(cutoutOutline).filter(fitsPiece);
    const sh = new THREE.Shape(pc.pts.map(toShape).map(p => new THREE.Vector2(p.x, p.y)));
    holes.forEach(h => sh.holes.push(new THREE.Path(h.map(toShape).map(p => new THREE.Vector2(p.x, p.y)))));
    const geo0 = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(0.05, T - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: bevelSegs, curveSegments: 8,
    });
    const src = (geo0.index ? geo0.toNonIndexed() : geo0).getAttribute('position').array as ArrayLike<number>;
    let tris: V3[][] = [];
    for (let i = 0; i < src.length; i += 9) tris.push([[src[i], src[i + 1], src[i + 2] + bevel], [src[i + 3], src[i + 4], src[i + 5] + bevel], [src[i + 6], src[i + 7], src[i + 8] + bevel]]);
    geo0.dispose();
    // slice along each seam line (extra cuts are harmless: they only add vertices)
    if (parts.length > 1) (pc.seams || []).forEach(([a, b]) => {
      const A = toShape(a), B = toShape(b), L = len(sub(B, A)); if (L < 1e-6) return;
      const n = { x: -(B.y - A.y) / L, y: (B.x - A.x) / L };
      tris = tris.flatMap(t => clipSide(t, A, n, 1).concat(clipSide(t, A, n, -1)));
    });
    // which part each sliver belongs to
    const c0 = centroid(pc.pts), fallback = parts.find(pt => pointIn(c0, pt.pts)) || parts[0] || null;
    const partOf = (t: V3[]): R3Part | null => {
      if (parts.length < 2) return fallback;
      const q = toPlan({ x: (t[0][0] + t[1][0] + t[2][0]) / 3, y: (t[0][1] + t[1][1] + t[2][1]) / 3 });
      let best = parts.find(pt => pointIn(q, pt.pts)) || null;
      if (!best) { let bd = Infinity; parts.forEach(pt => { const d = len(sub(q, centroid(pt.pts))); if (d < bd) { bd = d; best = pt; } }); }
      return best;
    };
    // group slivers by material (slab photo, or stone), build one geometry with groups
    const byMat = new Map<THREE.Material, { part: R3Part | null; t: V3[] }[]>();
    tris.forEach(t => {
      const part = partOf(t), slab = part && part.slab ? slabs[part.slab] : null;
      const m = (slab && slabMaterial(slab)) || stoneFor((slab && slab.material) || input.stoneType);
      if (!byMat.has(m)) byMat.set(m, []);
      byMat.get(m)!.push({ part, t });
    });
    const pos: number[] = [], uv: number[] = [], mats: THREE.Material[] = [];
    const geo = new THREE.BufferGeometry();
    byMat.forEach((list, m) => {
      const start = pos.length / 3;
      list.forEach(({ part, t }) => t.forEach(v0 => { const v = deform ? deform(v0) : v0; pos.push(v[0], v[1], v[2]); const w = uvOf(toPlan({ x: v[0], y: v[1] }), part); uv.push(w[0], w[1]); }));
      geo.addGroup(start, pos.length / 3 - start, mats.length); mats.push(m);
      if (isStone(m)) stats.procedural++; else stats.textured++;
    });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.applyMatrix4(place); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats); mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh); disposables.push(geo); stats.meshes++;
    geo.computeBoundingBox(); const bb = geo.boundingBox!; stats.levels.push(`${pc.name} ${bb.min.y.toFixed(2)}..${bb.max.y.toFixed(2)}`);
  }

  // ---------- tops ----------
  const isVertical = (pc: R3Piece) => pc.role === 'backsplash' || pc.role === 'waterfall' || !!pc.miterOf;
  const tops = data.pieces.filter(pc => !isVertical(pc) && pc.pts.length >= 3);
  // drawing (x, y) -> world (x, y=height, z=y): shape lies flat, extruded downward from the top
  const flat = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)).setPosition(0, TOP, 0);
  const id = (p: P) => p;

  // ---------- miter joints ----------
  // A waterfall or apron on a Mitered edge meets the top in a 45° miter, the way it's fabricated,
  // and the drawn outline stays the true outside size: the top's surface is exactly as drawn, its
  // edge cut back underneath at 45°; the waterfall's outer face is flush with the drawn edge, its
  // inner face cut at 45° to meet the top. Where two mitered pieces meet at a corner, their outer
  // faces meet at the drawn corner and their inner faces stop short (half the corner's angle), so
  // the corner is one vertical miter line. Nothing reaches outside the drawn shape, so every face
  // shows real slab photo (strips past a part's spot on the slab smeared the photo's edge pixels). Done by moving the vertices on those faces
  // (the extruded shapes have vertices exactly on them). Backsplashes sit on top (a butt joint).
  const att = new Map<number, Edge | null>();
  data.pieces.filter(isVertical).forEach(v => att.set(v.id, attachEdge(v)));
  const isJoint = (v: R3Piece) => {
    const ed = att.get(v.id); if (!ed || v.role === 'backsplash') return false;
    return v.role === 'waterfall' || !!v.miterOf || (ed.pc.edged as unknown[])[ed.i] === 'mitered';
  };
  const joints = data.pieces.filter(v => isVertical(v) && isJoint(v)).map(v => ({ v, ed: att.get(v.id)! }));
  const BAND = bevel + 0.02;
  /** How far a vertical piece reaches from its edge (height up, or drop down). */
  function dropOf(v: R3Piece, ed: Edge): number {
    const ws = v.pts.map(q => dot(sub(q, ed.a), ed.n));
    const sign = ws.reduce((s, w) => s + w, 0) >= 0 ? 1 : -1, gap = Math.min(...ws.map(w => w * sign));
    return Math.max(...ws.map(w => w * sign - gap));
  }
  // A mitered apron is a build-up: it stands on the cabinets where a plain slab's underside sits
  // (TOP − T), so it raises its top above the other counters by (apron − T). Waterfalls go to the
  // floor and don't raise anything (a miter piece 12"+ deep counts as a waterfall).
  const lifts = new Map<number, number>();
  joints.forEach(({ v, ed }) => {
    if (v.role === 'waterfall') return;
    const d = dropOf(v, ed); if (d >= 12) return;
    lifts.set(ed.pc.id, Math.max(lifts.get(ed.pc.id) || 0, d - T));
  });
  const lift = (pc: R3Piece) => Math.max(0, lifts.get(pc.id) || 0);
  const flatAt = (h: number) => h ? flat.clone().setPosition(0, TOP + h, 0) : flat;
  tops.forEach(pc => { const h = lift(pc); if (h > 0.01) stats.raised.push(`${pc.name} +${Math.round(h * 100) / 100}"`); });
  function topDeform(pc: R3Piece): ((q: V3) => V3) | undefined {
    const mine = joints.filter(j => j.ed.pc.id === pc.id).map(j => j.ed);
    if (!mine.length) return undefined;
    return q => {
      let x = q[0], y = q[1];
      const k = Math.max(0, Math.min(T, q[2]));   // z = 0 at the surface (stays put), T underneath (cut back by T)
      mine.forEach(ed => {
        const dx = q[0] - ed.a.x, dy = q[1] - ed.a.y, d = dx * ed.n.x + dy * ed.n.y, t = dx * ed.e.x + dy * ed.e.y;
        if (Math.abs(d) <= BAND && t >= -BAND && t <= ed.L + BAND) { x -= ed.n.x * k; y -= ed.n.y * k; }
      });
      return [x, y, q[2]];
    };
  }
  /** How far a mitered piece's end reaches past the corner per inch of thickness, when the next
   *  edge round that corner is mitered too (1 for a square corner); 0 = a plain end. */
  function cornerK(ed: Edge, atEnd: boolean): number {
    const P = ed.pc.pts, n = P.length, vi = atEnd ? (ed.i + 1) % n : ed.i, other = atEnd ? (ed.i + 1) % n : (ed.i - 1 + n) % n;
    if (!joints.some(j => j.ed.pc.id === ed.pc.id && j.ed.i === other)) return 0;
    const prev = P[(vi - 1 + n) % n], cur = P[vi], next = P[(vi + 1) % n];
    const u = sub(prev, cur), w = sub(next, cur), ang = Math.acos(Math.max(-1, Math.min(1, dot(u, w) / (len(u) * len(w) || 1))));
    if (ang < 0.2 || ang > Math.PI - 0.05) return 0;
    const mid = { x: cur.x + (u.x / len(u) + w.x / len(w)) * 0.3, y: cur.y + (u.y / len(u) + w.y / len(w)) * 0.3 };
    if (!pointIn(mid, P)) return 0;   // an inside corner: the pieces don't meet there
    return 1 / Math.tan(ang / 2);
  }

  tops.forEach(pc => buildPiece(pc, id, id, flatAt(lift(pc)), pc.cutouts, topDeform(pc)));

  // seam grooves: a hairline on the surface (lines are added below, once the vertical pieces are up)
  const seamPts: number[] = [];
  data.pieces.forEach(pc => (pc.seams || []).forEach(([a, b]) => { if (!isVertical(pc)) { const h = TOP + lift(pc) + PAD; seamPts.push(a.x, h, a.y, b.x, h, b.y); } }));

  // cooktops: black glass, slightly raised
  const cookMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.12, metalness: 0.2 });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3d, roughness: 0.5 });
  disposables.push(cookMat, ringMat);
  tops.forEach(pc => pc.cutouts.filter(co => co.type === 'coCook').forEach(co => {
    const g = new THREE.BoxGeometry(co.w, 0.25, co.d); disposables.push(g);
    const m = new THREE.Mesh(g, cookMat); m.position.set(co.x, TOP + lift(pc) + 0.125 + PAD, co.y); m.rotation.y = -(co.ang || 0);
    m.castShadow = true; root.add(m); stats.meshes++;
    [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]].forEach(([fx, fy]) => {   // four burner rings
      const rg = new THREE.RingGeometry(Math.min(co.w, co.d) * 0.13, Math.min(co.w, co.d) * 0.15, 40); disposables.push(rg);
      const r = new THREE.Mesh(rg, ringMat); r.rotation.x = -Math.PI / 2; r.position.set(fx * co.w, 0.126, fy * co.d); m.add(r);
    });
  }));

  // ---------- backsplash, waterfall, miter aprons: stand them on their top's edge ----------
  interface Edge { a: P; e: P; n: P; L: number; pc: R3Piece; i: number }
  function edgesOf(pc: R3Piece): Edge[] {
    const out: Edge[] = [], P = pc.pts;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], L = len(sub(b, a)); if (L < 3) continue;
      const e = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }; let n = { x: -e.y, y: e.x };
      const m = { x: (a.x + b.x) / 2 + n.x * 0.3, y: (a.y + b.y) / 2 + n.y * 0.3 };
      if (pointIn(m, P)) n = { x: -n.x, y: -n.y };            // n points out of the top
      out.push({ a, e, n, L, pc, i });
    }
    return out;
  }
  /** The top edge a vertical piece belongs to: parallel to its length, nearest, overlapping it. */
  function attachEdge(v: R3Piece): Edge | null {
    let longest = { L: 0, e: { x: 1, y: 0 } };
    for (let i = 0; i < v.pts.length; i++) { const d = sub(v.pts[(i + 1) % v.pts.length], v.pts[i]), L = len(d); if (L > longest.L) longest = { L, e: { x: d.x / L, y: d.y / L } }; }
    const c = centroid(v.pts);
    // made from an edge (Mitered, or Draw › Waterfall / Backsplash): that exact edge, whatever
    // the piece's shape (a 35" waterfall off a 25.5" end is longer than the edge it hangs from)
    const parent = v.miterOf ? tops.find(t => t.id === v.miterOf!.pieceId) : null;
    if (parent && v.miterOf!.edge < parent.pts.length) {
      const P = parent.pts, i = v.miterOf!.edge, a = P[i], b = P[(i + 1) % P.length], L = len(sub(b, a));
      if (L > 0.01) {
        const e = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }; let n = { x: -e.y, y: e.x };
        const m = { x: (a.x + b.x) / 2 + n.x * 0.3, y: (a.y + b.y) / 2 + n.y * 0.3 };
        if (pointIn(m, P)) n = { x: -n.x, y: -n.y };
        return { a, e, n, L, pc: parent, i };
      }
    }
    const pool = v.miterOf ? tops.filter(t => t.id === v.miterOf!.pieceId) : tops;
    let best: Edge | null = null, bd = Infinity;
    pool.forEach(t => edgesOf(t).forEach(ed => {
      if (Math.abs(ed.e.x * longest.e.y - ed.e.y * longest.e.x) > 0.17) return;   // not parallel (±10°)
      const us = v.pts.map(q => dot(sub(q, ed.a), ed.e)), lo = Math.min(...us), hi = Math.max(...us);
      if (hi < 0.5 || lo > ed.L - 0.5) return;                                    // doesn't run along it
      const dist = Math.abs(dot(sub(c, ed.a), ed.n));
      if (dist < bd) { bd = dist; best = ed; }
    }));
    return best;
  }
  data.pieces.filter(isVertical).forEach(v => {
    const ed = att.get(v.id) ?? null;
    if (!ed) { buildPiece(v, id, id, flat, v.cutouts); return; }   // nothing to stand on: lay it flat
    const ws = v.pts.map(q => dot(sub(q, ed.a), ed.n));
    const sign = ws.reduce((s, w) => s + w, 0) >= 0 ? 1 : -1;      // drawn outside (+) or inside (−) the top
    const gap = Math.min(...ws.map(w => w * sign));
    const up = v.role === 'backsplash';
    // piece frame: u along the edge, v away from it (= height up, or drop down)
    const toShape = (q: P): P => { const d = sub(q, ed.a); return { x: dot(d, ed.e), y: (dot(d, ed.n) * sign - gap) * (up ? 1 : -1) }; };
    const toPlan = (s: P): P => { const vv = (up ? s.y : -s.y) + gap; return { x: ed.a.x + ed.e.x * s.x + ed.n.x * vv * sign, y: ed.a.y + ed.e.y * s.x + ed.n.y * vv * sign }; };
    // world: x along the edge, y up, thickness: a backsplash sits on the top (inward), a
    // waterfall / apron hangs just outside the edge, flush with the surface
    const ex = new THREE.Vector3(ed.e.x, 0, ed.e.y), ey = new THREE.Vector3(0, 1, 0);
    const ez = up ? new THREE.Vector3(-ed.n.x, 0, -ed.n.y) : new THREE.Vector3(ed.n.x, 0, ed.n.y);
    // mitered: the outer face (z = T) flush with the drawn edge, so the piece sits just inside it;
    // the outer face reaches the surface, the inner face is cut back by T (meets the top's undercut);
    // at a corner with another mitered piece the outer face runs to the drawn corner and the inner
    // face stops short (vertical miter)
    const xs = v.pts.map(q => toShape(q).x), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const drop = Math.max(...v.pts.map(q => -toShape(q).y));
    const jo = !up && joints.some(j => j.v.id === v.id);
    const kS = jo && Math.abs(x0) < 0.6 ? cornerK(ed, false) : 0, kE = jo && Math.abs(x1 - ed.L) < 0.6 ? cornerK(ed, true) : 0;
    const inset = jo ? T : 0;
    const place = new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(ed.a.x - ed.n.x * inset, TOP + lift(ed.pc) + (up ? PAD : 0), ed.a.y - ed.n.y * inset);
    let deform: ((q: V3) => V3) | undefined;
    if (jo) deform = q => {
      let x = q[0], y = q[1]; const z = q[2], cut = Math.max(0, T - z);
      if (y >= -BAND) y -= cut;
      if (kS && x <= x0 + BAND) x += cut * kS;
      if (kE && x >= x1 - BAND) x -= cut * kE;
      return [x, y, z];
    };
    buildPiece(v, toShape, toPlan, place, v.cutouts, deform);
    stats.vertical++;
    if (jo) {
      stats.mitered++;
      // hairlines: along the miter at the surface, down a mitered corner, down any seam on its face
      const W = (x: number, h: number, out: number): number[] => [ed.a.x + ed.e.x * x + ed.n.x * out, TOP + lift(ed.pc) + h, ed.a.y + ed.e.y * x + ed.n.y * out];
      seamPts.push(...W(x0, PAD, PAD), ...W(x1, PAD, PAD));
      if (kE) seamPts.push(...W(x1, 0, PAD), ...W(x1, -drop, PAD));
      (v.seams || []).forEach(([a]) => { const x = toShape(a).x; if (x > x0 + 0.5 && x < x1 - 0.5) seamPts.push(...W(x, 0, PAD), ...W(x, -drop, PAD)); });
    }
    const hs = v.pts.map(q => dot(sub(q, ed.a), ed.n) * sign - gap);
    stats.attached.push(`${v.name} → ${ed.pc.name}, ${up ? 'up' : 'down'} ${Math.round(Math.max(...hs) * 100) / 100}"`);
  });

  if (seamPts.length) {
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(seamPts, 3));
    const sm = new THREE.LineBasicMaterial({ color: 0x3f3f46, transparent: true, opacity: 0.75 });
    root.add(new THREE.LineSegments(sg, sm)); disposables.push(sg, sm);
  }

  // ---------- floor shadow, light, camera ----------
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const span = Math.max(size.x, size.z, 60);
  const floorY = box.min.y - (stats.vertical && box.min.y < TOP - 20 ? 0.02 : 10);
  const floorGeo = new THREE.PlaneGeometry(span * 4, span * 4), floorMat = new THREE.ShadowMaterial({ opacity: 0.16 });
  const floor = new THREE.Mesh(floorGeo, floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(center.x, floorY, center.z); floor.receiveShadow = true;
  scene.add(floor); disposables.push(floorGeo, floorMat);
  sun.position.set(center.x + span * 0.35, TOP + span * 1.1, center.z + span * 0.6); sun.target.position.copy(center);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = span * 4; sc.updateProjectionMatrix();

  function reset() {
    // fit the whole job in both directions (a narrow iPhone screen is limited by its width)
    const vf = (camera.fov * Math.PI / 180) / 2, hf = Math.atan(Math.tan(vf) * camera.aspect);
    const r = Math.max(size.length() / 2, 30), dist = r / Math.sin(Math.min(vf, hf)) * 1.02;
    const dir = new THREE.Vector3(0.55, 0.7, 1).normalize();
    camera.position.copy(center).addScaledVector(dir, dist); camera.near = Math.max(0.5, dist / 200); camera.far = dist * 20; camera.updateProjectionMatrix();
    controls.target.copy(center); controls.minDistance = r * 0.25; controls.maxDistance = dist * 4; controls.update(); render();
  }
  function fitSize() {
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix(); render();
  }
  const ro = new ResizeObserver(fitSize); ro.observe(el);
  fitSize(); reset();

  return {
    reset,
    stats: () => ({ ...stats, attached: stats.attached.slice(), raised: stats.raised.slice(), levels: stats.levels.slice() }),
    look(dir, zoom = 1, at) {
      const r = Math.max(size.length() / 2, 30), vf = (camera.fov * Math.PI / 180) / 2, hf = Math.atan(Math.tan(vf) * camera.aspect);
      const target = at ? new THREE.Vector3(...at) : center.clone();
      camera.position.copy(target).addScaledVector(new THREE.Vector3(...dir).normalize(), r / Math.sin(Math.min(vf, hf)) * zoom);
      controls.target.copy(target); controls.update(); render();
    },
    dispose() {
      ro.disconnect(); controls.dispose();
      disposables.forEach(d => d.dispose()); renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
