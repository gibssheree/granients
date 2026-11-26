import { defineShader } from '@/engine/shader';

/**
 * Makes the picture beneath run like wet paint. Each column is pulled downward by a different
 * amount: a slow sag across the whole width plus separate drips that keep stretching and
 * easing back. The edges of the drips are lit so they read as thick, wet rivulets.
 */
export const generators = [
  defineShader({
    id: 'liquid.melt',
    name: 'Melt',
    effect: true,
    // Reads the picture from higher up the same column, so it cannot be rendered in separate tiles.
    caps: { tile: 'none' },
    params: {
      amount: { type: 'float', label: 'Melt', group: 'distort', hint: 'How far the picture has run.', default: 0.55, min: 0, max: 1, rand: [0.4, 0.75] },
      drips: { type: 'float', label: 'Drips', group: 'distort', hint: 'How many separate drips there are across the picture.', default: 10, min: 3, max: 40, step: 1, rand: [7, 16] },
      start: { type: 'float', label: 'Starts at', group: 'distort', hint: 'Everything above this height stays untouched (0 is the top).', default: 0.12, min: 0, max: 0.8, rand: [0.05, 0.3] },
      wobble: { type: 'float', label: 'Wobble', group: 'distort', hint: 'Sideways wavering as the paint runs.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      gloss: { type: 'float', label: 'Wet shine', group: 'light', hint: 'Light and shadow on the sides of each drip.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'How quickly the drips stretch and ease back.', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
// How far the column at x has run, 0..1. x is in artwork heights, so drips keep their width on any canvas.
float meltPull(float x) {
  float sd = floor(u_seed);
  float g = x * u_drips;
  float cell = floor(g);
  float pull = 0.0;
  for (int k = -1; k <= 1; k++) {
    float id = cell + float(k);
    float h1 = hash11(id * 3.0 + 1.0 + sd), h2 = hash11(id * 3.0 + 2.0 + sd), h3 = hash11(id * 3.0 + 3.0 + sd);
    float centre = id + 0.2 + 0.6 * h1;
    float width = 0.4 + 0.5 * h2;
    float reach = (0.3 + 0.7 * h3) * (0.72 + 0.28 * sin(TAU * (fract(cyc((0.05 + 0.07 * h2) * u_speed) * u_phase) + h1)));
    // A finger: steep sides and a rounded end, rather than a pointed bell.
    float t = clamp((1.0 - abs(g - centre) / width) * 1.3, 0.0, 1.0);
    float finger = mix(t * t * (3.0 - 2.0 * t), sqrt(1.0 - (1.0 - t) * (1.0 - t)), 0.2);
    pull = max(pull, reach * finger);
  }
  // A broad sag underneath, so nothing between the drips stays perfectly put.
  float sag = 0.5 + 0.5 * sin(x * 2.3 + mod(sd, TAU) + sin(x * 5.1 + TAU * fract(cyc(0.04 * u_speed) * u_phase)));
  return 0.22 * sag + 0.78 * pull;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float ar = u_resolution.x / u_resolution.y;
  float x = uv.x * ar;
  float below = max(uv.y - u_start, 0.0) / max(1.0 - u_start, 1e-3);
  float pull = meltPull(x);
  // Columns stretch from the start line down; the stretch never folds the picture over itself.
  float run = u_amount * 0.78 * pull * (1.0 - u_start);
  float srcY = uv.y - run * pow(below, 1.25);
  float waver = u_wobble * 0.012 * sin(uv.y * 16.0 + pull * 9.0 + TAU * fract(cyc(0.08 * u_speed) * u_phase)) * below * u_amount;
  vec4 src = backdrop(clamp(vec2(uv.x + waver / ar, srcY), 0.0, 1.0));

  // Sides of the drips: lit on the left, shaded on the right, stronger further down.
  float e = 0.12 / u_drips;
  float side = (meltPull(x + e) - meltPull(x - e)) * 0.5;
  float depth = u_gloss * u_amount * smoothstep(0.0, 0.5, below);
  float tilt = clamp(side * 2.0, -1.0, 1.0);
  vec3 col = src.rgb * (1.0 - 0.3 * depth * max(-tilt, 0.0));
  col += (0.25 + 0.75 * src.rgb) * depth * 0.22 * max(tilt, 0.0);
  return vec4(col, src.a);
}
`,
  }),
];
