import { COLOR, FOOTER, HEADER, NOISE } from './glsl/chunks';
import { createBinder, paramNameProblem, uniformDecls } from './shader';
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
  type TargetOptions,
} from './types';

export interface SimPass {
  /** Buffer this pass writes. It reads the previous contents of every buffer, including this one. */
  to: string;
  /** GLSL defining `vec4 simulate(vec2 uv)`. */
  frag: string;
  /** Run the pass this many times in a row (for example a pressure solve). */
  repeat?: number | ((p: ParamValues) => number);
}

export interface SimDef {
  id: string;
  name: string;
  params: ParamSchema;
  palette?: PaletteSpec;
  caps?: Partial<GeneratorCaps>;
  /** Cells along the artwork's short side. Part of the picture, not a quality setting: changing it restarts the simulation. */
  grid: number | ((p: ParamValues) => number);
  /** State buffers. Each is a pair of half-float textures; a pass reads one and writes the other. */
  buffers: Record<string, TargetOptions>;
  /** Per buffer, GLSL defining `vec4 init(vec2 uv)`. Buffers without one start at zero. */
  init?: Record<string, string>;
  /** Run in order on every step. */
  passes: SimPass[];
  /** Single iterations of the passes run right after a reset (substeps are not applied), so the first frame is already developed. */
  warmup?: number;
  /** Simulation steps per 1/60 s tick. Default 1. */
  substeps?: number | ((p: ParamValues) => number);
  /** GLSL shared by every pass and the display shader. */
  common?: string;
  /** GLSL defining `vec4 mainImage(vec2 uv, vec2 fragCoord)`: turns the state into the picture. */
  display: string;
}

/**
 * Extra GLSL available in simulation passes and the display shader.
 * Coordinates are 0..1 from the top-left, the same as everywhere else; always read buffers with `S`.
 */
const SIM_HEADER = /* glsl */ `
uniform vec2 u_simSize;    // grid size in cells
uniform vec2 u_texel;      // one cell, in uv
uniform int u_stepIndex;   // steps since the simulation started
uniform float u_dt;        // seconds per step
#define S(buf, p) texture(buf, vec2((p).x, 1.0 - (p).y))
`;

const SIM_FOOTER = /* glsl */ `
void main() {
  vec2 uv = vec2(gl_FragCoord.x, u_targetSize.y - gl_FragCoord.y) / u_targetSize;
  fragColor = simulate(uv);
}
`;

const INIT_FOOTER = /* glsl */ `
void main() {
  vec2 uv = vec2(gl_FragCoord.x, u_targetSize.y - gl_FragCoord.y) / u_targetSize;
  fragColor = init(uv);
}
`;

const pick = <T,>(v: T | ((p: ParamValues) => T), p: ParamValues): T => (typeof v === 'function' ? (v as (p: ParamValues) => T)(p) : v);

/**
 * Build a GPU simulation: state lives in textures and each step is a few shader passes.
 * Runs in fixed steps, so the same seed and parameters always give the same frames.
 */
export function defineSim(def: SimDef): Generator {
  const names = Object.keys(def.buffers);
  const samplers = names.map((n) => `uniform sampler2D u_${n};`).join('\n');
  const head = [HEADER, SIM_HEADER, samplers, uniformDecls(def.params), COLOR, NOISE, def.common ?? ''].join('\n');
  const passSources = def.passes.map((p) => [head, p.frag, SIM_FOOTER].join('\n'));
  const initSources: Record<string, string> = {};
  for (const [name, frag] of Object.entries(def.init ?? {})) initSources[name] = [head, frag, INIT_FOOTER].join('\n');
  const displaySource = [head, def.display, FOOTER].join('\n');
  const problem = paramNameProblem(def.params, names);

  return {
    id: def.id,
    name: def.name,
    kind: 'sim',
    params: def.params,
    palette: def.palette,
    caps: { loop: 'none', tile: 'free', stateful: true, exports: [], ...def.caps },
    source: [displaySource, ...passSources, ...Object.values(initSources)].join('\n/* --- */\n'),
    create(ctx: EngineContext) {
      if (problem) throw new Error(problem);
      const bind = createBinder(def.params);
      const display = ctx.program(displaySource);
      const passes = passSources.map((src) => ctx.program(src));
      const inits: Record<string, ReturnType<EngineContext['program']>> = {};
      for (const [name, src] of Object.entries(initSources)) inits[name] = ctx.program(src);

      let buffers: Record<string, { front: Target; back: Target }> | null = null;
      let sizeKey = '';
      let width = 0;
      let height = 0;
      let stepIndex = 0;

      const gridFor = (frame: Frame) => {
        const g = Math.max(8, Math.round(pick(def.grid, frame.params)));
        const aspect = frame.width / frame.height;
        return aspect >= 1 ? [Math.round(g * aspect), g] : [g, Math.round(g / aspect)];
      };

      const free = () => {
        if (!buffers) return;
        for (const b of Object.values(buffers)) {
          ctx.deleteTarget(b.front);
          ctx.deleteTarget(b.back);
        }
        buffers = null;
      };

      const allocate = (frame: Frame) => {
        const [w, h] = gridFor(frame);
        const key = `${w}x${h}`;
        if (buffers && key === sizeKey) return;
        free();
        width = w;
        height = h;
        sizeKey = key;
        buffers = {};
        for (const name of names) {
          const opts: TargetOptions = { format: 'rgba16f', filter: 'linear', wrap: 'clamp', ...def.buffers[name] };
          buffers[name] = { front: ctx.createTarget(w, h, opts), back: ctx.createTarget(w, h, opts) };
        }
      };

      const bindState = (program: ReturnType<EngineContext['program']>, frame: Frame, target: Target) => {
        program.use();
        bind(program, frame, target, ctx, stepIndex / STEP_RATE);
        program.v2('u_simSize', width, height);
        program.v2('u_texel', 1 / width, 1 / height);
        program.i('u_stepIndex', stepIndex);
        program.f('u_dt', 1 / STEP_RATE);
        names.forEach((name, i) => program.tex(`u_${name}`, 2 + i, buffers![name].front.tex));
      };

      const runPass = (program: ReturnType<EngineContext['program']>, to: string, frame: Frame) => {
        const b = buffers![to];
        ctx.bind(b.back);
        bindState(program, frame, b.back);
        ctx.drawFullscreen();
        [b.front, b.back] = [b.back, b.front];
      };

      const stepOnce = (frame: Frame) => {
        def.passes.forEach((pass, i) => {
          const repeat = Math.max(1, Math.round(pick(pass.repeat ?? 1, frame.params)));
          for (let k = 0; k < repeat; k++) runPass(passes[i], pass.to, frame);
        });
        stepIndex++;
      };

      return {
        stale(frame) {
          const [w, h] = gridFor(frame);
          return `${w}x${h}` !== sizeKey;
        },
        reset(frame) {
          allocate(frame);
          stepIndex = 0;
          for (const name of names) {
            const b = buffers![name];
            if (inits[name]) runPass(inits[name], name, frame);
            else {
              ctx.bind(b.front);
              ctx.clear(0, 0, 0, 0);
            }
            // Both halves start equal, so the first pass never reads garbage.
            ctx.bind(b.back);
            ctx.clear(0, 0, 0, 0);
          }
          const warm = def.warmup ?? 0;
          for (let i = 0; i < warm; i++) stepOnce(frame);
          stepIndex = 0;
        },
        step(n, frame) {
          if (!buffers) return;
          const sub = Math.max(1, Math.round(pick(def.substeps ?? 1, frame.params)));
          for (let i = 0; i < n * sub; i++) stepOnce(frame);
        },
        render(frame, target) {
          if (!buffers) return;
          ctx.bind(target);
          bindState(display, frame, target);
          // The picture uses the artwork clock, not the simulation step, for palette motion and the like.
          display.f('u_time', frame.time);
          display.f('u_phase', frame.phase);
          ctx.drawFullscreen();
        },
        dispose: free,
      };
    },
  };
}
