import { hexToRgb } from './color';
import { createNoise, type Noise } from './noise';
import { createRng, type Rng } from './rng';
import {
  STEP_RATE,
  type EngineContext,
  type Frame,
  type Generator,
  type GeneratorCaps,
  type PaletteSpec,
  type ParamSchema,
  type ParamValues,
  type Target,
  type Vec2,
} from './types';

export const MAX_PARTICLES = 60000;
const MAX_SEGMENTS = 40000;
const STRIDE = 8;

/** Particle state as flat arrays (fast to loop over). The world is x: 0..aspect, y: 0..1, y down. */
export interface Particles {
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  /** Seconds since this particle was (re)spawned. */
  age: Float32Array;
  /** Seconds it lives. Use `Infinity` for immortal particles. */
  life: Float32Array;
  /** Radius as a fraction of the artwork height (0.01 = 1%). */
  size: Float32Array;
  /** Position along the palette, 0..1. */
  tone: Float32Array;
  alpha: Float32Array;
  /** Four spare channels for a renderer's own data (home position, phase, charge…). */
  a: Float32Array;
  b: Float32Array;
  c: Float32Array;
  d: Float32Array;
}

export interface ParticleCtx {
  p: Particles;
  params: ParamValues;
  /** Seeded; continues across steps so respawns stay repeatable. */
  rng: Rng;
  noise: Noise;
  /** Width of the world (height is 1). */
  aspect: number;
  /** Seconds of simulation since the reset. */
  time: number;
  /** Seconds per step. */
  dt: number;
  step: number;
  /** time / duration. */
  phase: number;
  duration: number;
  /** Pointer in world coordinates. Live preview only: exports use the centre. */
  pointer: Vec2;
  /** Scratch space for the renderer (a cached grid, a list of targets…). Emptied on reset. */
  state: Record<string, unknown>;
  /** Give particle `i` a fresh start by calling the renderer's `init` for it. */
  respawn(i: number): void;
  /** Add a line for this frame. Only inside `lines`. Width is a fraction of the artwork height. */
  line(x1: number, y1: number, x2: number, y2: number, width: number, tone: number, alpha: number): void;
}

export interface ParticleLook {
  /**
   * How much of the previous picture survives each step: 0 draws only the current positions,
   * 0.9 leaves short tails, 0.99 long ones, 1 never fades (the particles paint the picture).
   */
  trail: number;
  /** `add` makes overlapping particles glow brighter; `normal` covers. */
  blend: 'add' | 'normal';
  sprite: 'soft' | 'hard' | 'glow';
  /** Stretch each sprite along its velocity by this many seconds of travel. */
  streak?: number;
  /** Fill behind the particles, or null to leave the layer transparent. */
  background: string | null;
}

export interface ParticlesDef {
  id: string;
  name: string;
  params: ParamSchema;
  palette?: PaletteSpec;
  caps?: Partial<GeneratorCaps>;
  /** How many particles. Changing it restarts the system. */
  count(p: ParamValues): number;
  /** Set every field of particle `i`. Called for all particles at reset and again by `respawn`. */
  init(ctx: ParticleCtx, i: number): void;
  /** Advance every particle by one step. */
  update(ctx: ParticleCtx): void;
  /** Optional: add lines (links between particles, springs, arrows) with `ctx.line`. */
  lines?(ctx: ParticleCtx): void;
  look(p: ParamValues): ParticleLook;
  /** Steps run right after a reset, so the first frame already shows a developed picture. */
  warmup?: number | ((p: ParamValues) => number);
}

const SPRITE_VERT = /* glsl */ `#version 300 es
layout(location = 0) in vec4 a_pos;   // x, y, size, tone
layout(location = 1) in vec4 a_ext;   // alpha, vx, vy, unused
uniform vec2 u_world;
uniform float u_streak;
out vec2 v_uv;
out float v_tone;
out float v_alpha;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vec2 offset = corner * a_pos.z;
  if (u_streak > 0.0) {
    float speed = length(a_ext.yz);
    vec2 dir = speed > 1e-6 ? a_ext.yz / speed : vec2(1.0, 0.0);
    offset = dir * corner.x * (a_pos.z + speed * u_streak) + vec2(-dir.y, dir.x) * corner.y * a_pos.z;
  }
  vec2 p = (a_pos.xy + offset) / u_world;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  v_uv = corner;
  v_tone = a_pos.w;
  v_alpha = a_ext.x;
}`;

const SPRITE_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_ramp;
uniform int u_sprite;
in vec2 v_uv;
in float v_tone;
in float v_alpha;
out vec4 fragColor;
void main() {
  float r = length(v_uv);
  float a;
  if (u_sprite == 0) { a = smoothstep(1.0, 0.0, r); a *= a; }
  else if (u_sprite == 1) a = 1.0 - smoothstep(1.0 - 1.5 * fwidth(r), 1.0, r);
  else a = exp(-r * r * 4.5) * (1.0 - smoothstep(0.75, 1.0, r));
  a *= v_alpha;
  vec3 col = texture(u_ramp, vec2(clamp(v_tone, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0, 0.5)).rgb;
  fragColor = vec4(col * a, a);
}`;

const LINE_VERT = /* glsl */ `#version 300 es
layout(location = 0) in vec4 a_ends;  // x1, y1, x2, y2
layout(location = 1) in vec4 a_ext;   // width, tone, alpha, unused
uniform vec2 u_world;
out float v_across;
out float v_tone;
out float v_alpha;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vec2 d = a_ends.zw - a_ends.xy;
  float len = max(length(d), 1e-6);
  vec2 n = vec2(-d.y, d.x) / len;
  vec2 p = (mix(a_ends.xy, a_ends.zw, corner.x) + n * (corner.y - 0.5) * a_ext.x) / u_world;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  v_across = corner.y * 2.0 - 1.0;
  v_tone = a_ext.y;
  v_alpha = a_ext.z;
}`;

const LINE_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_ramp;
in float v_across;
in float v_tone;
in float v_alpha;
out vec4 fragColor;
void main() {
  float a = (1.0 - smoothstep(0.55, 1.0, abs(v_across))) * v_alpha;
  vec3 col = texture(u_ramp, vec2(clamp(v_tone, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0, 0.5)).rgb;
  fragColor = vec4(col * a, a);
}`;

/** Multiplies what is already in the target by `u_keep` (drawn with blendFunc(ZERO, SRC_ALPHA)). */
const FADE_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform float u_keep;
out vec4 fragColor;
void main() { fragColor = vec4(0.0, 0.0, 0.0, u_keep); }`;

const PRESENT_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec4 u_bg;       // premultiplied
uniform bool u_add;
out vec4 fragColor;
void main() {
  vec4 c = max(texelFetch(u_tex, ivec2(gl_FragCoord.xy), 0), 0.0);
  float a = clamp(u_add ? max(c.a, max(c.r, max(c.g, c.b))) : c.a, 0.0, 1.0);
  vec3 rgb = min(c.rgb, vec3(1.0));
  fragColor = vec4(rgb + u_bg.rgb * (1.0 - a), a + u_bg.a * (1.0 - a));
}`;

function allocate(count: number): Particles {
  const f = () => new Float32Array(count);
  return { count, x: f(), y: f(), vx: f(), vy: f(), age: f(), life: f(), size: f(), tone: f(), alpha: f(), a: f(), b: f(), c: f(), d: f() };
}

/**
 * Build a particle system: positions are advanced in JavaScript in fixed steps and drawn as
 * instanced sprites on the GPU. With a trail, each step is painted onto a persistent buffer.
 */
export function defineParticles(def: ParticlesDef): Generator {
  return {
    id: def.id,
    name: def.name,
    kind: 'particles',
    params: def.params,
    palette: def.palette,
    caps: { loop: 'none', tile: 'none', stateful: true, exports: [], ...def.caps },
    source: `${def.init.toString()}\n${def.update.toString()}\n${def.lines?.toString() ?? ''}\n${def.look.toString()}`,
    create(ctx: EngineContext) {
      const gl = ctx.gl;
      const sprites = ctx.program(SPRITE_FRAG, SPRITE_VERT);
      const lineProgram = ctx.program(LINE_FRAG, LINE_VERT);
      const fade = ctx.program(FADE_FRAG);
      const present = ctx.program(PRESENT_FRAG);

      const makeVao = () => {
        const vao = gl.createVertexArray()!;
        const buffer = gl.createBuffer()!;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        for (let i = 0; i < 2; i++) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
          gl.vertexAttribDivisor(i, 1);
        }
        gl.bindVertexArray(null);
        return { vao, buffer };
      };
      const spriteGeo = makeVao();
      const lineGeo = makeVao();

      let p: Particles | null = null;
      let instanceData = new Float32Array(0);
      let lineData = new Float32Array(1024 * STRIDE);
      let lineCount = 0;
      let rng = createRng(1);
      let noise = createNoise(1);
      let step = 0;
      let acc: Target | null = null;
      let key = '';
      let pctx: ParticleCtx | null = null;

      const keyFor = (frame: Frame) => {
        const look = def.look(frame.params);
        const count = Math.max(1, Math.min(MAX_PARTICLES, Math.round(def.count(frame.params))));
        // A trail is painted at the output size, so a different size needs a fresh run.
        const size = look.trail > 0 ? `${frame.tile.w}x${frame.tile.h}` : (frame.width / frame.height).toFixed(4);
        return `${count}|${size}|${look.trail > 0 ? 'trail' : 'direct'}`;
      };

      const makeCtx = (frame: Frame): ParticleCtx => {
        const aspect = frame.width / frame.height;
        const c: ParticleCtx = {
          p: p!,
          params: frame.params,
          rng,
          noise,
          aspect,
          time: step / STEP_RATE,
          dt: 1 / STEP_RATE,
          step,
          phase: step / STEP_RATE / frame.duration,
          duration: frame.duration,
          pointer: [frame.pointer[0] * aspect, frame.pointer[1]],
          state: {},
          respawn: (i) => {
            def.init(c, i);
            p!.age[i] = 0;
          },
          line: (x1, y1, x2, y2, width, tone, alpha) => {
            if (lineCount >= MAX_SEGMENTS) return;
            if ((lineCount + 1) * STRIDE > lineData.length) {
              const grown = new Float32Array(lineData.length * 2);
              grown.set(lineData);
              lineData = grown;
            }
            const o = lineCount++ * STRIDE;
            lineData[o] = x1;
            lineData[o + 1] = y1;
            lineData[o + 2] = x2;
            lineData[o + 3] = y2;
            lineData[o + 4] = width;
            lineData[o + 5] = tone;
            lineData[o + 6] = alpha;
          },
        };
        return c;
      };

      const refresh = (frame: Frame) => {
        const c = pctx!;
        c.params = frame.params;
        c.time = step / STEP_RATE;
        c.step = step;
        c.phase = c.time / frame.duration;
        c.duration = frame.duration;
        c.pointer[0] = frame.pointer[0] * c.aspect;
        c.pointer[1] = frame.pointer[1];
      };

      /** Draw lines then sprites into whatever target is bound. */
      const draw = (frame: Frame, look: ParticleLook) => {
        if (!p || !frame.palette) return;
        const aspect = frame.width / frame.height;
        gl.enable(gl.BLEND);
        if (look.blend === 'add') gl.blendFunc(gl.ONE, gl.ONE);
        else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const ramp = ctx.rampTexture(frame.palette);

        if (def.lines) {
          lineCount = 0;
          def.lines(pctx!);
          if (lineCount > 0) {
            lineProgram.use();
            lineProgram.v2('u_world', aspect, 1);
            lineProgram.tex('u_ramp', 0, ramp);
            gl.bindVertexArray(lineGeo.vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, lineGeo.buffer);
            gl.bufferData(gl.ARRAY_BUFFER, lineData.subarray(0, lineCount * STRIDE), gl.DYNAMIC_DRAW);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lineCount);
          }
        }

        const n = p.count;
        for (let i = 0; i < n; i++) {
          const o = i * STRIDE;
          instanceData[o] = p.x[i];
          instanceData[o + 1] = p.y[i];
          instanceData[o + 2] = p.size[i];
          instanceData[o + 3] = p.tone[i];
          instanceData[o + 4] = p.alpha[i];
          instanceData[o + 5] = p.vx[i];
          instanceData[o + 6] = p.vy[i];
        }
        sprites.use();
        sprites.v2('u_world', aspect, 1);
        sprites.f('u_streak', look.streak ?? 0);
        sprites.i('u_sprite', look.sprite === 'soft' ? 0 : look.sprite === 'hard' ? 1 : 2);
        sprites.tex('u_ramp', 0, ramp);
        gl.bindVertexArray(spriteGeo.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, spriteGeo.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, instanceData, gl.DYNAMIC_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
      };

      const paintStep = (frame: Frame, look: ParticleLook) => {
        if (!acc) return;
        ctx.bind(acc);
        if (look.trail < 1) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
          fade.use();
          fade.f('u_keep', Math.max(0, look.trail));
          ctx.drawFullscreen();
          gl.disable(gl.BLEND);
        }
        draw(frame, look);
      };

      return {
        stale(frame) {
          return keyFor(frame) !== key;
        },
        reset(frame) {
          key = keyFor(frame);
          const look = def.look(frame.params);
          const count = Math.max(1, Math.min(MAX_PARTICLES, Math.round(def.count(frame.params))));
          if (!p || p.count !== count) {
            p = allocate(count);
            instanceData = new Float32Array(count * STRIDE);
          }
          rng = createRng(frame.seed || 1);
          noise = createNoise(frame.seed || 1);
          step = 0;
          pctx = makeCtx(frame);
          for (let i = 0; i < count; i++) {
            p.age[i] = 0;
            p.life[i] = Infinity;
            p.alpha[i] = 1;
            p.size[i] = 0.004;
            p.tone[i] = 0;
            p.vx[i] = 0;
            p.vy[i] = 0;
            p.a[i] = p.b[i] = p.c[i] = p.d[i] = 0;
            def.init(pctx, i);
          }
          if (acc && (look.trail <= 0 || acc.width !== frame.tile.w || acc.height !== frame.tile.h)) {
            ctx.deleteTarget(acc);
            acc = null;
          }
          if (look.trail > 0) {
            acc ??= ctx.createTarget(frame.tile.w, frame.tile.h, { format: 'rgba16f', filter: 'nearest' });
            ctx.bind(acc);
            ctx.clear(0, 0, 0, 0);
            paintStep(frame, look);
          }
          const warm = Math.max(0, Math.round(typeof def.warmup === 'function' ? def.warmup(frame.params) : (def.warmup ?? 0)));
          if (warm > 0) this.step!(warm, frame);
        },
        step(n, frame) {
          if (!p || !pctx) return;
          const look = def.look(frame.params);
          for (let k = 0; k < n; k++) {
            step++;
            refresh(frame);
            def.update(pctx);
            const { age, count } = p;
            const dt = pctx.dt;
            for (let i = 0; i < count; i++) age[i] += dt;
            if (look.trail > 0) paintStep(frame, look);
          }
        },
        render(frame, target) {
          if (!p || !pctx) return;
          const look = def.look(frame.params);
          const bg = look.background ? hexToRgb(look.background) : null;
          ctx.bind(target);
          if (look.trail > 0 && acc) {
            present.use();
            present.tex('u_tex', 0, acc.tex);
            present.v4('u_bg', bg ? bg[0] : 0, bg ? bg[1] : 0, bg ? bg[2] : 0, bg ? 1 : 0);
            present.i('u_add', look.blend === 'add' ? 1 : 0);
            ctx.drawFullscreen();
          } else {
            if (bg) ctx.clear(bg[0], bg[1], bg[2], 1);
            refresh(frame);
            draw(frame, look);
          }
        },
        dispose() {
          if (acc) ctx.deleteTarget(acc);
          acc = null;
          gl.deleteVertexArray(spriteGeo.vao);
          gl.deleteBuffer(spriteGeo.buffer);
          gl.deleteVertexArray(lineGeo.vao);
          gl.deleteBuffer(lineGeo.buffer);
          p = null;
        },
      };
    },
  };
}

/* ----------------------------------------------------------------- helpers */

/** Keep a particle inside the world by wrapping it to the opposite edge. */
export function wrap(p: Particles, i: number, aspect: number, margin = 0.02) {
  if (p.x[i] < -margin) p.x[i] += aspect + 2 * margin;
  else if (p.x[i] > aspect + margin) p.x[i] -= aspect + 2 * margin;
  if (p.y[i] < -margin) p.y[i] += 1 + 2 * margin;
  else if (p.y[i] > 1 + margin) p.y[i] -= 1 + 2 * margin;
}

/** Keep a particle inside the world by bouncing it off the edges. `bounce` is the speed kept (0..1). */
export function bounce(p: Particles, i: number, aspect: number, bounceKeep = 0.8) {
  if (p.x[i] < 0) {
    p.x[i] = -p.x[i];
    p.vx[i] = Math.abs(p.vx[i]) * bounceKeep;
  } else if (p.x[i] > aspect) {
    p.x[i] = 2 * aspect - p.x[i];
    p.vx[i] = -Math.abs(p.vx[i]) * bounceKeep;
  }
  if (p.y[i] < 0) {
    p.y[i] = -p.y[i];
    p.vy[i] = Math.abs(p.vy[i]) * bounceKeep;
  } else if (p.y[i] > 1) {
    p.y[i] = 2 - p.y[i];
    p.vy[i] = -Math.abs(p.vy[i]) * bounceKeep;
  }
}

/**
 * A coarse grid of flow directions, sampled with bilinear blending. Filling a small grid once per
 * step and sampling it per particle is far cheaper than evaluating noise for every particle.
 */
export class FlowGrid {
  readonly cols: number;
  readonly rows: number;
  private vx: Float32Array;
  private vy: Float32Array;
  constructor(
    private aspect: number,
    rows = 36,
  ) {
    this.rows = rows;
    this.cols = Math.max(2, Math.round(rows * aspect));
    this.vx = new Float32Array((this.cols + 1) * (this.rows + 1));
    this.vy = new Float32Array((this.cols + 1) * (this.rows + 1));
  }
  /** Fill every node from a function of world position. */
  fill(fn: (x: number, y: number, out: [number, number]) => void) {
    const out: [number, number] = [0, 0];
    for (let j = 0; j <= this.rows; j++) {
      for (let i = 0; i <= this.cols; i++) {
        fn((i / this.cols) * this.aspect, j / this.rows, out);
        const k = j * (this.cols + 1) + i;
        this.vx[k] = out[0];
        this.vy[k] = out[1];
      }
    }
  }
  sample(x: number, y: number, out: [number, number]): [number, number] {
    const fx = Math.min(this.cols - 1e-4, Math.max(0, (x / this.aspect) * this.cols));
    const fy = Math.min(this.rows - 1e-4, Math.max(0, y * this.rows));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const w = this.cols + 1;
    const k = j * w + i;
    out[0] = (this.vx[k] * (1 - u) + this.vx[k + 1] * u) * (1 - v) + (this.vx[k + w] * (1 - u) + this.vx[k + w + 1] * u) * v;
    out[1] = (this.vy[k] * (1 - u) + this.vy[k + 1] * u) * (1 - v) + (this.vy[k + w] * (1 - u) + this.vy[k + w + 1] * u) * v;
    return out;
  }
}
