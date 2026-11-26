import { THREE, defineMesh } from '@/engine/mesh';

/**
 * A faceted low-poly valley: jittered triangles lifted into mountains around a lake, every face
 * flat-shaded and coloured by its height and steepness (shore, meadow, rock, snow), with cone
 * trees, a slowly heaving faceted lake, drifting polyhedron clouds and a gradient sky with fog.
 */

type Look = { sky: [string, string]; fog: string; sun: string; sunI: number; hemi: [string, string]; water: string; sand: string; grass: [string, string]; rock: [string, string]; snow: string; tree: [string, string] };

const LOOKS: Record<string, Look> = {
  alpine: { sky: ['#8ec5f0', '#e7f2fb'], fog: '#d9e9f6', sun: '#fff2dc', sunI: 2.4, hemi: ['#cfe6ff', '#6b5a48'], water: '#3d9bd6', sand: '#e4d29a', grass: ['#79b95a', '#5fa04a'], rock: ['#8a8077', '#a39a90'], snow: '#f6f8fb', tree: ['#2f7a45', '#3f9152'] },
  sunset: { sky: ['#5a4a8c', '#ffb38a'], fog: '#f2a98c', sun: '#ffb070', sunI: 2.6, hemi: ['#ffc9a8', '#4a2f4a'], water: '#5a6fb0', sand: '#f0c48c', grass: ['#a3a35a', '#7f8f4a'], rock: ['#8c6a6a', '#a8807a'], snow: '#ffe6dc', tree: ['#3e6b45', '#506f3e'] },
  arctic: { sky: ['#9fc2e0', '#eef4fa'], fog: '#e4eef7', sun: '#f4f8ff', sunI: 2.2, hemi: ['#e8f2ff', '#7d8ea3'], water: '#5fb2d6', sand: '#d7e3ec', grass: ['#dfe8ef', '#cbd8e3'], rock: ['#7d8794', '#97a2ad'], snow: '#ffffff', tree: ['#2e5c55', '#3c6e64'] },
  desert: { sky: ['#6fa3d8', '#f6e2c4'], fog: '#f1dcbc', sun: '#fff0d2', sunI: 2.8, hemi: ['#ffe9cc', '#8a4f33'], water: '#3fa6a8', sand: '#e8c48a', grass: ['#d9a464', '#c98f52'], rock: ['#b5653f', '#cc7a4d'], snow: '#f3e2c8', tree: ['#5c7a3a', '#6e8a42'] },
};

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export const generators = [
  defineMesh({
    id: 'futuristic.lowpoly',
    name: 'Low-poly valley',
    rebuild: ['look', 'detail', 'peaks', 'trees'],
    toneMapping: 'neutral',
    // Multisampled polygon edges can land a sample differently when the camera is offset for a tile,
    // so tiled exports would not match a single pass to the pixel. Export in one pass instead.
    caps: { tile: 'free' },
    params: {
      look: {
        type: 'select',
        label: 'Scene',
        group: 'color',
        default: 'alpine',
        options: [
          { value: 'alpine', label: 'Alpine day' },
          { value: 'sunset', label: 'Sunset' },
          { value: 'arctic', label: 'Arctic' },
          { value: 'desert', label: 'Desert canyon' },
        ],
        rand: ['alpine', 'sunset', 'arctic', 'desert'],
      },
      peaks: { type: 'float', label: 'Mountain height', group: 'shape', default: 1, min: 0.4, max: 1.6, rand: [0.75, 1.3], animatable: false },
      detail: { type: 'int', label: 'Facets', group: 'shape', hint: 'How many triangles the land is cut into.', default: 44, min: 20, max: 80, rand: [32, 56], animatable: false },
      trees: { type: 'int', label: 'Trees', group: 'shape', default: 60, min: 0, max: 160, rand: [30, 100], animatable: false },
      waves: { type: 'float', label: 'Lake swell', group: 'motion', default: 0.6, min: 0, max: 1.5, rand: [0.3, 1] },
      orbit: { type: 'float', label: 'Camera sway', group: 'motion', default: 1, min: 0, max: 2, rand: [0.5, 1.4] },
    },
    setup(kit, f) {
      const p = f.params;
      const look = LOOKS[String(p.look)] ?? LOOKS.alpine;
      const noise = f.noise;
      const rng = f.rng;
      const peaks = Number(p.peaks);
      const size = 64;
      const seg = Number(p.detail);
      const scene = new THREE.Scene();
      scene.fog = new THREE.Fog(new THREE.Color(look.fog), 30, 95);
      // Soft studio reflections for the lake; the land stays matte.
      scene.environment = kit.environment();

      // A valley open toward the camera: mountains rise behind and to the sides, a lake fills a basin.
      const height = (x: number, z: number) => {
        const side = smooth(7, 24, Math.abs(x));
        const back = smooth(-6, -28, z);
        const mount = Math.max(side * smooth(30, 8, z), back);
        const n = noise.fbm2(x * 0.055 + 3, z * 0.055 - 2, 4) * 0.5 + 0.5;
        const ridge = 1 - Math.abs(noise.n2(x * 0.03 + 9, z * 0.03 + 1));
        const basin = 2.6 * (1 - smooth(4, 12, Math.hypot(x * 0.65, z + 3)));
        return mount * (n * 10 + ridge * ridge * 9) * peaks + 0.5 + n * 1.6 - basin;
      };

      // Land: a jittered grid, split into separate triangles so each face is flat.
      const grid = new THREE.PlaneGeometry(size * 1.6, size, Math.round(seg * 1.6), seg);
      grid.rotateX(-Math.PI / 2);
      const gp = grid.attributes.position;
      const cell = size / seg;
      for (let i = 0; i < gp.count; i++) {
        let x = gp.getX(i);
        let z = gp.getZ(i);
        const edge = Math.abs(Math.abs(x) - size * 0.8) < 0.01 || Math.abs(Math.abs(z) - size / 2) < 0.01;
        if (!edge) {
          x += (rng.next() - 0.5) * cell * 0.7;
          z += (rng.next() - 0.5) * cell * 0.7;
        }
        gp.setXYZ(i, x, height(x, z), z);
      }
      const land = grid.toNonIndexed();
      grid.dispose();
      land.computeVertexNormals();
      const lp = land.attributes.position;
      const colors = new Float32Array(lp.count * 3);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      const n = new THREE.Vector3();
      const treeSpots: THREE.Vector3[] = [];
      for (let t = 0; t < lp.count; t += 3) {
        a.fromBufferAttribute(lp, t);
        b.fromBufferAttribute(lp, t + 1);
        c.fromBufferAttribute(lp, t + 2);
        n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
        if (n.y < 0) n.negate();
        const h = (a.y + b.y + c.y) / 3;
        const pick = (pair: [string, string]) => pair[rng.next() < 0.5 ? 0 : 1];
        let col: string;
        if (h < 0.35) col = look.sand;
        else if (n.y < 0.72 || h > 9 * peaks) col = h > 11 * peaks && n.y > 0.55 ? look.snow : pick(look.rock);
        else if (h > 12 * peaks) col = look.snow;
        else col = pick(look.grass);
        const cc = new THREE.Color(col).multiplyScalar(0.94 + rng.next() * 0.1);
        for (let k = 0; k < 3; k++) colors.set([cc.r, cc.g, cc.b], (t + k) * 3);
        if (col === look.grass[0] || col === look.grass[1]) treeSpots.push(new THREE.Vector3((a.x + b.x + c.x) / 3, h, (a.z + b.z + c.z) / 3));
      }
      land.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      scene.add(new THREE.Mesh(land, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0, envMapIntensity: 0.25 })));

      // Lake: a faceted sheet whose vertices heave in a loop.
      const lakeGeo = new THREE.PlaneGeometry(32, 24, 26, 18);
      lakeGeo.rotateX(-Math.PI / 2);
      lakeGeo.translate(0, 0, -3);
      const lake = lakeGeo.toNonIndexed();
      lakeGeo.dispose();
      const lakeBase = Float32Array.from(lake.attributes.position.array as Float32Array);
      const lakeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.water), flatShading: true, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.9 });
      const lakeMesh = new THREE.Mesh(lake, lakeMat);
      scene.add(lakeMesh);

      // Trees: low-poly cones on meadow faces.
      const want = Math.min(Number(p.trees), treeSpots.length);
      const instanced: THREE.InstancedMesh[] = [];
      if (want > 0) {
        const cone = new THREE.ConeGeometry(0.7, 2.2, 5);
        cone.translate(0, 1.1 + 0.5, 0);
        const trunk = new THREE.CylinderGeometry(0.14, 0.18, 0.6, 5);
        trunk.translate(0, 0.3, 0);
        const treeMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
        const trunkMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#6b4a33'), flatShading: true, roughness: 1 });
        const trees = new THREE.InstancedMesh(cone, treeMat, want);
        const trunks = new THREE.InstancedMesh(trunk, trunkMat, want);
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        for (let i = 0; i < want; i++) {
          const s = treeSpots[Math.floor(rng.next() * treeSpots.length)];
          const sc = 0.6 + rng.next() * 0.8;
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * Math.PI * 2);
          m.compose(new THREE.Vector3(s.x, s.y - 0.15, s.z), q, new THREE.Vector3(sc, sc * (0.9 + rng.next() * 0.4), sc));
          trees.setMatrixAt(i, m);
          trunks.setMatrixAt(i, m);
          trees.setColorAt(i, new THREE.Color(look.tree[i % 2]).multiplyScalar(0.9 + rng.next() * 0.2));
        }
        scene.add(trees, trunks);
        instanced.push(trees, trunks);
      }

      // Clouds: clusters of flat-shaded polyhedra.
      const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1, emissive: new THREE.Color(look.fog), emissiveIntensity: 0.25 });
      const clouds: { g: THREE.Group; x: number; z: number; y: number }[] = [];
      for (let i = 0; i < 5; i++) {
        const g = new THREE.Group();
        const parts = 3 + rng.int(0, 2);
        for (let k = 0; k < parts; k++) {
          const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 + rng.next() * 1.0, 0), cloudMat);
          ico.position.set((k - parts / 2) * 1.5, rng.next() * 0.6, rng.next() * 0.8);
          ico.rotation.set(rng.next() * 3, rng.next() * 3, 0);
          g.add(ico);
        }
        scene.add(g);
        clouds.push({ g, x: (rng.next() - 0.5) * 60, z: -10 - rng.next() * 30, y: 13 + rng.next() * 7 });
      }

      // Sky dome with a gradient, and a faceted sun.
      const skyGeo = new THREE.SphereGeometry(400, 24, 12);
      const sc = new Float32Array(skyGeo.attributes.position.count * 3);
      const top = new THREE.Color(look.sky[0]);
      const bottom = new THREE.Color(look.sky[1]);
      for (let i = 0; i < skyGeo.attributes.position.count; i++) {
        const y = skyGeo.attributes.position.getY(i) / 400;
        const cc = bottom.clone().lerp(top, smooth(-0.02, 0.45, y));
        sc.set([cc.r, cc.g, cc.b], i * 3);
      }
      skyGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
      scene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false })));
      const sunDir = new THREE.Vector3(-0.55, 0.35, -0.75).normalize();
      const sunMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(14, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(look.sun).multiplyScalar(1.3), fog: false }));
      sunMesh.position.copy(sunDir).multiplyScalar(300);
      scene.add(sunMesh);

      const sun = new THREE.DirectionalLight(new THREE.Color(look.sun), look.sunI);
      sun.position.copy(sunDir).multiplyScalar(50);
      scene.add(sun, new THREE.HemisphereLight(new THREE.Color(look.hemi[0]), new THREE.Color(look.hemi[1]), 1.1));

      const camera = new THREE.PerspectiveCamera(38, f.aspect, 0.5, 900);
      return {
        scene,
        camera,
        dispose() {
          // Instance buffers belong to the meshes, not their geometry.
          for (const m of instanced) m.dispose();
        },
        update(u) {
          const q = u.params;
          const ang = 0.16 * Number(q.orbit) * Math.sin(u.turn(1));
          camera.position.set(Math.sin(ang) * 30, 8.5, Math.cos(ang) * 30 + 2);
          camera.lookAt(0, 3.2, -8);
          // Lake swell: two crossing waves, whole cycles per loop.
          const pos = lake.attributes.position;
          const w = Number(q.waves) * 0.22;
          for (let i = 0; i < pos.count; i++) {
            const x = lakeBase[i * 3];
            const z = lakeBase[i * 3 + 2];
            pos.setY(i, w * (Math.sin(x * 0.35 + u.turn(1)) + Math.sin(z * 0.45 - u.turn(2) + x * 0.2)));
          }
          pos.needsUpdate = true;
          lake.computeVertexNormals();
          for (const [i, c] of clouds.entries()) {
            c.g.position.set(c.x + 3 * Math.sin(u.turn(1) + i), c.y, c.z);
          }
        },
      };
    },
  }),
];
