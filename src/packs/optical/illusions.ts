import { defineShader } from '@/engine/shader';
import { OPTICS } from './common';

/**
 * Two classic illusions built from flat tiles, drawn with hard edges and 4×4 supersampling.
 *  - Café wall: rows of dark and light tiles, each row shifted, separated by mid-grey mortar.
 *    The mortar lines are perfectly parallel but look wedge-shaped.
 *  - Peripheral drift: discs of rings stepping dark → colour → light → colour. The uneven steps
 *    make the discs seem to turn when seen out of the corner of the eye. Nothing actually moves.
 */
const illusion = defineShader({
  id: 'optical.illusion',
  name: 'Optical illusion',
  palette: { mode: 'discrete', min: 2, max: 4, default: ['#111317', '#f5f2e9', '#2b59ff', '#ffd23f'], moods: ['vivid', 'dark', 'warm', 'cool', 'mono'] },
  params: {
    kind: {
      type: 'select',
      label: 'Illusion',
      group: 'shape',
      default: 'cafe',
      animatable: false,
      options: [
        { value: 'cafe', label: 'Café wall (lines look slanted)' },
        { value: 'drift', label: 'Drifting discs (seem to turn)' },
      ],
    },
    size: { type: 'float', label: 'Tile size', group: 'shape', default: 72, min: 30, max: 160, rand: [56, 96] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0, rand: [-8, 8] },
    mortar: { type: 'float', label: 'Mortar', group: 'shape', hint: 'Thickness of the grey lines between the rows. The illusion is strongest when they are thin.', default: 6, min: 1, max: 16, rand: [4, 8], when: (p) => p.kind === 'cafe' },
    shift: { type: 'float', label: 'Row shift', group: 'distort', hint: 'How far each row is pushed sideways from the last.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.65], when: (p) => p.kind === 'cafe' },
    segments: { type: 'int', label: 'Segments', group: 'shape', hint: 'Colour steps around each ring.', default: 9, min: 4, max: 16, rand: [7, 12], animatable: false, when: (p) => p.kind === 'drift' },
    rings: { type: 'int', label: 'Rings', group: 'shape', default: 5, min: 2, max: 8, rand: [4, 6], animatable: false, when: (p) => p.kind === 'drift' },
    speed: { type: 'float', label: 'Slide speed', group: 'motion', hint: 'The rows slide back and forth, and the slant of the lines follows.', default: 1, min: 0, max: 3, rand: [0.5, 1.4], when: (p) => p.kind === 'cafe' },
  },
  frag: /* glsl */ `
${OPTICS}

float triWave(float x) { return abs(fract(x) * 2.0 - 1.0); }

vec3 cafeWall(vec2 P) {
  vec3 dark = toLinear(u_colors[0]), light = toLinear(u_colors[1]);
  float W = u_size, H = u_size * 0.82, m = u_mortar;
  float row = P.y / (H + m);
  float j = floor(row);
  float fy = fract(row) * (H + m);
  if (fy < 0.5 * m || fy > H + 0.5 * m) return toLinear(mix(u_colors[0], u_colors[1], 0.5));
  float slide = cyc(0.05 * u_speed) * u_phase;
  float off = W * u_shift * triWave(j * 0.25 + slide);
  return fract((P.x + off) / (2.0 * W)) < 0.5 ? dark : light;
}

vec3 driftDiscs(vec2 P) {
  vec3 dark = toLinear(u_colors[0]), light = toLinear(u_colors[1]);
  int n = max(u_colorCount, 2);
  vec3 c1 = n > 2 ? toLinear(u_colors[2]) : mix(dark, light, 0.3);
  vec3 c2 = n > 3 ? toLinear(u_colors[3]) : mix(dark, light, 0.75);
  float R = u_size * 2.5;
  vec2 cell = vec2(1.0, 1.7320508) * R * 2.06;
  vec2 a = mod(P, cell) - 0.5 * cell;
  vec2 b = mod(P - 0.5 * cell, cell) - 0.5 * cell;
  bool first = dot(a, a) < dot(b, b);
  vec2 d = first ? a : b;
  vec2 id = floor((P - d) / (0.5 * cell) + 0.5);
  float r = length(d) / R;
  vec3 ground = toLinear(mix(u_colors[0], u_colors[1], 0.5));
  if (r > 1.0) return ground;
  float segs = float(u_segments);
  // Rings shrink toward the centre so every cell keeps roughly the same proportions.
  float k = floor(-log(max(r, 1e-4)) * segs / 5.2);
  if (k >= float(u_rings)) return dark;
  float f = fract(atan(d.y, d.x) / TAU * segs + 0.5 * k);
  // Neighbouring rings, and neighbouring discs, step the opposite way round.
  bool flip = mod(k + id.x + (first ? 0.0 : 1.0), 2.0) > 0.5;
  if (flip) f = 1.0 - f;
  return f < 0.2 ? dark : f < 0.5 ? c1 : f < 0.7 ? light : c2;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  const int S = 4;
  vec3 acc = vec3(0.0);
  for (int sy = 0; sy < S; sy++) {
    for (int sx = 0; sx < S; sx++) {
      vec2 o = (vec2(float(sx), float(sy)) + 0.5) / float(S) - 0.5;
      vec2 P = rot(-u_angle) * ((fragCoord + o - 0.5 * u_resolution) / u_unit);
      acc += u_kind == 0 ? cafeWall(P) : driftDiscs(P);
    }
  }
  return vec4(toSrgb(acc / float(S * S)), 1.0);
}
`,
});

/**
 * Three line illusions drawn with thin anti-aliased strokes.
 *  - Hering: two straight parallel lines over a fan of rays look bowed outward.
 *  - Zöllner: parallel lines crossed by short slanted strokes look as if they lean toward each other.
 *  - Scintillating grid: dark dots seem to flash inside the white discs where the grey lines cross.
 */
const geometric = defineShader({
  id: 'optical.linesIllusion',
  name: 'Geometric illusion',
  palette: { mode: 'discrete', min: 3, max: 3, default: ['#f5f1e6', '#15171c', '#e63946'], moods: ['vivid', 'warm', 'cool', 'soft', 'mono'] },
  params: {
    kind: {
      type: 'select',
      label: 'Illusion',
      group: 'shape',
      default: 'hering',
      animatable: false,
      options: [
        { value: 'hering', label: 'Hering (straight lines look bowed)' },
        { value: 'zollner', label: 'Zöllner (parallel lines look tilted)' },
        { value: 'grid', label: 'Scintillating grid (dots flash)' },
      ],
    },
    center: { type: 'point', label: 'Centre of the fan', group: 'shape', default: [0.5, 0.5], rand: { x: [0.42, 0.58], y: [0.42, 0.58] }, when: (p) => p.kind === 'hering' },
    density: { type: 'float', label: 'Density', group: 'shape', hint: 'How many rays, lines or grid squares there are.', default: 12, min: 5, max: 24, step: 1, rand: [9, 15] },
    weight: { type: 'float', label: 'Line weight', group: 'shape', default: 4.5, min: 1.5, max: 12, rand: [3.5, 6] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0 },
    gap: { type: 'float', label: 'Gap between the straight lines', group: 'shape', default: 0.3, min: 0.08, max: 0.8, rand: [0.22, 0.42], when: (p) => p.kind === 'hering' },
    hatch: { type: 'float', label: 'Stroke slant', group: 'distort', unit: '°', hint: 'The illusion is strongest when the short strokes cross at a shallow angle.', default: 40, min: 15, max: 75, rand: [30, 50], when: (p) => p.kind === 'zollner' },
    dots: { type: 'float', label: 'Dot size', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.85, 1.2], when: (p) => p.kind === 'grid' },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

// Coverage of a stroke 'w' wide whose centre line is 'd' away.
float stroke(float d, float w, float px) { return edgeAA(abs(d) - 0.5 * w, px); }

float capsule(vec2 p, float halfLen, float w, float px) {
  p.x -= clamp(p.x, -halfLen, halfLen);
  return edgeAA(length(p) - 0.5 * w, px);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ground = toLinear(u_colors[0]), ink = toLinear(u_colors[1]), accent = toLinear(u_colors[2]);
  float px = 1.0 / u_unit;
  vec3 col = ground;

  if (u_kind == 0) {
    // Hering: a fan of lines through one point, and two straight lines either side of it.
    vec2 P = rot(-u_angle) * ((fragCoord - u_center * u_resolution) / u_unit);
    float lines = floor(u_density * 2.2 + 0.5);
    float stepA = PI / lines;
    float spin = stepA * cyc(0.2 * u_speed) * u_phase;
    float r = length(P);
    float da = (fract((atan(P.y, P.x) + spin) / stepA + 0.5) - 0.5) * stepA;
    col = mix(col, ink, stroke(r * sin(da), u_weight * 0.75, px));
    col = mix(col, ground, edgeAA(r - u_weight * 2.2, px));
    float gap = 500.0 * u_gap * (1.0 + 0.22 * sin(TAU * cyc(0.1 * u_speed) * u_phase));
    col = mix(col, accent, stroke(abs(P.x) - gap, u_weight * 1.7, px));
  } else if (u_kind == 1) {
    // Zöllner: long parallel lines, each crossed by short strokes that lean alternate ways.
    vec2 P = rot(-(u_angle + 0.7853982)) * ((fragCoord - 0.5 * u_resolution) / u_unit);
    float spacing = 1000.0 / u_density * 1.25;
    float k = floor(P.y / spacing + 0.5);
    float v = P.y - k * spacing;
    float side = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
    float hs = spacing * 0.42;
    float u = P.x + side * hs * cyc(0.1 * u_speed) * u_phase;
    float m = floor(u / hs + 0.5);
    float lean = side * radians(u_hatch);
    float marks = 0.0;
    for (int i = -1; i <= 1; i++) {
      vec2 q = rot(-lean) * vec2(u - (m + float(i)) * hs, v);
      marks = max(marks, capsule(q, spacing * 0.3, u_weight * 0.8, px));
    }
    col = mix(col, ink, marks);
    col = mix(col, ink, stroke(v, u_weight * 1.25, px));
  } else {
    // Scintillating grid: dark squares, grey streets, light discs on the crossings.
    vec2 P = rot(-u_angle) * ((fragCoord - 0.5 * u_resolution) / u_unit);
    float G = 1000.0 / u_density;
    P += G * cyc(0.03 * u_speed) * u_phase;
    vec2 f = (fract(P / G + 0.5) - 0.5) * G;
    float street = u_weight * 2.6;
    col = ink;
    col = mix(col, toLinear(mix(u_colors[0], u_colors[1], 0.5)), max(stroke(f.x, street, px), stroke(f.y, street, px)));
    col = mix(col, ground, edgeAA(length(f) - street * 0.72 * u_dots, px));
  }
  return vec4(toSrgb(col), 1.0);
}
`,
});

export const generators = [illusion, geometric];
