import { THREE, defineMesh } from '@/engine/mesh';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { cleanText } from './shared';

/**
 * Extruded chrome lettering standing on a black mirror floor. The metal is a true mirror: a
 * custom material reflects a procedural studio (a bright dome broken by dark flags, coloured
 * strip lights and a hard horizon line), so the chrome reads crisp at any size. The studio turns
 * around the word, sliding highlights over the bevels, while the camera drifts and the floor
 * mirrors the letters and fades them into the dark.
 */

const VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const CHROME_FRAG = /* glsl */ `
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uTint;
uniform float uLights;
uniform float uTurn;
uniform float uDim;
uniform float uFade;
uniform float uHorizon;
varying vec3 vN;
varying vec3 vP;

// The studio the chrome reflects: black floor, a hard bright horizon, a dim sky with two big
// softboxes, coloured strip lights and a bright overhead panel. Linear colour; above 1 is light.
vec3 studio(vec3 d) {
  float c = cos(uTurn), s = sin(uTurn);
  d = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
  // The horizon sits where the letter faces look, so it runs through the middle of the word.
  float y = d.y - uHorizon;
  float az = atan(d.x, d.z);
  vec3 ta = mix(vec3(1.0), uA, uTint);
  vec3 tb = mix(vec3(1.0), uB, uTint);
  vec3 tc = mix(vec3(1.0), uC, uTint);
  vec3 sky = mix(vec3(0.85), vec3(0.08), smoothstep(0.0, 0.45, y)) * mix(vec3(1.0), mix(ta, tc, 0.5 + 0.5 * sin(az)), 0.6 * uTint);
  vec3 ground = vec3(0.004) + mix(vec3(0.0), mix(vec3(0.12), tb * 0.15, uTint), smoothstep(-0.5, -0.04, y));
  vec3 col = mix(ground, sky, smoothstep(-0.006, 0.006, y));
  // Horizon: a thin white-hot line with a dark band just under it.
  col += vec3(3.2) * exp(-abs(y - 0.012) * 90.0);
  col *= 1.0 - 0.8 * smoothstep(-0.002, -0.03, y) * smoothstep(-0.12, -0.03, y);
  // Two broad softboxes.
  float box1 = smoothstep(0.32, 0.26, abs(az - 1.15)) * smoothstep(0.06, 0.12, y) * smoothstep(0.62, 0.56, y);
  float box2 = smoothstep(0.26, 0.2, abs(az + 1.35)) * smoothstep(0.1, 0.16, y) * smoothstep(0.5, 0.44, y);
  col += vec3(2.4) * box1 + vec3(1.8) * box2;
  // Coloured strips.
  float band = smoothstep(0.0, 0.08, y) * smoothstep(0.9, 0.6, y);
  col += tb * 4.0 * smoothstep(0.07, 0.03, abs(az - 2.3)) * band;
  col += tc * 3.6 * smoothstep(0.08, 0.035, abs(az + 2.5)) * band;
  col += ta * 3.6 * smoothstep(0.06, 0.025, abs(az - 0.25)) * band;
  col += ta * 2.0 * smoothstep(0.09, 0.04, abs(az + 0.55)) * band;
  col += vec3(3.0) * smoothstep(0.9, 0.97, y);
  return col * uLights;
}

void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vP - cameraPosition);
  vec3 r = reflect(v, n);
  vec3 col = studio(r);
  float c = clamp(1.0 + dot(n, v), 0.0, 1.0);
  vec3 f0 = vec3(0.94, 0.93, 0.92);
  col *= f0 + (1.0 - f0) * pow(c, 5.0);
  // The mirror image fades as it goes deeper under the floor.
  col *= uDim * exp(min(vP.y, 0.0) * uFade);
  gl_FragColor = vec4(col, 1.0);
}`;

const BACKDROP_FRAG = /* glsl */ `
uniform vec3 uBg;
uniform vec3 uGlow;
varying vec3 vN;
varying vec3 vP;
void main() {
  // A soft glow along the horizon behind the word.
  float g = exp(-max(vP.y, 0.0) * 0.22) * exp(-abs(vP.x) * 0.025);
  gl_FragColor = vec4(uBg + uGlow * 0.05 * g, 1.0);
}`;

const FLOOR_FRAG = /* glsl */ `
uniform vec3 uBg;
uniform float uMirror;
varying vec3 vN;
varying vec3 vP;
void main() {
  vec3 v = normalize(vP - cameraPosition);
  float d = length(vP.xz);
  // More mirror at grazing angles and near the letters; solid background far away.
  float fres = 0.45 + 0.55 * pow(1.0 - abs(v.y), 4.0);
  float show = uMirror * fres * exp(-d * 0.09);
  vec3 col = uBg * (1.0 + 0.25 * exp(-d * 0.25));
  gl_FragColor = vec4(col, 1.0 - show);
}`;

export const generators = [
  defineMesh({
    id: 'type.chrome-3d',
    name: 'Chrome 3D lettering',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#ff3d9a', '#5b8cff', '#ffd27a'], moods: ['vivid', 'cool', 'warm', 'mono'] },
    rebuild: ['text', 'weight', 'depth', 'bevel'],
    toneMapping: 'aces',
    exposure: 1.05,
    // Mirror chrome has very bright, very thin edges; an offset tile camera can land a multisample
    // differently on them, so exports render in one pass.
    caps: { tile: 'none' },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'CHROME', maxLength: 16, rand: ['CHROME', 'METAL', 'FUTURE', 'MIRROR', 'NOVA', 'ULTRA', '2099', 'LUXE'] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 500, max: 900, rand: [800, 900], animatable: false },
      depth: { type: 'float', label: 'Depth', group: 'shape', default: 0.45, min: 0.1, max: 1, rand: [0.3, 0.6], animatable: false },
      bevel: { type: 'float', label: 'Bevel', group: 'shape', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85], animatable: false },
      tint: { type: 'float', label: 'Colour in reflections', group: 'color', default: 0.7, min: 0, max: 1, rand: [0.4, 1] },
      lights: { type: 'float', label: 'Studio lights', group: 'light', default: 1, min: 0.4, max: 1.8, rand: [0.85, 1.3] },
      floor: { type: 'bool', label: 'Mirror floor', group: 'shape', default: true, rand: 0.8 },
      turns: { type: 'int', label: 'Light turns per loop', group: 'motion', hint: '0 holds the reflections still.', default: 1, min: 0, max: 3, rand: [1, 2] },
      swing: { type: 'float', label: 'Camera swing', group: 'motion', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#040508' },
    },
    setup(kit, f) {
      const p = f.params;
      const scene = new THREE.Scene();
      const text = cleanText(p.text, 'CHROME');
      const depth = Number(p.depth);
      const bevel = Number(p.bevel) * 0.09;
      const shapes = kit.textShapes({ text, size: 0.3, weight: Number(p.weight), fitWidth: 0.84 }, 2, 8);
      const raw = new THREE.ExtrudeGeometry(shapes, {
        depth,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel * 0.75,
        bevelSegments: 7,
        curveSegments: 6,
      });
      raw.deleteAttribute('uv');
      // Smooth across the bevel steps, crisp where the letter outline turns a corner.
      const geometry = toCreasedNormals(raw, Math.PI / 4.5);
      if (geometry !== raw) raw.dispose();
      // The flat faces stay perfectly flat (material 0 marks the front and back caps of every letter).
      const nrm = geometry.getAttribute('normal');
      for (const cap of geometry.groups) {
        if (cap.materialIndex !== 0) continue;
        for (let i = cap.start; i < cap.start + cap.count; i += 3) {
          const zs = Math.sign(nrm.getZ(i) + nrm.getZ(i + 1) + nrm.getZ(i + 2)) || 1;
          for (let k = 0; k < 3; k++) nrm.setXYZ(i + k, 0, 0, zs);
        }
      }
      nrm.needsUpdate = true;
      geometry.computeBoundingBox();
      const bb = geometry.boundingBox!;
      geometry.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      const width = bb.max.x - bb.min.x;
      const tall = bb.max.y - bb.min.y;

      const uniforms = {
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
        uC: { value: new THREE.Color() },
        uTint: { value: 0.7 },
        uLights: { value: 1 },
        uTurn: { value: 0 },
        uDim: { value: 1 },
        uFade: { value: 0 },
        uHorizon: { value: 0 },
      };
      const chrome = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: CHROME_FRAG, uniforms });
      const word = new THREE.Mesh(geometry, chrome);
      scene.add(word);
      // The reflection: the same letters upside down beneath the floor, a little darker.
      const mirrorUniforms = { ...uniforms, uDim: { value: 0.55 }, uFade: { value: 1.6 / Math.max(0.5, tall) } };
      const mirrorMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: CHROME_FRAG, uniforms: mirrorUniforms });
      const mirror = new THREE.Mesh(geometry, mirrorMat);
      mirror.scale.y = -1;
      scene.add(mirror);
      const floorUniforms = { uBg: { value: new THREE.Color() }, uMirror: { value: 1 } };
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(200, 200),
        new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FLOOR_FRAG, uniforms: floorUniforms, transparent: true, depthWrite: false }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.renderOrder = 1;
      scene.add(floor);
      const backUniforms = { uBg: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() } };
      const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(400, 80), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BACKDROP_FRAG, uniforms: backUniforms }));
      backdrop.position.set(0, 40, -60);
      scene.add(backdrop);

      const camera = new THREE.PerspectiveCamera(28, f.aspect, 0.1, 400);
      const bg = new THREE.Color();
      return {
        scene,
        camera,
        update(u) {
          const q = u.params;
          bg.set(String(q.background));
          scene.background = bg;
          uniforms.uA.value.copy(u.ramp(0));
          uniforms.uB.value.copy(u.ramp(0.5));
          uniforms.uC.value.copy(u.ramp(1));
          uniforms.uTint.value = Number(q.tint);
          uniforms.uLights.value = Number(q.lights);
          uniforms.uTurn.value = u.turn(Math.round(Number(q.turns))) + 0.6;
          floorUniforms.uBg.value.copy(bg);
          backUniforms.uBg.value.copy(bg);
          backUniforms.uGlow.value.copy(u.ramp(0.5)).lerp(new THREE.Color(1, 1, 1), 0.3).multiplyScalar(Number(q.lights));
          floorUniforms.uMirror.value = q.floor ? 0.85 : 0;
          mirror.visible = Boolean(q.floor);
          // Frame the word: far enough back for its width on this canvas, with room for the reflection.
          const vfov = (camera.fov * Math.PI) / 180;
          const hfov = 2 * Math.atan(Math.tan(vfov / 2) * u.aspect);
          const need = Math.max((width * 1.18) / (2 * Math.tan(hfov / 2)), (tall * 2.6) / (2 * Math.tan(vfov / 2)));
          const sw = Number(q.swing) * 0.32 * Math.sin(u.turn(1));
          const lift = tall * 0.55 + need * 0.09 * (1 + 0.25 * Math.sin(u.turn(1, 1.3)));
          camera.position.set(Math.sin(sw) * need, lift, Math.cos(sw) * need);
          camera.lookAt(0, tall * 0.32, 0);
          // Direction a front face reflects at mid-height: down by the camera's viewing angle.
          uniforms.uHorizon.value = -(lift - tall * 0.5) / need;
        },
      };
    },
  }),
];
