import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Retro halftone: a pop-art comic panel built from Ben-Day dots. A jagged explosion with a
 * dot-shaded inner burst bursts out of a dotted background with action lines, and your word sits
 * in the middle with a black outline and a solid 3D shadow. The burst throbs and the dots ripple.
 */
export const generators = [
  defineShader({
    id: 'retro.halftone',
    name: 'Pop-art halftone panel',
    palette: { mode: 'discrete', min: 3, max: 4, default: ['#ffd60a', '#e5232e', '#1f68d6', '#fff6e0'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Word', group: 'shape', default: 'POW!', maxLength: 10, rand: ['POW!', 'WHAM!', 'BOOM!', 'ZAP!', 'KAPOW!', 'BANG!', 'POP!', 'WOW!'] },
      dot: { type: 'float', label: 'Dot size', group: 'texture', hint: 'Spacing of the printed dots.', default: 16, min: 6, max: 40, rand: [12, 22] },
      spikes: { type: 'int', label: 'Spikes', group: 'shape', default: 14, min: 7, max: 24, rand: [11, 17] },
      jag: { type: 'float', label: 'Jaggedness', group: 'shape', default: 0.6, min: 0.1, max: 1, rand: [0.45, 0.8] },
      size: { type: 'float', label: 'Burst size', group: 'shape', default: 1, min: 0.6, max: 1.3, rand: [0.9, 1.1] },
      lines: { type: 'float', label: 'Action lines', group: 'shape', default: 0.7, min: 0, max: 1, rand: [0.4, 0.9] },
      frame: { type: 'bool', label: 'Panel border', group: 'shape', default: true, rand: 0.8 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    texts: {
      word: (p) => ({ text: String(p.text || 'POW!'), size: 0.26, weight: 900, italic: true, fitWidth: 0.56, y: 0.5, letterSpacing: -0.02 }),
    },
    frag: /* glsl */ `
${RETRO_GLSL}

float px, U, ar, cell;

// Coverage of a Ben-Day dot screen at 45 degrees; 'rad' is the dot radius as a fraction of the cell.
float dots(vec2 fragCoord, float rad) {
  vec2 q = rot(0.7853982) * fragCoord / cell;
  float d = length(fract(q) - 0.5) * cell;
  float r = rad * cell;
  float sharp = 1.0 - smoothstep(r - 0.7, r + 0.7, d);
  float area = clamp(PI * rad * rad, 0.0, 1.0);
  return mix(area, sharp, smoothstep(2.5, 5.0, cell));
}

// Radius of a jagged burst outline at angle 'a': tips at sector edges, valleys between.
float burstR(float a, float R, float n, float jag, float k, float throb) {
  float s = (a + PI) / TAU * n;
  float i = floor(s), t = fract(s);
  float j = mod(i + 1.0, n);
  float ta = R * (1.0 + jag * (0.3 + 0.7 * hash11(i + k)) * (1.0 + 0.12 * sin(throb + i * 2.3)));
  float tb = R * (1.0 + jag * (0.3 + 0.7 * hash11(j + k)) * (1.0 + 0.12 * sin(throb + j * 2.3)));
  float valley = R * (1.0 - 0.08 * jag);
  return t < 0.5 ? mix(ta, valley, t * 2.0) : mix(valley, tb, t * 2.0 - 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  ar = u_resolution.x / u_resolution.y;
  px = 1.0 / u_resolution.y;
  U = u_unit / u_resolution.y;
  cell = u_dot * u_unit;
  // Roles by brightness: the lightest is the paper (or white), the next the burst, then the dots, then the shadow.
  sortPalette();
  int n = sp_n;
  vec3 paper = n > 3 ? sp_cols[n - 1] : vec3(0.99, 0.97, 0.92);
  vec3 yel = sp_cols[n > 3 ? n - 2 : n - 1];
  vec3 red = sp_cols[min(1, n - 1)];
  vec3 blue = sp_cols[0];
  // Of the two darker colours, the warmer one prints the dots and the cooler one the shadow.
  if (blue.r - blue.b > red.r - red.b) { vec3 t = red; red = blue; blue = t; }
  vec3 ink = vec3(0.07, 0.06, 0.08);
  float ph = fract(u_phase * cyc(0.5 * u_speed));
  float throb = TAU * ph;
  float pulse = 1.0 + 0.035 * sin(throb) * step(0.0001, u_speed);
  vec2 p = uv * vec2(ar, 1.0);
  vec2 c = vec2(0.5 * ar, 0.5);
  vec2 d = p - c;
  float r = length(d), a = atan(d.y, d.x);

  // Background: dotted, the dots growing away from the blast and rippling outwards.
  float wave = sin(r * 24.0 - TAU * fract(u_phase * cyc(0.3 * u_speed)));
  float wedge = mod(floor((a + PI) / TAU * 36.0), 2.0);
  float rad = clamp(0.16 + 0.32 * smoothstep(0.15, 0.9, r) + 0.06 * wave - 0.07 * wedge, 0.05, 0.62);
  vec3 col = mix(paper, red, dots(fragCoord, rad));
  // Action lines: thin black spokes, a few at a time.
  float R = 0.27 * u_size * pulse * min(1.0, ar * 0.72);
  if (u_lines > 0.0) {
    float ns = 28.0;
    float s = (a + PI) / TAU * ns + 0.15 * sin(TAU * fract(u_phase * cyc(0.1 * u_speed)));
    float id = floor(s);
    float keep = step(1.0 - u_lines * 0.8, hash11(id + seedInt() * 3.0));
    float half_ = (0.06 + 0.12 * hash11(id + 7.0)) * smoothstep(R * 1.2, 1.2, r);
    float dd = abs(fract(s) - 0.5) - half_;
    float lw = dd * r * TAU / ns;
    col = mix(col, ink, keep * (1.0 - smoothstep(-px, px, lw)) * smoothstep(R * 1.15, R * 1.6, r));
  }

  // The outer burst: yellow, shaded with red dots at its tips, outlined in black.
  float k1 = seedInt() * 1.7;
  float n1 = float(u_spikes);
  float e1 = r - burstR(a, R, n1, u_jag, k1, throb);
  float g1 = e1 / max(fwidth(e1), 1e-6);                 // signed distance in pixels
  float ow = 6.0 * u_unit;
  float tipShade = smoothstep(R * 0.95, R * (1.0 + u_jag), r);
  vec3 b1 = mix(yel, red, dots(fragCoord, 0.12 + 0.45 * tipShade) * 0.9);
  col = mix(col, ink, 1.0 - smoothstep(ow - 0.7, ow + 0.7, g1));
  col = mix(col, b1, 1.0 - smoothstep(-0.7, 0.7, g1));
  // The inner burst: red, with lighter dots, outlined.
  float e2 = r - burstR(a + 0.2, R * 0.62, n1 - 2.0, u_jag * 0.8, k1 + 13.0, throb + 1.5);
  float g2 = e2 / max(fwidth(e2), 1e-6);
  vec3 b2 = mix(red, yel, dots(fragCoord, 0.1 + 0.25 * (1.0 - smoothstep(0.0, R * 0.6, r))) * 0.85);
  col = mix(col, ink, 1.0 - smoothstep(ow * 0.6 - 0.7, ow * 0.6 + 0.7, g2));
  col = mix(col, b2, 1.0 - smoothstep(-0.7, 0.7, g2));

  // The word: a solid 3D shadow, a black outline and a bright face.
  vec2 tuv = 0.5 + (uv - 0.5) / pulse;
  vec2 axs = vec2(1.0 / ar, 1.0);
  float ext = 0.0;
  for (int i = 1; i <= 7; i++) ext = max(ext, textAt(u_word, tuv - vec2(0.0045, 0.0055) * float(i) * axs * 1.2));
  float outline = 0.0;
  float ro = 0.011;
  for (int i = 0; i < 12; i++) {
    float t = float(i) * TAU / 12.0;
    outline = max(outline, textAt(u_word, tuv + vec2(cos(t), sin(t)) * ro * axs));
  }
  float face = textAt(u_word, tuv);
  col = mix(col, ink, max(outline, smoothstep(0.2, 0.6, ext)));
  col = mix(col, blue, smoothstep(0.3, 0.7, ext) * (1.0 - outline));
  vec3 faceCol = mix(vec3(1.0), mix(yel, vec3(1.0), 0.45), smoothstep(0.42, 0.6, uv.y));
  col = mix(col, faceCol, face);

  // The panel: black border and a paper gutter.
  if (u_frame) {
    float m = 0.035;
    float box = sdBox(p - vec2(0.5 * ar, 0.5), vec2(0.5 * ar - m, 0.5 - m));
    col = mix(col, ink, 1.0 - smoothstep(-px, px, abs(box) - 3.5 * U));
    col = mix(col, paper, smoothstep(-px, px, box - 3.5 * U));
  }
  return vec4(col, 1.0);
}
`,
  }),
];
