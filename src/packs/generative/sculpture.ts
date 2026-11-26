import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE, defineMesh, type MeshFrame } from '@/engine/mesh';

/**
 * A sculpture assembled by seeded rules on a plinth in a soft studio: a small family of totems,
 * each a stack of slabs, discs, rings, capsules and blocks on a solid base under a crown, narrowing
 * or swelling as the rule says. The group turns slowly on its plinth; some parts counter-turn.
 */

type Kind = 'slab' | 'disc' | 'ball' | 'ring' | 'cone' | 'cube' | 'funnel' | 'arch' | 'capsule' | 'dome';
const BASES: Kind[] = ['slab', 'disc', 'dome', 'cube', 'disc'];
const MIDDLES: Kind[] = ['slab', 'disc', 'ball', 'ring', 'cube', 'funnel', 'capsule', 'slab', 'disc'];
const CROWNS: Kind[] = ['ball', 'cone', 'arch', 'dome', 'ring', 'cube'];

interface Part {
  mesh: THREE.Object3D;
  base: number;
  spin: number;
}

function buildStack(f: MeshFrame, group: THREE.Group, materials: THREE.Material[], count: number, taper: number): { height: number; width: number; parts: Part[] } {
  const rng = f.rng;
  const parts: Part[] = [];
  let y = 0;
  let maxW = 0;
  const wide = rng.range(0.85, 1.2);
  const flip = rng.chance(0.35);
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    const shape = flip ? 0.55 + 0.45 * Math.sin(Math.PI * t) : 1 - t * 0.55;
    const w = wide * Math.max(0.25, (1 - taper) + taper * shape) * rng.range(0.75, 1.15);
    // A solid base, anything in the middle, and a crown on top.
    const kind: Kind = i === 0 ? rng.pick(BASES) : i === count - 1 ? rng.pick(CROWNS) : rng.pick(MIDDLES);
    const mat = rng.pick(materials);
    let geo: THREE.BufferGeometry;
    let h: number;
    let rot: [number, number, number] = [0, 0, 0];
    let lift = 0;
    switch (kind) {
      case 'slab':
        h = rng.range(0.1, 0.24);
        geo = new RoundedBoxGeometry(w, h, w * rng.range(0.55, 1), 3, Math.min(0.04, h * 0.3));
        lift = h / 2;
        break;
      case 'disc':
        h = rng.range(0.08, 0.2);
        geo = new THREE.CylinderGeometry(w / 2, w / 2, h, 64);
        lift = h / 2;
        break;
      case 'ball': {
        const r = Math.min(w / 2, rng.range(0.16, 0.3));
        geo = new THREE.SphereGeometry(r, 48, 32);
        h = 2 * r;
        lift = r;
        break;
      }
      case 'ring': {
        const tube = rng.range(0.05, 0.09);
        geo = new THREE.TorusGeometry(w * 0.42, tube, 24, 96);
        rot = [Math.PI / 2, 0, 0];
        h = 2 * tube;
        lift = tube;
        break;
      }
      case 'cone':
        h = rng.range(0.25, 0.5);
        geo = new THREE.CylinderGeometry(w * 0.08, w / 2, h, 64);
        lift = h / 2;
        break;
      case 'cube': {
        const sz = Math.min(w * 0.7, rng.range(0.22, 0.38));
        geo = new RoundedBoxGeometry(sz, sz, sz, 3, sz * 0.08);
        rot = [0, Math.PI / 4, 0];
        h = sz;
        lift = sz / 2;
        break;
      }
      case 'funnel':
        h = rng.range(0.2, 0.4);
        geo = new THREE.CylinderGeometry(w / 2, w * 0.18, h, 64);
        lift = h / 2;
        break;
      case 'arch': {
        const R = Math.min(w * 0.4, 0.32);
        const tube = rng.range(0.05, 0.08);
        geo = new THREE.TorusGeometry(R, tube, 24, 64, Math.PI);
        h = R + tube;
        lift = 0;
        break;
      }
      case 'capsule': {
        const r = rng.range(0.07, 0.12);
        geo = new THREE.CapsuleGeometry(r, Math.max(0.05, w - 2 * r), 12, 32);
        rot = [0, 0, Math.PI / 2];
        h = 2 * r;
        lift = r;
        break;
      }
      default: {
        const r = Math.min(w / 2, rng.range(0.18, 0.32));
        geo = new THREE.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
        h = r;
        lift = 0;
        break;
      }
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.set(rng.range(-0.04, 0.04), y + lift, rng.range(-0.04, 0.04));
    const base = rng.range(0, Math.PI * 2);
    holder.rotation.y = base;
    group.add(holder);
    parts.push({ mesh: holder, base, spin: rng.chance(0.3) ? (rng.chance(0.5) ? 1 : -1) : 0 });
    y += h;
    maxW = Math.max(maxW, w);
  }
  return { height: y, width: maxW, parts };
}

export const generators = [
  defineMesh({
    id: 'generative.sculpture',
    name: 'Generated sculpture',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#e76f51', '#f4a261', '#e9c46a', '#2a9d8f', '#264653', '#f1e3d3'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    rebuild: ['stacks', 'parts', 'taper', 'metal'],
    toneMapping: 'neutral',
    exposure: 1,
    params: {
      background: { type: 'color', label: 'Studio', group: 'color', default: '#e9e2d6' },
      stacks: { type: 'int', label: 'Stacks', group: 'shape', hint: 'How many stacks stand together.', default: 3, min: 1, max: 4, rand: [1, 3], animatable: false },
      parts: { type: 'int', label: 'Parts', group: 'shape', hint: 'Pieces in the tallest stack.', default: 9, min: 3, max: 16, rand: [6, 12], animatable: false },
      taper: { type: 'float', label: 'Taper', group: 'shape', hint: 'How much the form narrows (or swells) along its height.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8], animatable: false },
      metal: { type: 'float', label: 'Metal parts', group: 'light', hint: 'Share of parts in polished metal.', default: 0.2, min: 0, max: 1, rand: [0, 0.35], animatable: false },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.4, min: 0, max: 1, rand: [0.2, 0.7] },
      spin: { type: 'float', label: 'Turn', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    setup(kit, f) {
      const p = f.params;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      const bg = new THREE.Color(String(p.background));
      scene.background = bg.clone();

      const rng = f.rng;
      const metalShare = Number(p.metal);
      const materials: THREE.MeshPhysicalMaterial[] = f.colors.map((c) => {
        const metal = rng.chance(metalShare);
        return new THREE.MeshPhysicalMaterial({
          color: metal ? c.clone().lerp(new THREE.Color(1, 0.85, 0.6), 0.35) : c,
          metalness: metal ? 1 : 0,
          roughness: metal ? 0.22 : 0.5,
          clearcoat: metal ? 0 : 0.35,
          clearcoatRoughness: 0.35,
          sheen: metal ? 0 : 0.3,
        });
      });

      const turntable = new THREE.Group();
      scene.add(turntable);
      const form = new THREE.Group();
      turntable.add(form);
      let height = 0;
      let width = 0;
      let parts: Part[] = [];
      {
        // A small family of stacks side by side, each grown from the same rules.
        const count = Number(p.stacks);
        const built: { g: THREE.Group; w: number; h: number }[] = [];
        for (let i = 0; i < count; i++) {
          const g = new THREE.Group();
          const n = Math.max(2, Math.round(Number(p.parts) * (i === 0 ? 1 : rng.range(0.5, 0.9))));
          const r = buildStack(f, g, materials, n, Number(p.taper));
          parts = parts.concat(r.parts);
          built.push({ g, w: r.width, h: r.height });
          height = Math.max(height, r.height);
        }
        // Tallest in the middle, the others either side.
        const order = built.map((_, i) => i).sort((a, b) => built[b].h - built[a].h);
        const row: number[] = [];
        order.forEach((idx, k) => (k % 2 ? row.unshift(idx) : row.push(idx)));
        const gap = 0.12;
        width = row.reduce((acc, idx) => acc + built[idx].w, 0) + gap * (row.length - 1);
        let x = -width / 2;
        for (const idx of row) {
          const b = built[idx];
          b.g.position.set(x + b.w / 2, 0, row.length > 1 ? rng.range(-0.15, 0.15) : 0);
          form.add(b.g);
          x += b.w + gap;
        }
      }
      // Fit the form to a standard size so every seed is framed the same way.
      const k = 2.2 / Math.max(0.3, height, width * 0.62);
      form.scale.setScalar(k);
      const H = height * k;
      const Wd = width * k;

      // Plinth, a floor that melts into the studio, and a soft contact shadow.
      const plinthMat = new THREE.MeshPhysicalMaterial({ color: bg.clone().multiplyScalar(0.3), roughness: 0.6 });
      const plinthH = 0.12;
      const plinthR = Math.max(0.55, Wd * 0.55 + 0.08);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(plinthR, plinthR + 0.02, plinthH, 128), plinthMat);
      plinth.position.y = -plinthH / 2;
      turntable.add(plinth);
      // The floor is the studio colour with a soft contact shadow worked into it, drawn in one
      // opaque pass (a blended shadow can round differently in each tile of a large export).
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(40, 96),
        new THREE.ShaderMaterial({
          uniforms: { uColor: { value: bg.clone() }, uRadius: { value: plinthR * 1.6 } },
          vertexShader: 'varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader:
            'uniform vec3 uColor; uniform float uRadius; varying vec3 vPos; void main() { float r = length(vPos.xy) / uRadius; float a = pow(1.0 - smoothstep(0.35, 1.0, r), 2.0) * 0.4; gl_FragColor = vec4(uColor * (1.0 - a), 1.0); }',
        }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -plinthH;
      scene.add(floor);

      const hemi = new THREE.HemisphereLight(0xffffff, bg.clone().multiplyScalar(0.6), 0.9);
      const key = new THREE.DirectionalLight(0xfff1e0, 2.4);
      key.position.set(3, 5, 4);
      const rim = new THREE.DirectionalLight(0xdfe8ff, 1.3);
      rim.position.set(-4, 3, -3);
      scene.add(hemi, key, rim);

      const camera = new THREE.PerspectiveCamera(28, f.aspect, 0.1, 60);
      const fov = (28 * Math.PI) / 180;
      const fitH = (H + 1) / (2 * Math.tan(fov / 2));
      const fitW = (Math.max(Wd, 1.2) * 1.3 + 0.4) / (2 * Math.tan(fov / 2) * f.aspect);
      const dist = Math.max(fitH, fitW) * 1.08;
      const centreY = H * 0.5 - 0.05;
      camera.position.set(0, centreY + dist * 0.22, dist);
      camera.lookAt(0, centreY, 0);

      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          const turns = Math.max(0, Math.round(Number(q.spin) * u.duration * 0.05));
          turntable.rotation.y = u.turn(turns) + 0.6;
          for (const part of parts) if (part.spin) part.mesh.rotation.y = part.base + u.turn(part.spin * Math.max(1, turns)) * (turns > 0 ? 1 : 0);
          const gloss = Number(q.gloss);
          for (const m of materials) if (m.metalness < 0.5) m.roughness = 0.75 - 0.6 * gloss;
        },
        dispose() {
          // Materials not used by any part are not reachable from the scene.
          for (const m of materials) m.dispose();
        },
      };
    },
  }),
];
