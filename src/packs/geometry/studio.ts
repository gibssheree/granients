import { THREE } from '@/engine/mesh';

/**
 * Shared pieces for the geometry pack's Three.js scenes: a seamless photographic studio (backdrop
 * plus an optional floor that shows soft contact shadows), tubes along arbitrary segments, and
 * loop-safe speeds. This file registers nothing (no `generators` or `entries`).
 */

export const TAU = Math.PI * 2;

/** Whole cycles per loop for a speed in cycles per second. Zero only when the speed is zero, so motion always loops exactly. */
export function loopCycles(speed: number, perSecond: number, duration: number): number {
  if (!speed) return 0;
  return Math.sign(speed) * Math.max(1, Math.round(Math.abs(speed) * perSecond * duration));
}

/** Vertical field of view that keeps at least `fov` degrees across the short side, so portrait artworks do not crop the subject. */
export function fitFov(fov: number, aspect: number): number {
  if (aspect >= 1) return fov;
  const t = Math.tan((fov * Math.PI) / 360) / aspect;
  return (Math.atan(t) * 360) / Math.PI;
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------- studio */

export const MAX_CASTERS = 24;

const WORLD_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const BACKDROP_COMMON = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uGlowColor;
uniform vec3 uTarget;
uniform float uGlow;
uniform float uVignette;
uniform float uFov;
varying vec3 vWorld;
// The colour of the sweep seen along direction d: lighter above, a glow behind the subject, darker
// toward the corners. Depends only on the view direction, so tiles of a large export match.
vec3 backdropColor(vec3 d) {
  vec3 f = normalize(uTarget - cameraPosition);
  float r = acos(clamp(dot(d, f), -1.0, 1.0)) / uFov;
  float vig = 1.0 - uVignette * smoothstep(0.25, 1.9, r);
  float lift = mix(0.8, 1.08, smoothstep(-0.5, 0.45, d.y));
  return uBase * lift * vig + uGlowColor * uGlow * exp(-r * r * 1.6);
}`;

const BACKDROP_FRAG = /* glsl */ `
${BACKDROP_COMMON}
void main() {
  gl_FragColor = vec4(backdropColor(normalize(vWorld - cameraPosition)), 1.0);
}`;

const FLOOR_FRAG = /* glsl */ `
${BACKDROP_COMMON}
#define MAX_CASTERS ${MAX_CASTERS}
uniform vec4 uCasters[MAX_CASTERS];
uniform int uCount;
uniform vec3 uLight;
uniform float uSoft;
uniform float uShadow;
uniform float uAo;
uniform vec3 uTint;
uniform float uRadius;
uniform float uPool;
void main() {
  vec3 p = vWorld;
  float sh = 1.0, ao = 1.0;
  for (int i = 0; i < MAX_CASTERS; i++) {
    if (i >= uCount) break;
    vec4 s = uCasters[i];
    // A stand-in may at most touch the floor: one that sinks into it would leave a hard edge.
    s.w = min(s.w, max(s.y - p.y, 0.001));
    // Soft shadow of a sphere toward the light (after Quilez).
    vec3 oc = p - s.xyz;
    float b = dot(oc, uLight);
    float c = dot(oc, oc) - s.w * s.w;
    float h = b * b - c;
    sh *= b > 0.0 ? step(-0.0001, c) : smoothstep(0.0, 1.0, h * uSoft / b);
    // How much of the sky the sphere hides from this point of the floor.
    vec3 di = s.xyz - p;
    float l2 = max(dot(di, di), 1e-4);
    float nl = clamp(di.y * inversesqrt(l2), 0.0, 1.0);
    ao *= 1.0 - clamp(nl * s.w * s.w / l2, 0.0, 1.0);
  }
  float fade = 1.0 - smoothstep(uRadius * 0.5, uRadius, length(p.xz - uTarget.xz));
  float dark = clamp((1.0 - mix(1.0, sh, uShadow) * mix(1.0, ao, uAo)) * fade, 0.0, 0.95);
  vec3 bg = backdropColor(normalize(p - cameraPosition));
  // A pool of light on the floor under the subject, as from a spotlight overhead.
  float pr = length(p.xz - uTarget.xz) / max(uRadius * 0.35, 1e-3);
  bg += (uBase + 0.02) * uPool * exp(-pr * pr);
  gl_FragColor = vec4(mix(bg, uTint, dark), 1.0);
}`;

export interface StudioSettings {
  /** Backdrop colour, sRGB hex. */
  background: string;
  /** Where the camera looks: the glow sits behind it. */
  target: THREE.Vector3;
  /** The camera's vertical field of view in degrees (orthographic cameras: an equivalent). */
  fov: number;
  glow?: number;
  glowColor?: THREE.Color;
  vignette?: number;
  /** Floor only: how many of `casters` are used, the direction toward the key light, and the look of the shadows. */
  count?: number;
  light?: THREE.Vector3;
  soft?: number;
  shadow?: number;
  ao?: number;
  /** Colour of the deepest shadow, linear. Defaults to a dark version of the background. */
  tint?: THREE.Color;
  /** Shadows fade out beyond this distance from the target. */
  radius?: number;
  /** Brightness of a pool of light on the floor around the target. */
  pool?: number;
}

export interface Studio {
  /** Backdrop and floor. Add it to the scene. */
  group: THREE.Group;
  /** Sphere stand-ins for the objects (x, y, z, radius) that cast floor shadows. Update freely. */
  casters: THREE.Vector4[];
  set(o: StudioSettings): void;
}

/**
 * A seamless photographic studio: a softly lit sweep and, if `floorY` is given, an opaque floor
 * that paints the same sweep plus soft shadows and contact darkening under sphere-shaped stand-ins
 * for the objects. Nothing depends on screen position, so tiled exports match exactly.
 */
export function studio(floorY: number | null = null, radius = 90): Studio {
  const shared = {
    uBase: { value: new THREE.Color() },
    uGlowColor: { value: new THREE.Color(1, 1, 1) },
    uTarget: { value: new THREE.Vector3() },
    uGlow: { value: 0.2 },
    uVignette: { value: 0.45 },
    uFov: { value: 0.3 },
  };
  const group = new THREE.Group();
  const sweep = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 16),
    new THREE.ShaderMaterial({ vertexShader: WORLD_VERT, fragmentShader: BACKDROP_FRAG, uniforms: shared, side: THREE.BackSide, depthWrite: false }),
  );
  sweep.renderOrder = -10;
  sweep.frustumCulled = false;
  group.add(sweep);

  const casters = Array.from({ length: MAX_CASTERS }, () => new THREE.Vector4(0, -100, 0, 0.0001));
  const floorUniforms = {
    ...shared,
    uCasters: { value: casters },
    uCount: { value: 0 },
    uLight: { value: new THREE.Vector3(0, 1, 0) },
    uSoft: { value: 6 },
    uShadow: { value: 0.6 },
    uAo: { value: 0.8 },
    uTint: { value: new THREE.Color(0, 0, 0) },
    uRadius: { value: 12 },
    uPool: { value: 0 },
  };
  if (floorY !== null) {
    const geometry = new THREE.PlaneGeometry(radius * 1.2, radius * 1.2, 80, 80);
    geometry.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader: WORLD_VERT, fragmentShader: FLOOR_FRAG, uniforms: floorUniforms }));
    floor.position.y = floorY;
    floor.frustumCulled = false;
    group.add(floor);
  }
  return {
    group,
    casters,
    set(o) {
      shared.uBase.value.set(o.background);
      shared.uTarget.value.copy(o.target);
      shared.uFov.value = (o.fov * Math.PI) / 360;
      shared.uGlow.value = o.glow ?? 0.2;
      shared.uVignette.value = o.vignette ?? 0.45;
      if (o.glowColor) shared.uGlowColor.value.copy(o.glowColor);
      else shared.uGlowColor.value.set(o.background);
      floorUniforms.uCount.value = Math.min(MAX_CASTERS, o.count ?? 0);
      floorUniforms.uLight.value.copy(o.light ?? new THREE.Vector3(0, 1, 0)).normalize();
      floorUniforms.uSoft.value = o.soft ?? 6;
      floorUniforms.uShadow.value = o.shadow ?? 0.6;
      floorUniforms.uAo.value = o.ao ?? 0.8;
      if (o.tint) floorUniforms.uTint.value.copy(o.tint);
      else floorUniforms.uTint.value.set(o.background).multiplyScalar(0.18);
      floorUniforms.uRadius.value = o.radius ?? 12;
      floorUniforms.uPool.value = o.pool ?? 0;
    },
  };
}

/* -------------------------------------------------------------------- tubes */

/**
 * Thin cylinders along line segments (x0, y0, z0, x1, y1, z1, …), merged into one geometry:
 * like `kit.edgeTubes`, for wire structures that are not the edges of a mesh.
 */
export function segmentTubes(segments: ArrayLike<number>, radius: number, sides = 6): THREE.BufferGeometry {
  const count = Math.floor(segments.length / 6);
  const verts = new Float32Array(count * sides * 2 * 3);
  const norms = new Float32Array(count * sides * 2 * 3);
  const index: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let s = 0; s < count; s++) {
    a.set(segments[s * 6], segments[s * 6 + 1], segments[s * 6 + 2]);
    b.set(segments[s * 6 + 3], segments[s * 6 + 4], segments[s * 6 + 5]);
    dir.subVectors(b, a).normalize();
    u.set(Math.abs(dir.y) < 0.9 ? 0 : 1, Math.abs(dir.y) < 0.9 ? 1 : 0, 0).cross(dir).normalize();
    v.crossVectors(dir, u);
    for (let k = 0; k < sides; k++) {
      const t = (k / sides) * TAU;
      n.copy(u).multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t));
      for (let e = 0; e < 2; e++) {
        const o = ((s * sides + k) * 2 + e) * 3;
        const p = e === 0 ? a : b;
        verts[o] = p.x + n.x * radius;
        verts[o + 1] = p.y + n.y * radius;
        verts[o + 2] = p.z + n.z * radius;
        norms[o] = n.x;
        norms[o + 1] = n.y;
        norms[o + 2] = n.z;
      }
      const i0 = (s * sides + k) * 2;
      const i1 = (s * sides + ((k + 1) % sides)) * 2;
      index.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norms, 3));
  out.setIndex(index);
  return out;
}

/** Unique points (x, y, z, …), merging copies closer than `eps`: joints for a wire structure. */
export function uniquePoints(points: ArrayLike<number>, eps = 1e-4): THREE.Vector3[] {
  const seen = new Map<string, THREE.Vector3>();
  const q = (x: number) => Math.round(x / eps);
  for (let i = 0; i + 2 < points.length; i += 3) {
    const key = `${q(points[i])},${q(points[i + 1])},${q(points[i + 2])}`;
    if (!seen.has(key)) seen.set(key, new THREE.Vector3(points[i], points[i + 1], points[i + 2]));
  }
  return [...seen.values()];
}

/** Paint per-vertex colours from a function of the vertex index. */
export function paintVertices(geometry: THREE.BufferGeometry, color: (i: number) => THREE.Color) {
  const count = geometry.attributes.position.count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const c = color(i);
    data[i * 3] = c.r;
    data[i * 3 + 1] = c.g;
    data[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
}

/** Instanced spheres at the given points: joints for wire structures. */
export function joints(points: THREE.Vector3[], radius: number, material: THREE.Material, detail = 12): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(radius, detail, Math.max(6, detail >> 1)), material, Math.max(1, points.length));
  const m = new THREE.Matrix4();
  points.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  mesh.count = points.length;
  return mesh;
}
