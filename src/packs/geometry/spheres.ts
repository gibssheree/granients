import { THREE, defineMesh } from '@/engine/mesh';
import { TAU, fitFov, loopCycles, studio } from './studio';

/**
 * A cluster of spheres packed against each other, each in its own material: polished chrome,
 * tinted metal, lacquer, soft clay, pearl with a thin-film sheen, velvet and an open wire globe.
 * The cluster turns slowly while the spheres breathe up and down.
 */

type Finish = 'chrome' | 'metal' | 'lacquer' | 'clay' | 'pearl' | 'velvet' | 'globe';

const SETS: Record<string, Finish[]> = {
  mixed: ['chrome', 'lacquer', 'clay', 'pearl', 'metal', 'velvet', 'lacquer', 'globe', 'clay', 'pearl'],
  metallic: ['chrome', 'metal', 'metal', 'pearl', 'chrome', 'metal', 'globe'],
  soft: ['clay', 'velvet', 'pearl', 'clay', 'velvet', 'lacquer'],
  glossy: ['lacquer', 'chrome', 'lacquer', 'pearl', 'lacquer', 'globe'],
};

const WHITE = new THREE.Color(1, 1, 1);

function material(kind: Finish): THREE.MeshPhysicalMaterial {
  switch (kind) {
    case 'chrome':
      return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.95, 0.95, 0.97), metalness: 1, roughness: 0.06 });
    case 'metal':
      return new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.28 });
    case 'lacquer':
      return new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
    case 'clay':
      return new THREE.MeshPhysicalMaterial({ roughness: 0.8, sheen: 0.3, sheenRoughness: 0.6, envMapIntensity: 0.5 });
    case 'pearl':
      return new THREE.MeshPhysicalMaterial({ roughness: 0.18, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 520] });
    case 'velvet':
      return new THREE.MeshPhysicalMaterial({ roughness: 1, sheen: 1, sheenRoughness: 0.35, envMapIntensity: 0.4 });
    case 'globe':
      return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.02, 0.02, 0.025), roughness: 0.4, clearcoat: 1 });
  }
}

/** Palette colour for a finish, applied every frame so palette edits show at once. */
function tint(kind: Finish, m: THREE.MeshPhysicalMaterial, color: THREE.Color) {
  if (kind === 'metal') m.color.copy(color).lerp(WHITE, 0.25);
  else if (kind === 'lacquer') m.color.copy(color);
  else if (kind === 'clay') {
    m.color.copy(color);
    m.sheenColor.copy(color).lerp(WHITE, 0.4);
  }
  else if (kind === 'pearl') m.color.copy(color).lerp(WHITE, 0.45);
  else if (kind === 'velvet') {
    m.color.copy(color).multiplyScalar(0.35);
    m.sheenColor.copy(color);
  }
}

export const generators = [
  defineMesh({
    id: 'geometry.spheres',
    name: 'Sphere cluster',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#e63946', '#f1a208', '#2a9d8f', '#457b9d', '#f4a7bb'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    rebuild: ['count', 'materials', 'gap'],
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#15161c' },
      count: { type: 'int', label: 'Spheres', group: 'shape', default: 12, min: 4, max: 24, rand: [8, 16], animatable: false },
      gap: { type: 'float', label: 'Spacing', group: 'shape', hint: 'Space between neighbouring spheres.', default: 0.06, min: 0, max: 0.4, rand: [0.02, 0.15], animatable: false },
      materials: {
        type: 'select',
        label: 'Materials',
        group: 'texture',
        default: 'mixed',
        animatable: false,
        options: [
          { value: 'mixed', label: 'Mixed' },
          { value: 'metallic', label: 'Metallic' },
          { value: 'soft', label: 'Soft and matte' },
          { value: 'glossy', label: 'Glossy' },
        ],
        rand: ['mixed', 'mixed', 'metallic', 'soft', 'glossy'],
      },
      light: { type: 'angle', label: 'Light direction', group: 'light', default: 135, rand: [100, 220] },
      glow: { type: 'float', label: 'Backdrop glow', group: 'light', default: 0.1, min: 0, max: 0.5, rand: [0.05, 0.2] },
      spin: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
      breathe: { type: 'float', label: 'Float', group: 'motion', hint: 'How far the spheres drift up and down.', default: 0.6, min: 0, max: 1.5, rand: [0.3, 1] },
    },
    setup(kit, f) {
      const p = f.params;
      const rng = f.rng;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      const room = studio(null);
      scene.add(room.group);

      // Pack spheres against each other: each new one touches one already placed and overlaps none.
      const count = Math.max(4, Math.min(24, Math.round(Number(p.count))));
      const gap = Number(p.gap);
      const balls: { c: THREE.Vector3; r: number }[] = [{ c: new THREE.Vector3(0, 0, 0), r: 1 }];
      const dir = new THREE.Vector3();
      for (let i = 1; i < count; i++) {
        const r = Math.max(0.12, 0.72 * Math.pow(0.86, i) * rng.range(0.75, 1.2));
        let best: THREE.Vector3 | null = null;
        let bestScore = Infinity;
        for (let k = 0; k < 120; k++) {
          const host = balls[Math.floor(rng.next() * balls.length)];
          const z = rng.range(-1, 1);
          const a = rng.range(0, TAU);
          dir.set(Math.sqrt(1 - z * z) * Math.cos(a), z * 0.75, Math.sqrt(1 - z * z) * Math.sin(a)).normalize();
          const c = host.c.clone().addScaledVector(dir, host.r + r + gap);
          let ok = true;
          for (const b of balls) if (b.c.distanceTo(c) < b.r + r + gap * 0.99) ok = false;
          if (!ok) continue;
          // Keep the cluster compact and wider than it is tall.
          const score = Math.hypot(c.x, c.y * 1.6, c.z) + rng.range(0, 0.3);
          if (score < bestScore) {
            bestScore = score;
            best = c;
          }
        }
        if (best) balls.push({ c: best, r });
      }
      // Centre the cluster.
      const box = new THREE.Box3();
      for (const b of balls) box.expandByPoint(b.c.clone().addScalar(b.r)).expandByPoint(b.c.clone().addScalar(-b.r));
      const centre = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      for (const b of balls) b.c.sub(centre);

      const set = SETS[String(p.materials)] ?? SETS.mixed;
      const kinds = rng.shuffle(set);
      const off = rng.int(0, 11);
      const group = new THREE.Group();
      scene.add(group);
      const sphere = new THREE.SphereGeometry(1, 64, 40);
      const globeWire = kit.gridWire({ cells: [24, 12], width: 1.6, color: 0xffffff, opacity: 0.9 });
      const items = balls.map((b, i) => {
        // The largest sphere is always polished, so the cluster has a clear centre of interest.
        const kind: Finish = i === 0 ? (set.includes('chrome') ? 'chrome' : set[0]) : kinds[i % kinds.length];
        const mat = material(kind);
        const mesh = new THREE.Mesh(sphere, mat);
        mesh.scale.setScalar(kind === 'globe' ? b.r * 0.55 : b.r);
        const holder = new THREE.Group();
        holder.add(mesh);
        if (kind === 'globe') {
          // An open wire globe around a small dark core.
          const wire = new THREE.Mesh(sphere, globeWire);
          wire.scale.setScalar(b.r);
          wire.rotation.x = 0.4;
          holder.add(wire);
        }
        holder.position.copy(b.c);
        group.add(holder);
        return { holder, mat, kind, base: b.c.clone(), r: b.r, phase: rng.range(0, TAU), tone: off + i };
      });

      const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
      const rim = new THREE.DirectionalLight(0xffffff, 2.2);
      rim.position.set(-3, 2, -5);
      scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.08));

      const target = new THREE.Vector3(0, 0, 0);
      const camera = new THREE.PerspectiveCamera(30, f.aspect, 1, 300);
      const extent = Math.max(size.x, size.z, size.y * 1.6, 2.4);

      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          const turns = loopCycles(Number(q.spin), 0.05, u.duration);
          group.rotation.y = u.turn(turns) + 0.4;
          const amp = 0.12 * Number(q.breathe);
          const pal = u.colors;
          rim.color.copy(pal[pal.length - 1]);
          for (const it of items) {
            tint(it.kind, it.mat, pal[it.tone % pal.length]);
            it.holder.position.copy(it.base);
            it.holder.position.y += amp * Math.sin(u.turn(1) + it.phase) * (0.5 + 0.5 * it.r);
          }
          const la = (Number(q.light) * Math.PI) / 180;
          key.position.set(Math.cos(la) * 4, 4, Math.sin(la) * 4 + 3);

          camera.fov = fitFov(30, u.aspect);
          const dist = (extent * 0.47) / Math.tan((camera.fov * Math.PI) / 360) + 0.5;
          camera.position.set(0, dist * 0.22, dist);
          camera.lookAt(target);
          room.set({ background: String(q.background), target, fov: camera.fov, glow: Number(q.glow), glowColor: pal[0], vignette: 0.55 });
        },
      };
    },
  }),
];
