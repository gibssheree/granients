import { defineShader } from '@/engine/shader';
import { OPTICS } from './common';

/**
 * Moiré: two or three fine gratings (rings, lines, dots or rays) printed over each other. Each pixel averages a 3×3 grid of
 * samples of the overprint, so the broad moiré bands survive even where the lines are too fine to see.
 */
const moire = defineShader({
  id: 'optical.moire',
  name: 'Moiré',
  palette: { mode: 'discrete', min: 2, max: 4, default: ['#f4f0e6', '#1b2a4a', '#e2522b'] },
  params: {
    pattern: {
      type: 'select',
      label: 'Grating',
      group: 'shape',
      hint: 'The fine pattern that is printed several times over itself.',
      default: 'rings',
      animatable: false,
      options: [
        { value: 'lines', label: 'Straight lines' },
        { value: 'rings', label: 'Rings' },
        { value: 'dots', label: 'Dots' },
        { value: 'rays', label: 'Rays' },
      ],
      rand: ['lines', 'rings', 'dots', 'rays'],
    },
    layers: { type: 'int', label: 'Layers', group: 'shape', hint: 'How many copies are overlaid. The first colour is the paper, the others are the inks.', default: 2, min: 2, max: 3, animatable: false },
    pitch: { type: 'float', label: 'Line spacing', group: 'shape', default: 13, min: 7, max: 40, rand: [10, 18] },
    weight: { type: 'float', label: 'Line weight', group: 'shape', default: 0.4, min: 0.15, max: 0.8, rand: [0.3, 0.5] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 24, rand: [0, 180] },
    twist: { type: 'float', label: 'Twist between layers', group: 'distort', unit: '°', hint: 'A few degrees is enough: smaller angles give broader bands.', default: 4.5, min: 0, max: 30, rand: [3, 8] },
    mismatch: { type: 'float', label: 'Spacing difference', group: 'distort', hint: 'Makes each layer slightly coarser than the last.', default: 0.03, min: 0, max: 0.2, rand: [0, 0.06] },
    spread: { type: 'float', label: 'Offset', group: 'distort', hint: 'How far apart the layers are centred.', default: 0.2, min: 0, max: 0.5, rand: [0.1, 0.26] },
    slide: { type: 'float', label: 'Slide', group: 'motion', hint: 'How far the layers slip over each other, in line spacings.', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

// Ink coverage of one grating at p (in its own frame, artwork units). 'fp' is the sample footprint.
float moireLayer(vec2 p, float pitch, float fp) {
  float w = fp / pitch;
  if (u_pattern == 0) return stripeAA(p.x / pitch, u_weight, w);
  if (u_pattern == 1) return stripeAA(length(p) / pitch, u_weight, w);
  if (u_pattern == 2) {
    vec2 f = fract(p / pitch) - 0.5;
    float rad = 0.16 + 0.3 * u_weight;
    float disc = edgeAA(length(f) - rad, w);
    return mix(disc, PI * rad * rad, smoothstep(0.35, 1.0, w));
  }
  float rays = floor(TAU * 300.0 / pitch + 0.5);
  float r = max(length(p), 1e-3);
  return stripeAA(atan(p.y, p.x) / TAU * rays, u_weight, fp * rays / (TAU * r));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  int n = clamp(u_layers, 2, 3);
  float fn = float(n);
  int inks = max(u_colorCount - 1, 1);
  vec3 paper = toLinear(u_colors[0]);
  float inkLuma = 0.0;
  for (int i = 0; i < 3; i++) { if (i >= n) break; inkLuma += luma(toLinear(u_colors[1 + i % inks])) / fn; }
  bool darkGround = luma(paper) < inkLuma;

  float tau = TAU * cyc(0.05 * u_speed) * u_phase;
  float twist = radians(u_twist) * (1.0 + 0.25 * sin(tau));
  vec2 centre = 0.5 * u_resolution / u_unit;
  const int S = 3;
  float fp = 1.0 / (u_unit * float(S));

  vec3 acc = vec3(0.0);
  for (int sy = 0; sy < S; sy++) {
    for (int sx = 0; sx < S; sx++) {
      vec2 o = (vec2(float(sx), float(sy)) + 0.5) / float(S) - 0.5;
      vec2 P = (fragCoord + o) / u_unit - centre;
      vec3 col = paper;
      for (int i = 0; i < 3; i++) {
        if (i >= n) break;
        float f = float(i);
        float s = f - 0.5 * (fn - 1.0);
        float pitch = u_pitch * (1.0 + u_mismatch * f);
        float a0 = TAU * f / fn + 0.6;
        vec2 c = u_spread * 1000.0 * vec2(cos(a0), sin(a0))
               + u_slide * pitch * vec2(cos(tau + 2.1 * f), sin(tau + 2.1 * f));
        float g = moireLayer(rot(-(u_angle + s * twist)) * (P - c), pitch, fp);
        vec3 ink = toLinear(u_colors[1 + i % inks]);
        col = darkGround ? 1.0 - (1.0 - col) * (1.0 - ink * g) : col * mix(vec3(1.0), ink, g);
      }
      acc += col;
    }
  }
  return vec4(toSrgb(acc / float(S * S)), 1.0);
}
`,
});

/**
 * Op art: stripes pushed sideways by a travelling wave (after Bridget Riley), or a chequerboard
 * swelling and pinching as if stretched over moving spheres (after Victor Vasarely).
 */
const opArt = defineShader({
  id: 'optical.opart',
  name: 'Op art',
  palette: { mode: 'discrete', min: 2, max: 5, default: ['#f6f3ea', '#101012'] },
  params: {
    style: {
      type: 'select',
      label: 'Style',
      group: 'shape',
      default: 'waves',
      animatable: false,
      options: [
        { value: 'waves', label: 'Waving stripes' },
        { value: 'bulge', label: 'Bulging chequerboard' },
      ],
      rand: ['waves', 'bulge'],
    },
    stripe: { type: 'float', label: 'Stripe width', group: 'shape', default: 20, min: 8, max: 70, rand: [15, 28] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0, rand: [-25, 25] },
    amount: { type: 'float', label: 'Distortion', group: 'distort', hint: 'How far the wave pushes the stripes, or how strongly the chequerboard bulges.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
    waves: { type: 'float', label: 'Wave count', group: 'distort', default: 2.2, min: 0.5, max: 6, rand: [1.4, 3.4], when: (p) => p.style === 'waves' },
    pinch: { type: 'float', label: 'Pinch', group: 'distort', hint: 'Crowds the waves together toward the middle.', default: 0.6, min: 0, max: 1, rand: [0.2, 0.9], when: (p) => p.style === 'waves' },
    lean: { type: 'float', label: 'Lean', group: 'distort', hint: 'Makes the wave arrive later on each stripe, so it runs diagonally.', default: 0.5, min: -1.5, max: 1.5, rand: [-1, 1], when: (p) => p.style === 'waves' },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

vec2 opBulge(vec2 q, vec2 centre, float radius, float k) {
  vec2 d = q - centre;
  float r = length(d) / radius;
  return centre + d * (1.0 - k * exp(-2.4 * r * r));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 Q = rot(-u_angle) * ((fragCoord - 0.5 * u_resolution) / u_unit);
  vec2 half_ = 0.5 * u_resolution / u_unit;
  vec3 col;
  if (u_style == 0) {
    float tau = TAU * cyc(0.1 * u_speed) * u_phase;
    float y = Q.y / 1000.0;
    float bent = y + 0.11 * u_pinch * sin(TAU * y);
    float wave = sin(TAU * (u_waves * bent + u_lean * Q.x / 1000.0) - tau);
    // The push is strongest through the middle and eases off toward the top and bottom.
    float swell = mix(1.0, 0.55 + 0.45 * cos(PI * clamp(y, -1.0, 1.0)), u_pinch);
    float s = (Q.x + u_amount * 2.4 * u_stripe * swell * wave) / u_stripe;
    col = bandsAA(s, fwidth(s));
  } else {
    float tau = TAU * cyc(0.05 * u_speed) * u_phase;
    float k = 0.86 * u_amount;
    vec2 c1 = half_ * vec2(0.38 * cos(tau), 0.3 * sin(2.0 * tau + 0.6));
    vec2 c2 = -half_ * vec2(0.55 * cos(tau + 1.1), 0.45 * sin(tau - 0.4));
    vec2 W = opBulge(Q, c1, 360.0, k);
    W = opBulge(W, c2, 250.0, -0.7 * k);
    vec2 g = W / (u_stripe * 2.2);
    float cx = 2.0 * stripeAA(g.x * 0.5 + 0.25, 0.5, fwidth(g.x) * 0.5) - 1.0;
    float cy = 2.0 * stripeAA(g.y * 0.5 + 0.25, 0.5, fwidth(g.y) * 0.5) - 1.0;
    col = mix(palLin(0.0), palLin(1.0), 0.5 + 0.5 * cx * cy);
  }
  return vec4(toSrgb(col), 1.0);
}
`,
});

/** Hypnotic spirals and tunnels: palette bands wound around a centre, flowing outward or inward. */
const hypnotic = defineShader({
  id: 'optical.hypnotic',
  name: 'Hypnotic spiral',
  palette: { mode: 'discrete', min: 2, max: 6, default: ['#1b0b3a', '#ff3f81', '#ffd166'] },
  params: {
    center: { type: 'point', label: 'Centre', group: 'shape', default: [0.5, 0.5], rand: { x: [0.4, 0.6], y: [0.4, 0.6] } },
    arms: { type: 'int', label: 'Spiral arms', group: 'shape', hint: '0 gives plain rings: a tunnel instead of a spiral.', default: 2, min: 0, max: 6, rand: [0, 3], animatable: false },
    rings: { type: 'float', label: 'Rings', group: 'shape', hint: 'How many bands lie between the centre and the edge.', default: 7, min: 1, max: 20, rand: [5, 10] },
    depth: { type: 'float', label: 'Tunnel depth', group: 'distort', hint: 'Crowds the bands toward the centre, as if looking down a tunnel.', default: 0.45, min: 0, max: 1, rand: [0.1, 0.8] },
    wobble: { type: 'float', label: 'Wobble', group: 'distort', hint: 'Bends the bands into petals.', default: 0.25, min: 0, max: 1, rand: [0, 0.5] },
    petals: { type: 'int', label: 'Petals', group: 'distort', default: 5, min: 2, max: 12, rand: [3, 8], when: (p) => Number(p.wobble) > 0 },
    shade: { type: 'float', label: 'Depth shading', group: 'light', default: 0.55, min: 0, max: 1, rand: [0.3, 0.75] },
    inward: { type: 'bool', label: 'Flow inward', group: 'motion', default: false, rand: 0.3 },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
  },
  frag: /* glsl */ `
${OPTICS}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - u_center) * aspect();
  float r = max(length(p), 1e-4);
  float px = 1.0 / u_resolution.y;
  float n = float(max(u_colorCount, 1));
  float turns = atan(p.y, p.x) / TAU;
  float arms = float(u_arms) * n;
  float lobes = float(u_petals);
  float ripple = 0.6 * u_wobble * (0.3 + 1.4 * smoothstep(0.0, 0.5, r));

  // Radial position: even spacing, or logarithmic like a tunnel receding into the distance.
  float radial = mix(r, 0.3 * log(r), u_depth);
  float dRadial = mix(1.0, 0.3 / r, u_depth);
  float density = 2.0 * u_rings;
  float flow = n * cyc(0.12 * u_speed) * u_phase * (u_inward ? 1.0 : -1.0);
  float t = arms * turns + density * radial + ripple * sin(TAU * lobes * turns) + flow;

  // How fast the bands change across one pixel, worked out by hand so the seam of the angle does not show.
  float dTurns = (arms + ripple * TAU * lobes * cos(TAU * lobes * turns)) / (TAU * r);
  float w = px * length(vec2(dTurns, density * dRadial));
  vec3 col = bandsAA(t, w);

  float dim = mix(1.0, smoothstep(-0.05, 0.42, r), u_shade * (0.4 + 0.6 * u_depth));
  col *= dim * mix(1.0, 1.0 - 0.5 * smoothstep(0.35, 1.0, r), u_shade * 0.5);
  return vec4(toSrgb(col), 1.0);
}
`,
});

export const generators = [moire, opArt, hypnotic];
