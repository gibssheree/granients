import { defineShader } from '@/engine/shader';
import { GLITCH } from './common';

/**
 * Glitches that pull the picture's colour channels apart. Each reads the picture away from its
 * own pixel, so none can be rendered in separate tiles.
 */

/**
 * RGB split: the red, green and blue channels as three offset copies of the picture, with
 * fading echoes. Distance and direction jump in steps, and bands across the picture split by
 * different amounts.
 */
const rgbSplit = defineShader({
  id: 'glitch.rgbSplit',
  name: 'RGB split',
  effect: true,
  caps: { tile: 'none' },
  params: {
    distance: { type: 'float', label: 'Distance', group: 'distort', unit: '%', hint: 'How far the colour copies sit apart, as a share of the artwork height.', default: 2.4, min: 0, max: 12, rand: [1.6, 3.6] },
    angle: { type: 'angle', label: 'Direction', group: 'distort', hint: '0 splits sideways.', default: 0, rand: [-30, 30] },
    channels: {
      type: 'select',
      label: 'Copies',
      group: 'color',
      default: 'rgb',
      options: [
        { value: 'rgb', label: 'Red, green, blue' },
        { value: 'redcyan', label: 'Red and cyan' },
        { value: 'magentagreen', label: 'Magenta and green' },
      ],
      rand: ['rgb', 'rgb', 'redcyan', 'magentagreen'],
    },
    echoes: { type: 'float', label: 'Echoes', group: 'color', hint: 'Each copy leaves fainter copies further out.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
    bands: { type: 'float', label: 'Banding', group: 'distort', hint: 'Bands across the picture split by different amounts.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    jitter: { type: 'float', label: 'Jumps', group: 'motion', hint: 'How much the split jumps from one step to the next.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', default: 6, min: 0, max: 24, step: 1, rand: [4, 10] },
  },
  frag: /* glsl */ `
${GLITCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  vec2 asp = aspect();
  float spike = step(0.84, rnd(k, 3.0)) * u_jitter;
  float ang = u_angle + u_jitter * (rnd(k, 1.0) - 0.5) * 0.9 + (rnd(k, 4.0) < 0.15 * u_jitter ? PI : 0.0);
  float dist = u_distance * 0.01 * (1.0 + u_jitter * (rnd(k, 2.0) * 1.4 - 0.6)) * (1.0 + 1.8 * spike);

  // Bands across the picture, each with its own share of the split.
  float bandN = 3.0 + floor(9.0 * rnd(k, 5.0));
  float band = floor(uv.y * bandN + rnd(k, 6.0));
  dist *= mix(1.0, 0.15 + 1.9 * cellRnd(vec2(band, 0.0), k, 7.0), u_bands);

  vec2 off = vec2(cos(ang), sin(ang)) * dist / asp;
  // Which copy each channel comes from: +1 one way, -1 the other, 0 in place.
  vec3 side = u_channels == 1 ? vec3(1.0, -1.0, -1.0) : u_channels == 2 ? vec3(1.0, -1.0, 1.0) : vec3(1.0, 0.0, -1.0);
  // Two copies sit closer than three, so the overall spread stays similar.
  if (u_channels != 0) off *= 0.6;

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float total = 0.0;
  for (int e = 0; e < 4; e++) {
    float fe = float(e);
    float w = e == 0 ? 1.0 : u_echoes * pow(0.55, fe);
    if (w <= 0.001) continue;
    float reach = 1.0 + fe * 0.75;
    vec4 r = underMirror(uv + off * side.r * reach);
    vec4 g = underMirror(uv + off * side.g * reach);
    vec4 b = underMirror(uv + off * side.b * reach);
    col += vec3(r.r, g.g, b.b) * w;
    alpha = max(alpha, max(r.a, max(g.a, b.a)) * min(w, 1.0));
    total += w;
  }
  col /= total;
  return vec4(col, alpha);
}
`,
});

/**
 * Glitched chromatic aberration: the three colours of the picture are scaled and turned by
 * different amounts about a centre that jumps around, with the outer colours thrown out of
 * focus into purple and green halos, and sudden jolts where the split flares.
 */
const chromatic = defineShader({
  id: 'glitch.chromatic',
  name: 'Chromatic jolt',
  effect: true,
  caps: { tile: 'none' },
  params: {
    amount: { type: 'float', label: 'Amount', group: 'distort', hint: 'How much bigger red is than blue.', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
    center: { type: 'point', label: 'Centre', group: 'shape', default: [0.5, 0.5], rand: { x: [0.35, 0.65], y: [0.35, 0.65] } },
    wander: { type: 'float', label: 'Centre jumps', group: 'motion', hint: 'How far the centre jumps at each step.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    twist: { type: 'float', label: 'Twist', group: 'distort', hint: 'The colours also turn a little, so fringes run around the centre too.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
    blur: { type: 'float', label: 'Focus blur', group: 'texture', hint: 'Red and blue go out of focus into soft halos.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    jolts: { type: 'float', label: 'Jolts', group: 'motion', hint: 'How often the split suddenly flares.', default: 0.3, min: 0, max: 1, rand: [0.2, 0.45] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', default: 4, min: 0, max: 16, step: 1, rand: [3, 7] },
  },
  frag: /* glsl */ `
${GLITCH}

// One colour of the picture through a lens that scales by 'zoom' and turns by 'turn' about c,
// spread over a small disc of radius 'r' (in height units) to put it out of focus.
float channelAt(vec2 uv, vec2 c, float zoom, float turn, float r, int ch) {
  vec2 asp = aspect();
  vec2 d = rot(turn) * ((uv - c) * asp) / zoom;
  vec2 at = c + d / asp;
  vec4 s0 = underMirror(at);
  float acc = s0[ch] * 2.0, w = 2.0;
  if (r > 0.0) {
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.0472 + 0.4;
      acc += underMirror(at + vec2(cos(a), sin(a)) * r / asp)[ch];
      w += 1.0;
    }
  }
  return acc / w;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  float jolt = burstAt(k, u_jolts * 0.5);
  vec2 c = u_center + (rnd2(k, 1.0) - 0.5) * 0.45 * u_wander;
  vec2 asp = aspect();
  float reach = length((uv - c) * asp);
  float s = u_amount * 0.065 * (0.6 + 0.8 * rnd(k, 2.0)) * (1.0 + 1.8 * jolt);
  float tw = u_twist * 0.07 * (rnd(k, 3.0) < 0.5 ? -1.0 : 1.0) * (0.5 + rnd(k, 4.0)) * (1.0 + jolt);
  float r = u_blur * (0.004 + 0.02 * reach) * (1.0 + jolt);

  float red = channelAt(uv, c, 1.0 + s, tw, r * 0.6, 0);
  float green = channelAt(uv, c, 1.0, 0.0, 0.0, 1);
  float blue = channelAt(uv, c, 1.0 - s, -tw, r, 2);
  float a = under(uv).a;
  return vec4(red, green, blue, a);
}
`,
});

/**
 * RGB displacement: each colour channel is torn by its own map. Red slides in wide flat
 * slabs, blue in tall narrow columns and green in small square blocks, so colour crosses and
 * separates in a woven, grid-like pattern that changes in steps.
 */
const rgbDisplace = defineShader({
  id: 'glitch.rgbDisplace',
  name: 'RGB displacement',
  effect: true,
  caps: { tile: 'none' },
  params: {
    amount: { type: 'float', label: 'Amount', group: 'distort', hint: 'How far the colour channels are pushed.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.7] },
    size: { type: 'float', label: 'Block size', group: 'shape', hint: 'As a share of the artwork height.', default: 0.09, min: 0.02, max: 0.4, rand: [0.06, 0.14] },
    map: {
      type: 'select',
      label: 'Pattern',
      group: 'distort',
      default: 'woven',
      options: [
        { value: 'woven', label: 'Slabs and columns' },
        { value: 'blocks', label: 'Square blocks' },
        { value: 'noise', label: 'Stepped noise' },
      ],
      rand: ['woven', 'blocks', 'noise'],
    },
    coverage: { type: 'float', label: 'Coverage', group: 'distort', hint: 'How much of the picture is pushed.', default: 0.55, min: 0, max: 1, rand: [0.4, 0.75] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', default: 5, min: 0, max: 24, step: 1, rand: [3, 8] },
  },
  frag: /* glsl */ `
${GLITCH}

// Displacement of channel 'ch' at uv, in uv units.
vec2 channelShift(vec2 uv, float k, float ch) {
  vec2 asp = aspect();
  vec2 p = uv * asp / u_size + rnd2(k, 10.0 + ch) * 13.0;
  vec2 cell;
  vec2 dir;
  if (u_map == 0) {
    // Red: wide slabs that slide sideways. Blue: tall columns that slide up and down. Green: small squares.
    if (ch < 0.5) { cell = floor(p * vec2(0.25, 1.4)); dir = vec2(1.0, 0.1); }
    else if (ch < 1.5) { cell = floor(p * 1.6); dir = vec2(0.7, 0.7); }
    else { cell = floor(p * vec2(1.4, 0.25)); dir = vec2(0.1, 1.0); }
  } else if (u_map == 1) {
    cell = floor(p * (ch < 0.5 ? 1.0 : ch < 1.5 ? 1.7 : 0.6));
    dir = vec2(1.0, 0.6);
  } else {
    float n = fbm(vec3(p * 0.6, k * 1.3 + ch * 7.0), 3) * 0.5 + 0.5;
    cell = vec2(floor(n * 5.0), ch);
    dir = ch < 0.5 ? vec2(1.0, 0.0) : ch < 1.5 ? vec2(0.6, 0.8) : vec2(0.0, 1.0);
  }
  vec2 r = cellRnd2(cell, k, 20.0 + ch);
  if (r.x > u_coverage) return vec2(0.0);
  float push = (cellRnd(cell, k, 30.0 + ch) - 0.5) * 2.0;
  push = sign(push) * (0.25 + 0.75 * abs(push));
  return dir * push * u_amount * 0.12 * (0.5 + r.y) / asp;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  vec4 r = underMirror(uv + channelShift(uv, k, 0.0));
  vec4 g = underMirror(uv + channelShift(uv, k, 1.0));
  vec4 b = underMirror(uv + channelShift(uv, k, 2.0));
  return vec4(r.r, g.g, b.b, max(r.a, max(g.a, b.a)));
}
`,
});

export const generators = [rgbSplit, chromatic, rgbDisplace];
