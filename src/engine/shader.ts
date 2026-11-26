import { COLOR, FOOTER, HEADER, NOISE } from './glsl/chunks';
import { hexToRgb } from './color';
import type { Program } from './gl/gl';
import { drawTextMask, type TextSpec } from './text';
import { fontsVersion } from './vector';
import {
  MAX_COLORS,
  MAX_POINTS,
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

/**
 * An intermediate full-screen pass, rendered before `mainImage` into its own half-float buffer.
 * Use passes for blurs and glows: downsample, blur across, blur down, then combine.
 */
export interface ShaderPass {
  /** Read the result elsewhere with `P(u_<name>, uv)`. */
  name: string;
  /** Buffer size relative to the layer (0.5 = half). Default 1. */
  scale?: number;
  /**
   * GLSL defining `vec4 process(vec2 uv, vec2 fragCoord)`. Output is stored as is: no clamping,
   * no premultiplying. `passTexel()` is one texel of this pass's buffer, in uv units.
   * It may read `backdrop(uv)` and any earlier pass.
   */
  frag: string;
}

export interface ShaderDef {
  id: string;
  name: string;
  /** An effect reads the composite beneath it through `backdrop(uv)`. */
  effect?: boolean;
  params: ParamSchema;
  palette?: PaletteSpec;
  caps?: Partial<GeneratorCaps>;
  /** Optional passes run in order before `frag`. An effect whose passes read neighbouring pixels needs `caps: { tile: 'none' }`. */
  passes?: ShaderPass[];
  /** GLSL shared by every pass and `frag`. */
  common?: string;
  /**
   * Text drawn into textures covering the artwork, read with `textAt(u_<name>, uv)` (0..1 coverage).
   * Each function turns the parameters into what to draw.
   */
  texts?: Record<string, (p: ParamValues) => TextSpec>;
  /**
   * GLSL defining `vec4 mainImage(vec2 uv, vec2 fragCoord)`, returning straight-alpha colour.
   * Every parameter is available as a uniform named `u_<param>`:
   * float/angle -> float (angle in radians), int/select -> int (select = option index),
   * bool -> bool, point -> vec2, color -> vec3, points -> `vec2 u_x[12]` plus `int u_xCount`.
   */
  frag: string;
}

/** Names the engine already uses for its own uniforms (`u_<name>`). A parameter may not reuse one. */
const RESERVED = new Set([
  'resolution', 'tileOffset', 'targetSize', 'time', 'phase', 'duration', 'seed', 'unit', 'quality', 'pointer',
  'ramp', 'colors', 'colorCount', 'backdrop', 'simSize', 'texel', 'stepIndex', 'dt', 'passSize', 'pointerVel',
]);

/** A message if a parameter name collides with a built-in uniform, otherwise null. */
export function paramNameProblem(params: ParamSchema, buffers: string[] = []): string | null {
  for (const name of Object.keys(params)) {
    if (RESERVED.has(name) || buffers.includes(name)) return `Parameter "${name}" clashes with the built-in uniform u_${name}. Rename the parameter.`;
  }
  return null;
}

/** GLSL uniform declarations for a parameter schema. */
export function uniformDecls(params: ParamSchema): string {
  const lines: string[] = [];
  for (const [name, def] of Object.entries(params)) {
    switch (def.type) {
      case 'float':
      case 'angle':
        lines.push(`uniform float u_${name};`);
        break;
      case 'int':
      case 'select':
        lines.push(`uniform int u_${name};`);
        break;
      case 'bool':
        lines.push(`uniform bool u_${name};`);
        break;
      case 'point':
        lines.push(`uniform vec2 u_${name};`);
        break;
      case 'color':
        lines.push(`uniform vec3 u_${name};`);
        break;
      case 'points':
        lines.push(`uniform vec2 u_${name}[${MAX_POINTS}];`, `uniform int u_${name}Count;`);
        break;
    }
  }
  return lines.join('\n');
}

/** Reads a pass buffer at artwork uv. Shared by passes and the final shader. */
const PASS_READ = /* glsl */ `
vec4 P(sampler2D t, vec2 uv) { vec2 l = (uv * u_resolution - u_tileOffset) / u_targetSize; l.y = 1.0 - l.y; return texture(t, l); }
`;

const PASS_FOOTER = /* glsl */ `
uniform vec2 u_passSize;
vec2 passTexel() { return u_targetSize / (u_passSize * u_resolution); }
void main() {
  vec2 local = gl_FragCoord.xy / u_passSize;
  vec2 fragCoord = vec2(u_tileOffset.x + local.x * u_targetSize.x, u_tileOffset.y + (1.0 - local.y) * u_targetSize.y);
  fragColor = process(fragCoord / u_resolution, fragCoord);
}
`;

function passSamplers(def: Pick<ShaderDef, 'passes' | 'texts'>): string {
  const texts = Object.keys(def.texts ?? {});
  return (
    [...(def.passes ?? []).map((p) => p.name), ...texts].map((n) => `uniform sampler2D u_${n};`).join('\n') +
    (def.passes?.length || texts.length ? PASS_READ : '') +
    (texts.length ? TEXT_READ : '')
  );
}

/** Coverage of a text texture at artwork uv (it always spans the whole artwork). */
const TEXT_READ = /* glsl */ `
float textAt(sampler2D t, vec2 uv) { return texture(t, vec2(uv.x, 1.0 - uv.y)).a; }
`;

export function assembleShader(def: Pick<ShaderDef, 'params' | 'frag' | 'passes' | 'common' | 'texts'>): string {
  return [HEADER, uniformDecls(def.params), passSamplers(def), COLOR, NOISE, def.common ?? '', def.frag, FOOTER].join('\n');
}

function assemblePass(def: Pick<ShaderDef, 'params' | 'passes' | 'common' | 'texts'>, pass: ShaderPass): string {
  // process() is declared before main(); the footer declares u_passSize, so passes get passTexel() via a prototype.
  return [HEADER, uniformDecls(def.params), passSamplers(def), COLOR, NOISE, def.common ?? '', 'vec2 passTexel();', pass.frag, PASS_FOOTER].join('\n');
}

/**
 * Returns a function that sets every standard uniform (size, time, seed, palette, pointer) and
 * every parameter uniform on a program. The palette ramp uses texture unit 0 and the backdrop unit 1;
 * renderers with their own textures start at unit 2.
 */
export function createBinder(params: ParamSchema) {
  const paramList = Object.entries(params);
  const colors = new Float32Array(MAX_COLORS * 3);
  const points = new Float32Array(MAX_POINTS * 2);

  return (program: Program, frame: Frame, target: Target, ctx: EngineContext, time = frame.time) => {
    program.v2('u_resolution', frame.width, frame.height);
    program.v2('u_tileOffset', frame.tile.x, frame.tile.y);
    program.v2('u_targetSize', target.width, target.height);
    program.f('u_time', time);
    program.f('u_phase', time / frame.duration);
    program.f('u_duration', frame.duration);
    program.f('u_seed', (frame.seed % 65536) / 64);
    program.f('u_unit', Math.min(frame.width, frame.height) / 1000);
    program.f('u_quality', frame.quality);
    program.v2('u_pointer', frame.pointer[0], frame.pointer[1]);
    const vel = frame.signals?.pointerVelocity ?? [0, 0];
    program.v2('u_pointerVel', vel[0], vel[1]);

    if (frame.palette && frame.palette.stops.length > 0) {
      program.tex('u_ramp', 0, ctx.rampTexture(frame.palette));
      const n = Math.min(frame.palette.stops.length, MAX_COLORS);
      for (let i = 0; i < n; i++) {
        const rgb = hexToRgb(frame.palette.stops[i].color);
        colors[i * 3] = rgb[0];
        colors[i * 3 + 1] = rgb[1];
        colors[i * 3 + 2] = rgb[2];
      }
      program.fv3('u_colors', colors);
      program.i('u_colorCount', n);
    }
    program.tex('u_backdrop', 1, frame.backdrop);

    for (const [name, p] of paramList) {
      const value = frame.params[name] ?? p.default;
      const u = `u_${name}`;
      switch (p.type) {
        case 'float':
          program.f(u, value as number);
          break;
        case 'angle':
          program.f(u, ((value as number) * Math.PI) / 180);
          break;
        case 'int':
          program.i(u, Math.round(value as number));
          break;
        case 'bool':
          program.i(u, value ? 1 : 0);
          break;
        case 'select':
          program.i(u, Math.max(0, p.options.findIndex((o) => o.value === value)));
          break;
        case 'point': {
          const v = value as Vec2;
          program.v2(u, v[0], v[1]);
          break;
        }
        case 'color': {
          const rgb = hexToRgb(value as string);
          program.v3(u, rgb[0], rgb[1], rgb[2]);
          break;
        }
        case 'points': {
          const list = value as Vec2[];
          const n = Math.min(list.length, MAX_POINTS);
          for (let i = 0; i < n; i++) {
            points[i * 2] = list[i][0];
            points[i * 2 + 1] = list[i][1];
          }
          program.fv2(u, points);
          program.i(`${u}Count`, n);
          break;
        }
      }
    }
  };
}

/** Build a stateless fragment-shader renderer. */
export function defineShader(def: ShaderDef): Generator {
  const source = assembleShader(def);
  const passSources = (def.passes ?? []).map((pass) => assemblePass(def, pass));
  const problem = paramNameProblem(def.params, [...(def.passes ?? []).map((p) => p.name), ...Object.keys(def.texts ?? {})]);
  const textNames = Object.keys(def.texts ?? {});

  return {
    id: def.id,
    name: def.name,
    kind: def.effect ? 'effect' : 'shader',
    params: def.params,
    palette: def.palette,
    caps: {
      loop: 'exact',
      tile: 'free',
      backdrop: !!def.effect,
      exports: def.effect ? [] : ['glsl', 'three'],
      ...def.caps,
    },
    source: [source, ...passSources].join('\n/* --- */\n'),
    create(ctx: EngineContext) {
      if (problem) throw new Error(problem);
      const program = ctx.program(source);
      const passes = (def.passes ?? []).map((pass, i) => ({ pass, program: ctx.program(passSources[i]), target: null as Target | null }));
      const bind = createBinder(def.params);

      // Text textures: drawn when the text, its settings or the artwork size change.
      const textTex = textNames.map(() => ({ tex: null as WebGLTexture | null, key: '' }));
      const updateTexts = (frame: Frame) => {
        const gl = ctx.gl;
        // The texture spans the whole artwork; 2048 px on the long side is plenty for smooth edges.
        const s = Math.min(1, 2048 / Math.max(frame.width, frame.height));
        const w = Math.max(16, Math.round(frame.width * s));
        const h = Math.max(16, Math.round(frame.height * s));
        textNames.forEach((name, i) => {
          const spec = def.texts![name](frame.params);
          const key = `${JSON.stringify(spec)}|${w}x${h}|${fontsVersion}`;
          if (textTex[i].key === key && textTex[i].tex) return;
          textTex[i].tex ??= ctx.createTexture(1, 1);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, textTex[i].tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawTextMask(spec, w, h) as TexImageSource);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          textTex[i].key = key;
        });
      };
      const textUnit = 2 + (def.passes?.length ?? 0);
      // A pass may read only the passes before it: reading the buffer being written is a GL feedback loop.
      const bindPasses = (p: typeof program, upto: number) => {
        passes.forEach((x, j) => p.tex(`u_${x.pass.name}`, 2 + j, j < upto ? (x.target?.tex ?? null) : null));
        textNames.forEach((name, i) => p.tex(`u_${name}`, textUnit + i, textTex[i].tex));
      };

      return {
        render(frame: Frame, target) {
          if (textNames.length) updateTexts(frame);
          for (const [i, x] of passes.entries()) {
            const scale = x.pass.scale ?? 1;
            const w = Math.max(1, Math.round(target.width * scale));
            const h = Math.max(1, Math.round(target.height * scale));
            if (!x.target || x.target.width !== w || x.target.height !== h) {
              if (x.target) ctx.deleteTarget(x.target);
              x.target = ctx.createTarget(w, h, { format: 'rgba16f', filter: 'linear' });
            }
            ctx.bind(x.target);
            x.program.use();
            bind(x.program, frame, target, ctx);
            bindPasses(x.program, i);
            x.program.v2('u_passSize', w, h);
            ctx.drawFullscreen();
          }
          ctx.bind(target);
          program.use();
          bind(program, frame, target, ctx);
          bindPasses(program, passes.length);
          ctx.drawFullscreen();
        },
        dispose() {
          // Programs are shared and owned by the context cache; pass buffers and text textures belong to this instance.
          for (const x of passes) if (x.target) ctx.deleteTarget(x.target);
          for (const t of textTex) ctx.deleteTexture(t.tex);
        },
      };
    },
  };
}
