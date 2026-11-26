import { COLOR, FOOTER, HEADER, NOISE } from './glsl/chunks';
import { RAYMARCH, SDF } from './glsl/raymarch';
import type { Program } from './gl/gl';
import { createBinder, uniformDecls } from './shader';
import { STEP_RATE, type EngineContext, type Frame, type Generator, type PaletteSpec, type ParamSchema, type Target } from './types';

/**
 * The shader playground: renderers whose GLSL lives on the layer and can be edited in the app.
 *
 *  - image:    write `vec4 mainImage(vec2 uv, vec2 fragCoord)`.
 *  - effect:   the same, reading the layers beneath with `backdrop(uv)`.
 *  - feedback: write `vec4 update(vec2 uv)` (runs 60 times a second, reading the last state with
 *              `prev(uv)`) and `vec4 mainImage(...)` (turns the state into the picture, also with `prev`).
 *  - vertex:   write `vec3 displace(vec3 p)` (moves points of a flat grid, x and z in -1..1) and
 *              `vec3 surface(vec3 p)` (sRGB colour at a displaced point). The engine lights and draws it.
 *
 * Every mode has the standard uniforms and helpers, the SDF shapes, four sliders `u_a`…`u_d` (named by
 * comments such as `// @a Flame height`) and `u_speed`. `#include "raymarch"` after a `map` function
 * adds the raymarching helpers.
 */
export type PlaygroundMode = 'image' | 'effect' | 'feedback' | 'vertex';

const CONTROLS: ParamSchema = {
  a: { type: 'float', label: 'Control A', group: 'shape', hint: 'Read in the code as u_a. Name it with a comment: // @a Size', default: 0.5, min: 0, max: 1, step: 0.005, rand: [0.2, 0.8] },
  b: { type: 'float', label: 'Control B', group: 'shape', hint: 'Read in the code as u_b. Name it with a comment: // @b Detail', default: 0.5, min: 0, max: 1, step: 0.005, rand: [0.2, 0.8] },
  c: { type: 'float', label: 'Control C', group: 'shape', hint: 'Read in the code as u_c.', default: 0.5, min: 0, max: 1, step: 0.005, rand: [0.2, 0.8] },
  d: { type: 'float', label: 'Control D', group: 'shape', hint: 'Read in the code as u_d.', default: 0.5, min: 0, max: 1, step: 0.005, rand: [0.2, 0.8] },
  speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'u_speed in the code. Use cyc(rate * u_speed) so motion loops exactly.', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
};

const PALETTE: PaletteSpec = { mode: 'ramp', min: 2, max: 12, default: ['#0b1026', '#4b2bd6', '#ff4fa3', '#ffc36b', '#fff4d6'] };

/** Feedback pragmas: `// @steps N` runs update() N times per 1/60 s step, `// @warmup N` runs N steps after a restart. */
export function feedbackPragmas(code: string): { steps: number; warmup: number } {
  const num = (name: string, max: number) => {
    const m = new RegExp(`^[ \\t]*//[ \\t]*@${name}[ \\t]+(\\d+)`, 'm').exec(code);
    return m ? Math.min(max, Math.max(0, Number(m[1]))) : 0;
  };
  return { steps: Math.max(1, num('steps', 32)), warmup: num('warmup', 600) };
}

/** Slider names written in the code as `// @a Label`. */
export function controlLabels(code: string): Partial<Record<'a' | 'b' | 'c' | 'd', string>> {
  const out: Partial<Record<'a' | 'b' | 'c' | 'd', string>> = {};
  for (const m of code.matchAll(/^[ \t]*\/\/[ \t]*@([abcd])[ \t]+(.+?)[ \t]*$/gm)) out[m[1] as 'a'] = m[2].slice(0, 40);
  return out;
}

export const PLAYGROUND_HELP = [
  'uv: 0..1 from the top-left. fragCoord: artwork pixels.',
  'u_time, u_phase (time ÷ length), u_duration, u_seed, u_unit, u_pointer, u_resolution',
  'u_a, u_b, u_c, u_d: the four sliders (0..1). u_speed: the speed slider.',
  'cyc(rate): whole cycles per loop, for motion that loops: sin(TAU * cyc(0.1 * u_speed) * u_phase)',
  'ramp(t): the palette. u_colors[i], u_colorCount: its colours.',
  'Noise: vnoise, gnoise, fbm, loopNoise, loopFbm, hash11, hash21, hash22',
  'Colour: toLinear, toSrgb, luma, vibrance, rot(angle). Shapes: sdSphere, sdBox, opSmoothUnion…',
  'Effect mode: backdrop(uv). Feedback mode: prev(uv), u_texel, u_stepIndex; // @steps 8 and // @warmup 100 speed it up.',
  '#include "raymarch" after your map() adds march, calcNormal, softShadow, cameraRay, studioEnv.',
];

/* ------------------------------------------------------------ assembly */

interface Assembled {
  source: string;
  /** Line in `source` (1-based) → line in the user's code, or 0 for engine lines. */
  lineMap: number[];
}

/** Insert the user's code between engine-provided text, expanding `#include "raymarch"`. */
function assemble(prefix: string, code: string, suffix: string): Assembled {
  const lines: string[] = [];
  const map: number[] = [];
  for (const l of prefix.split('\n')) {
    lines.push(l);
    map.push(0);
  }
  code.split('\n').forEach((l, i) => {
    if (/^\s*#include\s+"raymarch"\s*$/.test(l)) {
      for (const r of RAYMARCH.split('\n')) {
        lines.push(r);
        map.push(0);
      }
    } else {
      lines.push(l);
      map.push(i + 1);
    }
  });
  for (const l of suffix.split('\n')) {
    lines.push(l);
    map.push(0);
  }
  return { source: lines.join('\n'), lineMap: [0, ...map] };
}

/** Rewrite compiler messages to point at the user's own line numbers. */
function readableLog(log: string, a: Assembled, label: string): string {
  const out: string[] = [];
  for (const raw of log.split('\n')) {
    const msg = raw.trim();
    if (!msg) continue;
    const m = /^(?:ERROR|WARNING):\s*\d+:(\d+):\s*(.*)$/.exec(msg);
    if (!m) {
      out.push(msg);
      continue;
    }
    const user = a.lineMap[Number(m[1])] ?? 0;
    out.push(user ? `Line ${user}: ${m[2]}` : `${label}: ${m[2]}`);
  }
  return out.slice(0, 6).join('\n') || 'The shader did not compile.';
}

const COMMON_PREFIX = (params: ParamSchema, extra = '') => [HEADER, uniformDecls(params), extra, COLOR, NOISE, SDF].join('\n');

/** The complete fragment shader of an image-mode playground layer (its own code or the template), for code export. */
export function playgroundImageSource(gen: Generator, code: string | null | undefined): string | null {
  if (gen.playground?.mode !== 'image') return null;
  return assemble(COMMON_PREFIX(gen.params), code ?? gen.playground.template, FOOTER).source;
}

const FEEDBACK_EXTRA = /* glsl */ `
uniform sampler2D u_prev;
uniform vec2 u_simSize;
uniform vec2 u_texel;
uniform int u_stepIndex;   // iterations since the restart, warm-up included
uniform float u_dt;        // seconds per step
// The state from the previous step at uv (0..1 from the top-left).
vec4 prev(vec2 uv) { return texture(u_prev, vec2(uv.x, 1.0 - uv.y)); }
`;

const UPDATE_FOOTER = /* glsl */ `
void main() {
  vec2 uv = vec2(gl_FragCoord.x, u_simSize.y - gl_FragCoord.y) / u_simSize;
  fragColor = update(uv);
}
`;

const VERTEX_EXTRA = /* glsl */ `
in vec2 a_grid;
uniform mat4 u_viewProj;
out vec3 v_normal;
out vec3 v_color;
out vec3 v_world;
`;

const VERTEX_FOOTER = /* glsl */ `
void main() {
  vec3 p = vec3(a_grid.x, 0.0, a_grid.y);
  vec3 q = displace(p);
  float e = 2.0 / 256.0;
  vec3 qx = displace(p + vec3(e, 0.0, 0.0));
  vec3 qz = displace(p + vec3(0.0, 0.0, e));
  v_normal = normalize(cross(qz - q, qx - q));
  v_color = surface(q);
  v_world = q;
  gl_Position = u_viewProj * vec4(q, 1.0);
}
`;

const VERTEX_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 v_normal;
in vec3 v_color;
in vec3 v_world;
uniform vec3 u_eye;
uniform vec3 u_bg;
out vec4 fragColor;
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec3 n = normalize(v_normal);
  vec3 v = normalize(u_eye - v_world);
  if (dot(n, v) < 0.0) n = -n;
  vec3 l = normalize(vec3(-0.5, 0.9, 0.4));
  vec3 base = toLinear(clamp(v_color, 0.0, 1.0));
  float diff = max(dot(n, l), 0.0);
  float spec = pow(max(dot(reflect(-l, n), v), 0.0), 40.0);
  vec3 col = base * (0.22 + 0.85 * diff) + 0.25 * spec;
  // Fade into the background with distance, so the grid's far edge does not end abruptly.
  float fog = smoothstep(2.6, 5.2, length(u_eye - v_world));
  col = mix(col, toLinear(u_bg), fog);
  fragColor = vec4(toSrgb(col), 1.0);
}`;

const BLIT_DOWN = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform float u_scale;
out vec4 fragColor;
void main() {
  // Average the supersampled pixels that make up this output pixel.
  int s = int(u_scale);
  ivec2 base = ivec2(gl_FragCoord.xy) * s;
  vec4 c = vec4(0.0);
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { if (x < s && y < s) c += texelFetch(u_tex, base + ivec2(x, y), 0); }
  fragColor = c / float(s * s);
}`;

/* -------------------------------------------------------------- matrices */

function perspective(fovY: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

function lookAt(eye: number[], target: number[]): Float32Array {
  const z = norm([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = norm(cross([0, 1, 0], z));
  const y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

function multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return out;
}
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: number[]) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/* ------------------------------------------------------------ generators */

/** Compiles the layer's code when it changes; keeps drawing the last version that worked. */
class CodeCache {
  private current = '';
  private good: Program[] | null = null;
  constructor(
    private ctx: EngineContext,
    private build: (code: string) => { frag: Assembled; vert?: Assembled; label: string }[],
  ) {}

  programs(frame: Frame, fallback: string): Program[] | null {
    const code = frame.code ?? fallback;
    if (code === this.current) return this.good;
    this.current = code;
    const parts = this.build(code);
    const made: Program[] = [];
    try {
      for (const part of parts) {
        const fragLog = this.ctx.compileLog('fragment', part.frag.source);
        if (fragLog) throw new Error(readableLog(fragLog, part.frag, part.label));
        if (part.vert) {
          const vertLog = this.ctx.compileLog('vertex', part.vert.source);
          if (vertLog) throw new Error(readableLog(vertLog, part.vert, part.label));
        }
        made.push(this.ctx.createProgram(part.frag.source, part.vert?.source));
      }
    } catch (e) {
      made.forEach((p) => this.ctx.destroyProgram(p));
      frame.report?.(e instanceof Error ? e.message : String(e));
      return this.good;
    }
    this.free();
    this.good = made;
    frame.report?.(null);
    return made;
  }

  free() {
    this.good?.forEach((p) => this.ctx.destroyProgram(p));
    this.good = null;
  }

  dispose() {
    this.free();
    this.current = '';
  }
}

const TEMPLATES: Record<PlaygroundMode, string> = {
  image: `// @a Rings
// @b Warp
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float t = TAU * cyc(0.1 * u_speed) * u_phase;
  float warp = loopFbm(p * 2.0, 0.6 * u_speed * u_duration * 0.1, 3) * u_b;
  float rings = sin(length(p) * (6.0 + 30.0 * u_a) - t + warp * 4.0);
  return vec4(ramp(0.5 + 0.5 * rings), 1.0);
}
`,
  effect: `// @a Strength
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 offset = vec2(sin(uv.y * 40.0 + TAU * cyc(0.2 * u_speed) * u_phase), 0.0) * 0.01 * u_a;
  return backdrop(uv + offset);
}
`,
  feedback: `// @a Spread
// update() runs 60 times a second and reads the last state with prev(uv).
vec4 update(vec2 uv) {
  vec4 s = (prev(uv + vec2(u_texel.x, 0.0)) + prev(uv - vec2(u_texel.x, 0.0)) + prev(uv + vec2(0.0, u_texel.y)) + prev(uv - vec2(0.0, u_texel.y))) * 0.25;
  float spot = smoothstep(0.03, 0.0, length((uv - u_pointer) * aspect()));
  return vec4(max(s.rgb * (0.985 + 0.01 * u_a), spot), 1.0);
}
// mainImage() turns the state into the picture.
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  return vec4(ramp(clamp(prev(uv).r * 1.5, 0.0, 1.0)), 1.0);
}
`,
  vertex: `// @a Height
// @b Waves
// displace() moves each point of a flat grid (x and z from -1 to 1).
vec3 displace(vec3 p) {
  float t = TAU * cyc(0.1 * u_speed) * u_phase;
  float h = sin(p.x * (2.0 + 6.0 * u_b) + t) * cos(p.z * (2.0 + 6.0 * u_b) - t);
  return vec3(p.x, h * 0.35 * u_a, p.z);
}
// surface() gives the colour at a displaced point.
vec3 surface(vec3 p) {
  return ramp(0.5 + p.y * 1.4);
}
`,
};

export interface PlaygroundOptions {
  mode: PlaygroundMode;
  /** Starting code for new layers. Defaults to a simple example for the mode. */
  template?: string;
}

/** Build a playground renderer. Entries pass their own starting code through `LayerRecipe.code`. */
export function definePlayground(id: string, name: string, opts: PlaygroundOptions): Generator {
  const mode = opts.mode;
  const template = opts.template ?? TEMPLATES[mode];
  const params: ParamSchema =
    mode === 'vertex'
      ? {
          background: { type: 'color', label: 'Background', group: 'color', default: '#0b0c12' },
          ...CONTROLS,
          orbit: { type: 'float', label: 'Camera orbit', group: 'motion', default: 0.5, min: 0, max: 3, rand: [0.2, 1] },
          tilt: { type: 'float', label: 'Camera height', group: 'shape', default: 0.45, min: 0.05, max: 1, rand: [0.3, 0.6] },
        }
      : mode === 'feedback'
        ? {
            ...CONTROLS,
            detail: {
              type: 'select',
              label: 'Detail',
              group: 'render',
              hint: 'Size of the state grid. Changing it restarts.',
              default: '384',
              animatable: false,
              options: [
                { value: '192', label: 'Low' },
                { value: '384', label: 'Medium' },
                { value: '640', label: 'High' },
              ],
            },
          }
        : CONTROLS;

  return {
    id,
    name,
    kind: mode === 'effect' ? 'effect' : mode === 'feedback' ? 'sim' : 'shader',
    params,
    palette: PALETTE,
    playground: { mode, template },
    caps: {
      loop: mode === 'feedback' ? 'none' : 'exact',
      // Effects may read neighbours; feedback and vertex scenes are drawn whole.
      tile: mode === 'image' ? 'free' : 'none',
      backdrop: mode === 'effect',
      stateful: mode === 'feedback',
      exports: mode === 'image' ? ['glsl'] : [],
    },
    source: `playground:${mode}:${template}`,
    create(ctx: EngineContext) {
      const bind = createBinder(params);

      if (mode === 'image' || mode === 'effect') {
        const cache = new CodeCache(ctx, (code) => [{ frag: assemble(COMMON_PREFIX(params), code, FOOTER), label: 'Shader' }]);
        return {
          render(frame, target) {
            const programs = cache.programs(frame, template);
            if (!programs) return;
            programs[0].use();
            bind(programs[0], frame, target, ctx);
            ctx.drawFullscreen();
          },
          dispose: () => cache.dispose(),
        };
      }

      if (mode === 'feedback') {
        const cache = new CodeCache(ctx, (code) => [
          { frag: assemble(COMMON_PREFIX(params, FEEDBACK_EXTRA), code, UPDATE_FOOTER), label: 'update()' },
          { frag: assemble(COMMON_PREFIX(params, FEEDBACK_EXTRA), code, FOOTER), label: 'mainImage()' },
        ]);
        let state: { front: Target; back: Target } | null = null;
        let sizeKey = '';
        // Iterations since the restart, warm-up included: code may set up its start on u_stepIndex == 0.
        let iter = 0;
        // Simulation steps since the restart (warm-up runs at time 0). update() sees time = simStep / 60,
        // so results do not depend on how many steps are run per frame.
        let simStep = 0;
        const sizeFor = (frame: Frame) => {
          const g = Number(frame.params.detail ?? 384);
          const aspect = frame.width / frame.height;
          return aspect >= 1 ? [Math.round(g * aspect), g] : [g, Math.round(g / aspect)];
        };
        const free = () => {
          if (!state) return;
          ctx.deleteTarget(state.front);
          ctx.deleteTarget(state.back);
          state = null;
        };
        /** Run `n` steps of update(), each `// @steps` iterations long. Warm-up steps do not advance the clock. */
        const iterate = (n: number, frame: Frame, advanceClock: boolean) => {
          const programs = cache.programs(frame, template);
          if (!programs || !state) return;
          const [w, h] = sizeFor(frame);
          const { steps } = feedbackPragmas(frame.code ?? template);
          for (let i = 0; i < n; i++) {
            for (let k = 0; k < steps; k++) {
              ctx.bind(state.back);
              bindState(programs[0], frame, state.back, w, h);
              ctx.drawFullscreen();
              [state.front, state.back] = [state.back, state.front];
              iter++;
            }
            if (advanceClock) simStep++;
          }
        };
        const bindState = (p: Program, frame: Frame, target: Target, w: number, h: number) => {
          p.use();
          bind(p, frame, target, ctx, simStep / STEP_RATE);
          p.v2('u_simSize', w, h);
          p.v2('u_texel', 1 / w, 1 / h);
          p.i('u_stepIndex', iter);
          p.f('u_dt', 1 / STEP_RATE);
          p.tex('u_prev', 2, state!.front.tex);
        };
        return {
          stale: (frame) => sizeFor(frame).join('x') !== sizeKey,
          reset(frame) {
            const [w, h] = sizeFor(frame);
            if (`${w}x${h}` !== sizeKey) {
              free();
              sizeKey = `${w}x${h}`;
              state = { front: ctx.createTarget(w, h, { format: 'rgba16f' }), back: ctx.createTarget(w, h, { format: 'rgba16f' }) };
            }
            ctx.bind(state!.front);
            ctx.clear(0, 0, 0, 0);
            ctx.bind(state!.back);
            ctx.clear(0, 0, 0, 0);
            iter = 0;
            simStep = 0;
            const { warmup } = feedbackPragmas(frame.code ?? template);
            if (warmup > 0) iterate(warmup, frame, false);
          },
          step(n, frame) {
            iterate(n, frame, true);
          },
          render(frame, target) {
            const programs = cache.programs(frame, template);
            if (!programs || !state) return;
            const [w, h] = sizeFor(frame);
            ctx.bind(target);
            bindState(programs[1], frame, target, w, h);
            programs[1].f('u_time', frame.time);
            programs[1].f('u_phase', frame.phase);
            ctx.drawFullscreen();
          },
          dispose() {
            free();
            cache.dispose();
          },
        };
      }

      // Vertex mode: a 256 × 256 grid, depth-tested, drawn at twice the size and averaged down.
      const gl = ctx.gl;
      const N = 256;
      const grid = new Float32Array(N * N * 6 * 2);
      let k = 0;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const x0 = (i / N) * 2 - 1;
          const x1 = ((i + 1) / N) * 2 - 1;
          const z0 = (j / N) * 2 - 1;
          const z1 = ((j + 1) / N) * 2 - 1;
          grid.set([x0, z0, x1, z0, x0, z1, x1, z0, x1, z1, x0, z1], k);
          k += 12;
        }
      }
      const vao = gl.createVertexArray()!;
      const buffer = gl.createBuffer()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);

      const down = ctx.program(BLIT_DOWN);
      const cache = new CodeCache(ctx, (code) => {
        const vert = assemble(COMMON_PREFIX(params, VERTEX_EXTRA), code, VERTEX_FOOTER);
        return [{ frag: { source: VERTEX_FRAG, lineMap: [] }, vert, label: 'Vertex shader' }];
      });
      let fbo: { target: Target; depth: WebGLRenderbuffer; w: number; h: number } | null = null;
      const freeFbo = () => {
        if (!fbo) return;
        ctx.deleteTarget(fbo.target);
        gl.deleteRenderbuffer(fbo.depth);
        fbo = null;
      };

      return {
        render(frame, target) {
          const programs = cache.programs(frame, template);
          if (!programs) return;
          const scale = Math.max(1, Math.min(2, Math.floor(4096 / Math.max(target.width, target.height))));
          const w = target.width * scale;
          const h = target.height * scale;
          if (!fbo || fbo.w !== w || fbo.h !== h) {
            freeFbo();
            const t = ctx.createTarget(w, h, { filter: 'nearest' });
            const depth = gl.createRenderbuffer()!;
            gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
            gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
            gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
            fbo = { target: t, depth, w, h };
          }
          const p = frame.params;
          const angle = Math.PI * 2 * Math.round(Number(p.orbit ?? 0.5) * frame.duration * 0.05) * frame.phase + 0.7;
          const height = 0.4 + 2.2 * Number(p.tilt ?? 0.45);
          const eye = [3 * Math.sin(angle), height, 3 * Math.cos(angle)];
          const viewProj = multiply(perspective(0.62, frame.width / frame.height, 0.1, 20), lookAt(eye, [0, 0, 0]));
          const bgHex = String(p.background ?? '#0b0c12');
          const bg = [1, 3, 5].map((i) => parseInt(bgHex.slice(i, i + 2), 16) / 255);
          const lin = bg.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));

          ctx.bind(fbo!.target);
          gl.clearColor(bg[0], bg[1], bg[2], 1);
          gl.clearDepth(1);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          gl.enable(gl.DEPTH_TEST);
          const prog = programs[0];
          prog.use();
          bind(prog, frame, target, ctx);
          const loc = gl.getUniformLocation(prog.handle, 'u_viewProj');
          if (loc) gl.uniformMatrix4fv(loc, false, viewProj);
          prog.v3('u_eye', eye[0], eye[1], eye[2]);
          prog.v3('u_bg', lin[0], lin[1], lin[2]);
          gl.bindVertexArray(vao);
          gl.drawArrays(gl.TRIANGLES, 0, N * N * 6);
          gl.bindVertexArray(null);
          gl.disable(gl.DEPTH_TEST);

          ctx.bind(target);
          down.use();
          down.tex('u_tex', 0, fbo!.target.tex);
          down.f('u_scale', scale);
          ctx.drawFullscreen();
        },
        dispose() {
          freeFbo();
          cache.dispose();
          gl.deleteVertexArray(vao);
          gl.deleteBuffer(buffer);
        },
      };
    },
  };
}
