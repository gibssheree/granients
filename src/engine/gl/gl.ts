import type { EngineContext, Palette, Target, TargetOptions } from '../types';
import { bakeRamp, paletteKey } from '../color';

const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export class ShaderError extends Error {
  constructor(
    message: string,
    public log: string,
  ) {
    super(message);
    this.name = 'ShaderError';
  }
}

/** A linked program with cached uniform locations. Setters ignore uniforms the compiler removed. */
export class Program {
  private locs = new Map<string, WebGLUniformLocation | null>();
  constructor(
    private gl: WebGL2RenderingContext,
    public handle: WebGLProgram,
  ) {}

  private loc(name: string) {
    let l = this.locs.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.handle, name);
      this.locs.set(name, l);
    }
    return l;
  }
  use() {
    this.gl.useProgram(this.handle);
  }
  f(name: string, v: number) {
    const l = this.loc(name);
    if (l) this.gl.uniform1f(l, v);
  }
  i(name: string, v: number) {
    const l = this.loc(name);
    if (l) this.gl.uniform1i(l, v);
  }
  v2(name: string, x: number, y: number) {
    const l = this.loc(name);
    if (l) this.gl.uniform2f(l, x, y);
  }
  v3(name: string, x: number, y: number, z: number) {
    const l = this.loc(name);
    if (l) this.gl.uniform3f(l, x, y, z);
  }
  v4(name: string, x: number, y: number, z: number, w: number) {
    const l = this.loc(name);
    if (l) this.gl.uniform4f(l, x, y, z, w);
  }
  fv2(name: string, v: Float32Array) {
    const l = this.loc(name);
    if (l) this.gl.uniform2fv(l, v);
  }
  fv3(name: string, v: Float32Array) {
    const l = this.loc(name);
    if (l) this.gl.uniform3fv(l, v);
  }
  tex(name: string, unit: number, texture: WebGLTexture | null) {
    const l = this.loc(name);
    if (!l) return;
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    this.gl.uniform1i(l, unit);
  }
}

const RAMP_CACHE_LIMIT = 96;

/** Owns the WebGL2 context: program cache, palette ramps, render targets and resource counts. */
export class GL implements EngineContext {
  readonly gl: WebGL2RenderingContext;
  readonly maxTextureSize: number;
  /** Half-float render targets are available (needed for smooth simulations and long trails). */
  floatTargets = false;
  /** Live GL objects created through this wrapper. Used by the QA leak check. */
  readonly counters = { programs: 0, textures: 0, framebuffers: 0 };

  private programs = new Map<string, Program>();
  private ramps = new Map<string, WebGLTexture>();
  private vao: WebGLVertexArrayObject;
  private vs: WebGLShader;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, opts: { powerPreference?: WebGLPowerPreference } = {}) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: opts.powerPreference ?? 'high-performance',
    }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.vao = gl.createVertexArray()!;
    this.vs = this.compile(gl.VERTEX_SHADER, VERT);
    this.init();
  }

  private init() {
    this.floatTargets = !!this.gl.getExtension('EXT_color_buffer_float');
    this.restoreState();
  }

  /** Put back the GL state the engine relies on. Call after another library (Three.js) has drawn. */
  restoreState() {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.bindVertexArray(null);
    gl.useProgram(null);
  }

  /** After a lost context comes back, every GL object is gone: forget them and start again. */
  restore() {
    this.programs.clear();
    this.ramps.clear();
    this.counters.programs = 0;
    this.counters.textures = 0;
    this.counters.framebuffers = 0;
    this.vao = this.gl.createVertexArray()!;
    this.vs = this.compile(this.gl.VERTEX_SHADER, VERT);
    this.init();
  }

  private compile(type: number, source: string) {
    const gl = this.gl;
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) ?? 'unknown error';
      gl.deleteShader(sh);
      throw new ShaderError('Shader failed to compile', annotate(log, source));
    }
    return sh;
  }

  /**
   * Compile (or fetch from cache) a program. Without a vertex shader it draws one triangle
   * covering the target, for `drawFullscreen`.
   */
  program(fragmentSource: string, vertexSource?: string): Program {
    const key = vertexSource ? `${vertexSource}\u0000${fragmentSource}` : fragmentSource;
    const cached = this.programs.get(key);
    if (cached) return cached;
    const gl = this.gl;
    const vs = vertexSource ? this.compile(gl.VERTEX_SHADER, vertexSource) : this.vs;
    let fs: WebGLShader;
    try {
      fs = this.compile(gl.FRAGMENT_SHADER, fragmentSource);
    } catch (e) {
      if (vertexSource) gl.deleteShader(vs);
      throw e;
    }
    const handle = gl.createProgram()!;
    gl.attachShader(handle, vs);
    gl.attachShader(handle, fs);
    gl.linkProgram(handle);
    gl.deleteShader(fs);
    if (vertexSource) gl.deleteShader(vs);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(handle) ?? 'unknown error';
      gl.deleteProgram(handle);
      throw new ShaderError('Shader failed to link', log);
    }
    const program = new Program(gl, handle);
    this.programs.set(key, program);
    this.counters.programs++;
    return program;
  }

  /** Compile a program outside the cache. The caller owns it and frees it with `destroyProgram`. */
  createProgram(fragmentSource: string, vertexSource?: string): Program {
    const gl = this.gl;
    const vs = vertexSource ? this.compile(gl.VERTEX_SHADER, vertexSource) : this.vs;
    let fs: WebGLShader;
    try {
      fs = this.compile(gl.FRAGMENT_SHADER, fragmentSource);
    } catch (e) {
      if (vertexSource) gl.deleteShader(vs);
      throw e;
    }
    const handle = gl.createProgram()!;
    gl.attachShader(handle, vs);
    gl.attachShader(handle, fs);
    gl.linkProgram(handle);
    gl.deleteShader(fs);
    if (vertexSource) gl.deleteShader(vs);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(handle) ?? 'unknown error';
      gl.deleteProgram(handle);
      throw new ShaderError('Shader failed to link', log);
    }
    this.counters.programs++;
    return new Program(gl, handle);
  }

  destroyProgram(program: Program) {
    this.gl.deleteProgram(program.handle);
    this.counters.programs--;
  }

  /** Compile a shader and return the raw compiler log, or null if it compiled (for line-number mapping). */
  compileLog(type: 'vertex' | 'fragment', source: string): string | null {
    const gl = this.gl;
    const sh = gl.createShader(type === 'vertex' ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER)!;
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    const ok = gl.getShaderParameter(sh, gl.COMPILE_STATUS);
    const log = ok ? null : (gl.getShaderInfoLog(sh) ?? 'unknown error');
    gl.deleteShader(sh);
    return log;
  }

  /** Forget a compiled program (used by the shader playground and QA). */
  releaseProgram(fragmentSource: string) {
    const p = this.programs.get(fragmentSource);
    if (!p) return;
    this.gl.deleteProgram(p.handle);
    this.programs.delete(fragmentSource);
    this.counters.programs--;
  }

  createTexture(width: number, height: number, data: Uint8Array | null = null, opts: TargetOptions = {}) {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (opts.format === 'rgba16f' && this.floatTargets) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
    const filter = opts.filter === 'nearest' ? gl.NEAREST : gl.LINEAR;
    const wrap = opts.wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    this.counters.textures++;
    return tex;
  }

  deleteTexture(tex: WebGLTexture | null) {
    if (!tex) return;
    this.gl.deleteTexture(tex);
    this.counters.textures--;
  }

  /** A 256x1 OKLab-interpolated ramp for a palette. Cached, least-recently-used eviction. */
  rampTexture(palette: Palette): WebGLTexture {
    const key = paletteKey(palette);
    const hit = this.ramps.get(key);
    if (hit) {
      this.ramps.delete(key);
      this.ramps.set(key, hit);
      return hit;
    }
    const tex = this.createTexture(256, 1, bakeRamp(palette));
    this.ramps.set(key, tex);
    if (this.ramps.size > RAMP_CACHE_LIMIT) {
      const oldest = this.ramps.keys().next().value as string;
      this.deleteTexture(this.ramps.get(oldest)!);
      this.ramps.delete(oldest);
    }
    return tex;
  }

  clearRampCache() {
    for (const tex of this.ramps.values()) this.deleteTexture(tex);
    this.ramps.clear();
  }

  createTarget(width: number, height: number, opts: TargetOptions = {}): Target {
    const gl = this.gl;
    const tex = this.createTexture(width, height, null, opts);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.counters.framebuffers++;
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      this.deleteTarget({ fbo, tex, width, height });
      throw new Error(`Could not allocate a ${width}×${height} render target.`);
    }
    return { fbo, tex, width, height };
  }

  deleteTarget(t: Target) {
    if (t.fbo) {
      this.gl.deleteFramebuffer(t.fbo);
      this.counters.framebuffers--;
    }
    this.deleteTexture(t.tex);
  }

  /** Bind a target (or the canvas when `fbo` is null) and set the viewport to it. */
  bind(target: Target) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.width, target.height);
  }

  clear(r = 0, g = 0, b = 0, a = 0) {
    const gl = this.gl;
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  drawFullscreen() {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** First pending GL error as text, or null. */
  error(): string | null {
    const e = this.gl.getError();
    if (e === this.gl.NO_ERROR) return null;
    const names: Record<number, string> = {
      [this.gl.INVALID_ENUM]: 'INVALID_ENUM',
      [this.gl.INVALID_VALUE]: 'INVALID_VALUE',
      [this.gl.INVALID_OPERATION]: 'INVALID_OPERATION',
      [this.gl.INVALID_FRAMEBUFFER_OPERATION]: 'INVALID_FRAMEBUFFER_OPERATION',
      [this.gl.OUT_OF_MEMORY]: 'OUT_OF_MEMORY',
      [this.gl.CONTEXT_LOST_WEBGL]: 'CONTEXT_LOST',
    };
    return names[e] ?? `GL error ${e}`;
  }

  dispose() {
    const gl = this.gl;
    for (const p of this.programs.values()) gl.deleteProgram(p.handle);
    this.counters.programs -= this.programs.size;
    this.programs.clear();
    this.clearRampCache();
    gl.deleteShader(this.vs);
    gl.deleteVertexArray(this.vao);
  }
}

/** Add the offending source line to each compiler message, so shader errors are readable. */
function annotate(log: string, source: string) {
  const lines = source.split('\n');
  return log
    .split('\n')
    .filter(Boolean)
    .map((msg) => {
      const m = /ERROR:\s*\d+:(\d+)/.exec(msg);
      if (!m) return msg;
      const n = Number(m[1]);
      return `${msg}\n    ${n}: ${(lines[n - 1] ?? '').trim()}`;
    })
    .join('\n');
}
