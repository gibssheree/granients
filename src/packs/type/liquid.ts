import { defineShader } from '@/engine/shader';

/**
 * Letters made of thick glossy liquid that sag into drips. The word is first smeared downward by
 * a different amount per column (drips that stretch and draw back up each loop, tapering as they
 * go), then blurred into a smooth field. Thresholding that field gives a single gooey surface, and
 * its slope is lit as a wet, rounded body with a sharp highlight and a soft shadow behind.
 */
export const generators = [
  defineShader({
    id: 'type.liquid',
    name: 'Liquid lettering',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#ff2e7e', '#ff7a3d', '#ffd36e'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    // Reads its blur buffers around each pixel, so it cannot be rendered in separate tiles.
    caps: { tile: 'none' },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'MELT', maxLength: 16, rand: ['MELT', 'DRIP', 'LIQUID', 'HONEY', 'GOO', 'SLIME', 'FLOW', 'WET'] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 500, max: 900, rand: [800, 900] },
      drip: { type: 'float', label: 'Drip length', group: 'distort', default: 0.55, min: 0, max: 1, rand: [0.4, 0.8] },
      drips: { type: 'float', label: 'Drips', group: 'distort', hint: 'How many drips fit across the canvas height.', default: 7, min: 2, max: 20, step: 1, rand: [5, 11] },
      goo: { type: 'float', label: 'Gooeyness', group: 'shape', hint: 'How soft and merged the liquid is.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.7] },
      wobble: { type: 'float', label: 'Wobble', group: 'distort', default: 0.35, min: 0, max: 1, rand: [0.2, 0.5] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#1b0f1f' },
    },
    texts: {
      word: (p) => ({ text: String(p.text || 'MELT'), size: 0.36, weight: Number(p.weight), fitWidth: 0.8, y: 0.42 }),
    },
    common: /* glsl */ `
float bell(float x) { return exp(-x * x); }
// How far the column at x (in artwork heights) has run, in artwork heights.
float pull(float x) {
  float sd = floor(u_seed);
  float g = x * u_drips;
  float cell = floor(g);
  float best = 0.0;
  for (int k = -1; k <= 1; k++) {
    float c = cell + float(k);
    float h1 = hash21(vec2(c, sd));
    float h2 = hash21(vec2(c + 17.0, sd));
    float h3 = hash21(vec2(c + 41.0, sd));
    float centre = c + 0.25 + 0.5 * h1;
    float width = 0.24 + 0.18 * h2;
    float cycle = 0.5 - 0.5 * cos(TAU * (cyc(0.1 * u_speed) * u_phase + h3));
    float len = (0.25 + 0.75 * h2 * h2) * cycle;
    best = max(best, len * bell((g - centre) / width));
  }
  // Every column sags a little; the drips run much further.
  float sag = 0.025 * (0.6 + 0.4 * sin(x * 7.0 + sd + TAU * cyc(0.1 * u_speed) * u_phase));
  return (best * 0.42 + sag) * u_drip;
}
`,
    passes: [
      {
        name: 'smear',
        scale: 0.5,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  float ax = u_resolution.x / u_resolution.y;
  float pl = pull(uv.x * ax);
  float m = textAt(u_word, uv);
  // Smear the letters downward, thinning toward the tip of each drip.
  // Smear the letters downward: the trail thins, then swells into a drop at the tip.
  float run = 0.0;
  for (int i = 1; i <= 32; i++) {
    float s = float(i) / 32.0;
    float w = 1.0 - 0.42 * s + 0.5 * exp(-pow((s - 0.88) / 0.1, 2.0));
    run = max(run, textAt(u_word, uv - vec2(0.0, pl * s)) * w);
  }
  // Only run off the underside: where there is ink below too, this is a counter and stays open.
  float below = 0.0;
  for (int i = 1; i <= 10; i++) below = max(below, textAt(u_word, uv + vec2(0.0, pl * float(i) / 10.0)));
  m = max(m, run * (1.0 - smoothstep(0.3, 0.7, below)));
  return vec4(m, 0.0, 0.0, 1.0);
}`,
      },
      {
        name: 'blurX',
        scale: 0.5,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  float r = (0.004 + 0.012 * u_goo) * u_resolution.y / u_resolution.x;
  float sum = 0.0, wsum = 0.0;
  for (int i = -8; i <= 8; i++) {
    float x = float(i) / 8.0;
    float w = exp(-x * x * 2.5);
    sum += P(u_smear, uv + vec2(x * r, 0.0)).r * w;
    wsum += w;
  }
  return vec4(sum / wsum, 0.0, 0.0, 1.0);
}`,
      },
      {
        name: 'blurY',
        scale: 0.5,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  float r = 0.004 + 0.012 * u_goo;
  float sum = 0.0, wsum = 0.0;
  for (int i = -8; i <= 8; i++) {
    float y = float(i) / 8.0;
    float w = exp(-y * y * 2.5);
    sum += P(u_blurX, uv + vec2(0.0, y * r)).r * w;
    wsum += w;
  }
  return vec4(sum / wsum, 0.0, 0.0, 1.0);
}`,
      },
    ],
    frag: /* glsl */ `
float liquid(vec2 uv) { return P(u_blurY, uv).r; }

// Highlights ease toward white instead of clipping; the colour's hue survives.
vec3 rolloff(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 0.8) {
    float np = 0.8 + 0.2 * (1.0 - exp(-(peak - 0.8) / 0.2));
    vec3 s = c * (np / peak);
    float w = clamp((peak - 0.8) / 3.0, 0.0, 1.0);
    c = mix(s, vec3(np), w * w);
  }
  return c;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 ax = aspect();
  vec2 p = uv * ax;
  float travel = 0.12 * u_speed * u_duration;
  vec2 wob = vec2(loopNoise(p * 3.0, travel), loopNoise(p * 3.0 + 9.1, travel)) * 0.008 * u_wobble;
  vec2 q = uv + wob / ax;

  float F = liquid(q);
  float e = 0.01;
  float fx = liquid(q + vec2(e / ax.x, 0.0)) - liquid(q - vec2(e / ax.x, 0.0));
  float fy = liquid(q + vec2(0.0, e)) - liquid(q - vec2(0.0, e));
  float aa = max(fwidth(F), 1e-4);
  float body = smoothstep(0.5 - aa, 0.5 + aa, F);

  // Background with a soft shadow of the liquid, offset down and to the right.
  vec3 bg = toLinear(u_background);
  vec3 col = bg * (1.08 - 0.25 * length(uv - vec2(0.5, 0.45)));
  float sh = smoothstep(0.15, 0.6, liquid(uv - vec2(0.012 / ax.x, 0.02)));
  col *= 1.0 - 0.55 * sh;

  // Surface: height from the field, normal from its slope (x right, y up, z toward the viewer).
  float h = smoothstep(0.45, 0.95, F);
  vec3 n = normalize(vec3(-fx, fy, 0.55 + 0.6 * h));
  vec3 L = normalize(vec3(-0.45, 0.6, 0.65));
  vec3 V = vec3(0.0, 0.0, 1.0);
  float lit = max(dot(n, L), 0.0);
  // Deeper colour lower down the drips, lighter on the letter bodies.
  float depth = clamp((uv.y - 0.25) * 1.4, 0.0, 1.0);
  vec3 base = toLinear(ramp(0.15 + 0.7 * depth));
  vec3 skin = base * (0.35 + 0.75 * lit);
  float fres = pow(1.0 - max(n.z, 0.0), 2.0);
  skin += toLinear(ramp(1.0)) * fres * 0.5;
  float spec = pow(max(dot(reflect(-L, n), V), 0.0), mix(18.0, 90.0, u_gloss));
  skin += vec3(1.0) * spec * (0.4 + 1.4 * u_gloss);
  // A soft window reflection across the top of each body.
  skin += vec3(0.7) * smoothstep(0.45, 0.9, n.y) * smoothstep(0.15, 0.6, n.z) * u_gloss * 0.45;
  skin += vec3(1.0) * pow(max(dot(reflect(-normalize(vec3(0.5, 0.75, 0.45)), n), V), 0.0), 40.0) * u_gloss * 0.35;
  col = mix(col, skin, body);

  return vec4(toSrgb(rolloff(col)), 1.0);
}
`,
  }),
];
