import { THREE, defineMesh } from '@/engine/mesh';
import { chroma, lightness } from './shared';

/**
 * Retro futurism: the space age as the 1950s imagined it. A finned, two-tone rocket hovers over its
 * launch pad on a flickering flame, beside a flying-saucer tower and a glass-domed habitat, under a
 * ringed planet and an atomic starburst, in a glossy studio-lit 3D scene built with Three.js.
 */


export const generators = [
  defineMesh({
    id: 'retro.futurism',
    name: 'Retro-futurist rocket',
    palette: { mode: 'discrete', min: 4, max: 6, default: ['#e4572e', '#f4efdf', '#2a9d8f', '#16204d', '#f2b134'], moods: ['vivid', 'warm', 'cool'] },
    rebuildOnPalette: true,
    rebuild: ['city', 'planet'],
    toneMapping: 'aces',
    exposure: 0.92,
    params: {
      city: { type: 'bool', label: 'Saucer tower and dome', group: 'shape', default: true, rand: 0.8 },
      planet: { type: 'bool', label: 'Ringed planet', group: 'shape', default: true, rand: 0.85 },
      hover: { type: 'float', label: 'Hover', group: 'motion', hint: 'How high the rocket floats above its pad.', default: 0.6, min: 0, max: 1.5, rand: [0.3, 1] },
      flame: { type: 'float', label: 'Flame', group: 'light', default: 1, min: 0, max: 1.5, rand: [0.6, 1.2] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.75, min: 0, max: 1, rand: [0.55, 0.95] },
      sway: { type: 'float', label: 'Camera sway', group: 'motion', default: 1, min: 0, max: 2, rand: [0.5, 1.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      scenery: { type: 'bool', label: 'Sky and ground', group: 'color', hint: 'Turn off to keep only the rocket, tower and planet on a transparent ground.', default: true },
    },
    setup(kit, f) {
      const p = f.params;
      const scene = new THREE.Scene();
      scene.environment = kit.environment();
      // Colour roles from the palette (judged on the sRGB colours): dark sky, cream paint, loud paint, horizon, ground.
      const hexes = f.palette?.stops.map((st) => st.color) ?? ['#16204d', '#f4efdf', '#e4572e', '#2a9d8f', '#f2b134'];
      const byL = [...hexes].sort((a, b) => lightness(a) - lightness(b));
      const rest = hexes.filter((h) => h !== byL[0] && h !== byL[byL.length - 1]);
      const loudHex = [...rest].sort((a, b) => chroma(b) - chroma(a))[0] ?? '#e4572e';
      const others = rest.filter((h) => h !== loudHex);
      const night = new THREE.Color(byL[0]);
      const cream = new THREE.Color(byL[byL.length - 1]);
      const loud = new THREE.Color(loudHex);
      const horizon = new THREE.Color(others[0] ?? '#2a9d8f');
      const sand = new THREE.Color(others[1] ?? others[0] ?? '#f2b134');

      const scenery = new THREE.Group();
      scene.add(scenery);
      // Sky dome: night overhead fading to a bright horizon band.
      const skyGeo = new THREE.SphereGeometry(90, 48, 24);
      const skyCols = new Float32Array(skyGeo.attributes.position.count * 3);
      const glow = horizon.clone().lerp(cream, 0.45);
      for (let i = 0; i < skyGeo.attributes.position.count; i++) {
        const y = skyGeo.attributes.position.getY(i) / 90;
        const c = y < 0.0 ? glow.clone() : y < 0.06 ? glow.clone().lerp(horizon, y / 0.06) : horizon.clone().lerp(night, Math.min(1, Math.pow((y - 0.06) / 0.26, 0.8)));
        skyCols.set([c.r, c.g, c.b], i * 3);
      }
      skyGeo.setAttribute('color', new THREE.BufferAttribute(skyCols, 3));
      // Drawn first and never depth-tested, so nothing can flicker against it in tiled exports.
      const skyDome = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, depthTest: false }));
      skyDome.renderOrder = -1;
      scenery.add(skyDome);
      // Stars.
      const starCount = 110;
      const stars = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.55, 1.4) }), starCount);
      const starPos: THREE.Vector3[] = [];
      for (let i = 0; i < starCount; i++) {
        const a = f.rng.range(0, Math.PI * 2);
        const y = f.rng.range(0.3, 0.95);
        const r = Math.sqrt(1 - y * y);
        starPos.push(new THREE.Vector3(Math.cos(a) * r * 50, y * 50, Math.sin(a) * r * 50 - 5));
      }
      scenery.add(stars);
      // Ground with soft dunes, flat around the pad.
      const groundGeo = new THREE.PlaneGeometry(110, 110, 90, 90);
      groundGeo.rotateX(-Math.PI / 2);
      const gp = groundGeo.attributes.position;
      for (let i = 0; i < gp.count; i++) {
        const x = gp.getX(i);
        const z = gp.getZ(i);
        const flat = Math.min(1, Math.max(0, (Math.hypot(x, z) - 6) / 10));
        gp.setY(i, flat * (0.9 * f.noise.n2(x * 0.06, z * 0.06) + 0.35 * f.noise.n2(x * 0.17, z * 0.17)) * 1.4);
      }
      groundGeo.computeVertexNormals();
      const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ color: sand.clone().multiplyScalar(0.75), roughness: 0.95 }));
      ground.receiveShadow = true;
      scenery.add(ground);

      // The rocket: a lathed hull in two colours, three swept fins, a porthole and a flame.
      const rocket = new THREE.Group();
      const prof: [number, number][] = [[0, 4.4], [0.1, 4.2], [0.3, 3.7], [0.48, 3.0], [0.58, 2.2], [0.6, 1.5], [0.56, 0.8], [0.46, 0.3], [0.34, 0.05], [0.3, -0.05], [0, -0.05]];
      const hullGeo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 64);
      const hp = hullGeo.attributes.position;
      const hullCols = new Float32Array(hp.count * 3);
      for (let i = 0; i < hp.count; i++) {
        const y = hp.getY(i);
        const c = y > 3.25 || (y > 1.05 && y < 1.35) || y < 0.32 ? loud : cream;
        hullCols.set([c.r, c.g, c.b], i * 3);
      }
      hullGeo.setAttribute('color', new THREE.BufferAttribute(hullCols, 3));
      const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
      const hull = new THREE.Mesh(hullGeo, paint);
      hull.castShadow = true;
      rocket.add(hull);
      const finShape = new THREE.Shape();
      finShape.moveTo(0, 1.6);
      finShape.quadraticCurveTo(0.6, 1.0, 1.05, -0.55);
      finShape.lineTo(0.85, -0.6);
      finShape.quadraticCurveTo(0.55, 0.05, 0, 0.15);
      finShape.lineTo(0, 1.6);
      const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
      finGeo.translate(0, 0, -0.035);
      const finMat = new THREE.MeshPhysicalMaterial({ color: loud, metalness: 0.2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 });
      for (let i = 0; i < 3; i++) {
        const fin = new THREE.Mesh(finGeo, finMat);
        fin.position.set(0, 0, 0);
        fin.rotation.y = (i * Math.PI * 2) / 3 + 0.4;
        fin.translateX(0.42);
        fin.castShadow = true;
        rocket.add(fin);
      }
      const chrome = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.12 });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 12, 32), chrome);
      rim.position.set(0, 2.55, 0.585);
      rocket.add(rim);
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), new THREE.MeshPhysicalMaterial({ color: horizon.clone().multiplyScalar(0.4), metalness: 0, roughness: 0.05, clearcoat: 1 }));
      glass.scale.set(1, 1, 0.35);
      glass.position.set(0, 2.55, 0.575);
      rocket.add(glass);
      const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.6, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.1, 0.25), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
      flameOuter.rotation.x = Math.PI;
      flameOuter.position.y = -0.85;
      const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 20, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.4, 2), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      flameInner.rotation.x = Math.PI;
      flameInner.position.y = -0.5;
      rocket.add(flameOuter, flameInner);
      const flameLight = new THREE.PointLight(new THREE.Color(1, 0.55, 0.2), 6, 6, 2);
      flameLight.position.y = -0.6;
      rocket.add(flameLight);
      rocket.position.set(-1.6, 0.6, 0);
      scene.add(rocket);
      // Launch pad.
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.3, 48), new THREE.MeshStandardMaterial({ color: cream.clone().multiplyScalar(0.7), roughness: 0.6 }));
      pad.position.set(-1.6, 0.15, 0);
      pad.receiveShadow = true;
      pad.castShadow = true;
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.06, 10, 64), chrome);
      padRing.rotation.x = Math.PI / 2;
      padRing.position.set(-1.6, 0.3, 0);
      scene.add(pad, padRing);

      // The saucer tower and a glass-domed habitat.
      const spinners: THREE.Object3D[] = [];
      if (p.city) {
        const tower = new THREE.Group();
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.44, 4.2, 40), new THREE.MeshStandardMaterial({ color: loud, roughness: 0.4, metalness: 0.1 }));
        stalk.position.y = 2.1;
        stalk.castShadow = true;
        const saucer = new THREE.Group();
        const disc = new THREE.Mesh(new THREE.SphereGeometry(1.25, 48, 24), new THREE.MeshPhysicalMaterial({ color: horizon, metalness: 0.3, roughness: 0.25, clearcoat: 1 }));
        disc.scale.set(1, 0.22, 1);
        disc.castShadow = true;
        const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, roughness: 0.04, clearcoat: 1, depthWrite: false });
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
        cap.position.y = 0.18;
        saucer.add(disc, cap);
        const lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.8, 0.8) });
        for (let i = 0; i < 12; i++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), lightMat);
          const a = (i / 12) * Math.PI * 2;
          b.position.set(Math.cos(a) * 1.22, 0, Math.sin(a) * 1.22);
          saucer.add(b);
        }
        saucer.position.y = 4.3;
        spinners.push(saucer);
        tower.add(stalk, saucer);
        tower.position.set(3.05, 0, -1.9);
        scene.add(tower);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.7, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
        dome.renderOrder = 2;
        dome.position.set(6.2, 0, -4.5);
        const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.3, 16), new THREE.MeshStandardMaterial({ color: loud, roughness: 0.5 }));
        inner.position.set(6.0, 0.65, -4.5);
        const inner2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.9, 16), new THREE.MeshStandardMaterial({ color: cream, roughness: 0.5 }));
        inner2.position.set(6.7, 0.45, -4.2);
        scene.add(dome, inner, inner2);
      }
      // Ringed planet and an atomic starburst in the sky.
      const sky = new THREE.Group();
      if (p.planet) {
        const planetGeo = new THREE.SphereGeometry(3.2, 64, 32);
        const pc = new Float32Array(planetGeo.attributes.position.count * 3);
        for (let i = 0; i < planetGeo.attributes.position.count; i++) {
          const y = planetGeo.attributes.position.getY(i) / 3.2;
          const band = 0.5 + 0.5 * Math.sin(y * 11 + Math.sin(y * 4) * 1.5);
          const c = sand.clone().lerp(loud, band * 0.55).lerp(cream, 0.15);
          pc.set([c.r, c.g, c.b], i * 3);
        }
        planetGeo.setAttribute('color', new THREE.BufferAttribute(pc, 3));
        const planet = new THREE.Mesh(planetGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
        const ring = new THREE.Mesh(new THREE.RingGeometry(4.2, 6.6, 96, 1), new THREE.MeshStandardMaterial({ color: cream, roughness: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }));
        ring.rotation.x = Math.PI / 2 - 0.35;
        ring.rotation.y = 0.25;
        const pg = new THREE.Group();
        pg.add(planet, ring);
        pg.position.set(-9, 9.5, -30);
        spinners.push(planet);
        sky.add(pg);
      }
      const burst = new THREE.Group();
      const burstMat = new THREE.MeshPhysicalMaterial({ color: sand, metalness: 0.8, roughness: 0.2 });
      burst.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 12), burstMat));
      for (let i = 0; i < 10; i++) {
        const dir = new THREE.Vector3(f.rng.range(-1, 1), f.rng.range(-1, 1), f.rng.range(-1, 1)).normalize();
        const len = f.rng.range(0.5, 0.9);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 6), burstMat);
        rod.position.copy(dir.clone().multiplyScalar(len / 2));
        rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), burstMat);
        tip.position.copy(dir.clone().multiplyScalar(len));
        burst.add(rod, tip);
      }
      burst.position.set(4.6, 6.4, -3);
      spinners.push(burst);
      sky.add(burst);
      scene.add(sky);

      // Lights: a warm low sun with shadows, a cool sky fill and a rim from the horizon.
      const hemi = new THREE.HemisphereLight(horizon.clone().lerp(night, 0.3), sand.clone().multiplyScalar(0.4), 0.55);
      const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.9, 0.75), 2.2);
      sun.position.set(-6, 9, 8);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.left = -10;
      sun.shadow.camera.right = 10;
      sun.shadow.camera.top = 10;
      sun.shadow.camera.bottom = -10;
      sun.shadow.bias = -0.0005;
      const rimLight = new THREE.DirectionalLight(horizon.clone().lerp(cream, 0.3), 1.4);
      rimLight.position.set(5, 3, -8);
      scene.add(hemi, sun, rimLight);

      const camera = new THREE.PerspectiveCamera(36, f.aspect, 0.1, 200);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const sc = new THREE.Vector3();

      return {
        scene,
        camera,
        update(u) {
          const qp = u.params;
          const speed = Number(qp.speed);
          const k = (c: number) => Math.max(0, Math.round(c * speed * u.duration * 0.1));
          // Angles from the fractional phase, so the first and last frames match exactly.
          const turn = (cycles: number, offset = 0) => Math.PI * 2 * ((((u.phase * cycles) % 1) + 1) % 1) + offset;
          scenery.visible = Boolean(qp.scenery);
          const sw = Number(qp.sway);
          const a = 0.2 * sw * Math.sin(turn(k(1)));
          const dist = 13.5 / Math.min(1, u.aspect / 1.3);
          camera.position.set(Math.sin(a) * dist + 0.6, 2.3 + 0.35 * sw * Math.sin(turn(k(1), 1.3)), Math.cos(a) * dist);
          camera.lookAt(0.8, 2.9, 0);
          const hov = Number(qp.hover);
          rocket.position.y = 0.6 + hov * (0.5 + 0.25 * Math.sin(turn(k(2))));
          rocket.rotation.z = 0.03 * hov * Math.sin(turn(k(1), 0.7));
          const fl = Number(qp.flame);
          const flick = 1 + 0.18 * Math.sin(turn(k(30))) + 0.1 * Math.sin(turn(k(47), 1.1));
          flameOuter.scale.set(fl > 0 ? 1 : 0.001, Math.max(0.001, fl * flick * (0.7 + 0.4 * hov)), fl > 0 ? 1 : 0.001);
          flameInner.scale.set(fl > 0 ? 1 : 0.001, Math.max(0.001, fl * flick), fl > 0 ? 1 : 0.001);
          flameLight.intensity = 6 * fl * flick;
          const g = Number(qp.gloss);
          paint.roughness = 0.6 - 0.55 * g;
          paint.clearcoatRoughness = 0.3 - 0.25 * g;
          finMat.roughness = paint.roughness;
          spinners.forEach((s, i) => {
            if (i === spinners.length - 1) s.rotation.set(turn(k(1)), turn(k(1)), 0);
            else s.rotation.y = turn(k(1));
          });
          starPos.forEach((pos, i) => {
            const tw = 0.6 + 0.4 * Math.sin(turn(k(3) > 0 ? k(3) + (i % 3) : 0, i * 1.7));
            sc.setScalar(tw * (0.6 + (i % 5) * 0.2));
            m4.compose(pos, q, sc);
            stars.setMatrixAt(i, m4);
          });
          stars.instanceMatrix.needsUpdate = true;
        },
        dispose() {
          // Lights own their shadow maps, which are not freed with the scene.
          sun.dispose();
          rimLight.dispose();
          flameLight.dispose();
        },
      };
    },
  }),
];
