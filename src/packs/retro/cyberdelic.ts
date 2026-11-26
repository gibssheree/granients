import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Cyberdelic art: early-nineties rave computer graphics. You fly down an endless tunnel whose walls
 * are a kaleidoscopic fractal in neon rainbow colours, ringed with glowing bands, towards a
 * watching third eye wrapped in rings of light.
 */
export const generators = [
  defineShader({
    id: 'retro.cyberdelic',
    name: 'Cyberdelic tunnel',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#ff00c8', '#7a00ff', '#0066ff', '#00f0ff', '#00ff6a', '#ffe600'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      segments: { type: 'int', label: 'Mirrors', group: 'shape', hint: 'How many times the pattern is mirrored around the tunnel.', default: 6, min: 2, max: 12, rand: [4, 8] },
      rings: { type: 'int', label: 'Rings', group: 'shape', default: 2, min: 1, max: 5, rand: [1, 3] },
      fold: { type: 'float', label: 'Fractal shape', group: 'shape', default: 0.72, min: 0.4, max: 1.1, rand: [0.6, 0.9] },
      twist: { type: 'float', label: 'Twist', group: 'distort', default: 0.5, min: -1.5, max: 1.5, rand: [-0.8, 0.8] },
      eye: { type: 'bool', label: 'Third eye', group: 'shape', default: true, rand: 0.75 },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 1, min: 0.3, max: 1.8, rand: [0.8, 1.3] },
      speed: { type: 'float', label: 'Flying speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float ar = u_resolution.x / u_resolution.y;
  vec2 p = (uv - 0.5) * vec2(ar, 1.0);
  float ph = fract(u_phase * cyc(0.1 * u_speed));
  vec2 c = 0.05 * vec2(sin(TAU * ph), 0.6 * sin(2.0 * TAU * ph));
  vec2 d = p - c;
  float r = max(length(d), 1e-4);
  float a = atan(d.y, d.x);
  float z = 0.32 / r;
  float fwd = fract(u_phase * cyc(0.2 * u_speed));
  float v = z + fwd;
  float u = a / TAU + u_twist * 0.08 * z;
  // Kaleidoscope folds: mirrored around the tunnel and along its length, so nothing has a seam.
  float n = float(u_segments);
  float uu = abs(fract(u * n) - 0.5) * 2.0;
  float vv = abs(fract(v * float(u_rings)) - 0.5) * 2.0;
  vec2 q = vec2(uu, vv) * 1.1 + 0.08;
  float acc = 0.0, orbit = 1e3;
  for (int i = 0; i < 8; i++) {
    q = abs(q) / dot(q, q) - vec2(u_fold, 0.58);
    orbit = min(orbit, abs(q.x * q.y));
    acc += exp(-dot(q, q) * 0.7);
  }
  // Colour runs through the whole palette (a triangle wave keeps it continuous).
  float hue = acc * 0.3 + uu * 0.45 + vv * 0.7;
  vec3 col = ramp(abs(fract(hue) - 0.5) * 2.0);
  float trap = exp(-orbit * 4.0);
  col *= 0.04 + 1.3 * smoothstep(0.12, 0.8, trap) + 0.2 * smoothstep(2.0, 6.0, acc);
  col *= 0.4 + 0.6 * exp(-max(z - 0.6, 0.0) * 0.35);
  // Glowing rings where the walls fold.
  float fv = fwidth(vv) + 1e-4;
  float ring = exp(-vv / max(fv * 3.0, 0.02));
  col += ramp(fract(0.2 + z * 0.05)) * ring * 0.9 * u_glow;
  // Darkness deep in the tunnel and a vignette at the mouth.
  col *= smoothstep(0.0, 0.2, r) * (1.0 - 0.35 * smoothstep(0.4, 1.0, length(p)));

  // The third eye at the far end.
  if (u_eye) {
    float er = 0.11;
    vec2 e = p - c;
    float lid = abs(e.y) - er * 0.48 * (1.0 - pow(clamp(abs(e.x) / er, 0.0, 1.0), 2.0)) ;
    float inEye = (1.0 - smoothstep(-0.002, 0.002, lid)) * step(abs(e.x), er);
    float ir = length(e);
    float irisT = ir / (er * 0.42);
    vec3 iris = ramp(fract(irisT * 0.6 - 2.0 * ph + 0.5)) * (1.2 - 0.6 * irisT);
    iris = mix(iris, vec3(0.02), 1.0 - smoothstep(0.38, 0.42, irisT));
    iris = mix(vec3(0.95, 0.97, 1.0) * 0.9, iris, 1.0 - smoothstep(0.98, 1.02, irisT));
    iris += vec3(1.0) * (1.0 - smoothstep(0.0, 0.006, length(e - vec2(-0.012, -0.012))));
    col = mix(col, iris, inEye);
    float edge = exp(-abs(lid) / 0.004) * step(abs(e.x), er * 1.05);
    col += ramp(0.9) * edge * u_glow;
    // Halo rings around the eye.
    for (int i = 1; i <= 3; i++) {
      float rr = er * (1.25 + 0.35 * float(i)) * (1.0 + 0.04 * sin(TAU * ph * 2.0 + float(i)));
      col += ramp(fract(float(i) * 0.3 + ph)) * exp(-abs(ir - rr) / 0.0035) * 0.6 * u_glow;
    }
  }
  col *= u_glow;
  return vec4(clamp(rolloff(col), 0.0, 1.0), 1.0);
}
`,
  }),
];
