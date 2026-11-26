import { defineShader } from '@/engine/shader';

/**
 * Thin level lines of a mathematical surface rather than a landscape: the sand figures of a
 * vibrating plate, the field around a ring of poles, or a spiral.
 */
export const generators = [
  defineShader({
    id: 'waves.isolines',
    name: 'Isolines',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#f72585', '#b5179e', '#7209b7', '#4361ee', '#4cc9f0'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#08060f' },
      pattern: {
        type: 'select',
        label: 'Pattern',
        group: 'shape',
        default: 'plate',
        options: [
          { value: 'plate', label: 'Vibrating plate' },
          { value: 'poles', label: 'Ring of poles' },
          { value: 'spiral', label: 'Spiral' },
        ],
        rand: ['plate', 'poles', 'spiral'],
      },
      a: { type: 'int', label: 'Symmetry A', group: 'shape', hint: 'Two whole numbers set the figure. Try 3 and 5, or 2 and 7.', default: 3, min: 1, max: 8, rand: [2, 5], animatable: false },
      b: { type: 'int', label: 'Symmetry B', group: 'shape', default: 5, min: 1, max: 8, rand: [3, 7], animatable: false },
      lines: { type: 'int', label: 'Lines', group: 'shape', hint: 'How many level lines are drawn.', default: 9, min: 2, max: 30, rand: [6, 13] },
      zoom: { type: 'float', label: 'Zoom', group: 'shape', default: 1, min: 0.4, max: 2.5, rand: [0.8, 1.3] },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 1.5, min: 0.4, max: 8, rand: [1.1, 2.4] },
      glow: { type: 'float', label: 'Glow', group: 'light', hint: 'A soft halo around each line.', default: 0.3, min: 0, max: 1, rand: [0, 0.5] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
// The surface whose level lines are drawn. The short side of the picture spans -1..1.
float field(vec2 p, float turn) {
  float fa = float(u_a);
  float fb = float(u_b == u_a ? u_a + 1 : u_b);
  if (u_pattern == 0) {
    // Two vibration modes of a square plate, cross-fading into each other.
    vec2 q = p * PI * 0.5;
    return cos(turn) * cos(fa * q.x) * cos(fb * q.y) + sin(turn) * cos(fb * q.x) * cos(fa * q.y);
  }
  if (u_pattern == 1) {
    // Poles of alternating sign on a ring that breathes in and out.
    float count = 2.0 * (fa + 1.0);
    float radius = 0.62 * (1.0 + 0.22 * sin(turn));
    float sum = 0.0;
    for (int i = 0; i < 18; i++) {
      if (float(i) >= count) break;
      float ang = TAU * float(i) / count + 0.25 * cos(turn) + fb * 0.4;
      vec2 c = radius * vec2(cos(ang), sin(ang));
      sum += (i % 2 == 0 ? 1.0 : -1.0) * log(length(p - c) + 0.03);
    }
    return sum * 0.4;
  }
  float r = length(p) + 1e-4;
  float ang = atan(p.y, p.x);
  return fa * ang / TAU + 0.3 * fb * log(r) + 0.06 * sin(fb * ang + 3.0 * log(r) + turn);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float m = min(u_resolution.x, u_resolution.y);
  vec2 p = (uv - 0.5) * u_resolution / m * 2.0 / u_zoom;
  float px = 2.0 / (u_zoom * m);
  float cycles = cyc(0.05 * u_speed);
  float turn = TAU * cycles * u_phase + 0.6;
  float n = float(u_lines) * (u_pattern == 0 ? 0.5 : 1.0);

  float f0 = field(p, turn);
  float fx = field(p + vec2(px, 0.0), turn) - f0;
  float fy = field(p + vec2(0.0, px), turn) - f0;
  // The spiral's angle jumps by a whole number of levels across one seam; ignore the jump.
  if (u_pattern == 2) { fx -= round(fx); fy -= round(fy); }
  float grad = max(length(vec2(fx, fy)) * n, 1e-5);       // levels per pixel

  // Level lines drift slowly; in the spiral this turns it.
  float v = f0 * n + (u_pattern == 2 ? cycles * u_phase : 0.0);
  float dist = abs(fract(v - 0.5) - 0.5) / grad;            // pixels to the nearest line
  float w = 0.5 * u_lineWidth * u_unit;
  float line = 1.0 - smoothstep(w - 0.6, w + 0.6, dist);
  float halo = u_glow * 0.45 * exp(-dist / (5.0 * u_unit + w));
  float ink = max(line, halo);
  // Where lines crowd closer than a couple of pixels, fade to an even tone instead of shimmering.
  float spacing = 1.0 / grad;
  ink = mix(clamp(2.0 * w / spacing, 0.0, 1.0) * 0.8, ink, smoothstep(2.0 * w + 1.0, 4.0 * w + 3.0, spacing));

  float tone = u_pattern == 2 ? clamp(length(p) * 0.6 * u_zoom, 0.0, 1.0) : 0.5 + 0.5 * tanh(f0 * 1.1);
  vec3 col = mix(u_background, ramp(tone), ink);
  return vec4(col, 1.0);
}
`,
  }),
];
