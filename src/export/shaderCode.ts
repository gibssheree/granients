import { hexToRgb, rgbToOklab, sortedStops } from '@/engine/color';
import { hasLayerTransform, hasMotion } from '@/engine/motion';
import { resolveParams } from '@/engine/params';
import { playgroundImageSource } from '@/engine/playground';
import { MAX_COLORS, MAX_POINTS, type Generator, type Layer, type ParamDef, type ParamValue, type Vec2 } from '@/engine/types';

/**
 * A shader layer as standalone code. The layer's settings and palette become constants, so the
 * shader needs only its size, the time and (optionally) the pointer:
 *
 *   uniform vec2 u_resolution;  // drawing size in pixels
 *   uniform float u_time;       // seconds; the loop repeats every `duration`
 *   uniform vec2 u_pointer;     // 0..1 from the top-left
 *   uniform vec2 u_pointerVel;  // pointer movement per second
 */
export interface ShaderCode {
  /** GLSL ES 3.00 fragment shader (WebGL2), complete with `#version`. */
  glsl: string;
  /** A Three.js module that draws it as a full-screen background. */
  three: string;
  /** A single self-contained HTML page. */
  html: string;
  /** Loop length in seconds. */
  duration: number;
  notes: string[];
}

export type ShaderCodeResult = { ok: true; code: ShaderCode } | { ok: false; reason: string };

/** GLSL float literal. */
const f = (v: number) => {
  const s = Number(v.toFixed(6)).toString();
  return /[.e]/.test(s) ? s : `${s}.0`;
};
const v2 = (p: Vec2) => `vec2(${f(p[0])}, ${f(p[1])})`;
const v3 = (c: [number, number, number]) => `vec3(${f(c[0])}, ${f(c[1])}, ${f(c[2])})`;

function constFor(name: string, def: ParamDef, value: ParamValue): string {
  const u = `u_${name}`;
  switch (def.type) {
    case 'float':
      return `const float ${u} = ${f(value as number)};`;
    case 'angle':
      return `const float ${u} = ${f(((value as number) * Math.PI) / 180)}; // ${Math.round(value as number)}°`;
    case 'int':
      return `const int ${u} = ${Math.round(value as number)};`;
    case 'bool':
      return `const bool ${u} = ${value ? 'true' : 'false'};`;
    case 'select': {
      const i = Math.max(0, def.options.findIndex((o) => o.value === value));
      return `const int ${u} = ${i}; // ${def.options[i]?.label ?? value}`;
    }
    case 'point':
      return `const vec2 ${u} = ${v2(value as Vec2)};`;
    case 'color':
      return `const vec3 ${u} = ${v3(hexToRgb(value as string))}; // ${value}`;
    case 'points': {
      const list = (value as Vec2[]).slice(0, MAX_POINTS);
      const items = Array.from({ length: MAX_POINTS }, (_, i) => (list[i] ? v2(list[i]) : 'vec2(0.0)'));
      return `const vec2 ${u}[${MAX_POINTS}] = vec2[${MAX_POINTS}](${items.join(', ')});\nconst int ${u}Count = ${list.length};`;
    }
    case 'text':
      return '';
  }
}

/** The palette, interpolated in OKLab exactly as the studio's palette ramp. */
function rampGlsl(layer: Layer): string {
  const stops = layer.palette ? sortedStops(layer.palette) : [];
  if (stops.length === 0) return 'vec3 ramp(float t) { return vec3(1.0); }';
  const n = stops.length;
  const labs = stops.map((s) => rgbToOklab(hexToRgb(s.color)));
  return `// Palette: ${stops.map((s) => `${s.color} at ${Math.round(s.pos * 100)}%`).join(', ')}
const int RAMP_N = ${n};
const vec3 RAMP_LAB[${n}] = vec3[${n}](${labs.map((l) => v3(l)).join(', ')});
const float RAMP_POS[${n}] = float[${n}](${stops.map((s) => f(s.pos)).join(', ')});
vec3 oklabToSrgb(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.291485548 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  vec3 lin = clamp(vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s), 0.0, 1.0);
  return mix(lin * 12.92, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), lin));
}
vec3 ramp(float t) {
  t = clamp(t, 0.0, 1.0);
  if (t <= RAMP_POS[0]) return oklabToSrgb(RAMP_LAB[0]);
  for (int i = 0; i < RAMP_N - 1; i++) {
    if (t <= RAMP_POS[i + 1]) {
      float span = RAMP_POS[i + 1] - RAMP_POS[i];
      return oklabToSrgb(mix(RAMP_LAB[i], RAMP_LAB[i + 1], span > 1e-6 ? (t - RAMP_POS[i]) / span : 0.0));
    }
  }
  return oklabToSrgb(RAMP_LAB[RAMP_N - 1]);
}`;
}

/** The shader source a layer renders with, or why it cannot be exported. */
function layerSource(layer: Layer, gen: Generator): { source: string } | { reason: string } {
  if (gen.playground) {
    const source = playgroundImageSource(gen, layer.code);
    return source ? { source } : { reason: 'Only image shaders from the shader playground can be exported as code; effects, feedback and vertex scenes need the studio’s renderer.' };
  }
  if (gen.kind !== 'shader' || !gen.caps.exports?.includes('glsl') || !gen.source) return { reason: `${layer.name} is not drawn by a single fragment shader, so there is no shader code to export. Export an image or a video instead.` };
  if (gen.source.includes('/* --- */')) return { reason: `${layer.name} is drawn in several passes (for glow or blur), which a single shader file cannot hold.` };
  const samplers = [...gen.source.matchAll(/uniform sampler2D (u_\w+)/g)].map((m) => m[1]).filter((n) => n !== 'u_ramp' && n !== 'u_backdrop');
  if (samplers.length) return { reason: `${layer.name} draws text into a texture, which a single shader file cannot hold.` };
  return { source: gen.source };
}

/** Swap the studio's uniforms for constants and helpers that need nothing from the host. */
function standalone(source: string, layer: Layer, gen: Generator, duration: number): string {
  const values = resolveParams(layer, gen);
  const colors = (layer.palette?.stops ?? []).slice(0, MAX_COLORS).map((s) => hexToRgb(s.color));
  const header: Record<string, string> = {
    u_tileOffset: 'const vec2 u_tileOffset = vec2(0.0);',
    u_targetSize: '#define u_targetSize u_resolution',
    u_phase: '#define u_phase (u_time / u_duration)',
    u_duration: `const float u_duration = ${f(duration)}; // seconds per loop`,
    u_seed: `const float u_seed = ${f((layer.seed % 65536) / 64)};`,
    u_unit: '#define u_unit (min(u_resolution.x, u_resolution.y) / 1000.0)',
    u_quality: 'const float u_quality = 1.0; // 0.5 draft, 1 balanced, 2 high',
    u_ramp: '',
    u_colors: `const vec3 u_colors[${MAX_COLORS}] = vec3[${MAX_COLORS}](${Array.from({ length: MAX_COLORS }, (_, i) => (colors[i] ? v3(colors[i]) : 'vec3(0.0)')).join(', ')});`,
    u_colorCount: `const int u_colorCount = ${colors.length};`,
  };
  const params = new Map(Object.entries(gen.params).map(([name, def]) => [`u_${name}`, constFor(name, def, values[name] ?? def.default)]));
  const lines = source.split('\n').flatMap((line) => {
    const m = /^uniform\s+\w+\s+(u_\w+)/.exec(line);
    if (m) {
      const name = m[1];
      if (name in header) return header[name] ? [header[name]] : [];
      if (params.has(name)) return [params.get(name)!];
      const base = name.endsWith('Count') ? name.slice(0, -5) : '';
      if (base && params.has(base)) return []; // declared together with its points array
    }
    return [line];
  });
  return lines.join('\n').replace(/^vec3 ramp\(float t\) \{.*\}$/m, rampGlsl(layer));
}

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

function htmlPage(title: string, glsl: string, duration: number, background: string): string {
  const safeTitle = title.replace(/[<&>"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
  html, body { margin: 0; height: 100%; background: ${background}; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
<canvas id="art"></canvas>
<script type="x-shader/x-fragment" id="frag">
${glsl.replace(/<\/script/gi, '<\\/script')}
</script>
<script>
// Exported from Granients Studio (granients.art/studio). Loops every ${f(duration)} s.
const canvas = document.getElementById('art');
const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
if (!gl) throw new Error('This browser does not support WebGL2.');
const VERTEX = ${JSON.stringify(VERTEX)};
function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const program = gl.createProgram();
gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
gl.attachShader(program, compile(gl.FRAGMENT_SHADER, document.getElementById('frag').textContent.trim()));
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
gl.useProgram(program);
gl.bindVertexArray(gl.createVertexArray());
const u = (name) => gl.getUniformLocation(program, name);
const uRes = u('u_resolution'), uTime = u('u_time'), uPointer = u('u_pointer'), uPointerVel = u('u_pointerVel');

const DURATION = ${f(duration)};
const pointer = [0.5, 0.5], target = [0.5, 0.5], velocity = [0, 0];
addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  target[0] = (e.clientX - r.left) / r.width;
  target[1] = (e.clientY - r.top) / r.height;
});

const start = performance.now();
let last = start;
function frame(now) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const dt = Math.max(1e-3, (now - last) / 1000);
  last = now;
  for (let i = 0; i < 2; i++) { velocity[i] = (target[i] - pointer[i]) / dt; pointer[i] = target[i]; }
  gl.viewport(0, 0, w, h);
  gl.uniform2f(uRes, w, h);
  gl.uniform1f(uTime, ((now - start) / 1000) % DURATION);
  gl.uniform2f(uPointer, pointer[0], pointer[1]);
  gl.uniform2f(uPointerVel, velocity[0], velocity[1]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
</body>
</html>
`;
}

function threeModule(glsl: string, duration: number): string {
  // RawShaderMaterial adds its own #version line.
  const body = glsl.replace(/^#version 300 es\n/, '');
  return `import * as THREE from 'three';

// Exported from Granients Studio (granients.art/studio). Loops every ${f(duration)} s.
// Usage: scene.add(background.mesh); then call background.update(renderer, seconds) every frame.
const fragmentShader = /* glsl */ \`${body.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\`;

const material = new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  vertexShader: /* glsl */ \`in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }\`,
  fragmentShader,
  uniforms: {
    u_resolution: { value: new THREE.Vector2(1, 1) },
    u_time: { value: 0 },
    u_pointer: { value: new THREE.Vector2(0.5, 0.5) },
    u_pointerVel: { value: new THREE.Vector2(0, 0) },
  },
  depthTest: false,
  depthWrite: false,
});

const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
mesh.frustumCulled = false;
mesh.renderOrder = -1;

export const background = {
  mesh,
  material,
  /** Call before rendering. \`seconds\` is any running time; the animation loops by itself. */
  update(renderer, seconds) {
    renderer.getDrawingBufferSize(material.uniforms.u_resolution.value);
    material.uniforms.u_time.value = seconds % ${f(duration)};
  },
  /** Pointer position from 0..1, top-left origin. */
  setPointer(x, y) {
    material.uniforms.u_pointer.value.set(x, y);
  },
};
`;
}

/** Standalone code for one shader layer, or the reason it has none. */
export function shaderCode(layer: Layer, gen: Generator, project: { name: string; timeline: { duration: number }; canvas: { background: string; transparent: boolean } }): ShaderCodeResult {
  const found = layerSource(layer, gen);
  if ('reason' in found) return { ok: false, reason: found.reason };
  const duration = Math.max(0.001, project.timeline.duration);
  const glsl = `${standalone(found.source, layer, gen, duration)}\n`;
  const notes: string[] = ['Exports this one layer at its current settings. Layers above or below it, blend modes and adjustments are not included.'];
  const animated = Object.keys(layer.motion ?? {}).filter((k) => !k.startsWith('tf:') && hasMotion(layer.motion![k]));
  if (animated.length) notes.push(`Keyframes and motion on ${animated.map((k) => gen.params[k]?.label ?? k).join(', ')} are not included: those values are fixed at their base setting. The shader’s own movement is kept.`);
  if (hasLayerTransform(layer)) notes.push('Moving, scaling, tilting, colour shift and pointer effects from the layer’s shared controls are not included.');
  if (gen.kind === 'shader' && /u_pointer/.test(found.source.replace(/uniform vec2 u_pointer(Vel)?;[^\n]*/g, ''))) notes.push('Responds to the pointer through u_pointer, which the HTML page and Three.js module update for you.');
  return {
    ok: true,
    code: {
      glsl,
      three: threeModule(glsl, duration),
      html: htmlPage(`${project.name} — ${layer.name}`, glsl, duration, project.canvas.transparent ? 'transparent' : project.canvas.background),
      duration,
      notes,
    },
  };
}
