import { useEffect, useRef } from 'react';

/**
 * A liquid mesh gradient that behaves like soft clay under the pointer: it sticks to the cursor, is
 * pulled along the path you move, and slowly settles back. Written for this page (the package has no
 * pointer-reactive mesh style); one WebGL context, drawn only while on screen.
 */

/** How many recent pointer positions pull on the surface. */
const POINTS = 16;

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;   // smoothed pointer, 0..1, y up
uniform float uHover;  // 0..1, eased
// Recent pointer positions (xy, 0..1) and how far each is still pulling the surface (zw), fading as it heals.
uniform vec4 uPts[16];
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uC4;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = r * p * 2.02 + 3.1;
    a *= 0.5;
  }
  return v;
}

void main() {
  float aspect = uRes.x / uRes.y;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = vec2(uv.x * aspect, uv.y);
  vec2 m = vec2(uMouse.x * aspect, uMouse.y);
  vec2 p0 = p;

  // Sticky: the surface clings a little to the resting pointer.
  vec2 d = p - m;
  float well = exp(-dot(d, d) / 0.05) * uHover;
  p -= d * well * 0.18;

  // Clay: each recent pointer position drags the surface along the way it moved, and lets go slowly.
  vec2 drag = vec2(0.0);
  for (int i = 0; i < 16; i++) {
    vec4 pt = uPts[i];
    vec2 dp = p0 - vec2(pt.x * aspect, pt.y);
    drag += pt.zw * exp(-dot(dp, dp) / 0.016);
  }
  float pull = length(drag);
  drag *= min(1.0, 0.16 / max(pull, 0.0001));
  p -= drag;

  // A slow, folded liquid mesh: large soft areas of colour, warped by noise.
  float t = uTime * 0.05;
  vec2 q = vec2(fbm(p * 0.75 + vec2(0.0, t)), fbm(p * 0.75 + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p * 0.9 + 1.9 * q + vec2(1.7, 9.2) + t * 1.3), fbm(p * 0.9 + 1.9 * q + vec2(8.3, 2.8) - t * 1.1));
  // Stretch the noise (it mostly lies between 0.16 and 0.49) over the whole palette, so the light
  // colours show as well as the deep ones.
  float f = smoothstep(0.15, 0.53, fbm(p * 0.8 + 1.7 * r));

  vec3 col = mix(uC0, uC1, smoothstep(0.0, 0.16, f));
  col = mix(col, uC2, smoothstep(0.1, 0.36, f));
  col = mix(col, uC3, smoothstep(0.34, 0.66, f * (0.9 + length(q) * 0.3)));
  col = mix(col, uC4, smoothstep(0.64, 0.95, f));

  // Where the clay is stretched it thins a touch, which gives the pull a little body.
  col *= 1.0 - min(pull, 0.16) * 0.5;

  // A little depth at the edges, and fine grain so it reads as a surface.
  col *= 0.9 + 0.1 * smoothstep(1.3, 0.2, length(uv - 0.5));
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.03;

  gl_FragColor = vec4(col, 1.0);
}
`;

const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export function LiquidField({ colors, className = '' }: { colors: [string, string, string, string, string]; className?: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // A fresh canvas per mount: a context released on unmount cannot be used again.
    const wrap = box.current;
    if (!wrap) return;
    const el = document.createElement('canvas');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'display:block;width:100%;height:100%';
    wrap.append(el);
    const gl = (el.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false }) as WebGLRenderingContext | null) ?? null;
    if (!gl) {
      el.remove();
      return; // The container's CSS background stays.
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(prog, name);
    const uRes = u('uRes');
    const uTime = u('uTime');
    const uMouse = u('uMouse');
    const uHover = u('uHover');
    const uPts = u('uPts');
    colors.forEach((c, i) => gl.uniform3fv(u(`uC${i}`), hexToRgb(c)));

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Soft imagery needs few pixels: render below device resolution and let the browser scale up.
    const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.7;
    const resize = () => {
      const w = Math.max(1, Math.round(el.clientWidth * scale));
      const h = Math.max(1, Math.round(el.clientHeight * scale));
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    // Pointer state. Recent positions are kept with the velocity they had; each keeps pulling the
    // surface along that direction and lets go over about a second, like clay settling.
    const target = { x: 0.62, y: 0.5, on: 0 };
    const mouse = { x: 0.62, y: 0.5 };
    let hover = 0;
    const trail: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
    const pts = new Float32Array(POINTS * 4);
    let lastEvent: { x: number; y: number; t: number } | null = null;
    let lastPoint: { x: number; y: number } | null = null;
    // The marked host (or the whole section) is the hover area, so the surface follows the pointer over the cards on it too.
    const host = (el.closest<HTMLElement>('[data-liquid-host], section') ?? el.parentElement)!;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = 1 - (e.clientY - r.top) / r.height;
      const now = performance.now();
      target.x = x;
      target.y = y;
      target.on = 1;
      if (lastEvent) {
        const dt = Math.max(8, now - lastEvent.t) / 1000;
        const aspect = r.width / Math.max(1, r.height);
        // Velocity in the shader's units (x scaled by aspect), capped so a flick does not tear it.
        let vx = ((x - lastEvent.x) * aspect) / dt;
        let vy = (y - lastEvent.y) / dt;
        const speed = Math.hypot(vx, vy);
        if (speed > 2.5) {
          vx *= 2.5 / speed;
          vy *= 2.5 / speed;
        }
        if (!lastPoint || Math.hypot((x - lastPoint.x) * aspect, y - lastPoint.y) > 0.012) {
          trail.push({ x, y, vx, vy, t: now });
          if (trail.length > POINTS) trail.shift();
          lastPoint = { x, y };
        }
      }
      lastEvent = { x, y, t: now };
    };
    const onLeave = () => {
      target.on = 0;
      lastEvent = null;
    };
    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerleave', onLeave);

    let raf = 0;
    let running = false;
    let last = performance.now();
    const t0 = last;
    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      mouse.x += (target.x - mouse.x) * Math.min(1, dt * 8);
      mouse.y += (target.y - mouse.y) * Math.min(1, dt * 8);
      hover += (target.on - hover) * Math.min(1, dt * 3);
      // Each trail point pulls by its velocity, fading as the clay settles (just under a second).
      pts.fill(0);
      for (let i = 0; i < trail.length; i++) {
        const p = trail[i];
        const k = 0.05 * Math.exp(-(now - p.t) / 900);
        pts.set([p.x, p.y, p.vx * k, p.vy * k], i * 4);
      }
      while (trail.length && now - trail[0].t > 3500) trail.shift();

      resize();
      gl.uniform2f(uRes, el.width, el.height);
      gl.uniform1f(uTime, reduced ? 12 : (now - t0) / 1000);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uHover, hover);
      gl.uniform4fv(uPts, pts);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (running && !reduced) raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    // Draw only while the banner is on screen and the tab is visible.
    let visible = false;
    const sync = () => (visible && !document.hidden ? start() : stop());
    const io = new IntersectionObserver(([r]) => {
      visible = r.isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener('visibilitychange', sync);
    // Reduced motion: one still frame, which still follows the pointer when it moves.
    const onReducedMove = () => requestAnimationFrame(frame);
    if (reduced) host.addEventListener('pointermove', onReducedMove, { passive: true });
    resize();
    requestAnimationFrame(frame);

    return () => {
      stop();
      io.disconnect();
      document.removeEventListener('visibilitychange', sync);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('pointermove', onReducedMove);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      el.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={box} aria-hidden="true" className={`size-full ${className}`} />;
}
