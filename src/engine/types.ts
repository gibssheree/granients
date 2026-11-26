/**
 * The engine contract. Everything a renderer pack needs is in this file.
 *
 * Conventions every renderer follows:
 *  - `uv` is 0..1 with the origin at the TOP-LEFT (y down), like CSS.
 *  - Sizes are resolution-relative (`u_unit` = min(width, height) / 1000), so a
 *    preview at 800px and an export at 8000px look the same.
 *  - Motion is a function of `phase` (time / duration) using whole cycles, so a
 *    stateless renderer loops exactly. Use `cyc(rate)` and `loopNoise` in GLSL.
 *  - Colours are straight (un-premultiplied) inside a renderer; the engine
 *    premultiplies on the way out.
 */

export type ParamGroup = 'color' | 'shape' | 'motion' | 'texture' | 'light' | 'distort' | 'render';

export const GROUP_LABELS: Record<ParamGroup, string> = {
  color: 'Colour',
  shape: 'Shape',
  motion: 'Motion',
  texture: 'Texture',
  light: 'Lighting',
  distort: 'Distortion',
  render: 'Rendering',
};

export type Vec2 = [number, number];
export type ParamValue = number | boolean | string | Vec2 | Vec2[];
export type ParamValues = Record<string, ParamValue>;

interface ParamBase {
  label: string;
  group: ParamGroup;
  hint?: string;
  /** Hide the control unless this returns true for the current values. */
  when?: (p: ParamValues) => boolean;
  /** False for anything that reallocates or recompiles; such params cannot be keyframed. */
  animatable?: boolean;
}

export interface FloatParam extends ParamBase {
  type: 'float';
  default: number;
  min: number;
  max: number;
  step?: number;
  /** Narrower "tasteful" range used by Randomise. Defaults to [min, max]. */
  rand?: [number, number];
  unit?: string;
}
export interface IntParam extends ParamBase {
  type: 'int';
  default: number;
  min: number;
  max: number;
  rand?: [number, number];
}
export interface AngleParam extends ParamBase {
  type: 'angle';
  /** Degrees. Reaches the shader in radians. */
  default: number;
  rand?: [number, number];
}
export interface BoolParam extends ParamBase {
  type: 'bool';
  default: boolean;
  /** Probability of `true` when randomised. Omit to leave untouched. */
  rand?: number;
}
export interface SelectParam extends ParamBase {
  type: 'select';
  default: string;
  options: { value: string; label: string }[];
  /** Subset allowed when randomising. Omit to leave untouched. */
  rand?: string[];
}
export interface ColorParam extends ParamBase {
  type: 'color';
  default: string;
}
export interface PointParam extends ParamBase {
  type: 'point';
  default: Vec2;
  rand?: { x: [number, number]; y: [number, number] };
}
export interface PointsParam extends ParamBase {
  type: 'points';
  default: Vec2[];
  min: number;
  max: number;
  /** Keep one point per palette colour. */
  linkPalette?: boolean;
}

export interface TextParam extends ParamBase {
  type: 'text';
  default: string;
  maxLength?: number;
  /** Allow several lines. */
  multiline?: boolean;
  /** Words Randomise may pick from. Omit to leave the text alone. */
  rand?: string[];
}

export type ParamDef =
  | TextParam
  | FloatParam
  | IntParam
  | AngleParam
  | BoolParam
  | SelectParam
  | ColorParam
  | PointParam
  | PointsParam;

export type ParamSchema = Record<string, ParamDef>;

/* ------------------------------------------------------------------ colour */

export interface PaletteStop {
  /** `#rrggbb` */
  color: string;
  /** 0..1 along the ramp. Ignored by discrete palettes. */
  pos: number;
}
export interface Palette {
  stops: PaletteStop[];
}
export interface PaletteSpec {
  /** `ramp`: a continuous gradient with any number of stops. `discrete`: a list of separate colours. */
  mode: 'ramp' | 'discrete';
  min: number;
  max: number;
  default: string[];
  /** Palette moods Randomise may pick from. Omit for any. Renderers that emit light skip dark and mono sets. */
  moods?: ('vivid' | 'soft' | 'dark' | 'warm' | 'cool' | 'mono')[];
}

export const MAX_COLORS = 12;
export const MAX_POINTS = 12;

/* --------------------------------------------------------------- rendering */

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'color-dodge'
  | 'color-burn'
  | 'darken'
  | 'lighten'
  | 'difference'
  | 'exclusion'
  | 'add'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

export const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'soft-light', label: 'Soft light' },
  { value: 'hard-light', label: 'Hard light' },
  { value: 'color-dodge', label: 'Colour dodge' },
  { value: 'color-burn', label: 'Colour burn' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'difference', label: 'Difference' },
  { value: 'exclusion', label: 'Exclusion' },
  { value: 'add', label: 'Add' },
  { value: 'hue', label: 'Hue' },
  { value: 'saturation', label: 'Saturation' },
  { value: 'color', label: 'Colour' },
  { value: 'luminosity', label: 'Luminosity' },
];

export type ExportKind = 'css' | 'svg' | 'glsl' | 'three' | 'canvas';

export interface GeneratorCaps {
  /** Reads the composite beneath it (an effect layer). */
  backdrop?: boolean;
  /** Keeps state between frames (simulations, particles). */
  stateful?: boolean;
  /** Can draw to SVG. */
  vector?: boolean;
  /** `exact`: frame(0) === frame(duration). `none`: restarts at the loop point (simulations, particles). */
  loop: 'exact' | 'crossfade' | 'none';
  /** `free`: each pixel is independent. `gutter`: samples neighbours. `none`: cannot be tiled. */
  tile: 'free' | 'gutter' | 'none';
  exports?: ExportKind[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Target {
  fbo: WebGLFramebuffer | null;
  tex: WebGLTexture | null;
  width: number;
  height: number;
}

export interface TargetOptions {
  /** `rgba16f` keeps values outside 0..1 and fine precision (simulations, trails). Falls back to 8-bit where unsupported. */
  format?: 'rgba8' | 'rgba16f';
  filter?: 'linear' | 'nearest';
  wrap?: 'clamp' | 'repeat';
}

/** Stateful renderers advance in fixed steps of 1 / STEP_RATE seconds, so results do not depend on frame rate. */
export const STEP_RATE = 60;

export interface Frame {
  /** Seconds. */
  time: number;
  /** time / duration. Not wrapped; periodic maths makes it loop. */
  phase: number;
  duration: number;
  /** Full artwork size in pixels for this render. */
  width: number;
  height: number;
  /** The part of the artwork being rendered. Equals the full rect unless tiled. */
  tile: Rect;
  params: ParamValues;
  palette: Palette | null;
  seed: number;
  /** 0..1, top-left origin. */
  pointer: Vec2;
  /** 0.5 draft, 1 balanced, 2 high. */
  quality: number;
  /** Composite beneath this layer (premultiplied), for effect layers. */
  backdrop: WebGLTexture | null;
  /** The layer's own GLSL, for shader-playground layers. */
  code?: string | null;
  /** Pointer, scroll, audio, click and drag at this moment (live, or simulated for exports). */
  signals?: import('./motion').Signals;
  /** Report a problem (or `null` when resolved) without failing the render, for example a compile error while typing. */
  report?(message: string | null): void;
}

export interface Instance {
  /**
   * Stateful renderers only. The engine calls `reset` before the first step, whenever time moves
   * backwards, when the seed changes and when `stale` returns true; then `step` to reach the frame's time.
   * State must depend only on the seed, the parameters and the number of steps.
   */
  reset?(frame: Frame): void;
  /** Advance `n` fixed steps of 1 / STEP_RATE seconds. */
  step?(n: number, frame: Frame): void;
  /** True when the current state cannot be continued for this frame (grid or output size changed). */
  stale?(frame: Frame): boolean;
  render(frame: Frame, target: Target): void;
  dispose(): void;
}

export interface Generator {
  id: string;
  name: string;
  /** `effect` processes what is beneath it; the others draw a picture. */
  kind: 'shader' | 'effect' | 'sim' | 'particles' | 'vector' | 'mesh';
  params: ParamSchema;
  palette?: PaletteSpec;
  caps: GeneratorCaps;
  /** Source text that identifies this renderer's code: the shader, or the drawing function. Used for cache keys and code export. */
  source?: string;
  /** Vector renderers: the layer as SVG markup (without the outer `<svg>`), in artwork pixels. `idPrefix` keeps ids unique per layer. */
  svg?(frame: Frame, idPrefix?: string): string;
  /** Shader-playground renderers: the layer's code is editable. `template` is the code a new layer starts with. */
  playground?: { mode: 'image' | 'effect' | 'feedback' | 'vertex'; template: string };
  create(ctx: EngineContext): Instance;
}

/** What a renderer may use from the engine. Implemented by `GL`. */
export interface EngineContext {
  gl: WebGL2RenderingContext;
  /** False where half-float render targets are unavailable; `rgba16f` targets then fall back to 8-bit. */
  floatTargets: boolean;
  /** Compile or fetch a program. Without `vertexSource` it is a full-target pass for `drawFullscreen`. */
  program(fragmentSource: string, vertexSource?: string): import('./gl/gl').Program;
  /** Compile a program outside the shared cache (code that changes while the user types). Free it with `destroyProgram`. */
  createProgram(fragmentSource: string, vertexSource?: string): import('./gl/gl').Program;
  destroyProgram(program: import('./gl/gl').Program): void;
  /** Compile one shader and return the raw compiler log, or null if it compiled. */
  compileLog(type: 'vertex' | 'fragment', source: string): string | null;
  rampTexture(palette: Palette): WebGLTexture;
  /** Renderers that keep their own buffers must delete them in `dispose`. */
  createTarget(width: number, height: number, opts?: TargetOptions): Target;
  deleteTarget(target: Target): void;
  createTexture(width: number, height: number, data?: Uint8Array | null, opts?: TargetOptions): WebGLTexture;
  deleteTexture(texture: WebGLTexture | null): void;
  /** Bind a render target and set the viewport. Renderers that use their own buffers call this before the final draw. */
  bind(target: Target): void;
  /** Clear the bound target (premultiplied colour). */
  clear(r?: number, g?: number, b?: number, a?: number): void;
  /** Put back the engine's GL state after another library has drawn with the same context. */
  restoreState(): void;
  drawFullscreen(): void;
}

/* ----------------------------------------------------------------- library */

export type Fidelity = 'native' | 'variant' | 'approximation';

export interface LayerRecipe {
  generator: string;
  name?: string;
  /** Starting GLSL for shader-playground renderers. */
  code?: string;
  transform?: ParamValues;
  motion?: import('./motion').LayerMotion;
  params?: ParamValues;
  /** Hex colours. For ramp palettes they are spread evenly. */
  palette?: string[];
  opacity?: number;
  blend?: BlendMode;
  /** Settings Randomise leaves alone: parameter names, `@palette` or `@seed`. Art directions lock what defines the style. */
  locks?: Record<string, boolean>;
}

export interface Entry {
  /** Matches an id in `catalog/spec.ts`. */
  id: string;
  fidelity: Fidelity;
  /** Name of the entry this one is a tuned variant of. */
  variantOf?: string;
  /** What is simplified, for approximations. */
  note?: string;
  description: string;
  animated: boolean;
  /**
   * `effect` entries are added on top of the composition; `behaviour` entries change the selected layer;
   * `direction` entries (art directions) replace the whole composition with their layers and `look`.
   */
  role: 'generator' | 'effect' | 'behaviour' | 'direction';
  /** Art directions: the canvas background and adjustments that go with the layers. */
  look?: { background?: string; adjust?: Partial<Adjustments> };
  /** Effects and behaviours: the library entry drawn beneath this one in its thumbnail. Default: a detailed, bright picture. */
  previewBase?: string;
  /** Seconds into the default 10 s loop to show in the library thumbnail, when the usual moment is a poor one. */
  previewTime?: number;
  /**
   * Behaviours: motion added to the selected layer instead of a new picture. Merged into its shared
   * controls and motion; `layers` (if any) are added on top.
   */
  behaviour?: { transform?: ParamValues; motion: import('./motion').LayerMotion };
  layers: LayerRecipe[];
}

/* ---------------------------------------------------------------- document */

export interface Layer {
  id: string;
  name: string;
  /** Library entry this layer came from, for the badge. */
  entryId: string | null;
  generatorId: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blend: BlendMode;
  seed: number;
  params: ParamValues;
  palette: Palette | null;
  /** Param names (or `@palette`, `@seed`) that Randomise must not touch. */
  locks: Record<string, boolean>;
  /** The layer's own GLSL, for shader-playground renderers. `null` uses the renderer's template. */
  code?: string | null;
  /** The shared layer controls (move, scale, rotate, tilt, hue, warp, push, ripple). Missing keys use their defaults. */
  transform?: ParamValues;
  /** Keyframes and motion per parameter (`tf:<name>` for the shared layer controls). */
  motion?: import('./motion').LayerMotion;
}

export interface Adjustments {
  temperature: number;
  saturation: number;
  brightness: number;
  contrast: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  canvas: { width: number; height: number; background: string; transparent: boolean };
  timeline: { duration: number; fps: number; loop: boolean };
  adjust: Adjustments;
  /** Bottom to top. */
  layers: Layer[];
}
