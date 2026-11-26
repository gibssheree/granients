import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE, defineMesh } from '@/engine/mesh';
import { MAX_CASTERS, TAU, fitFov, loopCycles, studio } from './studio';

/**
 * A kinetic sculpture: flat metal rings nested like a gimbal, each pivoting inside the one around
 * it on its own axis at its own whole number of turns per loop, around a polished core. The
 * outermost ring turns on a slim stand. Also a rotor of pitched blades in counter-turning tiers.
 */

/** A flat band ring with a rectangular section: outer and inner walls plus two faces. Axis along y. */
function band(r: number, width: number, thick: number): THREE.BufferGeometry {
  const outer = new THREE.CylinderGeometry(r, r, width, 128, 1, true);
  const inner = new THREE.CylinderGeometry(r - thick, r - thick, width, 128, 1, true);
  // Turn the inner wall inside out so it faces the axis.
  const idx = inner.index!.array as Uint16Array | Uint32Array;
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx[i];
    idx[i] = idx[i + 2];
    idx[i + 2] = t;
  }
  const nor = inner.attributes.normal;
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  const top = new THREE.RingGeometry(r - thick, r, 128, 1);
  top.rotateX(-Math.PI / 2);
  top.translate(0, width / 2, 0);
  const bottom = new THREE.RingGeometry(r - thick, r, 128, 1);
  bottom.rotateX(Math.PI / 2);
  bottom.translate(0, -width / 2, 0);
  const parts = [outer, inner, top, bottom].map((g) => {
    g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  });
  const merged = mergeGeometries(parts)!;
  for (const g of [outer, inner, top, bottom, ...parts]) g.dispose();
  return merged;
}

/** A flat blade from radius r0 to r1, slightly tapered, pitched about its long axis like a fan blade. */
function blade(r0: number, r1: number, width: number, pitch: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(r0, -width * 0.35);
  shape.lineTo(r1, -width * 0.5);
  shape.quadraticCurveTo(r1 + width * 0.35, 0, r1, width * 0.5);
  shape.lineTo(r0, width * 0.35);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -0.015);
  // Lay it flat (in the x-z plane), then pitch it about its length.
  g.rotateX(Math.PI / 2 + pitch);
  return g;
}

export const generators = [
  defineMesh({
    id: 'geometry.kinetic',
    name: 'Kinetic sculpture',
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#d4a373', '#b5838d', '#6d6875', '#e5989b', '#ffcdb2'], moods: ['warm', 'vivid', 'cool', 'soft'] },
    rebuild: ['style', 'count'],
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#17151a' },
      style: {
        type: 'select',
        label: 'Style',
        group: 'shape',
        default: 'gimbal',
        animatable: false,
        options: [
          { value: 'gimbal', label: 'Nested rings' },
          { value: 'rotor', label: 'Blade rotor' },
        ],
        rand: ['gimbal', 'gimbal', 'rotor'],
      },
      count: { type: 'int', label: 'Rings', group: 'shape', default: 6, min: 3, max: 9, rand: [4, 7], animatable: false, when: (p) => p.style !== 'rotor' },
      polish: { type: 'float', label: 'Polish', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.45, 0.9] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    setup(kit, f) {
      const p = f.params;
      const rng = f.rng;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      const room = studio(-2.05);
      scene.add(room.group);
      const rotor = p.style === 'rotor';

      const mats: THREE.MeshPhysicalMaterial[] = [];
      const metal = (i: number) => {
        const m = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.2, side: THREE.DoubleSide });
        m.userData.tone = i;
        mats.push(m);
        return m;
      };
      const steel = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.6, 0.6, 0.62), metalness: 1, roughness: 0.3 });

      // Stand: a weighted base disc and a slim post up to the sculpture.
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.12, 64), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.02, 0.02, 0.022), roughness: 0.35, clearcoat: 1 }));
      base.position.y = -2.05 + 0.06;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 16), steel);
      scene.add(base, post);

      // Each spinner: a group that turns about a local axis by a whole number of turns per loop.
      interface Spinner {
        group: THREE.Group;
        axis: 'x' | 'y' | 'z';
        cycles: number;
        offset: number;
      }
      const spinners: Spinner[] = [];
      let top = 0;
      if (!rotor) {
        const count = Math.max(3, Math.min(9, Math.round(Number(p.count))));
        let parent: THREE.Object3D = scene;
        let r = 1.75;
        let parentInner = 0;
        const thick = 0.035;
        for (let i = 0; i < count; i++) {
          const g = new THREE.Group();
          // A hoop standing in the group's x-y plane.
          const ring = new THREE.Mesh(band(r, 0.13 * Math.pow(0.9, i), thick), metal(i));
          ring.rotation.x = Math.PI / 2;
          g.add(ring);
          if (i > 0) {
            // Pins along the ring's own x axis, reaching out to the ring around it: the axis it pivots on.
            const len = parentInner - r + thick + 0.02;
            for (const side of [1, -1]) {
              const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 12), steel);
              pin.rotation.z = Math.PI / 2;
              pin.position.x = side * (r - thick + len / 2);
              g.add(pin);
            }
          }
          parent.add(g);
          // The outer hoop turns about the vertical; every inner one about its pins.
          spinners.push({ group: g, axis: i === 0 ? 'y' : 'x', cycles: (i % 3) + 1, offset: rng.range(0, TAU) });
          // The next hoop's pins lie in this hoop's plane, at right angles to this hoop's own pivot.
          const holder = new THREE.Group();
          if (i > 0) holder.rotation.z = Math.PI / 2;
          g.add(holder);
          parent = holder;
          parentInner = r - thick;
          r = r * 0.8 - 0.02;
        }
        const core = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.12, r * 0.75), 48, 32), steel);
        parent.add(core);
        top = -1.75;
      } else {
        // Tiers of pitched blades, widest at the bottom, each turning the other way from the one below.
        const tiers = 4;
        for (let t = 0; t < tiers; t++) {
          const g = new THREE.Group();
          const blades = 5 + t;
          const r1 = 1.75 - t * 0.33;
          const geo = blade(0.16, r1, 0.5 - t * 0.06, (t % 2 === 0 ? 1 : -1) * 0.45);
          const m = metal(t);
          for (let b = 0; b < blades; b++) {
            const mesh = new THREE.Mesh(geo, m);
            mesh.rotation.y = (b / blades) * TAU;
            g.add(mesh);
          }
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 32), steel);
          g.add(hub);
          g.position.y = -1.05 + t * 0.62;
          scene.add(g);
          spinners.push({ group: g, axis: 'y', cycles: (t % 2 === 0 ? 1 : -1) * (t + 1), offset: rng.range(0, TAU) });
        }
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.12, 32, 16), steel);
        finial.position.y = -1.05 + tiers * 0.62 - 0.3;
        scene.add(finial);
        top = finial.position.y;
      }
      post.scale.y = top + 2.05;
      post.position.y = -2.05 + (top + 2.05) / 2;

      const key = new THREE.DirectionalLight(0xfff0de, 2.2);
      key.position.set(3, 5, 4);
      const rim = new THREE.DirectionalLight(0xffffff, 1.6);
      rim.position.set(-4, 3, -4);
      scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x222222, 0.3));
      const camera = new THREE.PerspectiveCamera(30, f.aspect, 1, 300);
      const target = new THREE.Vector3(0, -0.15, 0);

      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          const pal = u.colors;
          const polish = Number(q.polish);
          mats.forEach((m) => {
            m.color.copy(pal[(m.userData.tone as number) % pal.length]);
            m.roughness = 0.5 - 0.42 * polish;
          });
          const c = loopCycles(Number(q.speed), 0.05, u.duration);
          for (const s of spinners) {
            const a = c === 0 ? s.offset * 0.1 : u.turn(c * s.cycles) + s.offset;
            s.group.rotation.set(0, 0, 0);
            s.group.rotation[s.axis] = a;
          }
          camera.fov = fitFov(30, u.aspect);
          const dist = 2.35 / Math.tan((camera.fov * Math.PI) / 360);
          camera.position.set(dist * 0.15, dist * 0.18, dist);
          camera.lookAt(target);
          let n = 0;
          room.casters[n++].set(0, -2.05 + 0.06, 0, 0.6);
          if (n < MAX_CASTERS) room.casters[n++].set(0, rotor ? 0 : 0, 0, rotor ? 1.2 : 1.3);
          room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.14, glowColor: pal[0], vignette: 0.55, count: n, light: key.position, soft: 2, shadow: 0.45, ao: 0.5, radius: 6, pool: 1.2 });
        },
      };
    },
  }),
];
