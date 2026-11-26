import { defineShader } from '@/engine/shader';

/**
 * Classic metaballs: every ball adds a field that falls off with distance, and the surface is
 * drawn where the summed field crosses a threshold, so balls that come close flow into one another.
 * The field also gives a dome-like height, which is lit for a soft, rounded look.
 */
export const generators = [
  defineShader({
    id: 'liquid.metaballs',
    name: 'Metaballs',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#ff2a6d', '#ff9f1c', '#7b3bff', '#22d3ee', '#35e04f'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07060f' },
      count: { type: 'int', label: 'Balls', group: 'shape', default: 10, min: 3, max: 16, rand: [7, 13], animatable: false },
      size: { type: 'float', label: 'Ball size', group: 'shape', default: 0.1, min: 0.04, max: 0.22, rand: [0.08, 0.125] },
      spread: { type: 'float', label: 'Roaming', group: 'shape', hint: 'How far the balls wander from the middle.', default: 0.85, min: 0.2, max: 1.2, rand: [0.7, 1] },
      depth: { type: 'float', label: 'Roundness', group: 'light', hint: '0 is flat colour, 1 is a glossy dome.', default: 0.75, min: 0, max: 1, rand: [0.45, 0.95] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
// Ball i at this moment: centre (x: 0..aspect, y: 0..1) and radius. Paths use whole cycles, so they loop.
void ballAt(int i, out vec2 c, out float r) {
  float f = float(i), s = floor(u_seed);
  float h1 = hash11(f * 7.0 + 1.0 + s), h2 = hash11(f * 13.0 + 5.0 + s);
  float h3 = hash11(f * 17.0 + 9.0 + s), h4 = hash11(f * 23.0 + 3.0 + s);
  float ar = u_resolution.x / u_resolution.y;
  float a1 = TAU * (fract(cyc((0.03 + 0.06 * h1) * u_speed) * u_phase) * (h3 < 0.5 ? 1.0 : -1.0) + h3);
  float a2 = TAU * (fract(cyc((0.03 + 0.06 * h2) * u_speed) * u_phase) * (h4 < 0.5 ? 1.0 : -1.0) + h4);
  vec2 home = vec2(0.5 * ar, 0.5) + (vec2(h2, h1) - 0.5) * vec2(ar, 1.0) * 0.42 * u_spread;
  c = home + vec2(0.27 * ar, 0.29) * u_spread * vec2(sin(a1), cos(a2));
  r = u_size * min(ar, 1.0) * (0.55 + 0.9 * h4);       // sized by the short side of the artwork
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = uv * aspect();
  float field = 0.0, wsum = 0.0;
  vec2 grad = vec2(0.0);
  vec3 tint = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    if (i >= u_count) break;
    vec2 c; float r;
    ballAt(i, c, r);
    vec2 d = p - c;
    float d2 = dot(d, d) + 1e-5;
    // The field falls off with the fourth power of distance, so a ball keeps its own shape
    // until another comes close.
    float w = r * r / d2;
    w *= w;
    field += w;
    grad -= 4.0 * w * d / d2;
    // Much sharper weights for colour, so every ball keeps a territory of its own hue.
    float cw = w * w * w;
    tint += toLinear(u_colors[i % max(u_colorCount, 1)]) * cw;
    wsum += cw;
  }
  tint /= max(wsum, 1e-6);

  float px = 1.0 / u_resolution.y;
  float dist = (field - 1.0) / (length(grad) + 1e-5);     // roughly the distance to the surface
  float inside = smoothstep(-px, px, dist);

  // A single ball's field gives exactly a hemisphere here; merged balls give a smooth saddle.
  float fin = max(field, 1.0);
  float z = sqrt(clamp(1.0 - inversesqrt(fin), 0.0, 1.0));
  vec3 n = normalize(vec3(-grad * u_size * min(aspect().x, 1.0) / (4.0 * fin * sqrt(fin)), z + 0.04));
  vec3 light = normalize(vec3(-0.45, -0.6, 0.66));
  float diffuse = max(dot(n, light), 0.0);
  float spec = pow(max(reflect(-light, n).z, 0.0), 36.0);
  float rim = pow(1.0 - n.z, 3.0);
  vec3 domed = tint * (0.3 + 0.85 * diffuse) + tint * rim * 0.35 + vec3(spec) * 0.55;
  vec3 plain = tint * (0.82 + 0.18 * smoothstep(1.0, 3.0, field));
  vec3 ball = mix(plain, domed, u_depth);

  vec3 bg = toLinear(u_background) * (1.15 - 0.5 * length(uv - 0.5));
  float halo = pow(clamp(field, 0.0, 1.0), 0.7);
  bg += tint * halo * u_glow * 0.6;

  vec3 col = mix(bg, ball, inside);
  // Ease the brightest channel toward 1 instead of clipping, so highlights keep their colour.
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.8) col *= (0.8 + 0.2 * (1.0 - exp(-(peak - 0.8) / 0.2))) / peak;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
