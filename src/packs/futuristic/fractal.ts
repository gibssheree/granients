import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * The Mandelbulb, raymarched with its distance estimator. Colour comes from orbit traps (how close
 * each point's iteration passes to the axes and the origin), lighting from a key light with soft
 * shadows, trap-based occlusion and a faint glow where rays skim the surface. The power breathes
 * through the loop, so the bulb grows and folds its lobes.
 */
export const generators = [
  defineShader({
    id: 'futuristic.mandelbulb',
    name: 'Mandelbulb',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#10091f', '#4b1d6b', '#d6456b', '#ffb36b', '#fff1c9'], moods: ['vivid', 'warm', 'cool', 'dark'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07060c' },
      power: { type: 'float', label: 'Power', group: 'shape', hint: 'The number of lobes grows with the power.', default: 8, min: 3, max: 12, rand: [6, 9.5] },
      breathe: { type: 'float', label: 'Breathing', group: 'motion', hint: 'How much the power swings through the loop.', default: 0.8, min: 0, max: 2, rand: [0.4, 1.2] },
      zoom: { type: 'float', label: 'Zoom', group: 'shape', default: 1, min: 0.7, max: 2.2, rand: [0.9, 1.4] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 0.6, min: 0, max: 1.5, rand: [0.3, 1] },
      shadows: { type: 'float', label: 'Shadows', group: 'light', default: 0.8, min: 0, max: 1, rand: [0.5, 1] },
      colorShift: { type: 'float', label: 'Colour shift', group: 'color', default: 0, min: 0, max: 1, rand: [0, 1] },
      speed: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
vec4 gTrap;
float bulbPower() { return u_power + u_breathe * 0.5 * sin(loopAngle(0.05 * u_speed)); }

float bulb(vec3 p) {
  vec3 w = p;
  float m = dot(w, w);
  vec4 trap = vec4(abs(w), m);
  float dz = 1.0;
  float pw = bulbPower();
  for (int i = 0; i < 7; i++) {
    float r = sqrt(m);
    dz = pw * pow(r, pw - 1.0) * dz + 1.0;
    float theta = acos(clamp(w.y / max(r, 1e-6), -1.0, 1.0)) * pw;
    float phi = atan(w.x, w.z) * pw;
    w = p + pow(r, pw) * vec3(sin(theta) * sin(phi), cos(theta), sin(theta) * cos(phi));
    trap = min(trap, vec4(abs(w), m));
    m = dot(w, w);
    if (m > 256.0) break;
  }
  gTrap = vec4(m, trap.yzw);
  return 0.25 * log(m) * sqrt(m) / dz;
}
mat3 spin() { return rotY(loopAngle(0.03 * u_speed)) * rotX(0.25); }
float map(vec3 p) { return bulb(spin() * p); }
${RAYMARCH}
${MARCH_LITE}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.35, 1.0, 3.6) / u_zoom;
  vec3 rd = cameraRay(uv, ro, vec3(0.0, -0.02, 0.0), 1.55);
  vec3 bg = toLinear(u_background);
  vec2 c = (uv - 0.5) * aspect();
  vec3 col = bg + glowCol(palLin(0.4)) * 0.03 * exp(-dot(c, c) * 3.0);

  vec2 bs = iSphere(ro, rd, vec3(0.0), 1.25);
  float glowAcc = 0.0;
  float t = -1.0;
  if (bs.y > 0.0) {
    float tt = max(bs.x, 0.0);
    int steps = marchSteps();
    for (int i = 0; i < 160; i++) {
      if (i >= steps) break;
      float d = map(ro + rd * tt);
      glowAcc += exp(-d * 30.0) * 0.02;
      if (d < 0.0006 * (1.0 + tt * 1.5)) { t = tt; break; }
      tt += d * 0.85;
      if (tt > bs.y) break;
    }
  }
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    map(p);
    vec4 tr = gTrap;
    vec3 n = calcNormal(p);
    float shift = u_colorShift;
    vec3 base = palLin(fract(clamp(0.15 + 0.6 * sqrt(tr.y), 0.0, 1.0) * 0.85 + shift * 0.3));
    base = mix(base, palLin(fract(0.85 + shift * 0.3)), clamp(tr.z * tr.z * 0.8, 0.0, 1.0) * 0.5);
    base = mix(base, palLin(fract(0.3 + shift * 0.3)), clamp(1.0 - tr.w * 1.4, 0.0, 1.0) * 0.4);
    float occ = clamp(pow(clamp(tr.w, 0.0, 1.0), 0.6) * 1.2, 0.08, 1.0);
    vec3 key = normalize(vec3(-0.6, 0.75, 0.45));
    float dif = max(dot(n, key), 0.0);
    float sh = dif > 0.0 ? mix(1.0, shadowLite(p + n * 0.003, key, 0.01, 2.0, 12.0, 32), u_shadows) : 0.0;
    float fill = 0.5 + 0.5 * n.y;
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    vec3 lit = base * (vec3(1.5, 1.35, 1.2) * dif * sh + vec3(0.18, 0.2, 0.3) * fill * occ);
    lit += glowCol(palLin(0.9)) * rim * 0.35 * occ;
    vec3 h = normalize(key - rd);
    lit += vec3(0.7) * pow(max(dot(n, h), 0.0), 40.0) * sh * occ;
    col = lit * (0.4 + 0.6 * occ);
  }
  col += glowCol(palLin(0.65)) * glowAcc * u_glow * 0.35;
  return finish(col, fragCoord);
}
`,
  }),
];
