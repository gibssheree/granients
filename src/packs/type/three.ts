import { THREE, defineMesh } from '@/engine/mesh';
import type { TextSpec } from '@/engine/text';
import { cleanText, easeInOut, fract } from './shared';

/**
 * Letters as separate solid objects in a lit 3D scene. In "ring" the word repeats around a
 * carousel that turns on a studio floor; in "wave" the letters stand in a row seen in
 * perspective and take turns leaping and flipping; in "spiral" they climb a turning helix.
 * Each letter is glossy, takes its own colour from the palette, and casts a real soft shadow.
 */

/** Rise per turn of the spiral, in letter units (a capital is about 0.9 tall). */
const PITCH = 2.0;

interface Item {
  ch: string;
  w: number;
}

export const generators = [
  defineMesh({
    id: 'type.three',
    name: '3D letter scene',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#ff5f6d', '#ffc371', '#3ad1c9', '#4b6cff'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    rebuild: ['text', 'layout', 'weight', 'depth'],
    toneMapping: 'neutral',
    // Many small multisampled edges cross the tile seams, and an offset camera can land a sample
    // differently there, so exports render in one pass.
    caps: { tile: 'none' },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'ORBIT', maxLength: 14, rand: ['ORBIT', 'AROUND', 'SPIN', 'CIRCLE', 'HELLO', 'PLAY', 'JUMP', 'SPACE'] },
      layout: {
        type: 'select',
        label: 'Arrangement',
        group: 'shape',
        default: 'ring',
        options: [
          { value: 'ring', label: 'Carousel ring' },
          { value: 'wave', label: 'Leaping row' },
          { value: 'spiral', label: 'Spiral' },
        ],
        rand: ['ring', 'ring', 'wave', 'spiral'],
      },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 800, min: 500, max: 900, rand: [700, 900], animatable: false },
      depth: { type: 'float', label: 'Thickness', group: 'shape', default: 0.32, min: 0.08, max: 0.8, rand: [0.22, 0.45], animatable: false },
      turns: { type: 'int', label: 'Turns per loop', group: 'motion', hint: '0 holds still.', default: 1, min: 0, max: 3, rand: [1, 2] },
      height: { type: 'float', label: 'Camera height', group: 'shape', default: 0.4, min: 0, max: 1, rand: [0.25, 0.6] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      background: { type: 'color', label: 'Studio', group: 'color', default: '#ece6ff' },
    },
    setup(kit, f) {
      const p = f.params;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      scene.environmentIntensity = 0.45;
      const layout = String(p.layout);
      const text = cleanText(p.text, 'ORBIT');
      const depth = Number(p.depth);
      const spec = (ch: string): TextSpec => ({ text: ch, size: 0.62, weight: Number(p.weight) });

      // The baseline: every letter is traced in the same square frame, so the bottom of an H marks it.
      let base = 0;
      for (const sh of kit.textShapes(spec('H'), 1, 2)) for (const pt of sh.getPoints()) base = Math.min(base, pt.y);
      const geos = new Map<string, { geo: THREE.BufferGeometry; w: number } | null>();
      const geoFor = (ch: string) => {
        if (!geos.has(ch)) {
          const shapes = ch.trim() ? kit.textShapes(spec(ch), 1, 2) : [];
          if (!shapes.length) geos.set(ch, null);
          else {
            const geo = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.022, bevelSegments: 3, curveSegments: 5 });
            geo.computeBoundingBox();
            const bb = geo.boundingBox!;
            geo.translate(-(bb.min.x + bb.max.x) / 2, -base, -depth / 2);
            geos.set(ch, { geo, w: bb.max.x - bb.min.x });
          }
        }
        return geos.get(ch)!;
      };
      const gap = 0.12;
      const items: Item[] = [...text].map((ch) => ({ ch, w: geoFor(ch)?.w ?? 0.42 }));
      const wordLen = items.reduce((a, it) => a + it.w + gap, 0);

      // Repeat the word (with a dot between) to fill the ring or the spiral.
      const sequence: Item[] = [];
      let radius = 0;
      if (layout === 'ring' || layout === 'spiral') {
        const one = wordLen + 0.5;
        const target = layout === 'ring' ? Math.PI * 2 * 2.8 : Math.PI * 2 * 2.5 * 1.45;
        const reps = Math.max(1, Math.round(target / one));
        for (let r = 0; r < reps; r++) {
          sequence.push(...items);
          sequence.push({ ch: '•', w: 0.38 });
        }
        radius = Math.max(1.5, layout === 'ring' ? (reps * one) / (Math.PI * 2) : 2.5);
      } else sequence.push(...items);

      const group = new THREE.Group();
      scene.add(group);
      const dotGeo = new THREE.SphereGeometry(0.11, 24, 16);
      const mats: { mat: THREE.MeshPhysicalMaterial; i: number }[] = [];
      const holders: { holder: THREE.Group; x: number }[] = [];
      let s = 0;
      const total = sequence.reduce((a, it) => a + it.w + gap, 0);
      sequence.forEach((it, i) => {
        const mid = s + it.w / 2;
        s += it.w + gap;
        const g = it.ch === '•' ? dotGeo : geoFor(it.ch)?.geo;
        if (!g) return;
        const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
        mats.push({ mat, i });
        const mesh = new THREE.Mesh(g, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Letters turn about their middle: the holder sits at mid-height, the letter hangs below it.
        mesh.position.y = it.ch === '•' ? 0 : -0.45;
        const holder = new THREE.Group();
        holder.add(mesh);
        if (layout === 'ring') {
          const a = (mid / total) * Math.PI * 2;
          holder.position.set(radius * Math.sin(a), 0.45, radius * Math.cos(a));
          holder.rotation.y = a;
        } else if (layout === 'spiral') {
          const a = mid / radius;
          holder.position.set(radius * Math.sin(a), 0.45 + (a / (Math.PI * 2)) * PITCH, radius * Math.cos(a));
          holder.rotation.y = a;
        } else {
          holder.position.set(mid - total / 2 + gap / 2, 0.45, 0);
        }
        group.add(holder);
        holders.push({ holder, x: mid / total });
      });

      const spiralTop = layout === 'spiral' ? (total / radius / (Math.PI * 2)) * PITCH : 0;
      const floorMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
      const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = layout === 'spiral' ? -0.4 : -0.005;
      floor.receiveShadow = true;
      scene.add(floor);

      const extent = layout === 'wave' ? total / 2 + 1.5 : radius + 1.6;
      const key = new THREE.DirectionalLight(0xffffff, 2.6);
      key.position.set(extent * 0.9, 8 + spiralTop, extent * 0.5 + 3);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      const sc = key.shadow.camera;
      sc.left = -extent * 1.4;
      sc.right = extent * 1.4;
      sc.top = extent * 1.4 + spiralTop;
      sc.bottom = -extent * 1.4 - spiralTop;
      sc.near = 0.5;
      sc.far = 60;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.03;
      key.target.position.set(0, spiralTop / 2, 0);
      scene.add(key, key.target);
      const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.35);
      const rim = new THREE.DirectionalLight(0xffffff, 1.1);
      rim.position.set(-6, 4, -7);
      scene.add(hemi, rim);

      const camera = new THREE.PerspectiveCamera(34, f.aspect, 0.1, 200);
      const bg = new THREE.Color();
      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          bg.set(String(q.background));
          scene.background = bg;
          floorMat.color.copy(bg).multiplyScalar(0.92);
          hemi.groundColor.copy(bg);
          rim.color.copy(u.ramp(1)).lerp(new THREE.Color(1, 1, 1), 0.5);
          const n = Math.max(1, sequence.length - 1);
          mats.forEach(({ mat, i }) => {
            mat.color.copy(sequence[i].ch === '•' ? u.ramp(0.5) : u.ramp(i / n));
            mat.roughness = 0.55 - 0.45 * Number(q.gloss);
          });
          const turns = Math.round(Number(q.turns));
          const h = Number(q.height);
          // Pull back on tall or narrow canvases so everything stays in frame.
          const fit = 1 / Math.min(1, Math.pow(u.aspect / 1.5, 0.85));
          if (layout === 'wave') {
            group.rotation.y = 0;
            holders.forEach(({ holder, x }) => {
              const local = turns > 0 ? fract(u.phase * turns - x * 0.55) : 0.5;
              const t = local < 0.34 ? local / 0.34 : 0;
              holder.position.y = 0.45 + 1.25 * 4 * t * (1 - t);
              holder.rotation.x = -Math.PI * 2 * easeInOut(t);
            });
            const d = (total * 0.62 + 3.2) * fit;
            camera.position.set(-total * 0.28, 0.7 + 2.6 * h, d);
            camera.lookAt(-total * 0.07, 0.8, 0);
          } else {
            group.rotation.y = -u.turn(turns);
            const d = (radius * 2.1 + 4.6) * fit;
            const mid = spiralTop / 2;
            if (layout === 'ring') {
              camera.position.set(0, 1.6 + radius * 0.5 + 5 * h, d);
              camera.lookAt(0, 0.1, 0);
            } else {
              camera.position.set(0, mid + 2.2 + 4 * h, d * 1.05);
              camera.lookAt(0, mid + 0.2, 0);
            }
          }
          scene.fog = new THREE.Fog(bg, camera.position.length() * 1.3, camera.position.length() * 3.5);
        },
        dispose() {
          key.dispose();
          rim.dispose();
        },
      };
    },
  }),
];
