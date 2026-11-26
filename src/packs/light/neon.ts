import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Neon tubes on a dark brick wall. Each tube is a glass line with a hot white-tinted core, a
 * tight coloured glow and a wide one, and it lights the bricks and mortar around it. One tube
 * stutters now and then, as old signs do.
 */
export const generators = [
  defineShader({
    id: 'light.neon',
    name: 'Neon sign',
    palette: { mode: 'discrete', min: 2, max: 5, default: ['#ff2bd6', '#22e4ff', '#ffb02e'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      design: {
        type: 'select',
        label: 'Design',
        group: 'shape',
        default: 'shapes',
        options: [
          { value: 'shapes', label: 'Overlapping shapes' },
          { value: 'waves', label: 'Wavy lines' },
          { value: 'frame', label: 'Frame and ring' },
        ],
        rand: ['shapes', 'waves', 'frame'],
      },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.4, rand: [0.85, 1.1] },
      tube: { type: 'float', label: 'Tube thickness', group: 'shape', default: 1, min: 0.4, max: 2.5, rand: [0.8, 1.4] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 1, min: 0.2, max: 2, rand: [0.8, 1.3] },
      wall: { type: 'color', label: 'Wall', group: 'color', default: '#3a292d' },
      bricks: { type: 'float', label: 'Brick texture', group: 'texture', default: 0.7, min: 0, max: 1, rand: [0.4, 0.9] },
      flicker: { type: 'float', label: 'Flicker', group: 'motion', hint: 'How often one tube stutters.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'How lively the sign is: its slow hum and how quickly a tube stutters.', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
${LIGHT}
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float sdTri(vec2 p, float r) {
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -2.0 * r, 0.0);
  return -length(p) * sign(p.y);
}
float sdRoundRect(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sine(vec2 p, float x0, float x1, float y, float amp, float freq, float ph) {
  // Distance to a wave between x0 and x1, from a few samples of the curve.
  float best = 1e9;
  vec2 prev = vec2(x0, y + amp * sin(ph));
  for (int i = 1; i <= 24; i++) {
    float x = mix(x0, x1, float(i) / 24.0);
    vec2 cur = vec2(x, y + amp * sin(freq * (x - x0) + ph));
    best = min(best, sdSeg(p, prev, cur));
    prev = cur;
  }
  return best;
}

// Distance from p to tube i of the chosen design (unit: frame height). 'count' tubes in all.
float tubeDist(vec2 p, int i, float s) {
  if (u_design == 0) {
    if (i == 0) return abs(length(p - vec2(-0.16, 0.0)) - 0.2);
    if (i == 1) return abs(sdTri((p - vec2(0.13, 0.03)) * vec2(1.0, -1.0), 0.21));
    if (i == 2) return min(sdSeg(p, vec2(-0.44, 0.3), vec2(0.42, 0.3)), sdSeg(p, vec2(0.36, -0.28), vec2(0.46, -0.28)));
    return abs(length(p - vec2(0.36, -0.2)) - 0.035);
  }
  if (u_design == 1) {
    float y = -0.21 + 0.14 * float(i);
    return sine(p, -0.52, 0.52, y, 0.045, 9.0 + 2.0 * float(i), float(i) * 1.7 + s);
  }
  if (i == 0) return abs(sdRoundRect(p, vec2(0.6, 0.34), 0.08));
  if (i == 1) return abs(length(p) - 0.19);
  if (i == 2) {
    float d = 1e9;
    for (int k = 0; k < 6; k++) {
      float x0 = -0.42 + 0.14 * float(k);
      d = min(d, sdSeg(p, vec2(x0, 0.25 * (k % 2 == 0 ? 1.0 : 0.82)), vec2(x0 + 0.14, 0.25 * (k % 2 == 0 ? 0.82 : 1.0))));
    }
    return d;
  }
  return abs(length(p) - 0.12);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  float scale = u_size * min(1.0, asp.x / 1.45);
  vec2 p = (uv - 0.5) * asp / scale;
  float s = floor(u_seed);
  int count = u_design == 1 ? 4 : (u_design == 0 ? 4 : 4);
  float r = 0.0055 * u_tube;

  // Flicker: one tube drops out on a few frames of the loop, chosen by the seed.
  float frames = floor(48.0 * min(u_speed, 2.0) + 0.5);
  float fi = floor(fract(u_phase) * frames);
  int flick = int(hash11(s * 3.0 + 1.0) * float(count));
  float hum = 1.0 + 0.06 * sin(TAU * cyc(0.1 * u_speed) * u_phase);

  vec3 light = vec3(0.0), wallLight = vec3(0.0), glass = vec3(0.0);
  float core = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= count) break;
    float d = tubeDist(p, i, s) * scale;
    vec3 c = palLight(i);
    float on = hum;
    if (i == flick) {
      float h = hash11(fi + s * 17.0);
      on *= h < 0.22 * u_flicker ? 0.12 + 0.3 * hash11(fi * 3.0 + 1.0) : 1.0;
    }
    // Glass tube: white-hot along the middle, tinted toward its sides.
    float t = smoothstep(r, r * 0.25, d);
    glass += mix(c, vec3(1.0), 0.55 * smoothstep(r * 0.7, 0.0, d)) * t * on * 2.2;
    core = max(core, t);
    // Glow in the air, tight and wide.
    light += c * on * u_glow * (0.55 * exp(-d / (0.012 * u_tube)) + 0.22 * exp(-d / 0.045) + 0.05 * exp(-d / 0.16));
    wallLight += c * on * u_glow * (1.1 * exp(-d / 0.05) + 0.4 * exp(-d / 0.2));
  }

  // Brick wall in artwork space, so it does not scale with the sign.
  vec2 w = (uv - 0.5) * asp;
  vec2 bsz = vec2(0.12, 0.05);
  vec2 g = w / bsz;
  float row = floor(g.y);
  g.x += mod(row, 2.0) * 0.5;
  vec2 cell = floor(g), f = fract(g);
  vec2 mortarD = min(f, 1.0 - f) * bsz;
  float mortar = 1.0 - smoothstep(0.0025, 0.0045, min(mortarD.x, mortarD.y));
  float tone = 0.75 + 0.5 * hash21(cell + s);
  float grit = 0.85 + 0.3 * vnoise(w * 160.0 + s) * vnoise(w * 37.0);
  vec3 albedo = toLinear(u_wall) * mix(1.0, tone * grit, u_bricks);
  albedo = mix(albedo, albedo * 0.45, mortar * u_bricks);
  // Bricks catch light on their upper edges a little.
  float bevel = smoothstep(0.0, 0.01, mortarD.y) * (1.0 - mortar);
  vec3 col = albedo * (0.06 + wallLight * (0.8 + 0.25 * bevel));
  col *= 1.0 - 0.3 * dot(w, w);

  col += light * (1.0 - core) + glass;
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
