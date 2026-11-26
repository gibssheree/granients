import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE, defineMesh } from '@/engine/mesh';
import { TAU, fitFov, loopCycles, smooth, studio } from './studio';

/**
 * Instanced arrangements: a lattice of rounded cubes through which waves of quarter turns run
 * corner to corner, and a field of square pillars rising and falling in a wave.
 */

const cubes = defineMesh({
  id: 'geometry.cubes',
  name: 'Cube lattice',
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51'], moods: ['vivid', 'warm', 'cool', 'soft'] },
  rebuild: ['size', 'gaps'],
  toneMapping: 'neutral',
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#d3d8de' },
    size: { type: 'int', label: 'Cubes per side', group: 'shape', default: 5, min: 3, max: 7, rand: [4, 6], animatable: false },
    gaps: { type: 'float', label: 'Corner cut', group: 'shape', hint: 'Carves stepped terraces out of the corner facing you.', default: 0.45, min: 0, max: 1, rand: [0.25, 0.7], animatable: false },
    spread: { type: 'float', label: 'Burst', group: 'shape', hint: 'How far each cube lifts out as the wave passes.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.6] },
    gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.3, 0.9] },
    speed: { type: 'float', label: 'Waves', group: 'motion', hint: 'How often a wave of turns runs through the block.', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
  },
  setup(kit, f) {
    const p = f.params;
    const rng = f.rng;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(null);
    scene.add(room.group);
    const n = Math.max(3, Math.min(7, Math.round(Number(p.size))));
    const gaps = Number(p.gaps);
    const half = (n - 1) / 2;
    const cells: { pos: THREE.Vector3; axis: THREE.Vector3; diag: number; tone: number }[] = [];
    const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
      const pos = new THREE.Vector3(x - half, y - half, z - half);
      // Carve stepped terraces out of the corner that faces the camera, and a few loose holes.
      if (x + y + z > 3 * (n - 1) * (1 - 0.42 * gaps) + 0.01) continue;
      if (x + y + z > 3 * (n - 1) * (1 - 0.42 * gaps) - 2.5 && rng.chance(0.18 * gaps)) continue;
      const diag = (x + y + z) / (3 * (n - 1));
      cells.push({ pos, axis: axes[Math.floor(rng.next() * 3)], diag, tone: Math.min(1, Math.max(0, (y / (n - 1)) * 0.8 + rng.range(0, 0.2))) });
    }
    const geometry = new RoundedBoxGeometry(0.84, 0.84, 0.84, 3, 0.09);
    const material = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.08 });
    const mesh = new THREE.InstancedMesh(geometry, material, cells.length);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 3), 3);
    const group = new THREE.Group();
    group.add(mesh);
    scene.add(group);

    const key = new THREE.DirectionalLight(0xffffff, 1.7);
    key.position.set(2, 6, 5);
    const rim = new THREE.DirectionalLight(0xffffff, 0.8);
    rim.position.set(-5, 2, -4);
    scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x404858, 0.35));
    const camera = new THREE.PerspectiveCamera(28, f.aspect, 1, 300);
    const target = new THREE.Vector3();
    const m4 = new THREE.Matrix4();
    const q4 = new THREE.Quaternion();
    const v3 = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        // Quarter turns leave a cube looking the same; whole sets of four make the loop exact.
        const c = loopCycles(Number(q.speed), 0.4, u.duration);
        const waves = c === 0 ? 0 : 4 * Math.max(1, Math.round(c / 4));
        const spread = Number(q.spread);
        cells.forEach((cell, i) => {
          // Each wave reaches a cube later the farther it sits from the first corner.
          const t = u.phase * waves - cell.diag * 0.9;
          const k = Math.floor(t);
          const local = t - k;
          const turn = smooth(0.05, 0.6, local);
          const angle = (Math.PI / 2) * ((((k % 4) + 4) % 4) + turn);
          const lift = spread * 0.45 * Math.sin(Math.PI * smooth(0, 0.7, local));
          q4.setFromAxisAngle(cell.axis, waves ? angle : 0);
          v3.copy(cell.pos).multiplyScalar(1 + (waves ? lift : 0) * 0.35);
          m4.compose(v3, q4, one);
          mesh.setMatrixAt(i, m4);
          // The wave carries the far end of the palette with it.
          mesh.setColorAt(i, u.ramp(waves ? cell.tone * 0.8 + (1 - cell.tone * 0.8) * Math.sin(Math.PI * smooth(0, 0.75, local)) * 0.85 : cell.tone * 0.8));
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
        mesh.computeBoundingSphere();
        material.roughness = 0.6 - 0.5 * Number(q.gloss);
        material.clearcoat = Number(q.gloss);
        material.envMapIntensity = 0.3;

        group.rotation.set(0, 0.16 * Math.sin(u.turn(1)), 0);
        camera.fov = fitFov(28, u.aspect);
        const dist = (n * 1.05) / Math.tan((camera.fov * Math.PI) / 360);
        camera.position.set(dist * 0.62, dist * 0.5, dist * 0.6);
        camera.lookAt(target);
        room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.08, vignette: 0.3 });
      },
    };
  },
});

/* --------------------------------------------------------------------- grid */

const grid = defineMesh({
  id: 'geometry.grid',
  name: 'Pillar field',
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#10162f', '#283c86', '#45a29e', '#c5e6a6', '#fdfffc'], moods: ['vivid', 'cool', 'warm', 'soft'] },
  rebuild: ['count'],
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#0c1020' },
    count: { type: 'int', label: 'Pillars per side', group: 'shape', default: 24, min: 10, max: 40, rand: [16, 30], animatable: false },
    wave: {
      type: 'select',
      label: 'Wave',
      group: 'shape',
      default: 'ripple',
      options: [
        { value: 'ripple', label: 'Ripple from the centre' },
        { value: 'interference', label: 'Two ripples crossing' },
        { value: 'swell', label: 'Diagonal swell' },
      ],
      rand: ['ripple', 'interference', 'swell'],
    },
    height: { type: 'float', label: 'Wave height', group: 'shape', default: 1, min: 0.2, max: 2, rand: [0.6, 1.4] },
    frequency: { type: 'float', label: 'Wave length', group: 'shape', hint: 'Higher values pack more waves into the field.', default: 1, min: 0.4, max: 2.5, rand: [0.7, 1.6] },
    gap: { type: 'float', label: 'Gap', group: 'shape', default: 0.18, min: 0.02, max: 0.5, rand: [0.08, 0.3] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    angle: { type: 'angle', label: 'View angle', group: 'shape', default: 32, rand: [22, 45] },
  },
  setup(kit, f) {
    const p = f.params;
    const scene = new THREE.Scene();
    scene.environment = kit.environment();
    const room = studio(null);
    scene.add(room.group);
    const n = Math.max(10, Math.min(40, Math.round(Number(p.count))));
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const material = new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const mesh = new THREE.InstancedMesh(box, material, n * n);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * n * 3), 3);
    scene.add(mesh);
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(-3, 6, 2);
    const rim = new THREE.DirectionalLight(0xffffff, 1.2);
    scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x202020, 0.35));
    const camera = new THREE.PerspectiveCamera(24, f.aspect, 1, 300);
    const target = new THREE.Vector3(0, 0, 0);
    const m4 = new THREE.Matrix4();
    const size = 8;
    const cell = size / n;

    return {
      scene,
      camera,
      update(u) {
        const q = u.params;
        const kind = String(q.wave);
        const amp = Number(q.height);
        const k = (Number(q.frequency) * TAU) / size;
        const w = u.turn(loopCycles(Number(q.speed), 0.2, u.duration));
        const g = 1 - Number(q.gap);
        let i = 0;
        for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
          const x = (a - (n - 1) / 2) * cell;
          const z = (b - (n - 1) / 2) * cell;
          let h: number;
          if (kind === 'interference') {
            const d1 = Math.hypot(x - size * 0.28, z - size * 0.2);
            const d2 = Math.hypot(x + size * 0.3, z + size * 0.22);
            h = 0.5 + 0.25 * Math.sin(k * 1.6 * d1 - w) + 0.25 * Math.sin(k * 1.6 * d2 - w);
          } else if (kind === 'swell') {
            h = 0.5 + 0.35 * Math.sin(k * (x + z) * 0.75 - w) + 0.15 * Math.sin(k * 1.9 * (x - 0.4 * z) + w);
          } else {
            const d = Math.hypot(x, z);
            h = 0.5 + 0.5 * Math.sin(k * 1.4 * d - w) * Math.exp(-d * 0.08);
          }
          const height = 0.15 + amp * 1.6 * h;
          m4.makeScale(cell * g, height, cell * g).setPosition(x, -0.6, z);
          mesh.setMatrixAt(i, m4);
          mesh.setColorAt(i, u.ramp(0.1 + 0.88 * h));
          i++;
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
        mesh.computeBoundingSphere();

        const el = (Number(q.angle) * Math.PI) / 180;
        camera.fov = fitFov(24, u.aspect);
        const dist = 6.2 / Math.tan((camera.fov * Math.PI) / 360) / Math.max(0.75, Math.min(1.25, u.aspect));
        const az = 0.78;
        camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
        camera.lookAt(target);
        rim.position.set(4, 2, -5);
        rim.color.copy(u.ramp(0.7));
        room.set({ background: String(q.background), target, fov: camera.fov, glow: 0.18, glowColor: u.ramp(0.5), vignette: 0.55 });
      },
    };
  },
});

export const generators = [cubes, grid];
