import { THREE, defineMesh } from '@/engine/mesh';

/**
 * A torus (or torus knot) built with Three.js: glossy physical material, studio reflections,
 * optional wireframe overlay, turning in a seamless loop.
 */
export const generators = [
  defineMesh({
    id: 'geometry.torus',
    name: 'Torus',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#1b1f3b', '#6c63ff', '#ff6b9a', '#ffd6a5'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    rebuild: ['form', 'knotP', 'knotQ', 'thickness', 'detail'],
    // Colours are baked into the vertices, so a palette edit rebuilds the knot.
    rebuildOnPalette: true,
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0c0d14' },
      form: {
        type: 'select',
        label: 'Form',
        group: 'shape',
        default: 'knot',
        options: [
          { value: 'ring', label: 'Ring' },
          { value: 'knot', label: 'Knot' },
        ],
        rand: ['ring', 'knot', 'knot'],
      },
      knotP: { type: 'int', label: 'Turns around', group: 'shape', hint: 'How many times the knot winds around its centre.', default: 2, min: 1, max: 7, rand: [2, 5], when: (p) => p.form === 'knot' },
      knotQ: { type: 'int', label: 'Turns through', group: 'shape', hint: 'How many times it passes through the hole.', default: 3, min: 1, max: 9, rand: [3, 7], when: (p) => p.form === 'knot' },
      thickness: { type: 'float', label: 'Thickness', group: 'shape', default: 0.32, min: 0.08, max: 0.6, rand: [0.2, 0.42] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.4, max: 1.6, rand: [0.85, 1.15] },
      wire: { type: 'float', label: 'Wireframe', group: 'texture', hint: 'Shows the triangles the surface is made of.', default: 0.25, min: 0, max: 1, rand: [0, 0.6] },
      metal: { type: 'float', label: 'Metalness', group: 'light', default: 0.35, min: 0, max: 1, rand: [0.1, 0.8] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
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
      const segments = p.detail === 'low' ? 1 : p.detail === 'high' ? 4 : 2;
      const thick = Number(p.thickness);
      const geometry =
        p.form === 'ring'
          ? new THREE.TorusGeometry(1, thick, 24 * segments, 64 * segments)
          : new THREE.TorusKnotGeometry(0.9, thick * 0.75, 160 * segments, 18 * segments, Number(p.knotP), Number(p.knotQ));

      // Colour runs along the surface from the palette, baked into vertex colours.
      const pos = geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const uv = geometry.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const c = f.ramp(0.5 + 0.5 * Math.sin(uv.getX(i) * Math.PI * 2));
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.15 });
      const body = new THREE.Mesh(geometry, material);
      // Grid lines along the surface: they scale with the artwork, unlike GL lines.
      const cells: [number, number] = p.form === 'ring' ? [48, 12] : [96, 8];
      const wireMaterial = kit.gridWire({ cells, width: 1.2, color: 0xffffff, opacity: 0.5 });
      const wire = new THREE.Mesh(geometry, wireMaterial);
      const group = new THREE.Group();
      group.add(body, wire);
      scene.add(group);

      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(3, 4, 5);
      const rim = new THREE.DirectionalLight(f.colors[f.colors.length - 1], 1.6);
      rim.position.set(-4, 2, -3);
      scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.15));

      const camera = new THREE.PerspectiveCamera(35, f.aspect, 0.1, 50);
      camera.position.set(0, 0.4, 6.2);
      camera.lookAt(0, 0, 0);

      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          scene.background = new THREE.Color(String(q.background));
          material.metalness = Number(q.metal);
          material.roughness = 0.6 - 0.55 * Number(q.gloss);
          wireMaterial.uniforms.uOpacity.value = 0.55 * Number(q.wire);
          wire.visible = Number(q.wire) > 0;
          group.scale.setScalar(Number(q.size));
          const turns = Math.max(0, Math.round(Number(q.spin) * u.duration * 0.05));
          group.rotation.set(0.5 + 0.25 * Math.sin(u.turn(1)), u.turn(turns), 0.15 * Math.cos(u.turn(1)));
        },
      };
    },
  }),
];
