import { defineShader } from '@/engine/shader';

/**
 * Julia and Mandelbrot sets with smooth (continuous escape-time) colouring and an orbit-trap glow.
 * The Julia constant travels once round a path just outside the Mandelbrot set's main cardioid, so
 * the set keeps changing shape and returns exactly to its start; the Mandelbrot view turns and
 * breathes in and out of a seeded spot.
 */
export const generators = [
  defineShader({
    id: 'generative.fractal',
    name: 'Fractal',
    palette: { mode: 'ramp', min: 2, max: 10, default: ['#03071e', '#370617', '#9d0208', '#e85d04', '#faa307', '#fff3b0', '#4cc9f0', '#3a0ca3'] },
    params: {
      background: { type: 'color', label: 'Inside', group: 'color', default: '#05050a' },
      set: {
        type: 'select',
        label: 'Set',
        group: 'shape',
        default: 'julia',
        options: [
          { value: 'julia', label: 'Julia' },
          { value: 'mandelbrot', label: 'Mandelbrot' },
        ],
        rand: ['julia', 'julia', 'mandelbrot'],
      },
      zoom: { type: 'float', label: 'Zoom', group: 'shape', default: 1, min: 0.5, max: 4, rand: [0.85, 1.6] },
      edge: { type: 'float', label: 'Edge distance', group: 'shape', hint: 'How far outside the main body the Julia constant travels: small values give heavy, connected shapes, large values dust.', default: 0.35, min: 0, max: 1, rand: [0.15, 0.55], when: (p) => p.set !== 'mandelbrot' },
      iterations: { type: 'int', label: 'Detail', group: 'render', default: 220, min: 60, max: 600, rand: [160, 300] },
      density: { type: 'float', label: 'Colour bands', group: 'color', default: 1, min: 0.2, max: 4, rand: [0.6, 1.8] },
      shift: { type: 'float', label: 'Colour shift', group: 'color', default: 0, min: 0, max: 1, rand: [0, 1] },
      glow: { type: 'float', label: 'Orbit glow', group: 'light', hint: 'Light gathered where the orbits pass close to a point.', default: 0.45, min: 0, max: 1, rand: [0.2, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

vec3 shadeAt(vec2 uv) {
  float s = floor(u_seed);
  // Wrapped, so the last frame equals the first exactly: the iteration magnifies any rounding.
  float turn = TAU * fract(cyc(0.02 * u_speed) * u_phase);
  vec2 p = (uv - 0.5) * aspect();
  p.y = -p.y;
  vec2 z, c;
  bool julia = u_set == 0;
  if (julia) {
    float th = TAU * hash11(s + 3.0) + turn;
    vec2 e = vec2(cos(th), sin(th));
    vec2 b = 0.5 * e - 0.25 * cmul(e, e);
    // Push the constant a little outside the cardioid, along its outward direction.
    vec2 n = normalize(b - vec2(-0.25, 0.0) + 1e-5);
    c = b + n * (0.004 + 0.06 * u_edge * u_edge);
    float r = 1.55 / u_zoom;
    z = rot(TAU * hash11(s + 9.0) + 0.25 * sin(turn)) * p * 2.0 * r;
  } else {
    int k = int(hash11(s + 5.0) * 6.0);
    vec2 centres[6] = vec2[6](vec2(-0.7436, 0.1318), vec2(-0.1011, 0.9563), vec2(0.2850, 0.0110), vec2(-1.2507, 0.0201), vec2(-0.7453, 0.1127), vec2(-0.1600, 1.0405));
    float span = 0.06 / u_zoom * exp(0.9 * (0.5 - 0.5 * cos(turn)));
    c = centres[k] + rot(turn + hash11(s + 7.0) * TAU) * p * span;
    z = vec2(0.0);
  }
  float trap = 1e9;
  vec2 tp = vec2(0.35 * cos(turn * 2.0), 0.35 * sin(turn * 2.0));
  float n = 0.0;
  bool escaped = false;
  for (int i = 0; i < 600; i++) {
    if (i >= u_iterations) break;
    z = cmul(z, z) + c;
    trap = min(trap, length(z - tp));
    if (dot(z, z) > 256.0) { escaped = true; break; }
    n += 1.0;
  }
  vec3 inside = toLinear(u_background);
  float g = u_glow * exp(-trap * 9.0);
  if (!escaped) return inside + toLinear(ramp(0.85)) * g * 0.8;
  float sn = n - log2(log2(dot(z, z))) + 4.0;
  float t = sqrt(max(sn, 0.0)) * 0.18 * u_density + u_shift;
  float tri = 1.0 - abs(2.0 * fract(t) - 1.0);
  vec3 col = toLinear(ramp(tri));
  // The far outside sinks into the background, so the set glows out of the dark.
  col = mix(inside * 1.6 + 0.02 * col, col, smoothstep(2.0, 18.0, sn));
  return col + toLinear(ramp(1.0)) * g * 0.5;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 col;
  if (u_quality > 1.5) {
    vec2 px = 0.5 / u_resolution;
    col = 0.25 * (shadeAt(uv + vec2(-px.x, -px.y)) + shadeAt(uv + vec2(px.x, -px.y)) + shadeAt(uv + vec2(-px.x, px.y)) + shadeAt(uv + vec2(px.x, px.y)));
  } else col = shadeAt(uv);
  // Roll off highlights instead of clipping.
  float m = max(col.r, max(col.g, col.b));
  col *= m > 0.85 ? (0.85 + (1.0 - exp(-(m - 0.85) * 3.0)) * 0.15) / m : 1.0;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
