import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE, defineMesh } from '@/engine/mesh';
import { MAX_CASTERS, TAU, fitFov, loopCycles, studio } from './studio';

/**
 * A single modernist sculpture: solids balanced on top of each other on a stone plinth, joined by
 * short brass pins where they meet at a point. Brass, white plaster, black lacquer and one painted
 * accent, lit by a gallery spotlight and turning on a turntable.
 */

type Finish = 'metal' | 'plaster' | 'dark' | 'accent';

interface Part {
  geometry: THREE.BufferGeometry;
  height: number;
  /** Radius of the sphere that stands in for it in the floor shadow. */
  bulk: number;
  flatBottom: boolean;
  flatTop: boolean;
}

/** Translate a geometry so it stands on y = 0 and is centred on the y axis. */
function stand(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  return g;
}

const PARTS: Record<string, (s: number) => Part> = {
  slab: (s) => ({ geometry: stand(new RoundedBoxGeometry(1.5 * s, 0.13, 0.75 * s, 2, 0.025)), height: 0.13, bulk: 0.4 * s, flatBottom: true, flatTop: true }),
  drum: (s) => ({ geometry: stand(new THREE.CylinderGeometry(0.42 * s, 0.42 * s, 0.5 * s, 64)), height: 0.5 * s, bulk: 0.4 * s, flatBottom: true, flatTop: true }),
  sphere: (s) => ({ geometry: stand(new THREE.SphereGeometry(0.4 * s, 64, 40)), height: 0.8 * s, bulk: 0.4 * s, flatBottom: false, flatTop: false }),
  corner: (s) => {
    // A cube balanced on one corner, with the opposite corner straight above it.
    const g = new RoundedBoxGeometry(0.62 * s, 0.62 * s, 0.62 * s, 2, 0.02);
    g.rotateX(Math.PI / 4);
    g.rotateZ(Math.atan(1 / Math.SQRT2));
    return { geometry: stand(g), height: 0.62 * s * Math.sqrt(3), bulk: 0.45 * s, flatBottom: false, flatTop: false };
  },
  ring: (s) => ({ geometry: stand(new THREE.TorusGeometry(0.58 * s, 0.065 * s, 24, 128)), height: 1.29 * s, bulk: 0.35 * s, flatBottom: false, flatTop: false }),
  arch: (s) => ({ geometry: stand(new THREE.TorusGeometry(0.5 * s, 0.09 * s, 24, 96, Math.PI)), height: 0.59 * s, bulk: 0.35 * s, flatBottom: true, flatTop: false }),
  cone: (s) => ({ geometry: stand(new THREE.ConeGeometry(0.42 * s, 0.95 * s, 64)), height: 0.95 * s, bulk: 0.35 * s, flatBottom: true, flatTop: false }),
  funnel: (s) => {
    const g = new THREE.ConeGeometry(0.45 * s, 0.85 * s, 64);
    g.rotateX(Math.PI);
    return { geometry: stand(g), height: 0.85 * s, bulk: 0.35 * s, flatBottom: false, flatTop: true };
  },
  disc: (s) => {
    const g = new THREE.CylinderGeometry(0.55 * s, 0.55 * s, 0.09, 96);
    g.rotateX(Math.PI / 2);
    return { geometry: stand(g), height: 1.1 * s, bulk: 0.4 * s, flatBottom: false, flatTop: false };
  },
};

/** Pieces that look right on top, and those that may only go there. */
const FINIALS = new Set(['sphere', 'ring', 'cone', 'disc']);
const TOP_ONLY = new Set(['sphere', 'cone']);

export const generators = [
  defineMesh({
    id: 'geometry.sculpture',
    name: 'Balanced sculpture',
    palette: { mode: 'discrete', min: 2, max: 4, default: ['#c99a3b', '#c8371f', '#ece6da'], moods: ['warm', 'vivid', 'cool', 'soft'] },
    rebuild: ['pieces'],
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#141416' },
      pieces: { type: 'int', label: 'Pieces', group: 'shape', default: 5, min: 2, max: 7, rand: [4, 6], animatable: false },
      polish: { type: 'float', label: 'Metal polish', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.45, 0.9] },
      spot: { type: 'float', label: 'Spotlight', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      light: { type: 'angle', label: 'Light direction', group: 'light', default: 35, rand: [0, 70] },
      spin: { type: 'float', label: 'Turntable speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    setup(kit, f) {
      const p = f.params;
      const rng = f.rng;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      const room = studio(0);
      scene.add(room.group);

      const mats: Record<Finish, THREE.MeshPhysicalMaterial> = {
        metal: new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.25 }),
        plaster: new THREE.MeshPhysicalMaterial({ roughness: 0.92, envMapIntensity: 0.35 }),
        dark: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.012, 0.012, 0.014), roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }),
        accent: new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
      };
      const stone = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.05, 0.048, 0.046), roughness: 0.9, envMapIntensity: 0.3 });
      const pinMat = mats.metal;

      const turntable = new THREE.Group();
      scene.add(turntable);
      const plinthH = 0.45;
      const plinth = new THREE.Mesh(stand(new RoundedBoxGeometry(1.45, plinthH, 1.45, 2, 0.02)), stone);
      turntable.add(plinth);

      // Choose the pieces: no piece twice in a row, a finial on top.
      const count = Math.max(2, Math.min(7, Math.round(Number(p.pieces))));
      const names = Object.keys(PARTS);
      const chosen: string[] = [];
      for (let i = 0; i < count; i++) {
        const last = i === count - 1;
        const options = names.filter((n) => n !== chosen[i - 1] && (last || !TOP_ONLY.has(n)));
        const pool = last ? options.filter((n) => FINIALS.has(n)) : options;
        chosen.push(rng.pick(pool.length ? pool : options));
      }
      const finishes: Finish[] = rng.shuffle(['metal', 'plaster', 'dark', 'metal', 'plaster', 'dark']);
      const accentAt = Math.floor(rng.next() * count);

      const pin = new THREE.CylinderGeometry(0.035, 0.035, 1, 16);
      const casters: [number, number, number, number][] = [[0, plinthH / 2, 0, 0.75]];
      let y = plinthH;
      let prevFlat = true;
      let widest = 1.45;
      chosen.forEach((name, i) => {
        const part = PARTS[name](rng.range(1.05, 1.35));
        // Where two pieces meet at a point, a short brass pin holds them apart.
        if (!prevFlat || !part.flatBottom) {
          const len = 0.16;
          const rod = new THREE.Mesh(pin, pinMat);
          rod.scale.set(1, len, 1);
          rod.position.y = y + len / 2 - 0.01;
          turntable.add(rod);
          y += len - 0.02;
        }
        const finish: Finish = i === accentAt ? 'accent' : finishes[i % finishes.length];
        const mesh = new THREE.Mesh(part.geometry, mats[finish]);
        mesh.position.y = y;
        mesh.rotation.y = rng.range(0, TAU);
        turntable.add(mesh);
        part.geometry.computeBoundingBox();
        const bb = part.geometry.boundingBox!;
        widest = Math.max(widest, bb.max.x - bb.min.x, bb.max.z - bb.min.z);
        casters.push([0, y + part.height / 2, 0, part.bulk]);
        y += part.height;
        prevFlat = part.flatTop;
      });
      const total = y;

      const spot = new THREE.SpotLight(0xfff2e2, 5, 0, 0.42, 0.7, 0);
      const fill = new THREE.HemisphereLight(0xffffff, 0x202020, 0.35);
      const rim = new THREE.DirectionalLight(0xffffff, 1.6);
      rim.position.set(-3, 3, -5);
      scene.add(spot, spot.target, fill, rim);

      const target = new THREE.Vector3(0, total * 0.5, 0);
      spot.target.position.set(0, total * 0.45, 0);
      const camera = new THREE.PerspectiveCamera(32, f.aspect, 1, 300);

      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          const pal = u.colors;
          mats.metal.color.copy(pal[0]);
          mats.metal.roughness = 0.5 - 0.44 * Number(q.polish);
          mats.accent.color.copy(pal[1 % pal.length]);
          mats.plaster.color.copy(pal[2 % pal.length]).lerp(new THREE.Color(0.8, 0.78, 0.75), pal.length > 2 ? 0.25 : 0.8);

          turntable.rotation.y = u.turn(loopCycles(Number(q.spin), 0.05, u.duration));
          const la = (Number(q.light) * Math.PI) / 180;
          spot.position.set(Math.sin(la) * 4, total + 5, Math.cos(la) * 4);
          spot.intensity = 1.5 + 6 * Number(q.spot);
          fill.intensity = 0.55 - 0.35 * Number(q.spot);

          const fov = fitFov(32, u.aspect);
          camera.fov = fov;
          const fit = Math.max(total * 0.62, widest * 0.75 / Math.max(0.6, Math.min(1, u.aspect)));
          const dist = fit / Math.tan((fov * Math.PI) / 360) + 1;
          camera.position.set(0, target.y + dist * 0.2, dist);
          camera.lookAt(target);

          const lightDir = spot.position.clone().sub(spot.target.position).normalize();
          let n = 0;
          for (const c of casters) if (n < MAX_CASTERS) room.casters[n++].set(c[0], c[1], c[2], c[3]);
          room.set({
            background: String(q.background),
            target,
            fov,
            glow: 0.05,
            glowColor: pal[0],
            vignette: 0.6,
            count: n,
            light: lightDir,
            soft: 4,
            shadow: 0.75,
            ao: 0.9,
            radius: 6,
            pool: 2.5 * Number(q.spot),
          });
        },
      };
    },
  }),
];
