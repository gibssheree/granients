import { defineShader } from '@/engine/shader';
import { GLITCH } from './common';

/**
 * Thermal camera: the brightness of the picture beneath is read as heat and shown in false
 * colour through one of the classic thermal palettes, softened like a low-resolution sensor,
 * with a little flickering sensor noise and an optional temperature scale and crosshair.
 */
export const generators = [
  defineShader({
    id: 'glitch.thermal',
    name: 'Thermal camera',
    effect: true,
    caps: { tile: 'none' },
    params: {
      palette: {
        type: 'select',
        label: 'Palette',
        group: 'color',
        default: 'ironbow',
        options: [
          { value: 'ironbow', label: 'Ironbow' },
          { value: 'rainbow', label: 'Rainbow' },
          { value: 'whitehot', label: 'White hot' },
          { value: 'blackhot', label: 'Black hot' },
          { value: 'arctic', label: 'Arctic' },
        ],
        rand: ['ironbow', 'ironbow', 'rainbow', 'arctic', 'whitehot'],
      },
      cold: { type: 'float', label: 'Coldest', group: 'color', hint: 'Brightness shown as the coldest colour.', default: 0.08, min: 0, max: 0.9, rand: [0.02, 0.15] },
      hot: { type: 'float', label: 'Hottest', group: 'color', hint: 'Brightness shown as the hottest colour.', default: 0.97, min: 0.1, max: 1, rand: [0.9, 1] },
      contrast: { type: 'float', label: 'Contrast', group: 'color', default: 1, min: 0.4, max: 3, rand: [0.85, 1.25] },
      bands: { type: 'int', label: 'Bands', group: 'color', hint: 'Cuts the heat into flat bands, like isotherms. 0 keeps it smooth.', default: 0, min: 0, max: 24, rand: [0, 0] },
      blur: { type: 'float', label: 'Sensor blur', group: 'texture', hint: 'Thermal sensors see coarsely; heat also glows past the edges of things.', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
      noise: { type: 'float', label: 'Sensor noise', group: 'texture', hint: '0 gives a still picture.', default: 0.3, min: 0, max: 1, rand: [0.2, 0.45] },
      hud: { type: 'bool', label: 'Scale and crosshair', group: 'render', hint: 'A temperature scale down the right side and a crosshair in the middle.', default: true },
    },
    frag: /* glsl */ `
${GLITCH}

vec3 stops(int pal, int i) {
  if (pal == 0) {
    // Ironbow: black, indigo, violet, crimson, orange, yellow, white.
    const vec3 S[7] = vec3[](vec3(0.02, 0.0, 0.06), vec3(0.17, 0.04, 0.42), vec3(0.56, 0.06, 0.55), vec3(0.88, 0.19, 0.12), vec3(0.97, 0.5, 0.04), vec3(0.99, 0.83, 0.24), vec3(1.0, 1.0, 0.9));
    return S[i];
  }
  if (pal == 1) {
    const vec3 S[7] = vec3[](vec3(0.04, 0.04, 0.25), vec3(0.12, 0.24, 1.0), vec3(0.0, 0.8, 1.0), vec3(0.18, 0.94, 0.42), vec3(1.0, 0.9, 0.0), vec3(1.0, 0.29, 0.0), vec3(1.0, 0.95, 0.95));
    return S[i];
  }
  if (pal == 4) {
    // Arctic: blues for cold, gold for hot.
    const vec3 S[7] = vec3[](vec3(0.02, 0.04, 0.16), vec3(0.06, 0.18, 0.5), vec3(0.14, 0.45, 0.8), vec3(0.6, 0.85, 0.95), vec3(0.98, 0.78, 0.38), vec3(1.0, 0.55, 0.1), vec3(1.0, 0.95, 0.75));
    return S[i];
  }
  float t = float(i) / 6.0;
  t = pal == 3 ? 1.0 - t : t;
  return vec3(t * t * (3.0 - 2.0 * t) * 0.97 + 0.015);
}

vec3 heatColour(float t) {
  t = clamp(t, 0.0, 1.0) * 6.0;
  int i = int(min(floor(t), 5.0));
  return mix(stops(u_palette, i), stops(u_palette, i + 1), t - float(i));
}

float heatAt(vec2 uv) {
  vec4 c = under(uv);
  // Transparent areas are cold.
  return luma(c.rgb) * c.a;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec4 src = backdrop(uv);
  float r = u_blur * 0.006;
  float h = heatAt(uv) * 0.3;
  float wsum = 0.3;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    vec2 o = vec2(cos(a), sin(a)) / asp;
    h += heatAt(uv + o * r) * 0.12 + heatAt(uv + o * r * 2.6) * 0.06;
    wsum += 0.18;
  }
  h /= wsum;

  // Sensor noise, flickering at the nine frames a second of many thermal cameras.
  float k = stepAt(9.0 * (u_noise > 0.0 ? 1.0 : 0.0));
  float cellPx = max(2.0 * u_unit, 1.0);
  h += (cellRnd(floor(fragCoord / cellPx), k, 1.0) - 0.5) * 0.05 * u_noise;
  h += (cellRnd(vec2(floor(fragCoord.y / cellPx), 0.0), k, 2.0) - 0.5) * 0.015 * u_noise;

  float t = (h - u_cold) / max(u_hot - u_cold, 0.01);
  t = clamp(0.5 + (t - 0.5) * u_contrast, 0.0, 1.0);
  if (u_bands > 1) t = floor(t * float(u_bands)) / float(u_bands - 1);
  vec3 col = heatColour(t);

  if (u_hud) {
    // Temperature scale: hot at the top, cold at the bottom, with a fine white frame and ticks.
    vec2 p = uv * asp;
    float x0 = asp.x - 0.075, x1 = asp.x - 0.055, y0 = 0.18, y1 = 0.82;
    float px = 1.0 / u_resolution.y;
    if (p.x > x0 - 2.0 * px && p.x < x1 + 2.0 * px && p.y > y0 - 2.0 * px && p.y < y1 + 2.0 * px) {
      bool inside = p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1;
      col = inside ? heatColour(1.0 - (p.y - y0) / (y1 - y0)) : vec3(0.95);
    }
    float tick = abs(fract((p.y - y0) / (y1 - y0) * 4.0 + 0.5) - 0.5) * (y1 - y0) / 4.0;
    if (p.x > x0 - 0.014 && p.x < x0 - 0.004 && p.y > y0 - px && p.y < y1 + px && tick < 1.2 * px) col = vec3(0.95);

    // Crosshair with a gap in the middle.
    vec2 d = abs(p - 0.5 * asp);
    float arm = 0.045, gap = 0.012, wline = 1.3 * px;
    bool cross = (d.y < wline && d.x > gap && d.x < arm) || (d.x < wline && d.y > gap && d.y < arm);
    if (cross) col = mix(col, vec3(0.97), 0.9);
  }
  return vec4(col, src.a);
}
`,
  }),
];
