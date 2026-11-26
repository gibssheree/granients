import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Pixel art: a sixteen-bit sunset landscape drawn on a grid of big square pixels, using only the
 * palette's colours and ordered dithering between them. Clouds, mountains, a forested shore and a
 * shimmering lake scroll by in parallax, one whole pixel at a time. The pixel size follows the
 * artwork, so an export at any size shows the same picture.
 */
export const generators = [
  defineShader({
    id: 'retro.pixel',
    name: 'Pixel art landscape',
    palette: { mode: 'discrete', min: 4, max: 12, default: ['#120d26', '#2b1b4a', '#5a2a6e', '#9c3b6e', '#d9576b', '#f28c5b', '#ffc673', '#fff2c2'], moods: ['vivid', 'warm', 'cool', 'soft', 'dark'] },
    params: {
      pixel: { type: 'float', label: 'Pixel size', group: 'shape', hint: 'Size of one pixel, relative to the artwork.', default: 6, min: 3, max: 16, rand: [5, 8] },
      horizon: { type: 'float', label: 'Horizon', group: 'shape', default: 0.6, min: 0.45, max: 0.75, rand: [0.55, 0.65] },
      mountains: { type: 'float', label: 'Mountains', group: 'shape', default: 1, min: 0, max: 1.5, rand: [0.7, 1.2] },
      trees: { type: 'bool', label: 'Forest', group: 'shape', default: true, rand: 0.8 },
      clouds: { type: 'float', label: 'Clouds', group: 'shape', default: 0.6, min: 0, max: 1, rand: [0.3, 0.8] },
      sun: { type: 'bool', label: 'Sun', group: 'shape', default: true, rand: 0.85 },
      dither: { type: 'float', label: 'Dithering', group: 'texture', hint: 'Mixes neighbouring colours with a checker pattern, like old consoles.', default: 1, min: 0, max: 1, rand: [0.6, 1] },
      speed: { type: 'float', label: 'Scroll speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

const float PERIOD = 480.0;   // every layer repeats after this many pixels, so scrolling loops
float bay;

// Periodic value noise along x: knots every 'spacing' pixels, repeating every PERIOD pixels.
float pn(float x, float spacing, float k) {
  float xi = x / spacing;
  float i = floor(xi), f = fract(xi);
  float P = PERIOD / spacing;
  float a = hash11(mod(i, P) + k * 97.0 + seedInt() * 13.0);
  float b = hash11(mod(i + 1.0, P) + k * 97.0 + seedInt() * 13.0);
  return mix(a, b, f * f * (3.0 - 2.0 * f));
}

// A palette colour by brightness (0 dark .. 1 light), dithered between neighbouring colours.
vec3 shade(float v) {
  float x = clamp(v, 0.0, 1.0) * float(sp_n - 1);
  float t = mix(0.5, bay, u_dither);
  return palAt(int(clamp(floor(x + t), 0.0, float(sp_n - 1))));
}

float scroll(float rate) { return floor(fract(u_phase * cyc(rate * u_speed)) * PERIOD); }

// The scene above the water line, as a brightness, at pixel (x, y).
float sky(float x, float y, float G, float hz) {
  float t = clamp(y / hz, 0.0, 1.0);
  float v = 0.42 + 0.5 * pow(t, 1.4);
  float W = u_resolution.x / u_resolution.y * G;
  if (u_sun) {
    vec2 sc = vec2(W * 0.68, hz - G * 0.17);
    float d = length(vec2(x, y) - sc);
    float R = G * 0.085;
    if (d < R) v = 1.0;
    else if (d < R + 2.0) v = max(v, 0.9);
    else v = max(v, v + 0.12 * exp(-(d - R) / (G * 0.08)));
  }
  // Clouds: long puffy bands drifting slowly.
  if (u_clouds > 0.0) {
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float yc = hz * (0.22 + 0.22 * fi);
      float cx = x + scroll(0.03 + 0.03 * fi);
      float h = pn(cx, 22.0 - 6.0 * fi, 3.0 + fi) * (0.6 + 0.4 * pn(cx, 8.0, 5.0 + fi));
      float thick = G * (0.05 - 0.015 * fi) * smoothstep(0.55 - 0.35 * u_clouds, 0.95, h);
      float dy = y - yc;
      if (dy > -thick && dy < thick * 0.45) v = dy > thick * 0.05 ? 0.78 - 0.1 * fi : 0.9 - 0.1 * fi;
    }
  }
  // Far mountains with snowy peaks.
  if (u_mountains > 0.0) {
    float mx = x + scroll(0.02);
    float m = pn(mx, 30.0, 1.0);
    float top = hz - G * u_mountains * (0.05 + 0.2 * pow(m, 1.6) * (0.75 + 0.25 * pn(mx, 6.0, 2.0)));
    if (y > top) {
      v = mix(0.36, 0.28, clamp((y - top) / max(hz - top, 1.0), 0.0, 1.0));
      if (y < top + 2.5 + 3.0 * m && m > 0.55) v = 0.86;
    }
  }
  // The far shore: rounded hills and a pine forest.
  float hx = x + scroll(0.06);
  float top2 = hz - G * (0.02 + 0.05 * pn(hx, 16.0, 4.0));
  if (y > top2) v = 0.16;
  if (u_trees) {
    float slot = floor(hx / 7.0);
    float lx = mod(hx, 7.0) - 3.5;
    float th = 5.0 + 7.0 * hash11(mod(slot, PERIOD / 7.0) + seedInt());
    float base = hz - G * (0.02 + 0.05 * pn(slot * 7.0 + 3.5, 16.0, 4.0)) + 1.0;
    float rel = y - (base - th);
    if (rel > 0.0 && y < base && abs(lx) <= rel * 0.42 + 0.5) v = 0.08;
  }
  return v;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  sortPalette();
  float cs = u_pixel * u_unit;
  vec2 cell = floor(fragCoord / cs);
  bay = bayer4(cell);
  float G = u_resolution.y / cs;
  float x = cell.x + 0.5, y = cell.y + 0.5;
  float hz = floor(G * u_horizon);
  float shore = floor(G * 0.86);
  float v;
  if (y < hz) {
    v = sky(x, y, G, hz);
  } else if (y < shore) {
    // The lake: the scene mirrored, darker, broken by ripples and glints.
    float dy = y - hz;
    float row = floor(dy);
    float wob = floor(2.5 * sin(row * 1.7 + TAU * fract(u_phase * cyc(0.5 * u_speed))) * min(1.0, dy / 6.0));
    v = sky(x + wob, hz - dy - 1.0, G, hz) * 0.72 - 0.04;
    float glint = hash21(vec2(floor((x + scroll(0.1)) / 5.0), row + seedInt()));
    float on = step(0.5, fract(fract(u_phase * cyc(1.0 * u_speed)) + glint * 3.0));
    if (glint > 0.9 && mod(row, 2.0) < 1.0) v = mix(v, 0.95, on * 0.85);
  } else {
    // The near bank: dark grass with tufts and the odd flower.
    float gx = x + scroll(0.12);
    float tuft = step(0.6, hash11(mod(floor(gx), PERIOD) + seedInt() * 5.0));
    v = 0.0;
    if (y < shore + 1.0 + tuft * 2.0 * step(0.5, hash11(mod(floor(gx / 2.0), PERIOD) + 3.0))) v = 0.14;
    if (hash21(vec2(mod(floor(gx), PERIOD), floor(y))) > 0.995) v = 0.7;
  }
  return vec4(shade(v), 1.0);
}
`,
  }),
];
