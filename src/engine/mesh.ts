import * as THREE from 'three';
import { onContextRestored } from './gl/restore';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createNoise, type Noise } from './noise';
import { textOutlines, type TextSpec } from './text';
import { createRng, type Rng } from './rng';
import type { EngineContext, Frame, Generator, GeneratorCaps, PaletteSpec, ParamSchema, ParamValues } from './types';

export { THREE };

/** What `setup` and `update` receive: the frame plus seeded helpers and the palette as Three.js colours. */
export interface MeshFrame extends Frame {
  /** Seeded; restarted for every `setup` and every `update`, so results are repeatable. */
  rng: Rng;
  noise: Noise;
  /** Palette colours in Three.js's linear working space, ready for materials and lights. */
  colors: THREE.Color[];
  /** Colour along the palette gradient, 0..1, in linear working space. */
  ramp(t: number): THREE.Color;
  /** An angle in radians that makes `cycles` whole turns per loop: use it for motion that loops exactly. */
  turn(cycles?: number, offset?: number): number;
  /** width / height of the artwork. */
  aspect: number;
}

export interface GridWireOptions {
  /** How many grid cells along the geometry's u and v texture directions. */
  cells: [number, number];
  /** Line width in thousandths of the artwork's short side (like `u_unit`), so exports match the preview. */
  width: number;
  color: THREE.ColorRepresentation;
  opacity?: number;
}

export interface MeshKit {
  THREE: typeof THREE;
  /**
   * A soft, neutral studio environment for reflections (`scene.environment = kit.environment()`).
   * Shared and owned by the engine: never dispose it.
   */
  environment(): THREE.Texture;
  /**
   * A material that draws grid lines along the surface's texture coordinates: a clean quad wireframe
   * for parametric surfaces. Use it on a second mesh sharing the geometry. Unlike `LineSegments`,
   * the lines scale with the artwork and render identically in tiled exports.
   */
  gridWire(opts: GridWireOptions): THREE.ShaderMaterial;
  /**
   * The visible edges of a geometry as thin tubes (radius in scene units): a wire sculpture that
   * catches light. `angle` is the crease angle in degrees that counts as an edge.
   */
  edgeTubes(geometry: THREE.BufferGeometry, radius: number, angle?: number, sides?: number): THREE.BufferGeometry;
  /**
   * Letter outlines as Three.js shapes, ready for `ExtrudeGeometry` (3D lettering) or `ShapeGeometry`.
   * Laid out as on the artwork, centred on the origin with y up; the artwork's width becomes `width` scene units.
   */
  textShapes(spec: TextSpec, aspect: number, width: number): THREE.Shape[];
}

export interface MeshScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  /** Pose everything for this frame. Animate only through `f.phase` / `f.turn()` so the loop is exact. */
  update(f: MeshFrame): void;
  /** Free anything not reachable from `scene` (render targets, shared geometry). Scene contents are freed for you. */
  dispose?(): void;
}

export interface MeshDef {
  id: string;
  name: string;
  params: ParamSchema;
  palette?: PaletteSpec;
  caps?: Partial<GeneratorCaps>;
  /** Build the scene. Called once, and again when the seed or a parameter in `rebuild` changes. */
  setup(kit: MeshKit, f: MeshFrame): MeshScene;
  /** Parameters whose change needs a fresh `setup` (counts, detail, shape type). Others go through `update`. */
  rebuild?: string[];
  /** Run `setup` again when the palette changes (for colours baked into geometry). Otherwise apply colours in `update`. */
  rebuildOnPalette?: boolean;
  /** Tone mapping applied when the linear render is turned into the picture. Default 'aces'. */
  toneMapping?: 'aces' | 'neutral' | 'none' | ((p: ParamValues) => 'aces' | 'neutral' | 'none');
  /** Brightness multiplier before tone mapping. Default 1. */
  exposure?: number | ((p: ParamValues) => number);
  /** Multisample anti-aliasing samples. Default 4. */
  samples?: number;
}

/* ---------------------------------------------------------- shared renderer */

interface Shared {
  renderer: THREE.WebGLRenderer;
  env: THREE.Texture | null;
  /** GPU objects the engine itself keeps (environment map and its helpers), for the leak check. */
  base: { geometries: number; textures: number };
}
const shared = new WeakMap<WebGL2RenderingContext, Shared>();

function sharedFor(gl: WebGL2RenderingContext): Shared {
  let s = shared.get(gl);
  if (!s) {
    const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas as HTMLCanvasElement, context: gl, antialias: false });
    renderer.autoClear = true;
    renderer.setPixelRatio(1);
    // Lights with castShadow = true cast soft shadows; nothing is spent on scenes that use none.
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    s = { renderer, env: null, base: { geometries: 0, textures: 0 } };
    shared.set(gl, s);
    warmUp(s);
  }
  return s;
}

/**
 * Create the GPU objects Three.js keeps for the life of the renderer (the environment map, and
 * lookup textures made the first time a physical material is drawn), then record them as the
 * baseline, so the leak check counts only what layers create.
 */
function warmUp(s: Shared) {
  const { renderer } = s;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  s.env = pmrem.fromScene(room, 0.04).texture;
  disposeScene(room);
  pmrem.dispose();

  const scene = new THREE.Scene();
  scene.environment = s.env;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshPhysicalMaterial({ transmission: 0.5, iridescence: 0.5, clearcoat: 1, sheen: 1 }));
  scene.add(mesh, new THREE.DirectionalLight());
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10);
  camera.position.z = 3;
  renderer.resetState();
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.resetState();
  disposeScene(scene, s.env);
  rt.dispose();
  s.base = { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
}

/** Live Three.js GPU objects for a context. QA uses it to check that layers free what they create. */
export function meshMemory(gl: WebGL2RenderingContext): { geometries: number; textures: number } {
  const s = shared.get(gl);
  if (!s) return { geometries: 0, textures: 0 };
  // The shared environment map is engine-owned and expected to stay.
  const m = s.renderer.info.memory;
  return { geometries: m.geometries - s.base.geometries, textures: m.textures - s.base.textures };
}

/** Forget the Three.js renderer for a context (after the context was lost and restored). */
export function resetMeshRenderer(gl: WebGL2RenderingContext) {
  const s = shared.get(gl);
  if (!s) return;
  s.env?.dispose();
  s.renderer.dispose();
  shared.delete(gl);
}
onContextRestored(resetMeshRenderer);

/** Free every geometry, material and texture in a scene, except the shared environment. */
export function disposeScene(root: THREE.Object3D, keep?: THREE.Texture | null) {
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of materials) {
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) textures.add(value);
      const uniforms = (m as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const u of Object.values(uniforms)) if (u?.value instanceof THREE.Texture) textures.add(u.value);
      m.dispose();
    }
  });
  const scene = root as THREE.Scene;
  if (scene.background instanceof THREE.Texture) textures.add(scene.background);
  if (scene.environment instanceof THREE.Texture) textures.add(scene.environment);
  for (const t of textures) if (t !== keep) t.dispose();
}

/* ------------------------------------------------------------------- frames */

export function meshFrame(frame: Frame): MeshFrame {
  const stops = frame.palette?.stops ?? [];
  const colors = (stops.length ? stops.map((s) => s.color) : ['#ffffff']).map((hex) => new THREE.Color(hex));
  const sorted = [...stops].sort((a, b) => a.pos - b.pos);
  return {
    ...frame,
    rng: createRng(frame.seed || 1),
    noise: createNoise(frame.seed || 1),
    colors,
    ramp(t) {
      if (sorted.length === 0) return new THREE.Color(1, 1, 1);
      const x = Math.min(1, Math.max(0, t));
      let k = 0;
      while (k < sorted.length - 2 && x > sorted[k + 1].pos) k++;
      const a = sorted[k];
      const b = sorted[Math.min(k + 1, sorted.length - 1)];
      const span = b.pos - a.pos;
      const f = span > 1e-6 ? Math.min(1, Math.max(0, (x - a.pos) / span)) : 0;
      return new THREE.Color(a.color).lerp(new THREE.Color(b.color), f);
    },
    turn: (cycles = 1, offset = 0) => Math.PI * 2 * (Math.round(cycles) * frame.phase) + offset,
    aspect: frame.width / frame.height,
  };
}

/** Turns Three.js's linear, unclamped render into the picture: exposure, tone mapping, sRGB, premultiplied. */
const PRESENT_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform float u_exposure;
uniform int u_tone;
out vec4 fragColor;

vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
// Khronos PBR Neutral: keeps hues and saturated colours truer than ACES.
vec3 neutral(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= offset;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < 0.8) return c;
  float d = 0.2;
  float np = 1.0 - d * d / (peak + d - 0.8);
  c *= np / peak;
  float g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
  return mix(c, vec3(np), g);
}
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

void main() {
  vec4 c = texelFetch(u_tex, ivec2(gl_FragCoord.xy), 0);
  float a = clamp(c.a, 0.0, 1.0);
  vec3 rgb = (a > 0.0 ? c.rgb / a : vec3(0.0)) * u_exposure;
  if (u_tone == 0) rgb = aces(rgb);
  else if (u_tone == 1) rgb = neutral(rgb);
  else rgb = clamp(rgb, 0.0, 1.0);
  fragColor = vec4(toSrgb(rgb) * a, a);
}`;

const pick = <T,>(v: T | ((p: ParamValues) => T), p: ParamValues): T => (typeof v === 'function' ? (v as (p: ParamValues) => T)(p) : v);

const GRID_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GRID_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform vec2 uCells;
uniform float uWidth;
uniform float uLineScale;
varying vec2 vUv;
void main() {
  vec2 g = vUv * uCells;
  vec2 d = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-5));
  float w = 0.5 * uWidth * uLineScale;
  float a = 1.0 - smoothstep(w - 0.5, w + 0.5, min(d.x, d.y));
  if (a <= 0.001) discard;
  gl_FragColor = vec4(uColor, a * uOpacity);
}`;

/** Cylinders along the edges of a geometry, merged into one geometry. */
function buildEdgeTubes(geometry: THREE.BufferGeometry, radius: number, angle = 20, sides = 6): THREE.BufferGeometry {
  const edges = new THREE.EdgesGeometry(geometry, angle);
  const pos = edges.attributes.position;
  const segs = pos.count / 2;
  const verts = new Float32Array(segs * sides * 2 * 3);
  const norms = new Float32Array(segs * sides * 2 * 3);
  const index: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let s = 0; s < segs; s++) {
    a.fromBufferAttribute(pos, s * 2);
    b.fromBufferAttribute(pos, s * 2 + 1);
    dir.subVectors(b, a).normalize();
    u.set(Math.abs(dir.y) < 0.9 ? 0 : 1, Math.abs(dir.y) < 0.9 ? 1 : 0, 0).cross(dir).normalize();
    v.crossVectors(dir, u);
    for (let k = 0; k < sides; k++) {
      const t = (k / sides) * Math.PI * 2;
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
  edges.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norms, 3));
  out.setIndex(index);
  return out;
}

/**
 * Build a renderer from a Three.js scene. It shares the engine's WebGL context: the scene is drawn
 * into an offscreen buffer (linear, high range), then tone-mapped into the layer.
 * Large exports render in tiles through the camera's view offset.
 */
export function defineMesh(def: MeshDef): Generator {
  const rebuildKeys = def.rebuild ?? [];
  return {
    id: def.id,
    name: def.name,
    kind: 'mesh',
    params: def.params,
    palette: def.palette,
    caps: { loop: 'exact', tile: 'free', exports: [], ...def.caps },
    source: `${def.setup.toString()}\n${String(def.toneMapping ?? '')}\n${String(def.exposure ?? '')}`,
    create(ctx: EngineContext) {
      const gl = ctx.gl;
      const present = ctx.program(PRESENT_FRAG);
      const s = sharedFor(gl);
      // Creating the shared renderer may have drawn with the context.
      ctx.restoreState();
      // Thousandths of the artwork's short side, in output pixels: set before every render.
      const lineScale = { value: 1 };
      const kit: MeshKit = {
        THREE,
        environment() {
          return s.env!;
        },
        gridWire(opts) {
          return new THREE.ShaderMaterial({
            vertexShader: GRID_VERT,
            fragmentShader: GRID_FRAG,
            uniforms: {
              uColor: { value: new THREE.Color(opts.color) },
              uOpacity: { value: opts.opacity ?? 1 },
              uCells: { value: new THREE.Vector2(opts.cells[0], opts.cells[1]) },
              uWidth: { value: opts.width },
              uLineScale: lineScale,
            },
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
        },
        edgeTubes: buildEdgeTubes,
        textShapes(spec, aspect, width) {
          const loops = textOutlines(spec, aspect);
          const scale = width / aspect;
          const toVec = (pts: number[]) => {
            const out: THREE.Vector2[] = [];
            for (let i = 0; i < pts.length; i += 2) out.push(new THREE.Vector2((pts[i] - 0.5) * aspect * scale, (0.5 - pts[i + 1]) * scale));
            return out;
          };
          const shapes = new Map<number, THREE.Shape>();
          loops.forEach((loop, i) => {
            if (!loop.hole) shapes.set(i, new THREE.Shape(toVec(loop.points)));
          });
          loops.forEach((loop) => {
            if (loop.hole && shapes.has(loop.parent)) shapes.get(loop.parent)!.holes.push(new THREE.Path(toVec(loop.points)));
          });
          return [...shapes.values()];
        },
      };

      let built: MeshScene | null = null;
      let builtKey = '';
      let rt: THREE.WebGLRenderTarget | null = null;

      const keyFor = (frame: Frame) =>
        [frame.seed, ...rebuildKeys.map((k) => JSON.stringify(frame.params[k])), def.rebuildOnPalette ? JSON.stringify(frame.palette) : ''].join('|');

      const teardown = () => {
        if (!built) return;
        disposeScene(built.scene, s.env);
        built.dispose?.();
        built = null;
      };

      return {
        render(frame, target) {
          const mf = meshFrame(frame);
          lineScale.value = Math.min(frame.width, frame.height) / 1000;
          const { renderer } = s;
          renderer.resetState();
          try {
            const key = keyFor(frame);
            if (!built || key !== builtKey) {
              teardown();
              built = def.setup(kit, mf);
              builtKey = key;
            }
            const w = target.width;
            const h = target.height;
            const samples = def.samples ?? 4;
            if (!rt || rt.width !== w || rt.height !== h) {
              rt?.dispose();
              rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: true });
            }
            built.update({ ...mf, rng: createRng(frame.seed || 1) });

            const cam = built.camera;
            const full = frame.tile.w !== frame.width || frame.tile.h !== frame.height;
            if (cam instanceof THREE.PerspectiveCamera) cam.aspect = mf.aspect;
            if (full) cam.setViewOffset(frame.width, frame.height, frame.tile.x, frame.tile.y, frame.tile.w, frame.tile.h);
            else cam.clearViewOffset();
            cam.updateProjectionMatrix();

            renderer.setRenderTarget(rt);
            renderer.setClearColor(0x000000, 0);
            renderer.render(built.scene, cam);
            renderer.setRenderTarget(null);
          } finally {
            renderer.resetState();
            ctx.restoreState();
          }

          const texture = (s.renderer.properties.get(rt!.texture) as { __webglTexture?: WebGLTexture }).__webglTexture ?? null;
          ctx.bind(target);
          present.use();
          present.tex('u_tex', 0, texture);
          present.f('u_exposure', pick(def.exposure ?? 1, frame.params));
          const tone = pick(def.toneMapping ?? 'aces', frame.params);
          present.i('u_tone', tone === 'aces' ? 0 : tone === 'neutral' ? 1 : 2);
          ctx.drawFullscreen();
        },
        dispose() {
          teardown();
          rt?.dispose();
          rt = null;
        },
      };
    },
  };
}
