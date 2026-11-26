import { defineShader } from '@/engine/shader';
import { GLITCH } from './common';

/**
 * Pixel sorting, in the manner of Kim Asendorf. Along every row (or column), runs of pixels whose
 * brightness lies between two thresholds are sorted by brightness, hue or saturation, which
 * melts them into streaks of smoothly ordered colour; pixels outside the thresholds stay put.
 *
 * Each pixel finds the ends of its own run by stepping along the line and then halving the gap,
 * reads 32 evenly spaced samples of the run, ranks them, and takes the sample whose rank matches
 * its own position in the run (blending between neighbouring ranks). Thresholds and streak
 * lengths jump in steps.
 */
export const generators = [
  defineShader({
    id: 'glitch.pixelSort',
    name: 'Pixel sort',
    effect: true,
    caps: { tile: 'none' },
    params: {
      direction: {
        type: 'select',
        label: 'Direction',
        group: 'shape',
        default: 'down',
        options: [
          { value: 'across', label: 'Across (rows)' },
          { value: 'down', label: 'Down (columns)' },
        ],
        rand: ['across', 'across', 'down'],
      },
      key: {
        type: 'select',
        label: 'Sort by',
        group: 'color',
        default: 'brightness',
        options: [
          { value: 'brightness', label: 'Brightness' },
          { value: 'hue', label: 'Hue' },
          { value: 'saturation', label: 'Saturation' },
        ],
        rand: ['brightness', 'brightness', 'hue', 'saturation'],
      },
      low: { type: 'float', label: 'Darkest sorted', group: 'distort', hint: 'Pixels darker than this stay where they are and break the streaks.', default: 0.22, min: 0, max: 1, rand: [0.12, 0.35] },
      high: { type: 'float', label: 'Brightest sorted', group: 'distort', hint: 'Pixels brighter than this stay where they are.', default: 0.9, min: 0, max: 1, rand: [0.75, 0.97] },
      reverse: { type: 'bool', label: 'Light to dark', group: 'color', hint: 'Off puts the dark end of each streak first.', default: false, rand: 0.4 },
      length: { type: 'float', label: 'Longest streak', group: 'shape', hint: 'As a share of the picture’s width (or height, sorting down).', default: 0.45, min: 0.03, max: 1, rand: [0.3, 0.65] },
      breaks: { type: 'float', label: 'Uneven streaks', group: 'shape', hint: 'Each line gets its own streak length.', default: 0.65, min: 0, max: 1, rand: [0.45, 0.85] },
      jitter: { type: 'float', label: 'Flicker', group: 'motion', hint: 'How much the thresholds jump at each step.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      rate: { type: 'float', label: 'Changes per second', group: 'motion', hint: '0 keeps one sort.', default: 4, min: 0, max: 16, step: 1, rand: [2, 6] },
    },
    frag: /* glsl */ `
${GLITCH}

float sortKey(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  if (u_key == 1) {
    float d = mx - mn;
    if (d < 1e-4) return 0.0;
    float h = mx == c.r ? mod((c.g - c.b) / d, 6.0) : mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0;
    return h / 6.0;
  }
  if (u_key == 2) return mx > 1e-4 ? (mx - mn) / mx : 0.0;
  return luma(c);
}

// The picture at 'x' along the sort direction, on the line at 'y' across it.
vec4 pic(float x, float y) { return under(u_direction == 1 ? vec2(y, x) : vec2(x, y)); }
bool sorted(float x, float y, float lo, float hi) { float l = luma(pic(x, y).rgb); return l >= lo && l <= hi; }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  bool down = u_direction == 1;
  float x = down ? uv.y : uv.x;
  float y = down ? uv.x : uv.y;
  float axisPx = down ? u_resolution.y : u_resolution.x;
  float k = stepAt(u_rate);
  float lo = clamp(u_low + (rnd(k, 1.0) - 0.5) * 0.3 * u_jitter, 0.0, 1.0);
  float hi = clamp(u_high + (rnd(k, 2.0) - 0.5) * 0.2 * u_jitter, 0.0, 1.0);
  vec4 here = under(uv);
  float lh = luma(here.rgb);
  if (lh < lo || lh > hi) return here;

  // Each line, one artwork unit thick, is cut into segments of its own length.
  float rowPx = down ? fragCoord.x : fragCoord.y;
  float row = floor(rowPx / max(u_unit, 1.0));
  float L = u_length * (1.0 - 0.85 * u_breaks * cellRnd(vec2(row, 0.0), k, 3.0));
  float off = cellRnd(vec2(row, 1.0), k, 4.0) * L;
  float segA = max(floor((x + off) / L) * L - off, 0.0);
  float segB = min(floor((x + off) / L) * L - off + L, 1.0);

  // Find the ends of this run: step along the line, then halve the last gap.
  float stepL = L / 40.0;
  float a = x;
  bool hit = false;
  for (int i = 0; i < 44; i++) {
    float t = max(a - stepL, segA);
    if (t >= a) break;
    if (!sorted(t, y, lo, hi)) { hit = true; break; }
    a = t;
  }
  if (hit) {
    float l0 = max(a - stepL, segA), h0 = a;
    for (int j = 0; j < 6; j++) { float m = 0.5 * (l0 + h0); if (sorted(m, y, lo, hi)) h0 = m; else l0 = m; }
    a = h0;
  }
  float b = x;
  hit = false;
  for (int i = 0; i < 44; i++) {
    float t = min(b + stepL, segB);
    if (t <= b) break;
    if (!sorted(t, y, lo, hi)) { hit = true; break; }
    b = t;
  }
  if (hit) {
    float l0 = b, h0 = min(b + stepL, segB);
    for (int j = 0; j < 6; j++) { float m = 0.5 * (l0 + h0); if (sorted(m, y, lo, hi)) l0 = m; else h0 = m; }
    b = l0;
  }
  float len = b - a;
  if (len * axisPx < 3.0) return here;

  // Sample the run, rank the samples, and take the one whose rank matches this pixel's place.
  const int N = 32;
  float keys[N];
  vec3 cols[N];
  for (int i = 0; i < N; i++) {
    vec3 c = pic(a + (float(i) + 0.5) / float(N) * len, y).rgb;
    cols[i] = c;
    keys[i] = sortKey(c);
  }
  float f = clamp((x - a) / len, 0.0, 1.0);
  if (u_reverse) f = 1.0 - f;
  float r = clamp(f * float(N) - 0.5, 0.0, float(N - 1));
  float r0 = floor(r);
  vec3 c0 = cols[0], c1 = cols[0];
  for (int i = 0; i < N; i++) {
    float rank = 0.0;
    for (int j = 0; j < N; j++) {
      if (keys[j] < keys[i] || (keys[j] == keys[i] && j < i)) rank += 1.0;
    }
    if (rank == r0) c0 = cols[i];
    if (rank == r0 + 1.0) c1 = cols[i];
  }
  if (r0 >= float(N - 1)) c1 = c0;
  return vec4(mix(c0, c1, r - r0), here.a);
}
`,
  }),
];
