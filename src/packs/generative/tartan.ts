import { defineShader } from '@/engine/shader';

/**
 * Procedural weaving: the seed writes a tartan "sett" (a sequence of coloured stripes with even
 * thread counts, mirrored at each end), which is used for both the warp and the weft. The two are
 * woven thread by thread in a 2/2 twill, so the colours mix into the diagonal ribs of real cloth.
 * The cloth drifts by whole repeats per loop, under a slow sheen.
 */
export const generators = [
  defineShader({
    id: 'generative.tartan',
    name: 'Woven tartan',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#1f3b2c', '#0f1f3d', '#a31621', '#e8c547', '#f4f1e8', '#2a6f97'], moods: ['vivid', 'warm', 'cool', 'dark', 'soft'] },
    params: {
      stripes: { type: 'int', label: 'Stripes', group: 'shape', hint: 'Stripes in one half of the repeat.', default: 6, min: 2, max: 12, rand: [4, 8] },
      thread: { type: 'float', label: 'Thread size', group: 'shape', default: 4.5, min: 2, max: 14, rand: [3.5, 6.5] },
      width: { type: 'float', label: 'Stripe width', group: 'shape', hint: 'Threads in the widest stripes.', default: 26, min: 6, max: 60, rand: [16, 36] },
      weave: {
        type: 'select',
        label: 'Weave',
        group: 'texture',
        default: 'twill',
        options: [
          { value: 'twill', label: 'Twill' },
          { value: 'plain', label: 'Plain' },
          { value: 'herring', label: 'Herringbone' },
        ],
        rand: ['twill', 'twill', 'plain', 'herring'],
      },
      relief: { type: 'float', label: 'Thread relief', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      sheen: { type: 'float', label: 'Sheen', group: 'light', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0, rand: [-20, 20] },
      speed: { type: 'float', label: 'Drift', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
float stripeW(int k, float s) {
  // Thread counts in fours (so the weave repeats with the sett); a few narrow over-check lines.
  float h = hash11(float(k) * 5.0 + s + 1.0);
  float w = h < 0.3 ? 4.0 : 4.0 * floor(mix(1.0, u_width * 0.25, hash11(float(k) * 9.0 + s + 3.0)) + 0.5);
  return max(4.0, w);
}

int stripeColour(int k, float s) {
  int n = max(u_colorCount, 1);
  int c = int(hash11(float(k) * 11.0 + s + 7.0) * float(n));
  // Neighbours never share a colour.
  if (k > 0) {
    int prev = int(hash11(float(k - 1) * 11.0 + s + 7.0) * float(n));
    if (c == prev) c = (c + 1) % n;
  }
  return c % n;
}

// Colour index of thread i of the sett.
int threadColour(float i, float s, float half_) {
  float period = 2.0 * half_;
  float m = mod(i, period);
  if (m >= half_) m = period - 1.0 - m;
  float acc = 0.0;
  int c = 0;
  for (int k = 0; k < 12; k++) {
    if (k >= u_stripes) break;
    float w = stripeW(k, s);
    if (m >= acc && m < acc + w) c = stripeColour(k, s);
    acc += w;
  }
  return c;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float s = floor(u_seed);
  float half_ = 0.0;
  for (int k = 0; k < 12; k++) {
    if (k >= u_stripes) break;
    half_ += stripeW(k, s);
  }
  float period = 2.0 * half_;
  float tpx = u_thread * u_unit;
  vec2 p = rot(u_angle) * (fragCoord - 0.5 * u_resolution) / tpx;
  // Drift by whole repeats per loop, so the loop is exact.
  float moves = cyc(0.01 * u_speed);
  float drift = period * moves * u_phase;
  p += vec2(drift) + floor(period * vec2(hash11(s + 21.0), hash11(s + 22.0)));
  vec2 cell = floor(p);
  vec2 f = fract(p);

  vec3 warp = toLinear(u_colors[threadColour(cell.x, s, half_)]);
  vec3 weft = toLinear(u_colors[threadColour(cell.y, s, half_)]);
  float k;
  if (u_weave == 1) k = mod(cell.x + cell.y, 2.0);
  else if (u_weave == 2) {
    float band = floor(cell.x / 4.0);
    float dir = mod(band, 2.0) < 1.0 ? 1.0 : -1.0;
    k = mod(cell.x * dir + cell.y, 4.0) < 2.0 ? 1.0 : 0.0;
  } else k = mod(cell.x + cell.y, 4.0) < 2.0 ? 1.0 : 0.0;
  bool warpUp = k > 0.5;
  vec3 col = warpUp ? warp : weft;
  // Thread shading: round across the thread, darker where it dives under its neighbour.
  float across = warpUp ? f.x : f.y;
  float along = warpUp ? f.y : f.x;
  float round_ = 0.62 + 0.38 * sin(PI * across);
  float ends = 0.85 + 0.15 * smoothstep(0.0, 0.25, min(along, 1.0 - along));
  float fibre = 0.92 + 0.08 * sin((across * 2.0 + along * 5.0) * TAU * 0.5 + hash21(cell + s) * 6.0);
  vec3 detailed = col * mix(1.0, round_ * ends * fibre, u_relief);
  // Far away the threads blur into the mixed colour of warp and weft.
  vec3 mixed = mix(warp, weft, 0.5) * mix(1.0, 0.82, u_relief);
  col = mix(mixed, detailed, smoothstep(1.2, 3.0, tpx));

  // Gentle folds and a travelling sheen.
  vec2 q = uv * aspect();
  float fold = 0.94 + 0.06 * fbm(vec3(q * 1.6 + s, 0.0), 3);
  float sweep = (q.x * 0.7 + q.y * 0.5) * 0.5 - u_phase * moves;
  float sheen = pow(0.5 + 0.5 * cos(TAU * sweep), 10.0) * u_sheen * 0.35;
  col = col * fold + sheen * mix(col, vec3(1.0), 0.6);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
