import { defineShader } from '@/engine/shader';

/**
 * An acrylic pour. Paint colours lie in ribbons that follow a strongly folded flow, and in
 * places the layer underneath breaks through in round "cells" with a fine lace edge, as it does
 * when silicone is added to pouring paint.
 */
export const generators = [
  defineShader({
    id: 'liquid.pour',
    name: 'Acrylic pour',
    palette: { mode: 'discrete', min: 3, max: 8, default: ['#0b2f4f', '#0f8b8d', '#f4efe6', '#ff5a5f', '#f2b134', '#b5179e'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.75, 1.4] },
      swirl: { type: 'float', label: 'Swirl', group: 'distort', hint: 'How strongly the paint was tilted and dragged.', default: 1, min: 0, max: 2, rand: [0.7, 1.4] },
      ribbons: { type: 'float', label: 'Ribbons', group: 'shape', hint: 'How many colour layers cross the picture.', default: 5, min: 1.5, max: 12, rand: [3.5, 7.5] },
      softness: { type: 'float', label: 'Blending', group: 'color', hint: 'Crisp ribbons or colours bleeding into each other.', default: 0.25, min: 0, max: 1, rand: [0.1, 0.45] },
      cells: { type: 'float', label: 'Cells', group: 'texture', hint: 'How much of the picture breaks into cells.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      cellSize: { type: 'float', label: 'Cell size', group: 'texture', default: 1, min: 0.4, max: 2.5, rand: [0.7, 1.5] },
      lace: { type: 'float', label: 'Lace', group: 'texture', hint: 'Fine rings inside ribbons and around cells.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.3] },
    },
    frag: /* glsl */ `
vec2 pourWarp(vec2 p) {
  float a = TAU * fract(cyc(0.03 * u_speed) * u_phase);
  float sd = mod(u_seed * 0.43, TAU);
  for (int i = 1; i <= 4; i++) {
    float f = float(i);
    float k = u_swirl * 0.6 / f;
    p.x += k * sin(f * 1.4 * p.y + a + sd + 1.3 * f);
    p.y += k * cos(f * 1.2 * p.x - a + sd * 1.7 + 0.7 * f);
  }
  return p;
}

vec3 paint(float index) {
  int n = max(u_colorCount, 1);
  return toLinear(u_colors[int(mod(index, float(n)))]);
}

// Colour of the ribbon stack at position b along it.
vec3 ribbon(float b) {
  float i = floor(b), f = fract(b);
  float soft = 0.02 + 0.45 * u_softness;
  return mix(paint(i), paint(i + 1.0), smoothstep(1.0 - soft, 1.0, f));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect() * u_scale * 2.4;
  vec2 w = pourWarp(p);
  float travel = 0.03 * u_speed * u_duration;
  float sd = u_seed * 0.29;
  float flow = loopFbm(w * 0.62 + sd, travel, 4);
  float b = (flow * 0.5 + 0.5) * u_ribbons * 2.0 + 40.0;
  vec3 col = ribbon(b);
  // Fine rings inside each ribbon, where thin layers of paint stacked up.
  float rings = sin(b * 34.0 + 3.0 * loopNoise(w * 2.0 + 7.0, travel));
  col *= 1.0 + 0.07 * u_lace * rings;

  // Cells: round openings, larger and closer together where the mask is strong.
  float mask = smoothstep(0.62 - u_cells * 0.9, 0.9 - u_cells * 0.7, 0.5 + 0.5 * loopNoise(w * 0.55 + 50.0 + sd, travel));
  vec2 g = w * 3.4 / u_cellSize + sd;
  vec2 id = floor(g), fr = fract(g);
  float best = 9.0, bestHash = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 h = hash22(id + o + 13.0);
      float radius = (0.16 + 0.36 * hash21(id + o + 57.0)) * mask;
      float e = length(o + 0.15 + 0.7 * h - fr) / max(radius, 1e-3);
      if (e < best) { best = e; bestHash = h.x; }
    }
  }
  float aa = 3.4 / u_cellSize * u_scale * 2.4 / u_resolution.y * 5.0;
  float open = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, best)) * step(0.02, mask);
  // Inside a cell the layer underneath shows, slightly shaded toward its rim.
  vec3 under = ribbon(b + 1.0 + floor(bestHash * 3.0) + 0.35 * best);
  under *= 1.0 - 0.18 * smoothstep(0.3, 1.0, best);
  float rim = smoothstep(0.62, 0.86, best) * (1.0 - smoothstep(0.9, 1.0, best));
  under = mix(under, paint(floor(b) + 2.0 + floor(bestHash * 5.0)), rim * (0.25 + 0.6 * u_lace));
  col = mix(col, under, open);

  // Pigment is never perfectly even.
  col *= 0.96 + 0.08 * vnoise(fragCoord / max(u_unit * 3.0, 0.25));
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
