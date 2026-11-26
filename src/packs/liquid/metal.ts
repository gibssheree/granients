import { defineShader } from '@/engine/shader';
import { PALETTE_LIT } from './glsl';

/**
 * Molten metal: a surface of rounded swells that meet in soft creases, like beads of mercury
 * pressed together. It is lit by one broad warm lamp and a rim light, and the palette gives the
 * metal its colour from deepest shadow to brightest highlight (gold by default).
 */
export const generators = [
  defineShader({
    id: 'liquid.metal',
    name: 'Liquid metal',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#120701', '#4f2a05', '#b9781a', '#f6c452', '#fff6d6'], moods: ['warm', 'mono', 'cool'] },
    params: {
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.75, 1.4] },
      flow: { type: 'float', label: 'Flow', group: 'distort', hint: 'How much the swells are pulled out of round.', default: 0.6, min: 0, max: 1.5, rand: [0.3, 0.9] },
      detail: { type: 'float', label: 'Ripples', group: 'texture', hint: 'Smaller swells on top of the large ones.', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
      relief: { type: 'float', label: 'Relief', group: 'distort', default: 1, min: 0.3, max: 2.5, rand: [0.75, 1.4] },
      shine: { type: 'float', label: 'Shine', group: 'light', hint: 'Low is brushed and soft, high is wet and mirror-like.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      lightAngle: { type: 'angle', label: 'Light direction', group: 'light', default: 215, rand: [180, 270] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${PALETTE_LIT}
float metalHeight(vec2 p) {
  float travel = 0.05 * u_speed * u_duration;
  float a = TAU * fract(cyc(0.03 * u_speed) * u_phase);
  float sd = u_seed * 0.61;
  float sa = mod(sd, TAU);
  vec2 q = p + 0.3 * u_flow * vec2(sin(p.y * 1.3 + a + sa), cos(p.x * 1.1 - a + sa * 1.3));
  float n1 = loopNoise(q + sd, travel);
  float n2 = loopNoise(q * 2.4 + 31.7 + sd, travel * 1.6);
  // |noise| is zero along lines and rounded in between: swells with creases where they meet.
  float big = sqrt(n1 * n1 + 0.006);
  float small = sqrt(n2 * n2 + 0.004);
  return big + small * 0.3 * u_detail;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect() * u_scale * 3.0;
  float e = 0.012;
  float h = metalHeight(p);
  vec2 slope = vec2(metalHeight(p + vec2(e, 0.0)) - h, metalHeight(p + vec2(0.0, e)) - h) / e;
  vec3 n = normalize(vec3(-slope * 0.85 * u_relief, 1.0));
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);

  vec3 key = normalize(vec3(cos(u_lightAngle) * 0.62, sin(u_lightAngle) * 0.62, 0.78));
  vec3 rimDir = normalize(vec3(-key.xy * 1.4, 0.45));
  float facing = dot(n, key);
  float gloss = mix(5.0, 26.0, u_shine);

  // Brightness of what the metal reflects: a broad lamp, a rim light, a dim room.
  float b = 0.1 + 0.34 * smoothstep(-0.35, 0.95, facing);
  b += 0.62 * pow(max(dot(r, key), 0.0), gloss);
  b += 0.22 * pow(max(dot(r, rimDir), 0.0), gloss * 0.6);
  b -= 0.16 * smoothstep(0.09, 0.0, h) ;                         // creases stay dark
  b = clamp(b, 0.0, 1.0);

  vec3 col = paletteLit(b, pow(b, 2.0) * 0.94);
  col += paletteLit(1.0, 0.92) * pow(max(dot(r, key), 0.0), 60.0 + 140.0 * u_shine) * (0.3 + 0.6 * u_shine);

  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.85) col *= (0.85 + 0.15 * (1.0 - exp(-(peak - 0.85) / 0.15))) / peak;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
