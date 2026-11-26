import { THREE, defineMesh } from '@/engine/mesh';

/**
 * A cluster of quartz crystals growing from a rock. Each crystal is a six-sided prism capped with a
 * six-sided point, set at its own angle so the cluster fans out like a real druse. The crystals are
 * physically based glass: light passes through them, bends, splits slightly into colours and is
 * tinted by the stone's own colour, with sharp reflections on every facet. The cluster turns in
 * whole turns per loop.
 */

/** A crystal of radius r and body length len, standing on the origin along +y. Flat facets. */
function crystalGeometry(r: number, len: number, tip: number, twist: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const ring = (y: number, rr: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = twist + (i / 6) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
    });
  const bottom = ring(0, r * 0.92);
  const top = ring(len, r);
  const apex = new THREE.Vector3(0, len + tip, 0);
  const push = (...vs: THREE.Vector3[]) => vs.forEach((v) => pos.push(v.x, v.y, v.z));
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    push(bottom[i], top[j], top[i]);
    push(bottom[i], bottom[j], top[j]);
    push(top[i], top[j], apex);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export const generators = [
  defineMesh({
    id: 'nature.crystals',
    name: 'Crystal cluster',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#3a1466', '#7b3fd1', '#c8a6ff', '#f4ecff'], moods: ['cool', 'vivid', 'soft', 'warm'] },
    // Refraction through the glass samples a screen-sized picture of what lies behind, which a tile
    // of a large export cannot see beyond its own edges: render in one pass.
    caps: { tile: 'none' },
    rebuild: ['count', 'spread', 'length'],
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0b0a12' },
      count: { type: 'int', label: 'Crystals', group: 'shape', default: 14, min: 4, max: 30, rand: [9, 20], animatable: false },
      spread: { type: 'float', label: 'Spread', group: 'shape', hint: 'Upright and tight at 0, fanned out at 1.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8], animatable: false },
      length: { type: 'float', label: 'Length', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.8, 1.3], animatable: false },
      clarity: { type: 'float', label: 'Clarity', group: 'texture', hint: 'Clear glass at 1, cloudy milky quartz at 0.', default: 0.75, min: 0, max: 1, rand: [0.5, 0.95] },
      fire: { type: 'float', label: 'Colour fire', group: 'light', hint: 'How much the light splits into rainbow colours.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      spin: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    toneMapping: 'aces',
    exposure: 1.1,
    setup(kit, f) {
      const p = f.params;
      const rng = f.rng;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();

      // A backdrop that glows in the palette colours, so the crystals have light to bend.
      const back = new THREE.SphereGeometry(30, 32, 16);
      const colors = new Float32Array(back.attributes.position.count * 3);
      for (let i = 0; i < back.attributes.position.count; i++) {
        const y = back.attributes.position.getY(i) / 30;
        const x = back.attributes.position.getX(i) / 30;
        const z = back.attributes.position.getZ(i) / 30;
        const c = f.ramp(0.2 + 0.4 * Math.max(0, 1 - Math.abs(y) * 2.5) + 0.1 * x);
        // Dark all round, with a soft glow low behind the cluster.
        const glow = Math.max(0, -z) * Math.max(0, 1 - Math.abs(y + 0.05) * 3);
        const k = 0.012 + 0.16 * glow * glow;
        colors[i * 3] = c.r * k;
        colors[i * 3 + 1] = c.g * k;
        colors[i * 3 + 2] = c.b * k;
      }
      back.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const backMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
      scene.add(new THREE.Mesh(back, backMat));

      const group = new THREE.Group();
      scene.add(group);

      // The host rock: a lumpy, dark stone.
      const rockGeo = new THREE.IcosahedronGeometry(1, 5);
      const rp = rockGeo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < rp.count; i++) {
        v.fromBufferAttribute(rp, i);
        const n = f.noise.fbm3(v.x * 1.4, v.y * 1.4, v.z * 1.4, 4);
        v.multiplyScalar(1 + 0.25 * n);
        v.y *= 0.45;
        rp.setXYZ(i, v.x * 1.05, v.y - 0.3, v.z * 1.05);
      }
      rockGeo.computeVertexNormals();
      // Matte stone lit only by the lamps: no glossy reflection of the studio.
      const rockMat = new THREE.MeshLambertMaterial({ color: 0x17120f, flatShading: true });
      group.add(new THREE.Mesh(rockGeo, rockMat));

      // Crystals fanning out from the rock, longest near the middle.
      const count = Number(p.count);
      const spread = Number(p.spread);
      const lengthScale = Number(p.length);
      const materials: THREE.MeshPhysicalMaterial[] = [];
      for (let i = 0; i < count; i++) {
        const tone = rng.range(0.35, 1);
        const mat = new THREE.MeshPhysicalMaterial({
          color: f.ramp(Math.min(1, tone + 0.25)),
          transmission: 1,
          thickness: 1.4,
          roughness: 0.04,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          ior: 1.55,
          attenuationColor: f.ramp(tone),
          attenuationDistance: 0.9,
          specularIntensity: 1,
          flatShading: true,
        });
        materials.push(mat);
        const centre = 1 - i / count;
        const len = lengthScale * (0.55 + 1.5 * centre * rng.range(0.6, 1)) ;
        const r = 0.07 + 0.11 * Math.pow(len / lengthScale, 0.7) * rng.range(0.7, 1.2);
        const geo = crystalGeometry(r, len, r * 1.7, rng.range(0, Math.PI));
        const mesh = new THREE.Mesh(geo, mat);
        const a = rng.range(0, Math.PI * 2);
        const tilt = spread * rng.range(0.15, 1.05) * (0.4 + 0.6 * (1 - centre));
        mesh.rotation.set(Math.cos(a) * tilt, rng.range(0, Math.PI), Math.sin(a) * tilt);
        const off = (1 - centre) * 0.7;
        mesh.position.set(Math.cos(a) * off, -0.15 + 0.1 * centre, Math.sin(a) * off);
        group.add(mesh);
      }

      const key = new THREE.DirectionalLight(0xffffff, 2.4);
      key.position.set(3, 5, 4);
      const rim = new THREE.DirectionalLight(f.ramp(0.9), 3.0);
      rim.position.set(-4, 2, -4);
      const under = new THREE.PointLight(f.ramp(0.6), 3, 8);
      under.position.set(0, 0.9, 2.4);
      scene.add(key, rim, under, new THREE.AmbientLight(0xffffff, 0.08));

      // Three.js renders transmission through a render target of its own, kept per scene and camera
      // and never freed with the scene. Note it after each render so 'dispose' can free it.
      let transmissionTarget: THREE.WebGLRenderTarget | null = null;
      scene.onAfterRender = (renderer) => {
        if (transmissionTarget || materials.length === 0) return;
        const props = renderer.properties.get(materials[0]) as { uniforms?: { transmissionSamplerMap?: { value?: THREE.Texture | null } } };
        const tex = props.uniforms?.transmissionSamplerMap?.value as (THREE.Texture & { renderTarget?: THREE.WebGLRenderTarget }) | null | undefined;
        if (tex?.renderTarget) transmissionTarget = tex.renderTarget;
      };

      const camera = new THREE.PerspectiveCamera(32, f.aspect, 0.1, 100);
      camera.position.set(0, 1.5, 5.4);
      camera.lookAt(0, 1.0, 0);

      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          scene.background = new THREE.Color(String(q.background));
          const clarity = Number(q.clarity);
          const fire = Number(q.fire);
          for (const m of materials) {
            m.roughness = 0.02 + 0.35 * (1 - clarity);
            m.dispersion = 6 * fire;
            m.attenuationDistance = 0.4 + 1.4 * clarity;
          }
          const turns = Math.max(0, Math.round(Number(q.spin) * u.duration * 0.05));
          group.rotation.y = u.turn(turns);
        },
        dispose() {
          transmissionTarget?.dispose();
          transmissionTarget = null;
        },
      };
    },
  }),
];
