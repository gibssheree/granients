import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { THREE, defineMesh, type MeshFrame } from '@/engine/mesh';
import { TAU, fitFov, loopCycles, studio } from './studio';

/**
 * Mathematical surfaces built from their equations: a morphing supershape (with Enneper's and
 * Dini's surfaces as alternatives), a Möbius strip and a Klein bottle. Each has grid lines drawn
 * along its own parameter lines, so the way the surface is woven stays visible.
 */

/** A grid of vertices over (u, v) in 0..1 with texture coordinates and an index, to be shaped every frame. */
function grid(nu: number, nv: number): THREE.BufferGeometry {
  const count = (nu + 1) * (nv + 1);
  const g = new THREE.BufferGeometry();
  const uv = new Float32Array(count * 2);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const k = j * (nu + 1) + i;
    uv[k * 2] = i / nu;
    uv[k * 2 + 1] = j / nv;
  }
  const index: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i;
    const b = a + 1;
    const c = a + nu + 1;
    const d = c + 1;
    index.push(a, c, b, b, c, d);
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

type SurfaceFn = (u: number, v: number, out: THREE.Vector3) => void;

/**
 * Shape a grid with a surface function: positions, and normals from the parameter derivatives (so
 * there is no seam where the surface closes). Returns the largest distance from the origin.
 */
function shape(g: THREE.BufferGeometry, fn: SurfaceFn): number {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const du = new THREE.Vector3();
  const dv = new THREE.Vector3();
  const e = 1e-3;
  let far = 0;
  for (let k = 0; k < pos.count; k++) {
    const u = uv.getX(k);
    const v = uv.getY(k);
    fn(u, v, p);
    fn(Math.min(1, u + e), v, a);
    fn(Math.max(0, u - e), v, b);
    du.subVectors(a, b);
    fn(u, Math.min(1, v + e), a);
    fn(u, Math.max(0, v - e), b);
    dv.subVectors(a, b);
    // Same orientation as the triangles' winding, so lighting is right on both sides.
    a.crossVectors(dv, du);
    if (a.lengthSq() < 1e-14) a.copy(p);
    a.normalize();
    pos.setXYZ(k, p.x, p.y, p.z);
    nor.setXYZ(k, a.x, a.y, a.z);
    far = Math.max(far, p.length());
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  g.computeBoundingSphere();
  return far;
}

/** Per-vertex colour from a 0..1 tone of each vertex's position and (u, v). */
function colorize(g: THREE.BufferGeometry, tone: (x: number, y: number, z: number, u: number, v: number) => number, lut: THREE.Color[]) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = g.attributes.color as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const top = lut.length - 1;
  for (let k = 0; k < pos.count; k++) {
    const t = tone(pos.getX(k), pos.getY(k), pos.getZ(k), uv.getX(k), uv.getY(k));
    const c = lut[Math.max(0, Math.min(top, Math.round(t * top)))];
    col.setXYZ(k, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}

/** The palette ramp sampled into a small table, so per-vertex colouring allocates nothing. */
function rampTable(f: MeshFrame, n = 64): THREE.Color[] {
  return Array.from({ length: n }, (_, i) => f.ramp(i / (n - 1)));
}

/* --------------------------------------------------------------- parametric */

const superformula = (phi: number, m: number, n1: number, n2: number, n3: number) => {
  const t = (m * phi) / 4;
  const r = Math.pow(Math.pow(Math.abs(Math.cos(t)), n2) + Math.pow(Math.abs(Math.sin(t)), n3), -1 / n1);
  return Number.isFinite(r) ? Math.min(r, 8) : 8;
};

const parametric = defineMesh({
  id: 'geometry.parametric',
  name: 'Parametric surface',
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#1b1d4f', '#5a3e9a', '#d1495b', '#f6ae2d', '#fff3d6'], moods: ['vivid', 'warm', 'cool', 'soft'] },
  rebuild: ['detail'],
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#0d0e14' },
    surface: {
      type: 'select',
      label: 'Surface',
      group: 'shape',
      default: 'super',
      options: [
        { value: 'super', label: 'Supershape' },
        { value: 'enneper', label: "Enneper's surface" },
        { value: 'dini', label: "Dini's spiral" },
      ],
      rand: ['super', 'super', 'enneper', 'dini'],
    },
    symmetry: { type: 'int', label: 'Symmetry', group: 'shape', hint: 'How many times the shape repeats around.', default: 6, min: 2, max: 12, rand: [3, 8], when: (p) => p.surface !== 'dini' },
    pinch: { type: 'float', label: 'Pinch', group: 'shape', hint: 'Low values give sharp spikes, high values round lobes.', default: 0.6, min: 0.2, max: 3, rand: [0.35, 1.4], when: (p) => p.surface === 'super' },
    bulge: { type: 'float', label: 'Bulge', group: 'shape', default: 1.4, min: 0.3, max: 4, rand: [0.6, 2.4], when: (p) => p.surface === 'super' },
    morph: { type: 'float', label: 'Morph', group: 'motion', hint: 'How much the shape changes over the loop.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
    lines: { type: 'float', label: 'Grid lines', group: 'texture', default: 0.35, min: 0, max: 1, rand: [0.15, 0.6] },
    gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.75, min: 0, max: 1, rand: [0.5, 0.95] },
    sheen: { type: 'float', label: 'Pearl sheen', group: 'light', hint: 'A thin rainbow film over the surface.', default: 0.4, min: 0, max: 1, rand: [0, 0.8] },
    spin: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    detail: {
      type: 'select',
      label: 'Detail',
      group: 'render',
      default: 'medium',
      animatable: false,
      options: [
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' },
      ],
    },
  },
  setup(kit, f) {
    const p = f.params;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(null);
    scene.add(room.group);
    const k = p.detail === 'low' ? 0.6 : p.detail === 'high' ? 1.6 : 1;
    const geometry = grid(Math.round(160 * k), Math.round(96 * k));
    const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.FrontSide, clearcoat: 1, clearcoatRoughness: 0.1, iridescenceIOR: 1.4, iridescenceThicknessRange: [200, 600], envMapIntensity: 0.7 });
    const wire = kit.gridWire({ cells: [48, 24], width: 1.1, color: 0xffffff, opacity: 0.35 });
    wire.side = THREE.FrontSide;
    const body = new THREE.Mesh(geometry, material);
    const lines = new THREE.Mesh(geometry, wire);
    const group = new THREE.Group();
    group.add(body, lines);
    scene.add(group);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 4, 5);
    const rim = new THREE.DirectionalLight(0xffffff, 1.4);
    rim.position.set(-4, 1, -4);
    scene.add(key, rim);
    const camera = new THREE.PerspectiveCamera(32, f.aspect, 1, 300);
    const target = new THREE.Vector3();
    let lastKey = '';

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        const kind = String(q.surface);
        const morph = Number(q.morph) * Math.sin(u.turn(1));
        const morph2 = Number(q.morph) * Math.cos(u.turn(1));
        const m = Math.round(Number(q.symmetry));
        let fn: SurfaceFn;
        let tone: (x: number, y: number, z: number, u: number, v: number) => number;
        let cells: [number, number] = [48, 24];
        if (kind === 'enneper') {
          const n = Math.max(1, Math.min(6, m - 1));
          // Keep the radius where the surface folds over itself only gently: higher orders grow fast.
          const R = (n === 1 ? 1.35 : 1.06 - 0.025 * n) * (1 + 0.08 * morph);
          const o = 2 * n + 1;
          fn = (uu, vv, out) => {
            const r = R * vv;
            const t = TAU * uu;
            const ro = Math.pow(r, o) / o;
            out.set(r * Math.cos(t) - ro * Math.cos(o * t), (2 * Math.pow(r, n + 1) * Math.cos((n + 1) * t)) / (n + 1), -r * Math.sin(t) - ro * Math.sin(o * t));
          };
          // Petals: colour runs out from the centre and alternates round the symmetry.
          tone = (_x, _y, _z, uu, vv) => 0.15 + 0.5 * vv + 0.35 * vv * (0.5 + 0.5 * Math.cos((n + 1) * TAU * uu));
          cells = [16 * (n + 1), 12];
        } else if (kind === 'dini') {
          const b = 0.16 + 0.05 * morph;
          fn = (uu, vv, out) => {
            const a = 4 * Math.PI * uu;
            const w = 0.06 + 1.9 * vv;
            out.set(Math.cos(a) * Math.sin(w), Math.cos(w) + Math.log(Math.tan(w / 2)) + b * a - 2 * Math.PI * b, Math.sin(a) * Math.sin(w));
          };
          tone = (_x, _y, _z, uu) => uu;
          cells = [48, 16];
        } else {
          const n1 = Number(q.pinch) * (1 + 0.45 * morph);
          const n2 = Number(q.bulge) * (1 + 0.35 * morph2);
          const n3 = Number(q.bulge) * (1 - 0.3 * morph2);
          const m2 = Math.max(1, Math.round(m / 2));
          fn = (uu, vv, out) => {
            const th = -Math.PI + TAU * uu;
            const ph = -Math.PI / 2 + Math.PI * vv;
            const r1 = superformula(th, m, n1, n2, n3);
            const r2 = superformula(ph, m2 * 2, n1, n2, n2);
            out.set(r1 * Math.cos(th) * r2 * Math.cos(ph), r2 * Math.sin(ph), r1 * Math.sin(th) * r2 * Math.cos(ph));
          };
          tone = (x, y, z) => Math.hypot(x, y, z);
        }
        const lut = rampTable(u);
        const far = shape(geometry, fn);
        // The supershape is coloured by distance from its centre, stretched over its own range.
        let near = far;
        if (kind === 'super') {
          const pos = geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) near = Math.min(near, Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i)));
        }
        const span = Math.max(1e-4, far - near);
        colorize(geometry, kind === 'super' ? (x, y, z) => 0.08 + 0.92 * Math.pow((Math.hypot(x, y, z) - near) / span, 0.8) : tone, lut);
        // A closed surface needs only its outside; the open ones show both faces.
        const sides = kind === 'super' ? THREE.FrontSide : THREE.DoubleSide;
        if (material.side !== sides) {
          material.side = sides;
          wire.side = sides;
          material.needsUpdate = true;
          wire.needsUpdate = true;
        }
        geometry.computeBoundingBox();
        const bb = geometry.boundingBox!;
        const c = bb.getCenter(new THREE.Vector3());
        const size = bb.getSize(new THREE.Vector3());
        const radius = Math.max(size.x, size.y, size.z) / 2;
        body.position.copy(c).multiplyScalar(-1);
        lines.position.copy(body.position);
        const cellsKey = cells.join(',');
        if (cellsKey !== lastKey) {
          wire.uniforms.uCells.value.set(cells[0], cells[1]);
          lastKey = cellsKey;
        }
        group.scale.setScalar(1.6 / Math.max(radius, 1e-3));

        material.roughness = 0.55 - 0.5 * Number(q.gloss);
        material.iridescence = Number(q.sheen);
        wire.uniforms.uOpacity.value = 0.45 * Number(q.lines);
        lines.visible = Number(q.lines) > 0;
        group.rotation.set(0.35 + 0.12 * Math.sin(u.turn(1)), u.turn(loopCycles(Number(q.spin), 0.05, u.duration)), 0.1 * Math.cos(u.turn(1)));
        rim.color.copy(u.ramp(0.85));

        camera.fov = fitFov(32, u.aspect);
        const dist = 2.05 / Math.tan((camera.fov * Math.PI) / 360);
        camera.position.set(0, 0.6, dist);
        camera.lookAt(target);
        room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.12, glowColor: u.ramp(0.5), vignette: 0.5 });
      },
    };
  },
});

/* -------------------------------------------------------------------- möbius */

const mobius = defineMesh({
  id: 'geometry.mobius',
  name: 'Möbius strip',
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#0f4c5c', '#5f0f40', '#e36414', '#fb8b24', '#f6e8c3'], moods: ['vivid', 'warm', 'cool', 'soft'] },
  rebuild: ['twists', 'width'],
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#ece6dc' },
    twists: {
      type: 'select',
      label: 'Half twists',
      group: 'shape',
      hint: 'One half twist is the classic strip. Any odd number keeps it one-sided.',
      default: '1',
      animatable: false,
      options: [
        { value: '1', label: '1 (classic)' },
        { value: '3', label: '3' },
        { value: '5', label: '5' },
      ],
      rand: ['1', '1', '3', '5'],
    },
    width: { type: 'float', label: 'Width', group: 'shape', default: 0.55, min: 0.2, max: 0.9, rand: [0.4, 0.75], animatable: false },
    lines: { type: 'float', label: 'Grid lines', group: 'texture', default: 0.7, min: 0, max: 1, rand: [0.4, 0.9] },
    flow: { type: 'float', label: 'Colour flow', group: 'motion', hint: 'Colour travelling along the strip.', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    spin: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.3, 0.9] },
  },
  setup(kit, f) {
    const p = f.params;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(-1.5);
    scene.add(room.group);
    const k = Number(p.twists) || 1;
    const w = Number(p.width);
    const R = 1.25;
    const geometry = new ParametricGeometry(
      (uu, vv, out) => {
        const t = TAU * uu;
        const s = (vv - 0.5) * w * 2;
        const h = (k * t) / 2;
        out.set((R + s * Math.cos(h)) * Math.cos(t), s * Math.sin(h), (R + s * Math.cos(h)) * Math.sin(t));
      },
      240,
      12,
    );
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3));
    const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: 0.1, sheen: 0.3 });
    const wire = kit.gridWire({ cells: [72 * (k === 1 ? 1 : 1.5), 6], width: 1.4, color: 0x14110f, opacity: 0.6 });
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, wire));
    scene.add(group);
    const key = new THREE.DirectionalLight(0xfff5ea, 2.4);
    key.position.set(2, 5, 4);
    scene.add(key, new THREE.HemisphereLight(0xffffff, 0x8a8178, 0.8));
    const camera = new THREE.PerspectiveCamera(30, f.aspect, 1, 300);
    const target = new THREE.Vector3(0, 0.05, 0);
    const uv = geometry.attributes.uv;
    const col = geometry.attributes.color as THREE.BufferAttribute;
    const casters = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(R * Math.cos((i * TAU) / 8), 0, R * Math.sin((i * TAU) / 8)));

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        const lut = rampTable(u);
        const shift = u.phase * loopCycles(Number(q.flow), 0.1, u.duration);
        for (let i = 0; i < col.count; i++) {
          const t = 0.5 - 0.5 * Math.cos(TAU * (uv.getX(i) - shift));
          const c = lut[Math.round(t * (lut.length - 1))];
          col.setXYZ(i, c.r, c.g, c.b);
        }
        col.needsUpdate = true;
        material.roughness = 0.6 - 0.5 * Number(q.gloss);
        wire.uniforms.uOpacity.value = 0.65 * Number(q.lines);
        group.children[1].visible = Number(q.lines) > 0;
        group.rotation.set(0.55 + 0.1 * Math.sin(u.turn(1)), u.turn(loopCycles(Number(q.spin), 0.04, u.duration)), 0.25);
        group.updateMatrixWorld();
        let n = 0;
        for (const c of casters) {
          const wpos = c.clone().applyMatrix4(group.matrixWorld);
          room.casters[n++].set(wpos.x, wpos.y, wpos.z, w * 0.55);
        }
        camera.fov = fitFov(30, u.aspect);
        const dist = 2.3 / Math.tan((camera.fov * Math.PI) / 360);
        camera.position.set(0, dist * 0.42, dist);
        camera.lookAt(target);
        room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.1, vignette: 0.3, count: n, light: key.position, soft: 3, shadow: 0.35, ao: 0.4, radius: 6 });
      },
    };
  },
});

/* --------------------------------------------------------------------- klein */

/**
 * The classic Klein bottle figure: a round body whose narrow neck curves over and passes in
 * through its own wall to open into the base (u runs along the bottle, v around the tube).
 */
function kleinPoint(uu: number, vv: number, out: THREE.Vector3) {
  const u = TAU * uu;
  const v = TAU * vv;
  const r = 2 * (1 - Math.cos(u) / 2);
  let x: number;
  let z: number;
  if (u < Math.PI) {
    x = 3 * Math.cos(u) * (1 + Math.sin(u)) + r * Math.cos(u) * Math.cos(v);
    z = -8 * Math.sin(u) - r * Math.sin(u) * Math.cos(v);
  } else {
    x = 3 * Math.cos(u) * (1 + Math.sin(u)) + r * Math.cos(v + Math.PI);
    z = -8 * Math.sin(u);
  }
  out.set(x, -z, -r * Math.sin(v));
}

const klein = defineMesh({
  id: 'geometry.klein',
  name: 'Klein bottle',
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#12355b', '#2a9d8f', '#8ecae6', '#e9f5f2'], moods: ['cool', 'vivid', 'soft', 'warm'] },
  rebuild: ['detail'],
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#0b1018' },
    glass: { type: 'float', label: 'Glass', group: 'texture', hint: 'See through the wall to the neck passing inside.', default: 0.55, min: 0, max: 0.9, rand: [0.35, 0.75] },
    lines: { type: 'float', label: 'Grid lines', group: 'texture', default: 0.7, min: 0, max: 1, rand: [0.45, 0.95] },
    spin: { type: 'float', label: 'Swing', group: 'motion', hint: 'How often it turns to and fro.', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    tilt: { type: 'angle', label: 'Tilt', group: 'shape', default: 20, rand: [5, 35] },
    detail: {
      type: 'select',
      label: 'Detail',
      group: 'render',
      default: 'medium',
      animatable: false,
      options: [
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' },
      ],
    },
  },
  setup(kit, f) {
    const p = f.params;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(null);
    scene.add(room.group);
    const k = p.detail === 'low' ? 0.6 : p.detail === 'high' ? 1.6 : 1;
    const geometry = grid(Math.round(140 * k), Math.round(72 * k));
    shape(geometry, kleinPoint);
    geometry.computeBoundingBox();
    const centre = geometry.boundingBox!.getCenter(new THREE.Vector3());
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    geometry.translate(-centre.x, -centre.y, -centre.z);
    const scale = 2.9 / Math.max(size.x, size.y, size.z);
    geometry.scale(scale, scale, scale);

    // Glass in two passes, inner faces first, so the far wall shows through the near one.
    const back = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.BackSide, transparent: true, depthWrite: false, roughness: 0.15, clearcoat: 1 });
    const front = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.FrontSide, transparent: true, depthWrite: false, roughness: 0.1, clearcoat: 1 });
    const wire = kit.gridWire({ cells: [40, 16], width: 1.3, color: 0xffffff, opacity: 0.7 });
    const backMesh = new THREE.Mesh(geometry, back);
    const frontMesh = new THREE.Mesh(geometry, front);
    const lines = new THREE.Mesh(geometry, wire);
    backMesh.renderOrder = 1;
    lines.renderOrder = 2;
    frontMesh.renderOrder = 3;
    const group = new THREE.Group();
    group.add(backMesh, lines, frontMesh);
    scene.add(group);
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(3, 4, 5);
    const rim = new THREE.DirectionalLight(0xffffff, 1.5);
    rim.position.set(-4, 2, -3);
    scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.12));
    const camera = new THREE.PerspectiveCamera(30, f.aspect, 1, 300);
    const target = new THREE.Vector3();
    const col = geometry.attributes.color as THREE.BufferAttribute;
    const uvs = geometry.attributes.uv;

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        const table = rampTable(u);
        for (let i = 0; i < col.count; i++) {
          const c = table[Math.round((0.12 + 0.62 * (0.5 - 0.5 * Math.cos(TAU * uvs.getX(i)))) * (table.length - 1))];
          col.setXYZ(i, c.r, c.g, c.b);
        }
        col.needsUpdate = true;
        const glass = Number(q.glass);
        back.opacity = 1 - 0.75 * glass;
        front.opacity = 1 - 0.85 * glass;
        back.depthWrite = glass < 0.05;
        front.depthWrite = glass < 0.05;
        wire.uniforms.uOpacity.value = 0.75 * Number(q.lines);
        lines.visible = Number(q.lines) > 0;
        const tilt = (Number(q.tilt) * Math.PI) / 180;
        // Swing to and fro around the side view, where the neck can be seen passing through the wall.
        const swing = loopCycles(Number(q.spin), 0.05, u.duration);
        group.rotation.set(tilt * Math.cos(u.turn(1)) * 0.5 + tilt * 0.5, 0.12 + 0.5 * Math.sin(u.turn(swing)), 0.12 * Math.sin(u.turn(1)));
        rim.color.copy(u.ramp(0.7));
        camera.fov = fitFov(30, u.aspect);
        const dist = 1.85 / Math.tan((camera.fov * Math.PI) / 360);
        camera.position.set(0, 0.5, dist);
        camera.lookAt(target);
        room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.15, glowColor: u.ramp(0.6), vignette: 0.5 });
      },
    };
  },
});

export const generators = [parametric, mobius, klein];
