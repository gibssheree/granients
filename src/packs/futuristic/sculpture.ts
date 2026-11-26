import { THREE, defineMesh, type MeshFrame } from '@/engine/mesh';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';

/**
 * A gallery sculpture: a polished metal band (a Möbius strip, a trefoil knot or a saddle ring)
 * turning slowly on a stone plinth around a floating glazed sphere. Built with Three.js physical
 * materials, so the metal and the clear-coated ceramic pick up studio reflections.
 */

type Vec = THREE.Vector3;

function bandGeometry(form: string, twists: number, width: number, thick: number): THREE.BufferGeometry {
  const up = new THREE.Vector3(0, 1, 0);
  const center = (u: number, out: Vec) => {
    const t = u * Math.PI * 2;
    if (form === 'trefoil') return out.set(Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(3 * t)).multiplyScalar(0.42);
    if (form === 'saddle') return out.set(Math.cos(t) * 1.3, Math.sin(2 * t) * 0.38, Math.sin(t) * 1.3);
    return out.set(Math.cos(t) * 1.25, 0, Math.sin(t) * 1.25);
  };
  const c = new THREE.Vector3();
  const c2 = new THREE.Vector3();
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const d1 = new THREE.Vector3();
  const d2 = new THREE.Vector3();
  const halfTurns = form === 'mobius' ? Math.max(1, twists | 1) : twists * 2;
  return new ParametricGeometry(
    (u: number, v: number, target: Vec) => {
      center(u, c);
      center((u + 0.0005) % 1, c2);
      T.subVectors(c2, c).normalize();
      if (form === 'trefoil') N.crossVectors(T, new THREE.Vector3(0, 0, 1)).normalize();
      else N.crossVectors(up, T).normalize();
      B.crossVectors(T, N).normalize();
      const a = halfTurns * Math.PI * u;
      const phi = v * Math.PI * 2;
      d1.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      d2.copy(N).multiplyScalar(-Math.sin(a)).addScaledVector(B, Math.cos(a));
      target.copy(c).addScaledVector(d1, Math.cos(phi) * width).addScaledVector(d2, Math.sin(phi) * thick);
    },
    form === 'trefoil' ? 420 : 260,
    20,
  );
}

function shadowTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2);
      const a = Math.max(0, 1 - r);
      data.set([0, 0, 0, Math.round(255 * a * a * 0.9)], (y * n + x) * 4);
    }
  const tex = new THREE.DataTexture(data, n, n);
  tex.needsUpdate = true;
  return tex;
}

function colorsFor(f: MeshFrame): THREE.Color[] {
  const c = f.colors;
  return [c[0] ?? new THREE.Color(0.8, 0.6, 0.3), c[1 % c.length] ?? new THREE.Color(0.05, 0.05, 0.06), c[2 % c.length] ?? new THREE.Color(0.9, 0.88, 0.85)];
}

export const generators = [
  defineMesh({
    id: 'futuristic.sculpture',
    name: 'Gallery sculpture',
    palette: { mode: 'discrete', min: 3, max: 3, default: ['#d6a24e', '#17171c', '#8c8277'], moods: ['warm', 'mono', 'soft', 'cool'] },
    rebuild: ['form', 'twists', 'width'],
    toneMapping: 'aces',
    exposure: 1.05,
    // Multisampled polygon edges can land a sample differently when the camera is offset for a tile,
    // so tiled exports would not match a single pass to the pixel. Export in one pass instead.
    caps: { tile: 'free' },
    params: {
      background: { type: 'color', label: 'Gallery wall', group: 'color', default: '#ddd6cd' },
      form: {
        type: 'select',
        label: 'Form',
        group: 'shape',
        default: 'mobius',
        options: [
          { value: 'mobius', label: 'Möbius band' },
          { value: 'trefoil', label: 'Trefoil knot' },
          { value: 'saddle', label: 'Saddle ring' },
        ],
        rand: ['mobius', 'trefoil', 'saddle'],
      },
      twists: { type: 'int', label: 'Twists', group: 'shape', default: 1, min: 0, max: 3, rand: [1, 2], animatable: false },
      width: { type: 'float', label: 'Band width', group: 'shape', default: 0.42, min: 0.15, max: 0.7, rand: [0.28, 0.55], animatable: false },
      polish: { type: 'float', label: 'Polish', group: 'light', hint: 'Mirror-bright or softly brushed metal.', default: 0.8, min: 0, max: 1, rand: [0.55, 0.95] },
      sphere: { type: 'bool', label: 'Floating sphere', group: 'shape', default: true, rand: 0.75 },
      spin: { type: 'int', label: 'Turns per loop', group: 'motion', default: 1, min: 0, max: 2, rand: [1, 1] },
    },
    setup(kit, f) {
      const p = f.params;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      const [c0, c1, c2] = colorsFor(f);

      const bandMat = new THREE.MeshPhysicalMaterial({ color: c0, metalness: 1, roughness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.1, side: THREE.DoubleSide });
      const band = new THREE.Mesh(bandGeometry(String(p.form), Number(p.twists), Number(p.width), 0.07), bandMat);
      const sculpt = new THREE.Group();
      sculpt.add(band);
      sculpt.position.set(0, 2.2, 0);
      scene.add(sculpt);

      const sphereMat = new THREE.MeshPhysicalMaterial({ color: c1, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.46, 64, 32), sphereMat);
      scene.add(sphere);

      const stoneMat = new THREE.MeshStandardMaterial({ color: c2, roughness: 0.85, envMapIntensity: 0.45 });
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 1.1, 96), stoneMat);
      plinth.position.y = 0.55;
      scene.add(plinth);

      const floorMat = new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.4 });
      const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), floorMat);
      floor.rotation.x = -Math.PI / 2;
      scene.add(floor);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.003;
      scene.add(shadow);

      const key = new THREE.DirectionalLight(0xfff1e0, 1.7);
      key.position.set(-4, 7, 5);
      const rim = new THREE.DirectionalLight(0xdfe8ff, 1.4);
      rim.position.set(5, 3, -4);
      scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x8a8075, 0.35));

      const camera = new THREE.PerspectiveCamera(30, f.aspect, 0.1, 100);
      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          const bg = new THREE.Color(String(q.background));
          scene.background = bg;
          scene.fog = new THREE.Fog(bg, 10, 26);
          floorMat.color.copy(bg).multiplyScalar(0.5);
          const [k0, k1, k2] = colorsFor(u);
          bandMat.color.copy(k0);
          sphereMat.color.copy(k1);
          stoneMat.color.copy(k2).multiplyScalar(0.75);
          bandMat.roughness = 0.42 - 0.38 * Number(q.polish);
          sphere.visible = Boolean(q.sphere);
          const spin = u.turn(Number(q.spin));
          sculpt.rotation.set(0.35 + 0.08 * Math.sin(u.turn(1)), spin, 0.18);
          sphere.position.set(0, 2.2 + 0.1 * Math.sin(u.turn(2)), 0);
          const sway = 0.18 * Math.sin(u.turn(1));
          camera.position.set(Math.sin(sway) * 8.6, 2.5, Math.cos(sway) * 8.6);
          camera.lookAt(0, 1.45, 0);
        },
      };
    },
  }),
];
