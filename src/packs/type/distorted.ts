import { defineShader } from '@/engine/shader';

/**
 * The word printed on graph paper and seen through moving optics. Two glass lenses glide over
 * the sheet magnifying (or pinching) what is under them, or a vortex twists it, or a wave bends
 * it like cloth. The grid makes the distortion legible across the whole page, the lens rims
 * catch light and cast a faint shadow, and colour fringes split the red and blue at the edges.
 */
export const generators = [
  defineShader({
    id: 'type.distorted',
    name: 'Distorted lettering',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#2f4cff', '#ff3d6e'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'OPTICS', maxLength: 16, rand: ['OPTICS', 'DISTORT', 'LENS', 'WARP', 'BEND', 'FOCUS', 'ZOOM', 'REFRACT'] },
      mode: {
        type: 'select',
        label: 'Distortion',
        group: 'distort',
        default: 'lens',
        options: [
          { value: 'lens', label: 'Magnifying lenses' },
          { value: 'pinch', label: 'Pinching lenses' },
          { value: 'twirl', label: 'Twirl' },
          { value: 'wave', label: 'Wave' },
        ],
        rand: ['lens', 'lens', 'pinch', 'twirl', 'wave'],
      },
      strength: { type: 'float', label: 'Strength', group: 'distort', default: 0.65, min: 0, max: 1, rand: [0.45, 0.85] },
      radius: { type: 'float', label: 'Lens size', group: 'distort', default: 0.3, min: 0.1, max: 0.6, rand: [0.22, 0.38] },
      aberration: { type: 'float', label: 'Colour fringing', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      grid: { type: 'float', label: 'Grid', group: 'texture', hint: 'Grid squares across the height. 0 hides the grid.', default: 18, min: 0, max: 40, step: 1, rand: [12, 24] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 400, max: 900, rand: [700, 900] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      paper: { type: 'color', label: 'Paper', group: 'color', default: '#ece6da' },
      ink: { type: 'color', label: 'Ink', group: 'color', default: '#151515' },
    },
    texts: {
      word: (p) => ({ text: String(p.text || 'OPTICS'), size: 0.4, weight: Number(p.weight), fitWidth: 0.84 }),
    },
    frag: /* glsl */ `
float angleNow() { return TAU * fract(cyc(0.1 * u_speed) * u_phase); }

vec2 lensCentre(int k) {
  float a = angleNow();
  float sd = floor(u_seed) * 0.37;
  float ax = u_resolution.x / u_resolution.y;
  if (k == 0) return vec2(0.34 * ax * sin(a + sd), 0.16 * sin(2.0 * a + sd));
  return vec2(-0.3 * ax * sin(a + 1.9 + sd), -0.2 * cos(a + 0.7 + sd));
}

// Where a point on the screen looks on the page. 's' scales the strength (for colour fringes).
vec2 warp(vec2 p, float s, out float rim) {
  rim = 9.0;
  float a = angleNow();
  float k = u_strength * s;
  if (u_mode <= 1) {
    for (int i = 0; i < 2; i++) {
      float R = u_radius * (i == 0 ? 1.0 : 0.72);
      vec2 d = p - lensCentre(i);
      float r = length(d) / R;
      rim = min(rim, r);
      if (r < 1.0) {
        float f = 1.0 - r * r;
        float m = u_mode == 0 ? 0.6 * k * f * f : -0.9 * k * f * f;
        p = lensCentre(i) + d * (1.0 - m);
      }
    }
  } else if (u_mode == 2) {
    vec2 c = vec2(0.18 * sin(a), 0.08 * cos(a));
    float R = u_radius * 1.6;
    vec2 d = p - c;
    float r = length(d) / R;
    rim = r;
    if (r < 1.0) p = c + rot(k * 5.0 * (1.0 - r) * (1.0 - r) * sin(a)) * d;
  } else {
    p.x += k * 0.05 * sin(p.y * 13.0 + a);
    p.y += k * 0.035 * sin(p.x * 8.0 - 2.0 * a);
  }
  return p;
}

// The page itself: paper, grid and ink, at page position p (aspect units, centred).
vec3 page(vec2 p) {
  vec2 ax = aspect();
  float ink = textAt(u_word, p / ax + 0.5);
  vec3 col = u_paper;
  if (u_grid > 0.5) {
    vec2 g = p * u_grid;
    vec2 w = fwidth(g);
    vec2 d = abs(fract(g - 0.5) - 0.5) / max(w, vec2(1e-5));
    float line = 1.0 - smoothstep(0.6, 1.6, min(d.x, d.y));
    vec2 g5 = g / 5.0;
    vec2 d5 = abs(fract(g5 - 0.5) - 0.5) / max(fwidth(g5), vec2(1e-5));
    float major = 1.0 - smoothstep(0.9, 2.0, min(d5.x, d5.y));
    col = mix(col, ramp(0.0), 0.28 * line + 0.3 * major);
  }
  return mix(col, u_ink, ink);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float rim;
  float ab = 0.1 * u_aberration;
  vec2 q = warp(p, 1.0, rim);
  float r1, r2;
  vec3 col;
  col.g = page(q).g;
  col.r = page(warp(p, 1.0 + ab, r1)).r;
  col.b = page(warp(p, 1.0 - ab, r2)).b;
  if (u_mode <= 1) {
    // Glass: a thin coloured rim, a soft shadow just outside it, the edge of the glass a touch darker.
    float aa = fwidth(rim) * 1.5;
    float edge = 1.0 - smoothstep(0.0, aa * 1.5, abs(rim - 1.0));
    float shadow = smoothstep(1.35, 1.0, rim) * step(1.0, rim);
    col *= 1.0 - 0.14 * shadow;
    col = mix(col, ramp(1.0), edge * 0.85);
    col *= 1.0 - 0.1 * smoothstep(0.82, 1.0, rim) * step(rim, 1.0);
  }
  return vec4(col, 1.0);
}
`,
  }),
];
