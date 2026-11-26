import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * A polished slice of agate. The nodule's outline is a rough polygon; bands of chalcedony were
 * laid down inward from the wall, so each band follows the true distance to that outline and keeps
 * its angular "fortification" corners. Band widths and colours vary layer by layer, with thin milky
 * quartz seams between some of them, and the hollow centre is lined with sparkling quartz crystals.
 * A soft reflection of the studio light glides across the polished face.
 */
export const generators = [
  defineShader({
    id: 'nature.agate',
    name: 'Agate',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#2a3440', '#5d7489', '#b8c7d1', '#efe9dc', '#c27a3e', '#6b2f1e'], moods: ['cool', 'warm', 'soft', 'vivid', 'mono'] },
    params: {
      background: { type: 'color', label: 'Surface', group: 'color', default: '#111214' },
      size: { type: 'float', label: 'Slice size', group: 'shape', hint: 'Above 1 the slice fills the frame.', default: 0.95, min: 0.4, max: 2.5, rand: [0.8, 1.4] },
      bands: { type: 'float', label: 'Bands', group: 'shape', hint: 'How many layers fill the stone.', default: 1, min: 0.3, max: 2.5, rand: [0.7, 1.6] },
      corners: { type: 'float', label: 'Angularity', group: 'distort', hint: 'Rounded bands at 0, sharp fortification corners at 1.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.85] },
      ripple: { type: 'float', label: 'Ripple', group: 'distort', hint: 'Wobble within the bands.', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
      cavity: { type: 'float', label: 'Crystal hollow', group: 'shape', hint: 'Size of the crystal-lined hollow in the middle.', default: 0.25, min: 0, max: 0.8, rand: [0.1, 0.45] },
      sheen: { type: 'float', label: 'Polish', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      speed: { type: 'float', label: 'Light motion', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${NATURE}
const int SIDES = 13;

// Distance from p to the nodule's wall: a rough polygon, rounded off by 'corners'. Positive inside.
float wallDist(vec2 p) {
  float s = seedInt();
  vec2 v[SIDES];
  for (int i = 0; i < SIDES; i++) {
    float f = float(i);
    float a = (f + 0.35 * (hash11(f * 3.0 + s) - 0.5)) / float(SIDES) * TAU;
    float r = 1.0 + 0.22 * (hash11(f * 7.0 + 11.0 + s) - 0.5) + 0.12 * sin(a * 2.0 + s);
    v[i] = r * vec2(cos(a) * 1.18, sin(a));
  }
  float d = 1e9;
  bool inside = false;
  for (int i = 0; i < SIDES; i++) {
    vec2 a = v[i], b = v[(i + 1) % SIDES];
    vec2 e = b - a, w = p - a;
    vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(q, q));
    // Crossing test for inside/outside.
    if ((a.y > p.y) != (b.y > p.y) && p.x < a.x + (p.y - a.y) * e.x / e.y) inside = !inside;
  }
  float poly = (inside ? 1.0 : -1.0) * sqrt(d);
  float round = 1.0 - length(p * vec2(1.0 / 1.18, 1.0));
  return mix(round * 0.95, poly, u_corners);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float s = seedInt();
  vec2 p = (uv - 0.5) * aspect() * 2.25 / u_size;
  p = rot((hash11(s + 1.0) - 0.5) * 1.2) * p;

  // Warp the layers a little so the bands wander, as in real stone.
  vec2 warp = vec2(fbm(vec3(p * 1.6, s), 4), fbm(vec3(p * 1.6 + 7.3, s), 4));
  float d = wallDist(p + warp * 0.05 * u_ripple);
  d += fbm(vec3(p * 5.0, s + 2.0), 3) * 0.012 * u_ripple;

  vec3 bg = toLinear(u_background);
  vec3 col = bg * (1.0 - 0.25 * length(uv - 0.5));
  // Soft shadow of the slice on the surface beneath it.
  float shadow = smoothstep(-0.14, 0.02, wallDist(p - vec2(0.03, -0.05)));
  col *= 1.0 - 0.6 * shadow;

  float px = 2.25 / u_size / u_resolution.y * 1.5;
  float inSlice = smoothstep(-px, px, d);
  if (inSlice > 0.0) {
    float hollow = 0.06 + 0.5 * u_cavity;
    float dMax = 0.78;
    // Banding: depth from the wall, split into layers of random width and colour.
    float k = 16.0 + 22.0 * u_bands;
    // Widths vary: the depth is stretched and squeezed by slow noise before it is cut into layers.
    float t = d / dMax * k + 3.5 * fbm(vec3(d * 3.1, s, 0.5), 3) + 1.2 * fbm(vec3(d * 11.0, s + 9.0, 1.5), 2);
    float layer = floor(t);
    float within = fract(t);
    // Layers are grouped into runs of similar colour, as deposits came in phases.
    float run = floor(layer / 5.0);
    float tone = fract(hash11(run * 3.0 + s) + 0.18 * (hash11(layer + s * 2.0) - 0.5));
    vec3 band = toLinear(ramp(tone));
    // Translucent chalcedony: each layer is a little lighter at its outer edge.
    band *= 0.78 + 0.32 * smoothstep(0.0, 0.8, within) * (0.6 + 0.4 * hash11(layer * 5.0 + 1.0));
    // Thin milky seams between some layers.
    float seam = step(0.6, hash11(layer * 13.0 + s)) * smoothstep(0.12, 0.0, within);
    band = mix(band, vec3(0.88, 0.86, 0.82), seam * 0.7);
    // The outer rind is rough and earthy.
    float rind = smoothstep(0.05, 0.0, d);
    band = mix(band, toLinear(ramp(0.9)) * 0.45 * (0.7 + 0.6 * vnoise(p * 80.0)), rind);

    // Hair-fine growth lines run through every band.
    band *= 0.9 + 0.1 * sin(d * 520.0 + 3.0 * fbm(vec3(p * 4.0, s), 2)) * (0.5 + 0.5 * sin(d * 97.0));
    vec3 stone = band;
    // The crystal-lined hollow: quartz points, faceted and sparkling.
    float hd = d - (dMax - hollow);
    if (hollow > 0.07 && hd > -0.02) {
      vec2 g = p * 11.0;
      vec2 gi = floor(g);
      float best = 9.0, second = 9.0;
      vec2 bestR = vec2(0.0);
      float bestH = 0.0;
      for (int y = -1; y <= 1; y++)
        for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(float(x), float(y));
          vec2 hh = hash22(gi + o + s);
          vec2 r = o + hh - fract(g);
          float dd = dot(r, r);
          if (dd < best) { second = best; best = dd; bestR = r; bestH = hh.x; }
          else if (dd < second) second = dd;
        }
      // Each crystal is a little pyramid: facets catch the light at different angles.
      vec2 fdir = normalize(bestR + 1e-4);
      float facet = floor((atan(fdir.y, fdir.x) + PI) / TAU * 6.0);
      // Facets: lit from the upper left, darker on the far side of each point.
      vec2 facetDir = vec2(cos((facet + 0.5) / 6.0 * TAU - PI), sin((facet + 0.5) / 6.0 * TAU - PI));
      float shade = 0.5 + 0.5 * dot(facetDir, normalize(vec2(-0.6, 0.8))) * smoothstep(0.0, 0.3, sqrt(best));
      shade = mix(shade, hash11(facet + bestH * 50.0), 0.25);
      float edgeLine = smoothstep(0.0, 0.1, sqrt(second) - sqrt(best));
      vec3 quartz = mix(vec3(0.32, 0.34, 0.38), vec3(0.97, 0.97, 0.99), shade) * (0.45 + 0.55 * edgeLine);
      quartz *= mix(vec3(1.0), toLinear(ramp(0.25)) * 1.4, 0.25);
      // Sparkles that wink in whole cycles per loop.
      float tw = pow(max(sin(TAU * (cyc(0.3 * u_speed) * u_phase + bestH * 7.0)), 0.0), 24.0);
      quartz += vec3(1.0) * tw * smoothstep(0.15, 0.0, sqrt(best)) * 1.5 * u_sheen;
      // Deeper in, the hollow is dark between the crystal tips.
      float depth = smoothstep(0.0, hollow, hd);
      quartz *= mix(1.0, 0.35 + 0.65 * edgeLine, depth);
      stone = mix(stone, quartz, smoothstep(-0.02, 0.01, hd));
    }

    // Polished face: a broad soft window reflection gliding across, and a fine gloss.
    float a = TAU * cyc(0.05 * u_speed) * u_phase;
    vec2 lp = vec2(cos(a) * 0.9, sin(a) * 0.5 - 0.15);
    vec2 dl = rot(0.5) * (p - lp);
    float refl = exp(-dl.x * dl.x / 0.18 - dl.y * dl.y / 0.03);
    stone += vec3(0.9, 0.92, 0.95) * refl * 0.22 * u_sheen;
    stone *= 1.0 + 0.08 * u_sheen * (1.0 - smoothstep(0.0, 0.3, d));
    col = mix(col, stone, inSlice);
  }
  col = softClip(col, 0.85);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
