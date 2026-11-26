import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE, defineMesh } from '@/engine/mesh';
import { MAX_CASTERS, TAU, fitFov, studio } from './studio';

/**
 * A composed still life of primitive solids (sphere, cube, cylinder, cone, dome, ring, prism,
 * capsule) resting on a seamless studio floor, with soft contact shadows and a sphere hovering
 * above them. The camera sways gently in front of the arrangement.
 */

interface Solid {
  geometry: THREE.BufferGeometry;
  /** Height of the object's origin above the floor. */
  lift: number;
  /** Radius of the footprint, for spacing. */
  foot: number;
  height: number;
  /** Shadow stand-ins in object space: x, y, z, r. */
  casters: [number, number, number, number][];
}

const KINDS = ['sphere', 'cube', 'cylinder', 'cone', 'dome', 'ring', 'prism', 'capsule'] as const;
type Kind = (typeof KINDS)[number];

function solid(kind: Kind, s: number): Solid {
  switch (kind) {
    case 'sphere': {
      const r = 0.62 * s;
      return { geometry: new THREE.SphereGeometry(r, 64, 40), lift: r, foot: r, height: 2 * r, casters: [[0, 0, 0, r]] };
    }
    case 'cube': {
      const a = 1.05 * s;
      return { geometry: new RoundedBoxGeometry(a, a, a, 3, 0.035 * s), lift: a / 2, foot: a * 0.72, height: a, casters: [[0, 0, 0, a * 0.6]] };
    }
    case 'cylinder': {
      const r = 0.38 * s;
      const h = 1.55 * s;
      return {
        geometry: new THREE.CylinderGeometry(r, r, h, 64, 1),
        lift: h / 2,
        foot: r * 1.05,
        height: h,
        casters: [[0, -h / 2 + r, 0, r * 1.05], [0, 0, 0, r * 1.05], [0, h / 2 - r, 0, r * 1.05]],
      };
    }
    case 'cone': {
      const r = 0.58 * s;
      const h = 1.35 * s;
      return { geometry: new THREE.ConeGeometry(r, h, 64, 1), lift: h / 2, foot: r, height: h, casters: [[0, -h * 0.25, 0, r * 0.8], [0, h * 0.12, 0, r * 0.4]] };
    }
    case 'dome': {
      const r = 0.68 * s;
      return { geometry: new THREE.SphereGeometry(r, 64, 24, 0, TAU, 0, Math.PI / 2), lift: 0, foot: r, height: r, casters: [[0, r * 0.3, 0, r * 0.82]] };
    }
    case 'ring': {
      const R = 0.52 * s;
      const t = 0.17 * s;
      const g = new THREE.TorusGeometry(R, t, 32, 96);
      g.rotateX(Math.PI / 2);
      const c: [number, number, number, number][] = [];
      for (let k = 0; k < 4; k++) c.push([R * Math.cos((k * TAU) / 4), 0, R * Math.sin((k * TAU) / 4), t * 1.6]);
      return { geometry: g, lift: t, foot: R + t, height: 2 * t, casters: c };
    }
    case 'prism': {
      const r = 0.5 * s;
      const len = 1.5 * s;
      // Flat faces: split the vertices so every face keeps its own normal.
      const g = new THREE.CylinderGeometry(r, r, len, 3, 1).toNonIndexed();
      g.computeVertexNormals();
      // Lay it on its side with one face flat on the floor.
      g.rotateY(Math.PI / 6);
      g.rotateZ(Math.PI / 2);
      return { geometry: g, lift: r / 2, foot: len / 2, height: 1.5 * r, casters: [[-len * 0.3, 0, 0, r * 0.65], [len * 0.3, 0, 0, r * 0.65]] };
    }
    case 'capsule': {
      const r = 0.3 * s;
      const len = 0.9 * s;
      return {
        geometry: new THREE.CapsuleGeometry(r, len, 12, 48),
        lift: r + len / 2,
        foot: r,
        height: 2 * r + len,
        casters: [[0, -len / 2, 0, r], [0, len / 2, 0, r]],
      };
    }
  }
}

export const generators = [
  defineMesh({
    id: 'geometry.stillLife',
    name: 'Still life of solids',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#e4572e', '#f3a712', '#2e86ab', '#1d3557', '#f1c8b4'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    rebuild: ['count', 'spacing'],
    toneMapping: 'neutral',
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#e8e1d7' },
      count: { type: 'int', label: 'Objects', group: 'shape', default: 7, min: 3, max: 10, rand: [5, 8], animatable: false },
      spacing: { type: 'float', label: 'Spacing', group: 'shape', hint: 'How loosely the objects are arranged.', default: 1, min: 0.7, max: 1.6, rand: [0.85, 1.25], animatable: false },
      hover: { type: 'bool', label: 'Floating sphere', group: 'shape', default: true, rand: 0.7 },
      finish: { type: 'float', label: 'Gloss', group: 'light', hint: 'From soft clay to glossy lacquer.', default: 0.35, min: 0, max: 1, rand: [0.1, 0.8] },
      metal: { type: 'bool', label: 'Chrome accent', group: 'light', hint: 'Turns one object into polished metal.', default: true, rand: 0.6 },
      light: { type: 'angle', label: 'Light direction', group: 'light', default: 140, rand: [100, 220] },
      shadow: { type: 'float', label: 'Shadow strength', group: 'light', default: 0.55, min: 0, max: 1, rand: [0.4, 0.75] },
      sway: { type: 'float', label: 'Camera sway', group: 'motion', default: 1, min: 0, max: 2, rand: [0.6, 1.4] },
    },
    setup(kit, f) {
      const p = f.params;
      const rng = f.rng;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      const room = studio(0);
      scene.add(room.group);

      // Seeded arrangement: larger solids first, each placed where it does not touch the others.
      const count = Math.max(3, Math.min(10, Math.round(Number(p.count))));
      const spacing = Number(p.spacing);
      const kinds: Kind[] = [];
      const pool = rng.shuffle(KINDS);
      for (let i = 0; i < count; i++) kinds.push(i < pool.length ? pool[i] : rng.pick(KINDS));
      const items = kinds.map((kind) => ({ kind, s: rng.range(0.8, 1.15), x: 0, z: 0, solid: null as Solid | null }));
      items.sort((a, b) => b.s - a.s);
      const placed: { x: number; z: number; r: number }[] = [];
      const reach = 1.5 * spacing * Math.sqrt(count / 6);
      for (const it of items) {
        it.solid = solid(it.kind, it.s);
        const r = it.solid.foot;
        let best = { x: 0, z: 0, score: -Infinity };
        for (let k = 0; k < 60; k++) {
          const a = rng.range(0, TAU);
          const d = Math.sqrt(rng.next()) * reach;
          const x = Math.cos(a) * d * 1.35;
          const z = Math.sin(a) * d * 0.8;
          let gap = Infinity;
          for (const q of placed) gap = Math.min(gap, Math.hypot(q.x - x, q.z - z) - q.r - r);
          // Close but not touching, and not too far out.
          const score = (gap < 0.12 * spacing ? -10 + gap : -Math.abs(gap - 0.25 * spacing)) - 0.15 * Math.hypot(x, z);
          if (score > best.score) best = { x, z, score };
        }
        it.x = best.x;
        it.z = best.z;
        placed.push({ x: it.x, z: it.z, r });
      }

      const off = rng.int(0, 11);
      const metalIndex = Math.floor(rng.next() * items.length);
      const materials: THREE.MeshPhysicalMaterial[] = [];
      const casters: [number, number, number, number][] = [];
      items.forEach((it) => {
        const sol = it.solid!;
        const material = new THREE.MeshPhysicalMaterial({ sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(1, 1, 1) });
        const mesh = new THREE.Mesh(sol.geometry, material);
        mesh.position.set(it.x, sol.lift, it.z);
        mesh.rotation.y = rng.range(0, TAU);
        mesh.updateMatrix();
        for (const c of sol.casters) {
          const v = new THREE.Vector3(c[0], c[1], c[2]).applyEuler(mesh.rotation).add(mesh.position);
          casters.push([v.x, v.y, v.z, c[3]]);
        }
        materials.push(material);
        scene.add(mesh);
      });

      // A small sphere hovering over the group.
      const hoverR = 0.3;
      const hoverMat = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.08, roughness: 0.25 });
      const hoverBall = new THREE.Mesh(new THREE.SphereGeometry(hoverR, 48, 32), hoverMat);
      let hx = 0;
      let hz = 0;
      const tallest = Math.max(...items.map((it) => it.solid!.height));
      // Hover over the emptiest spot near the middle.
      let bestGap = -Infinity;
      for (let k = 0; k < 40; k++) {
        const x = rng.range(-reach * 0.8, reach * 0.8);
        const z = rng.range(-reach * 0.5, reach * 0.5);
        let gap = Infinity;
        for (const q of placed) gap = Math.min(gap, Math.hypot(q.x - x, q.z - z) - q.r);
        const score = Math.min(gap, 0.6) - 0.2 * Math.hypot(x, z);
        if (score > bestGap) {
          bestGap = score;
          hx = x;
          hz = z;
        }
      }
      const hoverBase = Math.max(1.6, tallest * 0.75 + 0.6);
      scene.add(hoverBall);

      const key = new THREE.DirectionalLight(0xfff4e6, 2.4);
      const hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 0.9);
      scene.add(key, key.target, hemi);

      const target = new THREE.Vector3(0, 0.55, 0);
      const camera = new THREE.PerspectiveCamera(30, f.aspect, 1, 300);
      const dist = 8.2 + 1.2 * (reach - 1.5);

      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          const bg = String(q.background);
          const finish = Number(q.finish);
          materials.forEach((m, i) => {
            const chrome = q.metal === true && i === metalIndex;
            m.metalness = chrome ? 1 : 0;
            m.roughness = chrome ? 0.12 : 0.78 - 0.62 * finish;
            m.clearcoat = chrome ? 0 : finish;
            m.clearcoatRoughness = 0.12;
            m.sheen = chrome ? 0 : 0.5 * (1 - finish);
            m.envMapIntensity = chrome ? 1.1 : 0.55 + 0.4 * finish;
            if (chrome) m.color.setRGB(0.92, 0.92, 0.95);
            else m.color.copy(u.colors[(off + i) % u.colors.length]);
          });
          hoverMat.color.copy(u.colors[(off + items.length + 1) % u.colors.length]);

          // Hovering sphere bobs once per loop.
          const hoverOn = q.hover === true;
          hoverBall.visible = hoverOn;
          const sway = Number(q.sway);
          const hy = hoverBase + 0.22 * Math.min(1, sway) * Math.sin(u.turn(1));
          hoverBall.position.set(hx, hy, hz);

          const la = (Number(q.light) * Math.PI) / 180;
          const lightDir = new THREE.Vector3(Math.cos(la) * 0.8, 1.25, Math.sin(la) * 0.8).normalize();
          key.position.copy(lightDir).multiplyScalar(10);
          hemi.color.set(bg);
          hemi.groundColor.set(bg).multiplyScalar(0.35);

          let n = 0;
          if (hoverOn) room.casters[n++].set(hx, hy, hz, hoverR);
          for (const c of casters) if (n < MAX_CASTERS) room.casters[n++].set(c[0], c[1], c[2], c[3]);

          // One slow swing of the camera per loop.
          const az = -0.35 + 0.28 * sway * Math.sin(u.turn(1));
          const el = 0.42 + 0.05 * sway * Math.cos(u.turn(1));
          camera.fov = fitFov(30, u.aspect);
          camera.position.set(Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
          camera.lookAt(target);
          room.set({
            background: bg,
            target,
            fov: camera.fov,
            glow: 0.12,
            vignette: 0.3,
            count: n,
            light: lightDir,
            soft: 5,
            shadow: Number(q.shadow),
            ao: 0.85,
            radius: 9,
          });
        },
      };
    },
  }),
];
