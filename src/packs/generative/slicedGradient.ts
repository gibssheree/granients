import { defineShader } from '@/engine/shader';

/**
 * A posterised gradient cut into strips: each strip of seeded width carries the same banded
 * gradient, shifted by its own seeded amount and slowly sliding, with a soft shadow along each
 * cut like strips of printed paper laid side by side.
 */
export const generators = [
  defineShader({
    id: 'generative.slicedGradient',
    name: 'Sliced gradient',
    palette: { mode: 'ramp', min: 2, max: 10, default: ['#14213d', '#3a2e6e', '#8e3b8a', '#e0507a', '#ff8c61', '#ffd29d', '#fff4e0'] },
    params: {
      angle: { type: 'angle', label: 'Strip angle', group: 'shape', default: 0, rand: [-25, 25] },
      strips: { type: 'int', label: 'Strips', group: 'shape', default: 11, min: 1, max: 48, rand: [6, 18] },
      unevenness: { type: 'float', label: 'Uneven widths', group: 'shape', default: 0.7, min: 0, max: 1, rand: [0.3, 1] },
      steps: { type: 'int', label: 'Bands', group: 'color', hint: 'How many flat steps the gradient is cut into. 0 keeps it smooth.', default: 9, min: 0, max: 32, rand: [5, 14] },
      repeats: { type: 'float', label: 'Repeats', group: 'color', hint: 'How many times the gradient runs along a strip.', default: 1, min: 0.5, max: 4, rand: [0.7, 1.8] },
      offset: { type: 'float', label: 'Offset', group: 'shape', hint: 'How far the strips are shifted against each other.', default: 0.35, min: 0, max: 1, rand: [0.15, 0.6] },
      bend: { type: 'float', label: 'Bend', group: 'distort', default: 0.25, min: 0, max: 1, rand: [0, 0.5] },
      shadow: { type: 'float', label: 'Shadow', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.25, 0.7] },
      grain: { type: 'float', label: 'Grain', group: 'texture', default: 0.25, min: 0, max: 1, rand: [0.1, 0.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float s = floor(u_seed);
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp;
  vec2 q = rot(-u_angle) * p;
  // Across the strips: 0..1 over the picture's extent in that direction.
  float ext = abs(cos(u_angle)) * asp.x + abs(sin(u_angle)) * asp.y;
  float u = q.x / ext + 0.5;
  float v = q.y;

  // Find the strip by walking seeded widths.
  float total = 0.0;
  for (int k = 0; k < 48; k++) {
    if (k >= u_strips) break;
    total += mix(1.0, 0.25 + 1.5 * hash11(float(k) * 7.0 + s), u_unevenness);
  }
  float acc = 0.0;
  float idx = 0.0;
  float a0 = 0.0, a1 = 1.0;
  for (int k = 0; k < 48; k++) {
    if (k >= u_strips) break;
    float w = mix(1.0, 0.25 + 1.5 * hash11(float(k) * 7.0 + s), u_unevenness) / total;
    if (u >= acc && u < acc + w) { idx = float(k); a0 = acc; a1 = acc + w; }
    acc += w;
  }
  if (u >= 1.0) { idx = float(u_strips - 1); }
  float local = clamp((u - a0) / max(a1 - a0, 1e-4), 0.0, 1.0);

  float turn = TAU * cyc(0.04 * u_speed) * u_phase;
  float h = hash11(idx * 13.0 + s + 5.0);
  float dir = hash11(idx * 3.0 + s + 2.0) > 0.5 ? 1.0 : -1.0;
  float shift = u_offset * (h - 0.5) * 1.6 + 0.18 * u_offset * sin(turn * dir + h * TAU) + 0.04 * sin(turn);
  float t = (v + 0.5) * u_repeats + shift + u_bend * 0.25 * sin(PI * (u * 2.0 - 0.5) + h * 3.0);
  float tri = 1.0 - abs(2.0 * fract(t * 0.5) - 1.0);
  float stepsF = float(u_steps);
  float g = u_steps > 0 ? floor(tri * stepsF) / max(stepsF - 1.0, 1.0) : tri;
  // Anti-alias band edges.
  if (u_steps > 0) {
    float f = tri * stepsF;
    float e = fract(f);
    float w = fwidth(f);
    float soft = smoothstep(1.0 - w, 1.0, e);
    g = mix(g, min(1.0, (floor(f) + 1.0) / max(stepsF - 1.0, 1.0)), soft);
  }
  vec3 col = toLinear(ramp(clamp(g, 0.0, 1.0)));

  // A shadow cast by each strip onto the next.
  float px = fwidth(u);
  float shade = 1.0 - u_shadow * 0.35 * smoothstep(0.035, 0.0, local * (a1 - a0) * ext) * step(0.5, idx);
  col *= shade;
  col *= 1.0 + u_shadow * 0.06 * smoothstep(px * 3.0, 0.0, (a1 - u));

  float n = hash21(fragCoord / max(u_unit, 0.001) * 0.5 + s) - 0.5;
  col *= 1.0 + n * 0.12 * u_grain;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
