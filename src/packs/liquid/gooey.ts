import { defineShader } from '@/engine/shader';
import { PALETTE_LIT } from './glsl';

/**
 * Thick slime hanging from the top of the frame. Each drip stretches, swells at its tip and lets
 * a drop go; the drop pulls a thinning thread behind it and is swallowed by the pool below.
 * Everything is one smooth-union distance field, bevelled and lit for a thick glossy edge.
 */
export const generators = [
  defineShader({
    id: 'liquid.gooey',
    name: 'Goo',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#06331b', '#12893a', '#5fe04a', '#e2ffa6'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#1b1033' },
      drips: { type: 'int', label: 'Drips', group: 'shape', default: 6, min: 2, max: 10, rand: [4, 8], animatable: false },
      length: { type: 'float', label: 'Drip length', group: 'shape', default: 0.42, min: 0.15, max: 0.65, rand: [0.32, 0.5] },
      thickness: { type: 'float', label: 'Thickness', group: 'shape', default: 1, min: 0.5, max: 1.8, rand: [0.8, 1.3] },
      ceiling: { type: 'float', label: 'Goo on top', group: 'shape', hint: 'How far the goo hangs down from the top edge.', default: 0.13, min: 0.03, max: 0.3, rand: [0.09, 0.18] },
      stretch: { type: 'float', label: 'Stretchiness', group: 'distort', hint: 'How long threads hold before they snap.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      bevel: { type: 'float', label: 'Edge thickness', group: 'light', default: 0.5, min: 0.1, max: 1, rand: [0.35, 0.7] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.7, 1.5] },
    },
    frag: /* glsl */ `
${PALETTE_LIT}
float gooSmin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float gooSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

// Signed distance to the goo (negative inside). p is x: 0..aspect, y: 0..1.
float gooField(vec2 p) {
  float ar = u_resolution.x / u_resolution.y;
  float s = floor(u_seed);
  float k = 0.03 + 0.085 * u_stretch;
  float a = TAU * fract(cyc(0.05 * u_speed) * u_phase);
  float top = u_ceiling + 0.02 * sin(p.x * 6.0 + a + mod(s, TAU)) + 0.012 * sin(p.x * 13.0 - 2.0 * a + mod(1.7 * s, TAU));
  float d = p.y - top;
  float pool = (0.95 + 0.014 * sin(p.x * 7.0 - a + mod(2.0 * s, TAU))) - p.y;
  float n = float(u_drips);
  for (int i = 0; i < 10; i++) {
    if (i >= u_drips) break;
    float f = float(i);
    float h1 = hash11(f * 7.0 + 1.0 + s), h2 = hash11(f * 13.0 + 5.0 + s), h3 = hash11(f * 17.0 + 9.0 + s);
    float x = ar * (f + 0.5 + (h1 - 0.5) * 0.7) / n;
    // One cycle: the drip grows (0..0.6), lets a drop go, and springs back while the drop falls.
    float ph = fract(fract(cyc((0.06 + 0.05 * h2) * u_speed) * u_phase) + h3);
    float grow = smoothstep(0.0, 0.6, ph);
    float held = grow * (1.0 - smoothstep(0.6, 0.74, ph));
    float full = u_length * (0.45 + 0.55 * h1);
    // Thinner on a narrow canvas, where the drips stand closer together.
    float neck = 0.02 * u_thickness * (0.7 + 0.6 * h2) * clamp(ar * 0.75, 0.55, 1.0);
    vec2 tip = vec2(x, u_ceiling + full * mix(0.3, 1.0, held));
    d = gooSmin(d, gooSegment(p, vec2(x, u_ceiling - 0.03), tip) - neck, k);
    d = gooSmin(d, length(p - tip) - neck * (1.25 + 1.0 * held), k);
    if (ph > 0.6) {
      float fall = (ph - 0.6) / 0.4;
      float y0 = u_ceiling + full;
      vec2 c = vec2(x, mix(y0, 1.14, fall * fall));
      vec2 q = (p - c) * vec2(1.0 + 0.5 * fall * (1.0 - fall), 1.0);       // a falling drop is a little taller than wide
      d = gooSmin(d, length(q) - neck * 2.1, k);
    }
  }
  return gooSmin(d, pool, k);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = uv * aspect();
  float d = gooField(p);
  float e = 0.003;
  vec2 g = vec2(gooField(p + vec2(e, 0.0)) - d, gooField(p + vec2(0.0, e)) - d) / e;
  g /= max(length(g), 1e-4);
  float px = 1.0 / u_resolution.y;
  float inside = smoothstep(px, -px, d);

  // Bevel: a rounded shoulder of the chosen width, flat on top.
  float w = 0.012 + 0.05 * u_bevel;
  float t = clamp(-d / w, 0.0, 1.0);
  float z = sqrt(1.0 - (1.0 - t) * (1.0 - t));
  vec3 n = normalize(vec3(g * (1.0 - t), z + 0.03));

  vec3 light = normalize(vec3(-0.5, -0.62, 0.6));
  float diffuse = dot(n, light);
  float spec = pow(max(reflect(-light, n).z, 0.0), 26.0);
  // A second, crisp highlight gives the wet "sticker" shine.
  float shine = smoothstep(0.82, 0.9, max(reflect(-light, n).z, 0.0));
  float tone = clamp(0.36 + 0.5 * diffuse - 0.1 * (uv.y - 0.5), 0.0, 1.0);
  vec3 goo = paletteLit(tone, 0.03 + 0.9 * tone * tone);
  goo *= 0.86 + 0.14 * t;
  goo += vec3(1.0) * (spec * 0.35 + shine * 0.5) * u_gloss;

  // Background with a soft shadow cast down and to the right.
  vec3 bg = toLinear(u_background) * (1.1 - 0.35 * length(uv - vec2(0.5, 0.45)));
  float shadow = smoothstep(0.035, -0.01, gooField(p - vec2(0.014, 0.02)));
  bg *= 1.0 - 0.42 * shadow;

  vec3 col = mix(bg, goo, inside);
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.85) col *= (0.85 + 0.15 * (1.0 - exp(-(peak - 0.85) / 0.15))) / peak;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
