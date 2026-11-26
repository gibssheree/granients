import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { THREE, defineMesh } from '@/engine/mesh';
import { TAU, fitFov, joints, loopCycles, segmentTubes, studio, uniquePoints } from './studio';

/**
 * Polyhedra as glass-and-brass models: Platonic and Archimedean solids built from their vertex
 * coordinates, with faces in tinted glass, edges as metal tubes and a bead at every corner; a
 * smaller solid turns inside. Also crisp architectural wire structures: a Shukhov hyperboloid
 * tower, a geodesic dome and a space-frame vault.
 */

const PHI = (1 + Math.sqrt(5)) / 2;

/** Every sign combination of a point. */
function signs(p: number[]): number[][] {
  const out: number[][] = [];
  for (let m = 0; m < 8; m++) {
    const q = p.map((v, i) => (m & (1 << i) ? -v : v));
    if (p.some((v, i) => v === 0 && m & (1 << i))) continue;
    out.push(q);
  }
  return out;
}
const cyclic = (p: number[]) => [p, [p[1], p[2], p[0]], [p[2], p[0], p[1]]];
const allPerms = (p: number[]) => [...cyclic(p), ...cyclic([p[1], p[0], p[2]])];
const expand = (seeds: number[][], perm: (p: number[]) => number[][]) => seeds.flatMap((s) => perm(s).flatMap(signs));

const SOLIDS: Record<string, { label: string; points: () => number[][]; inner: string }> = {
  tetrahedron: { label: 'Tetrahedron', points: () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], inner: 'tetrahedronDual' },
  tetrahedronDual: { label: 'Tetrahedron', points: () => [[-1, -1, -1], [-1, 1, 1], [1, -1, 1], [1, 1, -1]], inner: 'tetrahedron' },
  cube: { label: 'Cube', points: () => signs([1, 1, 1]), inner: 'octahedron' },
  octahedron: { label: 'Octahedron', points: () => expand([[1, 0, 0]], cyclic), inner: 'cube' },
  dodecahedron: { label: 'Dodecahedron', points: () => [...signs([1, 1, 1]), ...expand([[0, 1 / PHI, PHI]], cyclic)], inner: 'icosahedron' },
  icosahedron: { label: 'Icosahedron', points: () => expand([[0, 1, PHI]], cyclic), inner: 'dodecahedron' },
  cuboctahedron: { label: 'Cuboctahedron', points: () => expand([[1, 1, 0]], cyclic), inner: 'octahedron' },
  truncatedTetrahedron: {
    label: 'Truncated tetrahedron',
    points: () => expand([[3, 1, 1]], allPerms).filter((p) => p.filter((v) => v < 0).length % 2 === 0),
    inner: 'tetrahedron',
  },
  truncatedOctahedron: { label: 'Truncated octahedron', points: () => expand([[0, 1, 2]], allPerms), inner: 'cube' },
  truncatedCube: { label: 'Truncated cube', points: () => expand([[Math.SQRT2 - 1, 1, 1]], cyclic), inner: 'octahedron' },
  rhombicuboctahedron: { label: 'Rhombicuboctahedron', points: () => expand([[1, 1, 1 + Math.SQRT2]], cyclic), inner: 'cube' },
  icosidodecahedron: {
    label: 'Icosidodecahedron',
    points: () => [...expand([[0, 0, PHI]], cyclic), ...expand([[0.5, PHI / 2, (PHI * PHI) / 2]], cyclic)],
    inner: 'icosahedron',
  },
  truncatedIcosahedron: {
    label: 'Truncated icosahedron',
    points: () => expand([[0, 1, 3 * PHI], [1, 2 + PHI, 2 * PHI], [PHI, 2, PHI * PHI * PHI]], cyclic),
    inner: 'dodecahedron',
  },
};

/** Unique points scaled so the farthest is at distance 1. */
function solidPoints(name: string): THREE.Vector3[] {
  const raw = uniquePoints(SOLIDS[name].points().flat(), 1e-6);
  const far = Math.max(...raw.map((v) => v.length()));
  return raw.map((v) => v.multiplyScalar(1 / far));
}

const PICK = Object.keys(SOLIDS).filter((k) => k !== 'tetrahedronDual');

const polyhedra = defineMesh({
  id: 'geometry.polyhedra',
  name: 'Polyhedron model',
  palette: { mode: 'discrete', min: 2, max: 5, default: ['#d9a441', '#2a9d8f', '#e76f51', '#f4f1de'], moods: ['warm', 'vivid', 'cool', 'soft'] },
  rebuild: ['solid', 'nested', 'edge'],
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#26303d' },
    solid: {
      type: 'select',
      label: 'Solid',
      group: 'shape',
      default: 'icosidodecahedron',
      animatable: false,
      options: PICK.map((k) => ({ value: k, label: SOLIDS[k].label })),
      rand: PICK,
    },
    nested: { type: 'bool', label: 'Solid inside', group: 'shape', hint: 'A smaller related solid turning inside the cage.', default: true, rand: 0.75, animatable: false },
    glass: { type: 'float', label: 'Glass faces', group: 'texture', default: 0.35, min: 0, max: 1, rand: [0.2, 0.55] },
    edge: { type: 'float', label: 'Edge thickness', group: 'shape', default: 1, min: 0.4, max: 2, rand: [0.7, 1.4], animatable: false },
    spin: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
  },
  setup(kit, f) {
    const p = f.params;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(-1.75);
    scene.add(room.group);
    const name = SOLIDS[String(p.solid)] ? String(p.solid) : 'icosidodecahedron';

    const hull = new ConvexGeometry(solidPoints(name));
    const thick = Number(p.edge) || 1;
    const edges = kit.edgeTubes(hull, 0.022 * thick, 10, 8);
    const pts = solidPoints(name);
    const metal = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.22 });
    const back = new THREE.MeshPhysicalMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, roughness: 0.08, clearcoat: 1, metalness: 0 });
    const front = new THREE.MeshPhysicalMaterial({ side: THREE.FrontSide, transparent: true, depthWrite: false, roughness: 0.05, clearcoat: 1, metalness: 0 });
    const cage = new THREE.Group();
    const backMesh = new THREE.Mesh(hull, back);
    const frontMesh = new THREE.Mesh(hull, front);
    backMesh.renderOrder = 1;
    frontMesh.renderOrder = 3;
    const edgeMesh = new THREE.Mesh(edges, metal);
    const beads = joints(pts, 0.045 * Math.sqrt(thick), metal, 12);
    cage.add(backMesh, edgeMesh, beads, frontMesh);
    cage.scale.setScalar(1.45);
    scene.add(cage);

    // A smaller related solid (its dual, or the solid it is cut from), solid and glossy.
    let core: THREE.Mesh | null = null;
    const coreMat = new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, flatShading: false });
    if (p.nested !== false) {
      const inner = new ConvexGeometry(solidPoints(SOLIDS[name].inner));
      core = new THREE.Mesh(inner, coreMat);
      core.scale.setScalar(0.62);
      scene.add(core);
    }

    const key = new THREE.DirectionalLight(0xfff4e8, 2.4);
    key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight(0xffffff, 1.4);
    rim.position.set(-4, 2, -4);
    scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x303030, 0.4));
    const camera = new THREE.PerspectiveCamera(30, f.aspect, 1, 300);
    const target = new THREE.Vector3(0, -0.1, 0);

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        const pal = u.colors;
        metal.color.copy(pal[0]);
        const glass = Number(q.glass);
        back.color.copy(pal[1 % pal.length]);
        front.color.copy(pal[1 % pal.length]);
        back.opacity = 0.6 * glass;
        front.opacity = 0.45 * glass;
        backMesh.visible = frontMesh.visible = glass > 0.01;
        coreMat.color.copy(pal[2 % pal.length]);
        const turns = loopCycles(Number(q.spin), 0.05, u.duration);
        cage.rotation.set(0.35 + 0.15 * Math.sin(u.turn(1)), u.turn(turns), 0.1);
        if (core) core.rotation.set(-0.3 + 0.2 * Math.cos(u.turn(1)), -u.turn(turns * 2) + 0.5, 0.2);

        camera.fov = fitFov(30, u.aspect);
        const dist = 1.95 / Math.tan((camera.fov * Math.PI) / 360);
        camera.position.set(0, dist * 0.25, dist);
        camera.lookAt(target);
        room.casters[0].set(0, 0, 0, 1.2);
        room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.12, glowColor: pal[0], vignette: 0.5, count: 1, light: key.position, soft: 2.5, shadow: 0.6, ao: 0.6, radius: 6 });
      },
    };
  },
});

/* ---------------------------------------------------------------- wireframe */

/** Straight rods of a Shukhov tower: stacked hyperboloid sections, each woven from straight rods in both directions, with rings. */
function towerSegments(sections: number, rods: number): { seg: number[]; nodes: number[]; rings: [number, number][] } {
  const seg: number[] = [];
  const nodes: number[] = [];
  const rings: [number, number][] = [];
  let y = 0;
  let r0 = 1.35;
  // Rings are drawn as true tori: a chain of overlapping straight tubes would flicker where they overlap.
  const ring = (radius: number, h: number) => rings.push([radius, h]);
  ring(r0, 0);
  for (let s = 0; s < sections; s++) {
    const h = 1.15 - 0.1 * s;
    const r1 = r0 * 0.78;
    const twist = TAU * 0.16;
    for (let i = 0; i < rods; i++) {
      const a = (i / rods) * TAU;
      nodes.push(r0 * Math.cos(a), y, r0 * Math.sin(a), r1 * Math.cos(a + twist), y + h, r1 * Math.sin(a + twist), r1 * Math.cos(a - twist), y + h, r1 * Math.sin(a - twist));
      for (const dir of [1, -1]) {
        seg.push(r0 * Math.cos(a), y, r0 * Math.sin(a), r1 * Math.cos(a + dir * twist), y + h, r1 * Math.sin(a + dir * twist));
      }
    }
    // A ring at the waist, where the rods of the two directions cross.
    const x = 0.5 * r0 + 0.5 * r1 * Math.cos(twist);
    const z = 0.5 * r1 * Math.sin(twist);
    ring(Math.hypot(x, z), y + 0.5 * h);
    y += h;
    ring(r1, y);
    r0 = r1;
  }
  return { seg, nodes, rings };
}

/** Edges of the upper half of a geodesic sphere. */
function domeSegments(detail: number): { seg: number[]; nodes: number[]; rings: [number, number][] } {
  const ico = new THREE.IcosahedronGeometry(1.6, detail);
  const pos = ico.attributes.position;
  const seen = new Set<string>();
  const seg: number[] = [];
  const key = (v: THREE.Vector3) => `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let t = 0; t < pos.count; t += 3) {
    for (let e = 0; e < 3; e++) {
      a.fromBufferAttribute(pos, t + e);
      b.fromBufferAttribute(pos, t + ((e + 1) % 3));
      if (a.y < -0.01 || b.y < -0.01) continue;
      const k = [key(a), key(b)].sort().join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  ico.dispose();
  return { seg, nodes: seg, rings: [] as [number, number][] };
}

/** A space frame (square-on-square offset grid with diagonals) bent into a barrel vault. */
function vaultSegments(n: number): { seg: number[]; nodes: number[]; rings: [number, number][] } {
  const seg: number[] = [];
  const span = Math.PI * 0.82;
  const R = 1.5;
  const len = 3.6;
  const m = Math.round(n * 1.6);
  const place = (i: number, j: number, depth: number): number[] => {
    const a = -span / 2 + (i / n) * span;
    const r = R - depth;
    return [r * Math.sin(a), r * Math.cos(a) - R * Math.cos(span / 2), -len / 2 + (j / m) * len];
  };
  const top = (i: number, j: number) => place(i, j, 0);
  const bot = (i: number, j: number) => place(i + 0.5, j + 0.5, 0.28);
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (i < n) seg.push(...top(i, j), ...top(i + 1, j));
    if (j < m) seg.push(...top(i, j), ...top(i, j + 1));
    if (i < n && j < m) {
      const c = bot(i, j);
      seg.push(...c, ...top(i, j), ...c, ...top(i + 1, j), ...c, ...top(i, j + 1), ...c, ...top(i + 1, j + 1));
      if (i < n - 1) seg.push(...c, ...bot(i + 1, j));
      if (j < m - 1) seg.push(...c, ...bot(i, j + 1));
    }
  }
  return { seg, nodes: seg, rings: [] as [number, number][] };
}

const wireframe = defineMesh({
  id: 'geometry.wireframe',
  name: 'Wire structure',
  palette: { mode: 'discrete', min: 1, max: 3, default: ['#1c1d21', '#c2410c'], moods: ['mono', 'warm', 'cool', 'dark'] },
  rebuild: ['structure', 'density', 'weight'],
  toneMapping: 'neutral',
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#f2efe8' },
    structure: {
      type: 'select',
      label: 'Structure',
      group: 'shape',
      default: 'tower',
      animatable: false,
      options: [
        { value: 'tower', label: 'Hyperboloid tower' },
        { value: 'dome', label: 'Geodesic dome' },
        { value: 'vault', label: 'Space-frame vault' },
      ],
      rand: ['tower', 'dome', 'vault'],
    },
    density: { type: 'int', label: 'Density', group: 'shape', hint: 'How many rods make up the structure.', default: 1, min: 1, max: 3, rand: [1, 3], animatable: false },
    weight: { type: 'float', label: 'Line weight', group: 'shape', default: 1, min: 0.5, max: 2, rand: [0.7, 1.3], animatable: false },
    joints: { type: 'bool', label: 'Joints', group: 'shape', default: true, rand: 0.6 },
    shadow: { type: 'float', label: 'Shadow', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    spin: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
  },
  setup(kit, f) {
    const p = f.params;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(0);
    scene.add(room.group);
    const kind = String(p.structure);
    const d = Math.max(1, Math.min(3, Math.round(Number(p.density))));
    const built = kind === 'dome' ? domeSegments(d + 1) : kind === 'vault' ? vaultSegments(4 + 2 * d) : towerSegments(4, 12 + 8 * d);
    const segs = built.seg;
    const radius = 0.014 * (Number(p.weight) || 1);
    const rods = segmentTubes(segs, radius, 6);
    const ink = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2 });
    const accent = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 });
    const frame = new THREE.Group();
    const rodMesh = new THREE.Mesh(rods, ink);
    frame.add(rodMesh);
    const nodes = uniquePoints(built.nodes, 1e-3);
    const nodeMesh = joints(nodes, radius * 2, accent, 6);
    frame.add(nodeMesh);
    for (const [r, h] of built.rings) {
      const torus = new THREE.Mesh(new THREE.TorusGeometry(r, radius * 1.15, 6, 128), ink);
      torus.rotation.x = Math.PI / 2;
      torus.position.y = h;
      frame.add(torus);
    }
    const box = new THREE.Box3().setFromBufferAttribute(rods.attributes.position as THREE.BufferAttribute);
    const height = box.max.y - box.min.y;
    const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    frame.position.y = -box.min.y + radius;
    scene.add(frame);

    const key = new THREE.DirectionalLight(0xffffff, 2);
    scene.add(key, new THREE.HemisphereLight(0xffffff, 0x9a948a, 1.2));
    const camera = new THREE.PerspectiveCamera(32, f.aspect, 1, 300);
    const target = new THREE.Vector3(0, height * 0.45, 0);
    const casters: [number, number, number, number][] = [];
    // Shadow stand-ins: small spheres spread through the structure's volume.
    for (let i = 0; i < 16; i++) {
      const n = nodes[Math.floor((i * nodes.length) / 16)];
      casters.push([n.x, n.y + frame.position.y, n.z, width * 0.08]);
    }

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        const pal = u.colors;
        // Rods stay dark enough to read against the pale paper, whatever the palette.
        ink.color.copy(pal[0]);
        const hsl = { h: 0, s: 0, l: 0 };
        ink.color.getHSL(hsl);
        if (hsl.l > 0.06) ink.color.setHSL(hsl.h, hsl.s, 0.06);
        accent.color.copy(pal[1 % pal.length]);
        nodeMesh.visible = q.joints !== false;
        frame.rotation.y = u.turn(loopCycles(Number(q.spin), 0.04, u.duration)) + 0.3;
        const fov = fitFov(32, u.aspect);
        camera.fov = fov;
        const fit = Math.max(height * 0.6, width * 0.62 / Math.max(0.6, Math.min(1.2, u.aspect)));
        const dist = fit / Math.tan((fov * Math.PI) / 360) + width * 0.4;
        camera.position.set(0, target.y + dist * (kind === 'tower' ? 0.08 : 0.32), dist);
        camera.lookAt(target);
        key.position.set(3, 6, 2);
        let n = 0;
        frame.updateMatrixWorld();
        const v = new THREE.Vector3();
        for (const c of casters) {
          v.set(c[0], c[1] - frame.position.y, c[2]).applyMatrix4(frame.matrixWorld);
          room.casters[n++].set(v.x, v.y, v.z, c[3]);
        }
        room.set({ background: String(q.background), target, fov, glow: 0.06, vignette: 0.25, count: n, light: key.position, soft: 2, shadow: 0.35 * Number(q.shadow), ao: 0.4 * Number(q.shadow), radius: 7 });
      },
    };
  },
});

export const generators = [polyhedra, wireframe];
