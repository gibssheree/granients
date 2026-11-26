import { THREE, defineMesh } from '@/engine/mesh';

/** Extruded 3D lettering: the word becomes solid blocks with bevelled edges, turning slowly in a studio. */
export const generators = [
  defineMesh({
    id: 'type.extruded',
    name: '3D lettering',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#ff5f6d', '#ffc371', '#fff3e0'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    rebuild: ['text', 'weight', 'depth', 'bevel'],
    rebuildOnPalette: true,
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'FORM', maxLength: 24, rand: ['FORM', 'SHAPE', 'BOLD', 'DEPTH', 'MAKE', 'NOW'] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 800, min: 300, max: 900, rand: [700, 900] },
      depth: { type: 'float', label: 'Depth', group: 'shape', default: 0.35, min: 0.05, max: 1.2, rand: [0.25, 0.6] },
      bevel: { type: 'float', label: 'Bevel', group: 'shape', default: 0.4, min: 0, max: 1, rand: [0.2, 0.7] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#101018' },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.3, 0.85] },
      swing: { type: 'float', label: 'Swing', group: 'motion', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
    },
    setup(kit, f) {
      const p = f.params;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      const shapes = kit.textShapes({ text: String(p.text), size: 0.42, weight: Number(p.weight), fitWidth: 0.62 }, f.aspect, 6);
      const bevel = Number(p.bevel) * 0.06;
      const geometry = new THREE.ExtrudeGeometry(shapes, {
        depth: Number(p.depth),
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel * 0.8,
        bevelSegments: 4,
        curveSegments: 4,
      });
      geometry.center();
      const front = new THREE.MeshPhysicalMaterial({ color: f.ramp(0), clearcoat: 1, clearcoatRoughness: 0.12 });
      const side = new THREE.MeshPhysicalMaterial({ color: f.ramp(0.6), clearcoat: 0.6, roughness: 0.35 });
      const mesh = new THREE.Mesh(geometry, [front, side]);
      scene.add(mesh);
      const key = new THREE.DirectionalLight(0xffffff, 2.4);
      key.position.set(3, 5, 6);
      const rim = new THREE.DirectionalLight(f.ramp(1), 2);
      rim.position.set(-5, 2, -4);
      scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.2));
      const camera = new THREE.PerspectiveCamera(32, f.aspect, 0.1, 60);
      camera.position.set(0, 0.45, 8);
      camera.lookAt(0, 0, 0);
      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          scene.background = new THREE.Color(String(q.background));
          front.roughness = side.roughness = 0.55 - 0.5 * Number(q.gloss);
          const s = Number(q.swing);
          mesh.rotation.set(0.12 * s * Math.sin(u.turn(1, 0.6)), 0.45 * s * Math.sin(u.turn(1)), 0);
        },
      };
    },
  }),
];
