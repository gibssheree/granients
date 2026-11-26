import { defineShader } from '@/engine/shader';

/** Shared by the effects: read the picture beneath, folding coordinates back in at the edges. */
const SAMPLE = /* glsl */ `
vec2 mirrorUv(vec2 u) { return 1.0 - abs(1.0 - mod(u, 2.0)); }

// Premultiplied sample of the picture beneath, so several samples can be averaged safely.
vec4 under(vec2 u) { vec4 c = backdrop(mirrorUv(u)); return vec4(c.rgb * c.a, c.a); }
vec4 straight(vec4 c) { return c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : vec4(0.0); }
`;

/**
 * Lens distortion of the picture beneath: barrel (the middle swells), pincushion (the middle
 * shrinks) or fisheye, with the coloured fringing and darkened corners of a real lens.
 */
const lens = defineShader({
  id: 'optical.lens',
  name: 'Lens distortion',
  effect: true,
  caps: { tile: 'none' },
  params: {
    kind: {
      type: 'select',
      label: 'Lens',
      group: 'distort',
      default: 'barrel',
      options: [
        { value: 'barrel', label: 'Barrel (bulges out)' },
        { value: 'pincushion', label: 'Pincushion (pinches in)' },
        { value: 'fisheye', label: 'Fisheye' },
      ],
      rand: ['barrel', 'pincushion', 'fisheye'],
    },
    center: { type: 'point', label: 'Centre', group: 'distort', hint: 'Drag the middle of the lens on the canvas.', default: [0.5, 0.5], rand: { x: [0.35, 0.65], y: [0.35, 0.65] } },
    strength: { type: 'float', label: 'Strength', group: 'distort', default: 0.75, min: 0, max: 1, rand: [0.5, 0.9] },
    size: { type: 'float', label: 'Lens size', group: 'distort', hint: 'How much of the picture the lens covers.', default: 1, min: 0.3, max: 2, rand: [0.75, 1.2] },
    fringe: { type: 'float', label: 'Colour fringing', group: 'color', hint: 'Splits red and blue apart toward the edges, as cheap lenses do.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.8] },
    vignette: { type: 'float', label: 'Dark corners', group: 'light', default: 0.4, min: 0, max: 1, rand: [0.2, 0.55] },
    pulse: { type: 'float', label: 'Pulse', group: 'motion', hint: 'Makes the lens breathe in and out. 0 keeps it still.', default: 0, min: 0, max: 3, rand: [0, 0] },
  },
  frag: /* glsl */ `
${SAMPLE}

// Where the lens takes its light from, for one strength.
vec2 lensFrom(vec2 uv, float k) {
  vec2 asp = aspect();
  vec2 d = (uv - u_center) * asp;
  float r = length(d) / (u_size * 0.5 * length(asp));
  float f;
  if (u_kind == 0) {
    float b = 1.7 * k;
    f = (1.0 + b * r * r) / (1.0 + b);
  } else if (u_kind == 1) {
    float b = 0.95 * k;
    f = (1.0 + b) / (1.0 + b * r * r);
  } else {
    float a = 0.02 + 1.28 * k;
    f = tan(min(r * a, 1.5)) / (max(r, 1e-4) * tan(a));
  }
  return u_center + d * f / asp;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = u_strength * (1.0 + 0.35 * min(u_pulse, 1.0) * sin(TAU * cyc(0.1 * u_pulse) * u_phase));
  float split = 0.09 * u_fringe;
  vec4 r = under(lensFrom(uv, k * (1.0 + split)));
  vec4 g = under(lensFrom(uv, k));
  vec4 b = under(lensFrom(uv, k * (1.0 - split)));
  vec4 col = straight(vec4(r.r, g.g, b.b, g.a));
  vec2 d = (uv - u_center) * aspect();
  float edge = length(d) / (0.5 * length(aspect()));
  col.rgb *= 1.0 - u_vignette * smoothstep(0.45, 1.25, edge);
  return col;
}
`,
});

/**
 * A lenticular sheet over the picture beneath: a row of narrow cylinder lenses. Each rib shows a
 * squeezed, flipped strip of the picture, and (as in a lenticular print) carries two views side by
 * side; tilting the sheet through the loop changes how much of each view every rib shows.
 * An imitation: the two views are the same picture shifted apart, and each lens is a simple
 * squeeze and flip rather than traced refraction.
 */
const lenticular = defineShader({
  id: 'optical.lenticular',
  name: 'Lenticular sheet',
  effect: true,
  caps: { tile: 'none' },
  params: {
    pitch: { type: 'float', label: 'Rib width', group: 'shape', default: 34, min: 8, max: 160, rand: [22, 56] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', hint: '0 gives upright ribs.', default: 0, rand: [-25, 25] },
    lens: { type: 'float', label: 'Lens strength', group: 'distort', hint: '1 flattens each rib to one colour; above 2 each rib shows a flipped strip wider than itself.', default: 2.6, min: 0, max: 5, rand: [1.8, 3.6] },
    shift: { type: 'float', label: 'View shift', group: 'distort', hint: 'How far apart the two views are, in rib widths.', default: 1.4, min: 0, max: 5, rand: [0.8, 2.4] },
    split: { type: 'float', label: 'Colour split', group: 'color', default: 0.35, min: 0, max: 1, rand: [0.15, 0.55] },
    ribs: { type: 'float', label: 'Rib shine', group: 'light', hint: 'Highlights and grooves that make the sheet look like ribbed plastic.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    speed: { type: 'float', label: 'Tilt speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${SAMPLE}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 dir = vec2(cos(u_angle), sin(u_angle));
  float pitch = max(u_pitch * u_unit, 1.0);
  float view = sin(TAU * cyc(0.1 * u_speed) * u_phase);
  vec4 acc = vec4(0.0);
  float shade = 0.0, shine = 0.0;
  // Four samples across each pixel keep the rib edges smooth at any angle.
  const int S = 4;
  for (int i = 0; i < S; i++) {
    vec2 fc = fragCoord + dir * ((float(i) + 0.5) / float(S) - 0.5);
    float x = dot(fc - 0.5 * u_resolution, dir) / pitch;
    float t = fract(x) * 2.0 - 1.0;
    // Which of the two views this part of the rib shows; the boundary slides as the sheet tilts.
    float side = t > 0.8 * view ? 1.0 : -1.0;
    float push = -0.5 * u_lens * t + u_shift * (0.5 * side + 0.35 * view);
    float chroma = 0.35 * u_split * t;
    vec2 base = fc + dir * push * pitch;
    vec2 off = dir * chroma * pitch;
    vec4 cr = under((base + off) / u_resolution);
    vec4 cg = under(base / u_resolution);
    vec4 cb = under((base - off) / u_resolution);
    acc += vec4(cr.r, cg.g, cb.b, cg.a);
    shade += smoothstep(0.55, 1.0, abs(t));
    float hl = (t + 0.35 - 0.45 * view) / 0.16;
    shine += exp(-hl * hl);
  }
  acc /= float(S);
  shade /= float(S);
  shine /= float(S);
  vec4 col = straight(acc);
  col.rgb *= 1.0 - 0.5 * u_ribs * shade * shade;
  col.rgb += vec3(0.3) * u_ribs * shine;
  return col;
}
`,
});

/** Mirrors the picture beneath across a line through a draggable point, or across two lines at right angles. */
const mirror = defineShader({
  id: 'optical.mirror',
  name: 'Mirror',
  effect: true,
  caps: { tile: 'none' },
  params: {
    mode: {
      type: 'select',
      label: 'Mirror',
      group: 'shape',
      default: 'sides',
      options: [
        { value: 'sides', label: 'Left and right' },
        { value: 'updown', label: 'Top and bottom' },
        { value: 'four', label: 'Four ways' },
      ],
      rand: ['sides', 'updown', 'four'],
    },
    center: { type: 'point', label: 'Mirror line', group: 'shape', hint: 'Drag the point the mirror line passes through.', default: [0.5, 0.5], rand: { x: [0.4, 0.6], y: [0.4, 0.6] } },
    angle: { type: 'angle', label: 'Angle', group: 'shape', hint: 'Tilts the mirror line.', default: 0, rand: [-20, 20] },
    swap: { type: 'bool', label: 'Use the other half', group: 'shape', hint: 'Chooses which half of the picture is kept and reflected.', default: false, rand: 0.5 },
    spin: { type: 'float', label: 'Spin', group: 'motion', hint: 'Turns the mirror line. 0 keeps it still.', default: 0, min: -3, max: 3, rand: [0, 0] },
  },
  frag: /* glsl */ `
${SAMPLE}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  float a = u_angle + TAU * cyc(0.03 * abs(u_spin)) * sign(u_spin) * u_phase;
  vec2 d = rot(-a) * ((uv - u_center) * asp);
  float keep = u_swap ? -1.0 : 1.0;
  if (u_mode != 1) d.x = keep * abs(d.x);
  if (u_mode != 0) d.y = keep * abs(d.y);
  return straight(under(u_center + (rot(a) * d) / asp));
}
`,
});

/**
 * Folds the picture beneath into wedges repeated around a draggable centre: plain rotation, or
 * every other wedge reflected so the joins are seamless, like a kaleidoscope.
 */
const radial = defineShader({
  id: 'optical.radial',
  name: 'Radial symmetry',
  effect: true,
  caps: { tile: 'none' },
  params: {
    center: { type: 'point', label: 'Centre', group: 'shape', default: [0.5, 0.5], rand: { x: [0.4, 0.6], y: [0.4, 0.6] } },
    segments: { type: 'int', label: 'Repeats', group: 'shape', hint: 'How many times the wedge is repeated around the centre.', default: 6, min: 2, max: 24, rand: [4, 10] },
    mirrored: { type: 'bool', label: 'Mirror every other wedge', group: 'shape', hint: 'Hides the joins between wedges.', default: true, rand: 0.7 },
    angle: { type: 'angle', label: 'Source angle', group: 'shape', hint: 'Which direction of the picture the wedge is cut from.', default: 20, rand: [0, 360] },
    zoom: { type: 'float', label: 'Zoom', group: 'shape', default: 1, min: 0.4, max: 2.5, rand: [0.8, 1.3] },
    spin: { type: 'float', label: 'Spin', group: 'motion', hint: 'Turns the whole pattern. 0 keeps it still.', default: 0, min: -3, max: 3, rand: [0, 0] },
  },
  frag: /* glsl */ `
${SAMPLE}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  float period = TAU / float(max(u_segments, 1));
  // Turning by one wedge brings the pattern back onto itself, so the loop is exact.
  float spin = period * cyc(0.08 * abs(u_spin)) * sign(u_spin) * u_phase;
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    // A small rotated grid of samples smooths the joins between wedges.
    vec2 o = vec2(float(i % 2) - 0.5, float(i / 2) - 0.5) * 0.5;
    o = vec2(o.x - 0.5 * o.y, o.y + 0.5 * o.x);
    vec2 d = ((fragCoord + o) / u_resolution - u_center) * asp;
    float r = length(d);
    float a = mod(atan(d.y, d.x) - spin, period);
    a = u_mirrored ? abs(a - 0.5 * period) : a - 0.5 * period;
    a += u_angle;
    acc += under(u_center + r * vec2(cos(a), sin(a)) / (asp * u_zoom));
  }
  return straight(acc * 0.25);
}
`,
});

export const generators = [lens, lenticular, mirror, radial];
