import { THREE, defineMesh } from '@/engine/mesh';
import { MAX_CASTERS, TAU, fitFov, loopCycles, studio } from './studio';

/**
 * A solid block of waves (a height field with walls, cut like a slab of liquid), and twisted
 * forms: a row of square columns, one long bar, or a tower of stacked slabs, twisting in a loop.
 */

/* ---------------------------------------------------------------- wave slab */

interface Wave {
  kx: number;
  kz: number;
  amp: number;
  cycles: number;
  phase: number;
}

const waves = defineMesh({
  id: 'geometry.waveSlab',
  name: 'Wave slab',
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#081c4a', '#0b4f8a', '#1592b8', '#7fd3e6', '#f4fbff'], moods: ['cool', 'vivid', 'warm', 'soft'] },
  rebuild: ['detail', 'complexity'],
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#14161b' },
    height: { type: 'float', label: 'Wave height', group: 'shape', default: 0.65, min: 0.1, max: 1, rand: [0.35, 0.75] },
    complexity: { type: 'int', label: 'Waves', group: 'shape', hint: 'How many wave trains cross the surface.', default: 4, min: 1, max: 7, rand: [3, 6], animatable: false },
    scale: { type: 'float', label: 'Wave length', group: 'shape', hint: 'Higher values make smaller, busier waves.', default: 1.5, min: 0.4, max: 3, rand: [1, 2.2] },
    depth: { type: 'float', label: 'Slab depth', group: 'shape', default: 0.6, min: 0.1, max: 1.5, rand: [0.4, 0.9] },
    gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.8, min: 0, max: 1, rand: [0.5, 0.95] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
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
    const rng = f.rng;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(-1.6);
    scene.add(room.group);
    const n = p.detail === 'low' ? 72 : p.detail === 'high' ? 200 : 120;
    const S = 2.2;
    const count = Math.max(1, Math.min(7, Math.round(Number(p.complexity))));
    const trains: Wave[] = [];
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, TAU);
      const k = rng.range(1.2, 3.2) * (i === 0 ? 0.8 : 1);
      trains.push({ kx: Math.cos(a) * k, kz: Math.sin(a) * k, amp: 1 / (1 + i * 0.55), cycles: (i % 3) + 1, phase: rng.range(0, TAU) });
    }
    const total = trains.reduce((s, w) => s + w.amp, 0);

    // Top surface (n+1)² vertices, then four walls of 2(n+1) vertices each.
    const top = (n + 1) * (n + 1);
    const wall = 2 * (n + 1);
    const count3 = top + 4 * wall;
    const pos = new Float32Array(count3 * 3);
    const nor = new Float32Array(count3 * 3);
    const col = new Float32Array(count3 * 3);
    const index: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
    // Walls: for each side, the edge vertices of the top surface run along it.
    const edges: number[][] = [[], [], [], []];
    for (let i = 0; i <= n; i++) {
      edges[0].push(i); // z = -S (back)
      edges[1].push(n * (n + 1) + (n - i)); // z = +S (front), reversed
      edges[2].push((n - i) * (n + 1)); // x = -S (left), reversed
      edges[3].push(i * (n + 1) + n); // x = +S (right)
    }
    const outward = [
      [0, 0, -1],
      [0, 0, 1],
      [-1, 0, 0],
      [1, 0, 0],
    ];
    for (let w = 0; w < 4; w++) {
      const base = top + w * wall;
      for (let i = 0; i < n; i++) {
        const a = base + i * 2;
        index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
      for (let i = 0; i <= n; i++) for (let e = 0; e < 2; e++) {
        const o = (base + i * 2 + e) * 3;
        nor[o] = outward[w][0];
        nor[o + 1] = outward[w][1];
        nor[o + 2] = outward[w][2];
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geometry.setIndex(index);
    const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.05 });
    const slab = new THREE.Mesh(geometry, material);
    scene.add(slab);

    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(-3, 5, 2);
    const rim = new THREE.DirectionalLight(0xffffff, 1.6);
    rim.position.set(4, 2, -4);
    scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x202020, 0.25));
    const camera = new THREE.PerspectiveCamera(28, f.aspect, 1, 300);
    const target = new THREE.Vector3(0, -0.25, 0);
    const lut: THREE.Color[] = [];

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        const amp = (Number(q.height) * 0.42) / total;
        const sc = Number(q.scale);
        const c = loopCycles(Number(q.speed), 0.1, u.duration);
        const floorY = -Number(q.depth) - 0.25;
        lut.length = 0;
        for (let i = 0; i < 64; i++) lut.push(u.ramp(i / 63));
        const omega = trains.map((w) => u.turn(c * w.cycles) + w.phase);
        let i3 = 0;
        for (let j = 0; j <= n; j++) {
          const z = -S + (2 * S * j) / n;
          for (let i = 0; i <= n; i++) {
            const x = -S + (2 * S * i) / n;
            let h = 0;
            let dx = 0;
            let dz = 0;
            for (let k = 0; k < trains.length; k++) {
              const w = trains[k];
              const arg = (w.kx * x + w.kz * z) * sc - omega[k];
              const s = Math.sin(arg);
              const cc = Math.cos(arg);
              h += w.amp * s;
              dx += w.amp * cc * w.kx * sc;
              dz += w.amp * cc * w.kz * sc;
            }
            const y = h * amp;
            pos[i3] = x;
            pos[i3 + 1] = y;
            pos[i3 + 2] = z;
            const nx = -dx * amp;
            const nz = -dz * amp;
            const inv = 1 / Math.hypot(nx, 1, nz);
            nor[i3] = nx * inv;
            nor[i3 + 1] = inv;
            nor[i3 + 2] = nz * inv;
            const t = Math.min(1, Math.max(0, 0.38 + ((0.5 * h) / total) * 1.7));
            const cl = lut[Math.round(t * 63)];
            col[i3] = cl.r;
            col[i3 + 1] = cl.g;
            col[i3 + 2] = cl.b;
            i3 += 3;
          }
        }
        // Walls follow the surface's edge down to the base, darkening with depth.
        for (let w = 0; w < 4; w++) {
          const base = top + w * wall;
          edges[w].forEach((v, i) => {
            for (let e = 0; e < 2; e++) {
              const o = (base + i * 2 + e) * 3;
              pos[o] = pos[v * 3];
              pos[o + 1] = e === 0 ? pos[v * 3 + 1] : floorY;
              pos[o + 2] = pos[v * 3 + 2];
              const k = e === 0 ? 0.6 : 0.12;
              col[o] = col[v * 3] * k;
              col[o + 1] = col[v * 3 + 1] * k;
              col[o + 2] = col[v * 3 + 2] * k;
            }
          });
        }
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.normal.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;
        geometry.computeBoundingSphere();
        material.roughness = 0.5 - 0.45 * Number(q.gloss);
        material.clearcoat = Number(q.gloss);
        slab.rotation.y = 0.55 + 0.12 * Math.sin(u.turn(1));

        camera.fov = fitFov(28, u.aspect);
        const dist = 3.1 / Math.tan((camera.fov * Math.PI) / 360);
        camera.position.set(0, dist * 0.42, dist * 0.9);
        camera.lookAt(target);
        rim.color.copy(u.ramp(0.8));
        let k = 0;
        for (const cx of [-1.2, 0, 1.2]) for (const cz of [-1.2, 0, 1.2]) {
          if (k >= MAX_CASTERS) break;
          const v = new THREE.Vector3(cx, floorY + 0.6, cz).applyAxisAngle(new THREE.Vector3(0, 1, 0), slab.rotation.y);
          room.casters[k++].set(v.x, -1.6 + 0.55, v.z, 0.75);
        }
        room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.25, glowColor: u.ramp(0.4), vignette: 0.5, count: k, light: key.position, soft: 2.5, shadow: 0.5, ao: 0.7, radius: 7, pool: 1.5 });
      },
    };
  },
});

/* ------------------------------------------------------------------- twists */

const twisted = defineMesh({
  id: 'geometry.twisted',
  name: 'Twisted forms',
  palette: { mode: 'discrete', min: 2, max: 6, default: ['#2b2d42', '#8d99ae', '#ef233c', '#edf2f4'], moods: ['vivid', 'warm', 'cool', 'soft', 'mono'] },
  rebuild: ['form', 'count'],
  toneMapping: 'neutral',
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#e5e2dc' },
    form: {
      type: 'select',
      label: 'Form',
      group: 'shape',
      default: 'columns',
      animatable: false,
      options: [
        { value: 'columns', label: 'Row of columns' },
        { value: 'stack', label: 'Tower of slabs' },
        { value: 'bar', label: 'Single bar' },
      ],
      rand: ['columns', 'columns', 'stack', 'bar'],
    },
    count: { type: 'int', label: 'Columns', group: 'shape', default: 7, min: 3, max: 11, rand: [5, 9], animatable: false, when: (p) => p.form === 'columns' },
    twist: { type: 'float', label: 'Twist', group: 'shape', hint: 'How far each form turns from bottom to top, in half turns.', default: 1, min: 0, max: 3, rand: [0.6, 1.6] },
    gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.2, 0.85] },
    light: { type: 'angle', label: 'Light direction', group: 'light', default: 150, rand: [110, 210] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
  },
  setup(kit, f) {
    const p = f.params;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(0);
    scene.add(room.group);
    const form = String(p.form);
    const material = () => new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.1 });
    interface Piece {
      mesh: THREE.Mesh;
      base: Float32Array;
      offset: number;
      height: number;
      side: number;
    }
    const pieces: Piece[] = [];
    const slabs: THREE.Mesh[] = [];
    const mats: THREE.MeshPhysicalMaterial[] = [];
    let width = 0;
    let height = 0;
    if (form === 'stack') {
      const N = 36;
      const geo = new THREE.BoxGeometry(1.5, 0.075, 1.5);
      for (let i = 0; i < N; i++) {
        const m = material();
        mats.push(m);
        const s = new THREE.Mesh(geo, m);
        s.position.y = 0.0375 + i * 0.085;
        s.userData.k = i / (N - 1);
        slabs.push(s);
        scene.add(s);
      }
      width = 2.1;
      height = N * 0.085;
    } else {
      const columns = form === 'bar' ? 1 : Math.max(3, Math.min(11, Math.round(Number(p.count))));
      const H = form === 'bar' ? 5.2 : 3.4;
      const side = form === 'bar' ? 1 : 0.42;
      const gap = 0.78;
      for (let c = 0; c < columns; c++) {
        const geo = new THREE.BoxGeometry(side, H, side, 1, 160, 1);
        geo.translate(0, H / 2, 0);
        if (form === 'bar') {
          geo.rotateZ(-Math.PI / 2);
          geo.translate(-H / 2, side * 0.72, 0);
        }
        const m = material();
        mats.push(m);
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.x = form === 'bar' ? 0 : (c - (columns - 1) / 2) * gap;
        pieces.push({ mesh, base: Float32Array.from(geo.attributes.position.array as Float32Array), offset: columns > 1 ? c / columns : 0, height: H, side });
        scene.add(mesh);
      }
      width = form === 'bar' ? H : columns * gap;
      height = form === 'bar' ? 1.7 : H;
    }

    const key = new THREE.DirectionalLight(0xfff3e6, 2.4);
    scene.add(key, new THREE.HemisphereLight(0xffffff, 0x5a5650, 0.7));
    const camera = new THREE.PerspectiveCamera(30, f.aspect, 1, 300);
    const target = new THREE.Vector3(0, height * 0.48, 0);

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        const pal = u.colors;
        const gloss = Number(q.gloss);
        mats.forEach((m, i) => {
          // Slabs alternate two colours; columns run through the palette.
          m.color.copy(pal[(form === 'stack' ? 1 + (i % 2) : i + 1) % pal.length]);
          m.roughness = 0.65 - 0.55 * gloss;
          m.clearcoat = gloss;
        });
        const twist = Number(q.twist) * Math.PI;
        const c = loopCycles(Number(q.speed), 0.1, u.duration);
        const v = new THREE.Vector3();
        for (const pc of pieces) {
          // The twist sways back and forth, each column a little behind its neighbour.
          const amount = twist * Math.sin(u.turn(c) - pc.offset * TAU * 0.5);
          const attr = pc.mesh.geometry.attributes.position as THREE.BufferAttribute;
          const arr = attr.array as Float32Array;
          for (let i = 0; i < arr.length; i += 3) {
            v.set(pc.base[i], pc.base[i + 1], pc.base[i + 2]);
            if (form === 'bar') {
              const t = (v.x + pc.height / 2) / pc.height;
              const a = amount * (t - 0.5) * 2;
              const y = v.y - pc.side * 0.72;
              arr[i] = v.x;
              arr[i + 1] = y * Math.cos(a) - v.z * Math.sin(a) + pc.side * 0.72;
              arr[i + 2] = y * Math.sin(a) + v.z * Math.cos(a);
            } else {
              const a = amount * (v.y / pc.height);
              arr[i] = v.x * Math.cos(a) - v.z * Math.sin(a);
              arr[i + 1] = v.y;
              arr[i + 2] = v.x * Math.sin(a) + v.z * Math.cos(a);
            }
          }
          attr.needsUpdate = true;
          pc.mesh.geometry.computeVertexNormals();
          pc.mesh.geometry.computeBoundingSphere();
        }
        for (const s of slabs) {
          const k = s.userData.k as number;
          s.rotation.y = twist * 0.5 * k * Math.sin(u.turn(c)) + k * 0.6;
        }

        const la = (Number(q.light) * Math.PI) / 180;
        const lightDir = new THREE.Vector3(Math.cos(la) * 0.9, 1.4, Math.sin(la) * 0.9).normalize();
        key.position.copy(lightDir).multiplyScalar(10);
        camera.fov = fitFov(30, u.aspect);
        const fit = Math.max(height * 0.62, (width * 0.6) / Math.max(0.6, Math.min(1.4, u.aspect)));
        const dist = fit / Math.tan((camera.fov * Math.PI) / 360) + 1.5;
        camera.position.set(dist * 0.22, target.y + dist * 0.28, dist);
        camera.lookAt(target);

        let n = 0;
        if (form === 'stack') {
          for (let i = 0; i < 6; i++) room.casters[n++].set(0, 0.3 + i * height * 0.17, 0, 0.75);
        } else if (form === 'bar') {
          for (let i = 0; i < 6; i++) room.casters[n++].set(-2.2 + i * 0.88, 0.72, 0, 0.5);
        } else {
          for (const pc of pieces) for (let i = 0; i < 3 && n < MAX_CASTERS; i++) room.casters[n++].set(pc.mesh.position.x, 0.22 + i * 1.1, 0, 0.22);
        }
        room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.08, vignette: 0.3, count: n, light: lightDir, soft: 4, shadow: 0.5, ao: 0.8, radius: 8 });
      },
    };
  },
});

export const generators = [waves, twisted];
