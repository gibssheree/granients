import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * Living tissue under a fluorescence microscope. Cells pack together like a pavement (a Voronoi
 * pattern whose centres wander a little), each outlined by a glowing, beaded membrane, holding a
 * textured nucleus with a nucleolus or two in a fibrous cytoplasm. A few cells are dividing, their
 * chromosomes condensed into bright clumps. Membranes ripple and the cells jostle in whole cycles.
 */
export const generators = [
  defineShader({
    id: 'nature.cells',
    name: 'Cells',
    palette: { mode: 'discrete', min: 3, max: 4, default: ['#36e0c8', '#4f6dff', '#ff4f8a', '#ffd84f'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      size: { type: 'float', label: 'Cell size', group: 'shape', default: 1, min: 0.4, max: 2.5, rand: [0.7, 1.4] },
      irregular: { type: 'float', label: 'Irregularity', group: 'distort', hint: 'From neat pavement to crowded, wobbly cells.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
      membrane: { type: 'float', label: 'Membrane', group: 'shape', hint: 'Thickness of the cell walls.', default: 0.5, min: 0.1, max: 1, rand: [0.35, 0.75] },
      nucleus: { type: 'float', label: 'Nucleus size', group: 'shape', default: 0.5, min: 0.2, max: 0.9, rand: [0.4, 0.65] },
      cytoplasm: { type: 'float', label: 'Cytoplasm', group: 'texture', hint: 'How brightly the fibres inside the cells glow.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      dividing: { type: 'float', label: 'Dividing cells', group: 'texture', default: 0.1, min: 0, max: 0.4, rand: [0.04, 0.18] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 1, min: 0.4, max: 2, rand: [0.8, 1.3] },
      speed: { type: 'float', label: 'Motion', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
${NATURE}
vec3 C(int i) { return toLinear(u_colors[i % max(u_colorCount, 1)]); }

// Cell centre for a grid cell: jittered, and circling a little in whole cycles per loop.
vec2 site(vec2 id) {
  vec2 h = hash22(id + seedInt() * 7.0);
  float a = TAU * (cyc(0.06 * u_speed) * u_phase + h.x);
  return 0.5 + (h - 0.5) * (0.35 + 0.5 * u_irregular) + 0.07 * u_irregular * vec2(cos(a), sin(a * 1.0 + h.y * 3.0));
}

// x: distance to the nearest membrane, yz: offset from the cell's centre, w: cell id hash.
vec4 voronoi(vec2 p, out vec2 cellId) {
  vec2 n = floor(p), f = fract(p);
  vec2 mr = vec2(0.0), mg = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + site(n + g) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  md = 8.0;
  for (int j = -2; j <= 2; j++)
    for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 r = g + site(n + g) - f;
      if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
    }
  cellId = n + mg;
  return vec4(md, -mr, hash21(cellId + seedInt() * 3.0));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float scale = 7.0 / u_size;
  vec2 p = (uv - 0.5) * aspect() * scale;
  float travel = 0.1 * u_speed * u_duration;
  // Cells are soft: the whole pattern is gently warped, and the warp breathes.
  vec2 w = vec2(loopNoise(p * 0.45 + 3.1, travel * 0.5), loopNoise(p * 0.45 + 8.7, travel * 0.5));
  vec2 q = p + w * 0.28 * u_irregular;
  vec2 id;
  vec4 v = voronoi(q, id);
  float edge = v.x;
  vec2 off = v.yz;
  float h = v.w;

  vec3 col = vec3(0.004, 0.004, 0.008);

  // Membrane: a bright line along the cell walls, beaded with proteins.
  float mw = 0.02 + 0.06 * u_membrane;
  float beads = 0.65 + 0.35 * vnoise(q * 18.0 + h * 40.0) + 0.3 * pow(vnoise(q * 40.0), 4.0);
  float mem = exp(-edge * edge / (mw * mw)) * beads;
  mem += 0.25 * exp(-edge / (mw * 4.0));
  col += C(0) * mem * 1.1;

  // Cytoplasm: faint fibres radiating from the nucleus, brighter toward the cell wall.
  float fib = 1.0 - abs(loopNoise(vec2(atan(off.y, off.x) * 2.5 + h * 30.0, length(off) * 6.0), travel));
  float cyto = (0.25 + 0.75 * pow(fib, 6.0)) * smoothstep(0.0, 0.25, edge) * (0.35 + 0.65 * smoothstep(0.35, 0.05, edge));
  cyto *= 0.7 + 0.3 * vnoise(q * 9.0 + h * 13.0);
  col += C(2) * cyto * 0.35 * u_cytoplasm;
  // Small bright vesicles.
  vec2 gv = q * 16.0;
  vec2 vh = hash22(floor(gv) + 17.0);
  float ves = step(0.8, hash21(floor(gv) + 3.0)) * exp(-dot(fract(gv) - 0.2 - 0.6 * vh, fract(gv) - 0.2 - 0.6 * vh) * 60.0);
  col += C(3) * ves * smoothstep(0.05, 0.12, edge) * 0.35 * u_cytoplasm;

  // Nucleus: an ellipse near the centre, lumpy chromatin inside, a rim, and nucleoli.
  float ang = h * TAU;
  vec2 c = rot(ang) * (off - 0.06 * (vec2(hash11(h * 91.0), hash11(h * 37.0)) - 0.5));
  float rn = 0.2 + 0.2 * u_nucleus;
  vec2 axes = rn * vec2(1.0 + 0.25 * hash11(h * 53.0), 0.8);
  float de = (length(c / axes) - 1.0) * min(axes.x, axes.y);
  bool dividing = hash11(h * 71.0 + 5.0) < u_dividing;
  if (dividing) {
    // Chromosomes condensed into two clumps pulling apart along the cell.
    float sep = 0.12 + 0.06 * sin(TAU * cyc(0.05 * u_speed) * u_phase + h * 9.0);
    vec2 cc = c;
    cc.x = abs(cc.x) - sep;
    float blob = length(cc * vec2(2.2, 1.0)) - rn * 0.55;
    float chrom = smoothstep(0.03, -0.02, blob) * (0.6 + 0.6 * vnoise(c * 60.0 + h * 9.0)) * smoothstep(0.03, 0.09, edge);
    col += C(1) * chrom * 2.2;
    col += C(3) * smoothstep(0.08, 0.0, abs(cc.x + sep)) * smoothstep(rn, 0.0, abs(c.y)) * 0.15;
  } else {
    float inside = smoothstep(0.012, -0.012, de) * smoothstep(0.03, 0.09, edge);
    float cf = vfbm2(c * 30.0 + h * 50.0, 4);
    float chromatin = 0.25 + 1.1 * cf * cf + 0.3 * smoothstep(0.6, 0.8, vnoise(c * 90.0 + h * 20.0));
    float rim = exp(-de * de / 0.0003) * 0.7 * smoothstep(0.03, 0.09, edge);
    vec3 nuc = C(1) * (inside * chromatin * 1.1 + rim);
    // Nucleoli: one or two darker, denser specks.
    vec2 n1 = c - axes * vec2(0.35, -0.2) * (hash11(h * 313.0) - 0.5) * 2.0;
    float nl = smoothstep(0.035, 0.0, length(n1) - 0.02);
    nuc = mix(nuc, C(1) * 0.35 + C(3) * 0.25, nl * inside);
    col += nuc * 1.1;
  }

  // Out-of-focus glow lifts the darks a little, as through a real objective.
  col += (C(0) * 0.02 + C(1) * 0.015) * (0.5 + 0.5 * mem);
  col *= u_glow;
  col = softClip(col, 0.8);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
