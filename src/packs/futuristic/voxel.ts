import { THREE, defineMesh, type MeshFrame } from '@/engine/mesh';

/**
 * A floating voxel island: a seeded height map built from cubes, with a lake, trees and a rocky
 * underside, flanked by little voxel clouds. Lighting is baked into the cube faces the way voxel
 * editors do it: each corner is darkened by its neighbours (ambient occlusion) and faces are
 * shaded by a sun whose shadows are traced through the voxel grid.
 */

type Theme = { flowers: string[]; grass: string; sand: string; leaves: string[]; dirt: string; stone: string; water: string; snow: string; trunk: string; skyTop: string; skyBottom: string };

const THEMES: Record<string, Theme> = {
  summer: { flowers: ['#ffd84a', '#ff6f91', '#ffffff'], grass: '#79c35a', sand: '#e8d39a', leaves: ['#3e9b4f', '#4fb35a', '#2f8545'], dirt: '#8b5a3a', stone: '#958b80', water: '#3fa9e0', snow: '#f4f7fb', trunk: '#6b4428', skyTop: '#8fc7f2', skyBottom: '#e9f3fb' },
  autumn: { flowers: ['#f2b33d', '#c9452c', '#7a3b2e'], grass: '#b4b35a', sand: '#e6cf98', leaves: ['#e0782f', '#c9452c', '#f2b33d'], dirt: '#7c4d33', stone: '#8f8a86', water: '#3d8fb8', snow: '#f6f2ea', trunk: '#5b3a25', skyTop: '#f1b98a', skyBottom: '#fbe9d6' },
  winter: { flowers: ['#d84a4a', '#ffffff', '#9fd0ff'], grass: '#eef3f8', sand: '#dfe6ee', leaves: ['#2f6b57', '#3d7d66', '#e9f0f6'], dirt: '#6d5a52', stone: '#7f8a99', water: '#6cc3e8', snow: '#ffffff', trunk: '#4e3a30', skyTop: '#9fb7d9', skyBottom: '#eef2f8' },
  blossom: { flowers: ['#ffffff', '#ffd84a', '#f48fb9'], grass: '#8fd17a', sand: '#f1dfb0', leaves: ['#f7a8c8', '#f48fb9', '#fbc8dc'], dirt: '#8b5e4a', stone: '#a49aa8', water: '#58c4d8', snow: '#fff6fa', trunk: '#6a4535', skyTop: '#c9b6f0', skyBottom: '#fde8f0' },
};

const DIRS: [number, number, number][] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
// Tangents u, v with u × v = n, so quads wind counter-clockwise seen from outside.
const TANGENTS: [number, number, number][][] = [
  [[0, 1, 0], [0, 0, 1]], [[0, 0, 1], [0, 1, 0]],
  [[0, 0, 1], [1, 0, 0]], [[1, 0, 0], [0, 0, 1]],
  [[1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0]],
];

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

/** Visible faces of a set of voxels as one geometry with baked occlusion, sun and sky light. */
function meshVoxels(vox: Map<string, THREE.Color>, sun: THREE.Vector3, skyTint: THREE.Color, shadowFrom?: Map<string, THREE.Color>): THREE.BufferGeometry {
  const solid = (x: number, y: number, z: number) => vox.has(key(x, y, z));
  const blocker = shadowFrom ?? vox;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const sunCol = new THREE.Color(1.0, 0.93, 0.82).multiplyScalar(1.15);
  const occl = [0.42, 0.62, 0.8, 1.0];
  for (const [k, c] of vox) {
    const [x, y, z] = k.split(',').map(Number);
    for (let f = 0; f < 6; f++) {
      const n = DIRS[f];
      if (solid(x + n[0], y + n[1], z + n[2])) continue;
      const [u, v] = TANGENTS[f];
      // Sun: traced through the grid from the face centre.
      const ndl = n[0] * sun.x + n[1] * sun.y + n[2] * sun.z;
      let lit = Math.max(0, ndl);
      if (lit > 0) {
        let px = x + n[0] * 0.51;
        let py = y + n[1] * 0.51;
        let pz = z + n[2] * 0.51;
        for (let s = 0; s < 48; s++) {
          px += sun.x * 0.4;
          py += sun.y * 0.4;
          pz += sun.z * 0.4;
          if (blocker.has(key(Math.round(px), Math.round(py), Math.round(pz)))) {
            lit = 0;
            break;
          }
        }
      }
      const base = pos.length / 3;
      const ao: number[] = [];
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const ox = x + n[0], oy = y + n[1], oz = z + n[2];
        const s1 = solid(ox + u[0] * su, oy + u[1] * su, oz + u[2] * su) ? 1 : 0;
        const s2 = solid(ox + v[0] * sv, oy + v[1] * sv, oz + v[2] * sv) ? 1 : 0;
        const cr = solid(ox + u[0] * su + v[0] * sv, oy + u[1] * su + v[1] * sv, oz + u[2] * su + v[2] * sv) ? 1 : 0;
        const level = s1 && s2 ? 0 : 3 - (s1 + s2 + cr);
        ao.push(level);
        pos.push(
          x + 0.5 * (n[0] + u[0] * su + v[0] * sv),
          y + 0.5 * (n[1] + u[1] * su + v[1] * sv),
          z + 0.5 * (n[2] + u[2] * su + v[2] * sv),
        );
        const sky = (n[1] < 0 ? 0.42 : 0.48 + 0.22 * n[1]) * occl[level];
        const sunPart = lit * (0.5 + 0.4 * occl[level]);
        col.push(
          c.r * (skyTint.r * sky + sunCol.r * sunPart),
          c.g * (skyTint.g * sky + sunCol.g * sunPart),
          c.b * (skyTint.b * sky + sunCol.b * sunPart),
        );
      }
      // Split the quad along the diagonal that keeps occlusion gradients smooth.
      if (ao[0] + ao[2] >= ao[1] + ao[3]) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

function buildIsland(f: MeshFrame, theme: Theme, size: number, trees: number, water: number) {
  const vox = new Map<string, THREE.Color>();
  const rng = f.rng;
  const noise = f.noise;
  const jitter = (hex: string) => new THREE.Color(hex).multiplyScalar(0.93 + rng.next() * 0.12);
  const R = size / 2;
  const tops = new Map<string, number>();
  const waterY = 1;
  const lakeAngle = rng.range(0, Math.PI * 2);
  const lakeX = Math.cos(lakeAngle) * R * 0.28;
  const lakeZ = Math.sin(lakeAngle) * R * 0.28;
  for (let x = -R; x < R; x++) {
    for (let z = -R; z < R; z++) {
      const r = Math.hypot(x + 0.5, z + 0.5) / R;
      const wobble = 0.16 * noise.n2(x * 0.18 + 3.1, z * 0.18 - 1.7);
      const mask = 1 - smooth(0.62, 1.0, r + wobble);
      if (mask <= 0.02) continue;
      const hills = noise.n2(x * 0.11 + 10, z * 0.11 + 4) * 0.5 + 0.5;
      const peak = Math.max(0, noise.n2(x * 0.07 - 6, z * 0.07 + 2)) * 9;
      let h = Math.round(mask * (2 + hills * 5 + peak * mask));
      h = Math.max(h, waterY);
      // A lake bowl at a seeded spot, its outline roughened by noise.
      const dl = Math.hypot(x + 0.5 - lakeX, z + 0.5 - lakeZ) / R + 0.12 * noise.n2(x * 0.3 + 40, z * 0.3 - 20);
      const lakeR = water > 0 ? 0.1 + water * 0.5 : -1;
      if (dl < lakeR + 0.3) h = Math.round(waterY + 1 + smooth(lakeR, lakeR + 0.3, dl) * (h - waterY - 1));
      if (dl < lakeR) h = Math.min(h, waterY - 1 - Math.round((1 - dl / lakeR) * 2.5));
      const bottom = -Math.round(mask * mask * (5 + 9 * (0.5 + 0.5 * noise.n2(x * 0.25, z * 0.25))) + 1);
      tops.set(`${x},${z}`, h);
      for (let y = bottom; y <= h; y++) {
        let c: string;
        if (y === h) {
          if (h >= 9) c = theme.snow;
          else if (h <= waterY) c = theme.sand;
          else c = theme.grass;
        } else if (y >= h - 2) c = theme.dirt;
        else c = theme.stone;
        vox.set(key(x, y, z), jitter(c));
      }
    }
  }
  // Water fills the hollows up to the lake level (only where it is enclosed by land).
  const waterVox = new Map<string, THREE.Color>();
  for (const [k, h] of tops) {
    if (h >= waterY) continue;
    const [x, z] = k.split(',').map(Number);
    for (let y = h + 1; y <= waterY; y++) waterVox.set(key(x, y, z), new THREE.Color(theme.water).multiplyScalar(0.96 + rng.next() * 0.06));
  }
  // Trees on grass.
  const candidates = [...tops.entries()].filter(([, h]) => h > waterY + 1 && h < 8);
  const placed: [number, number][] = [];
  for (let i = 0; i < trees * 3 && placed.length < trees; i++) {
    const [k, h] = candidates[rng.int(0, candidates.length - 1)] ?? ['0,0', 0];
    const [x, z] = k.split(',').map(Number);
    if (placed.some(([a, b]) => Math.abs(a - x) + Math.abs(b - z) < 4)) continue;
    placed.push([x, z]);
    const height = 2 + rng.int(0, 2);
    for (let y = 1; y <= height; y++) vox.set(key(x, h + y, z), jitter(theme.trunk));
    const leaf = theme.leaves[rng.int(0, theme.leaves.length - 1)];
    const top = h + height;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (let dy = 0; dy <= 2; dy++) {
          if (dy === 2 && (dx !== 0 || dz !== 0) && rng.next() < 0.7) continue;
          if (dy === 0 && Math.abs(dx) + Math.abs(dz) === 2 && rng.next() < 0.5) continue;
          if (dy === 0 && dx === 0 && dz === 0) continue;
          vox.set(key(x + dx, top + dy, z + dz), jitter(leaf));
        }
    vox.set(key(x, top, z), jitter(leaf));
  }
  // Flowers and pebbles on the grass.
  for (const [k, h] of tops) {
    if (h <= waterY || h >= 9) continue;
    const [x, z] = k.split(',').map(Number);
    if (vox.has(key(x, h + 1, z))) continue;
    const roll = rng.next();
    if (roll < 0.035) vox.set(key(x, h + 1, z), jitter(theme.flowers[rng.int(0, theme.flowers.length - 1)]));
    else if (roll < 0.05) vox.set(key(x, h + 1, z), jitter(theme.stone));
  }
  return { vox, waterVox };
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export const generators = [
  defineMesh({
    id: 'futuristic.voxel',
    name: 'Voxel island',
    rebuild: ['theme', 'size', 'trees', 'water', 'clouds'],
    toneMapping: 'neutral',
    // Multisampled polygon edges can land a sample differently when the camera is offset for a tile,
    // so tiled exports would not match a single pass to the pixel. Export in one pass instead.
    caps: { tile: 'free' },
    params: {
      theme: {
        type: 'select',
        label: 'Season',
        group: 'color',
        default: 'summer',
        options: [
          { value: 'summer', label: 'Summer' },
          { value: 'autumn', label: 'Autumn' },
          { value: 'winter', label: 'Winter' },
          { value: 'blossom', label: 'Blossom' },
        ],
        rand: ['summer', 'autumn', 'winter', 'blossom'],
      },
      size: { type: 'int', label: 'Island size', group: 'shape', default: 24, min: 14, max: 32, rand: [20, 28], animatable: false },
      trees: { type: 'int', label: 'Trees', group: 'shape', default: 7, min: 0, max: 16, rand: [4, 10], animatable: false },
      water: { type: 'float', label: 'Lakes', group: 'shape', hint: 'How much of the island is water.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8], animatable: false },
      clouds: { type: 'int', label: 'Clouds', group: 'shape', default: 4, min: 0, max: 8, rand: [2, 6], animatable: false },
      tilt: { type: 'float', label: 'Camera height', group: 'shape', default: 0.55, min: 0.2, max: 1, rand: [0.4, 0.7] },
      spin: { type: 'int', label: 'Turns per loop', group: 'motion', hint: 'Whole turns of the camera around the island each loop.', default: 1, min: 0, max: 3, rand: [1, 1] },
      bob: { type: 'float', label: 'Float', group: 'motion', hint: 'How much the island rises and falls.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
    },
    setup(_kit, f) {
      const p = f.params;
      const theme = THEMES[String(p.theme)] ?? THEMES.summer;
      const scene = new THREE.Scene();
      const sun = new THREE.Vector3(0.55, 0.78, 0.32).normalize();
      const skyTint = new THREE.Color(theme.skyTop).lerp(new THREE.Color('#ffffff'), 0.4);
      const { vox, waterVox } = buildIsland(f, theme, Number(p.size), Number(p.trees), Number(p.water));
      const all = new Map([...vox, ...waterVox]);

      const material = new THREE.MeshBasicMaterial({ vertexColors: true });
      const island = new THREE.Group();
      island.add(new THREE.Mesh(meshVoxels(vox, sun, skyTint, all), material));
      if (waterVox.size) {
        const waterMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.86 });
        island.add(new THREE.Mesh(meshVoxels(waterVox, sun, skyTint, all), waterMat));
      }
      scene.add(island);

      // Clouds: small flat voxel clusters circling the island.
      const clouds: { obj: THREE.Mesh; r: number; a: number; y: number; dir: number }[] = [];
      const cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true });
      for (let i = 0; i < Number(p.clouds); i++) {
        const cv = new Map<string, THREE.Color>();
        const w = 3 + f.rng.int(1, 3);
        const d = 2 + f.rng.int(0, 2);
        for (let x = -w; x <= w; x++)
          for (let z = -d; z <= d; z++)
            for (let y = 0; y <= 1; y++) {
              const e = (x * x) / (w * w + 0.5) + (z * z) / (d * d + 0.5) + y * 0.45;
              if (e < 1 - f.rng.next() * 0.25) cv.set(key(x, y, z), new THREE.Color('#ffffff'));
            }
        const mesh = new THREE.Mesh(meshVoxels(cv, sun, skyTint), cloudMat);
        scene.add(mesh);
        // Clouds keep to the left and right of the island as seen from the camera, so they never hide it.
        clouds.push({ obj: mesh, r: Number(p.size) * f.rng.range(0.95, 1.2), a: (i % 2 === 0 ? 1 : -1) * f.rng.range(1.15, 1.45), y: f.rng.range(-6, 14), dir: f.rng.next() < 0.5 ? 1 : -1 });
      }

      // Sky: a gradient dome behind everything.
      const skyGeo = new THREE.SphereGeometry(300, 32, 16);
      const sc = new Float32Array(skyGeo.attributes.position.count * 3);
      const top = new THREE.Color(theme.skyTop);
      const bottom = new THREE.Color(theme.skyBottom);
      for (let i = 0; i < skyGeo.attributes.position.count; i++) {
        const y = skyGeo.attributes.position.getY(i) / 300;
        const c = bottom.clone().lerp(top, smooth(-0.55, 0.35, y));
        sc.set([c.r, c.g, c.b], i * 3);
      }
      skyGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
      scene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false })));

      const camera = new THREE.PerspectiveCamera(24, f.aspect, 1, 700);
      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          const a = u.turn(Number(q.spin), 0.7);
          const dist = Number(p.size) * 3.3 + 8;
          const elev = 0.25 + 0.55 * Number(q.tilt);
          camera.position.set(Math.sin(a) * Math.cos(elev) * dist, Math.sin(elev) * dist, Math.cos(a) * Math.cos(elev) * dist);
          camera.lookAt(0, 0, 0);
          island.position.y = Number(q.bob) * 0.8 * Math.sin(u.turn(1));
          for (const c of clouds) {
            // camera azimuth a is measured from +z toward +x; clouds sit about 70–80° either side of it
            const ang = a + c.a + c.dir * 0.08 * Math.sin(u.turn(1) + c.a);
            c.obj.position.set(Math.sin(ang) * c.r, c.y + 0.6 * Math.sin(u.turn(1) + c.a * 2), Math.cos(ang) * c.r);
            c.obj.rotation.y = ang;
          }
        },
      };
    },
  }),
];
