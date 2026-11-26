import { defineShader } from '@/engine/shader';
import { PALETTE_RANK, SEED } from './common';

/** Print-process effects: each one turns the picture beneath it into ink on paper. */

/** A halftone screen: the tone of the picture decides how much of each screen cell is inked. */
const halftone = defineShader({
  id: 'texture.halftone',
  name: 'Halftone',
  effect: true,
  params: {
    mode: {
      type: 'select',
      label: 'Inks',
      group: 'color',
      default: 'cmyk',
      options: [
        { value: 'ink', label: 'One ink' },
        { value: 'cmyk', label: 'Four-colour print (CMYK)' },
        { value: 'picture', label: 'Dots in the picture’s colours' },
      ],
    },
    shape: {
      type: 'select',
      label: 'Dot shape',
      group: 'shape',
      default: 'dot',
      options: [
        { value: 'dot', label: 'Round' },
        { value: 'diamond', label: 'Diamond' },
        { value: 'line', label: 'Lines' },
      ],
    },
    spacing: {
      type: 'float',
      label: 'Dot spacing',
      group: 'shape',
      hint: 'Distance between dots, relative to the artwork.',
      default: 18,
      min: 4,
      max: 120,
      rand: [12, 30],
    },
    angle: { type: 'angle', label: 'Screen angle', group: 'shape', default: 45, rand: [0, 90] },
    density: {
      type: 'float',
      label: 'Ink amount',
      group: 'texture',
      hint: 'Higher prints bigger dots.',
      default: 1,
      min: 0.4,
      max: 1.8,
      rand: [0.9, 1.2],
    },
    softness: { type: 'float', label: 'Softness', group: 'texture', default: 0.08, min: 0, max: 1, rand: [0, 0.25] },
    ink: { type: 'color', label: 'Ink', group: 'color', default: '#1b1d33', when: (p) => p.mode === 'ink' },
    paper: {
      type: 'color',
      label: 'Paper',
      group: 'color',
      hint: 'With picture-coloured dots, a dark paper makes bright areas print the biggest dots.',
      default: '#f4efe3',
    },
    amount: { type: 'float', label: 'Mix', group: 'render', hint: 'Blend with the untouched picture.', default: 1, min: 0, max: 1, rand: [1, 1] },
  },
  frag: /* glsl */ `
// The screen's threshold at this pixel, 0..1: lowest at the middle of each dot.
float screenThreshold(vec2 fragCoord, float angle) {
  vec2 q = rot(angle) * (fragCoord - 0.5 * u_resolution) / (u_spacing * u_unit);
  if (u_shape == 2) return abs(fract(q.y) - 0.5) * 2.0;
  if (u_shape == 1) { vec2 t = abs(fract(q) - 0.5) * 2.0; return 1.0 - 0.5 * (t.x + t.y); }
  return 0.5 - 0.25 * (cos(TAU * q.x) + cos(TAU * q.y));
}

// Ink coverage for a tone (0 = none, 1 = solid) on a screen at the given angle.
float inkAt(float tone, vec2 fragCoord, float angle) {
  float w = 1.1 / (u_spacing * u_unit) + 0.3 * u_softness;
  float t = clamp(tone * u_density, 0.0, 1.0) * (1.0 + 2.0 * w) - w;   // bare paper and solid ink stay clean
  return smoothstep(-w, w, t - screenThreshold(fragCoord, angle));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec3 col;
  if (u_mode == 1) {
    // Separate into cyan, magenta, yellow and black, each on its own screen angle.
    vec3 cmy = 1.0 - src.rgb;
    float k = min(cmy.x, min(cmy.y, cmy.z));
    k *= smoothstep(0.15, 0.9, k);
    vec3 c3 = clamp((cmy - k) / max(1.0 - k, 1e-3), 0.0, 1.0);
    float aC = inkAt(c3.x, fragCoord, u_angle + 0.2618);
    float aM = inkAt(c3.y, fragCoord, u_angle + 1.3090);
    float aY = inkAt(c3.z, fragCoord, u_angle);
    float aK = inkAt(k, fragCoord, u_angle + 0.7854);
    col = u_paper;
    col *= mix(vec3(1.0), vec3(0.0, 0.68, 0.93), aC);
    col *= mix(vec3(1.0), vec3(0.93, 0.05, 0.55), aM);
    col *= mix(vec3(1.0), vec3(1.0, 0.93, 0.0), aY);
    col *= mix(vec3(1.0), vec3(0.12, 0.11, 0.13), aK);
  } else if (u_mode == 2) {
    // Dots keep the picture's colour and always contrast with the paper.
    bool lightPaper = luma(u_paper) > 0.5;
    float l = clamp(luma(src.rgb), 0.0, 1.0);
    float a = inkAt(lightPaper ? 1.0 - l * l : sqrt(l), fragCoord, u_angle);
    float peak = max(src.r, max(src.g, src.b));
    vec3 dotColor = lightPaper ? src.rgb * src.rgb : src.rgb / max(peak, 0.4);
    col = mix(u_paper, dotColor, a);
  } else {
    float a = inkAt(1.0 - luma(src.rgb), fragCoord, u_angle);
    col = mix(u_paper, u_ink, a);
  }
  return vec4(mix(src.rgb, col, u_amount), src.a);
}
`,
});

/** Reduces the picture to a few colours and fakes the missing ones with a pattern of pixels. */
const dither = defineShader({
  id: 'texture.dither',
  name: 'Dither',
  effect: true,
  // Each chunky pixel reads the picture at its own centre, which may lie in a neighbouring tile.
  caps: { tile: 'none' },
  palette: { mode: 'discrete', min: 2, max: 8, default: ['#1a1423', '#5f4b8b', '#e69a8d', '#fdf0d5'] },
  params: {
    pattern: {
      type: 'select',
      label: 'Pattern',
      group: 'texture',
      default: 'bayer4',
      rand: ['bayer4', 'bayer8', 'blue'],
      options: [
        { value: 'bayer2', label: 'Ordered 2 × 2' },
        { value: 'bayer4', label: 'Ordered 4 × 4' },
        { value: 'bayer8', label: 'Ordered 8 × 8' },
        { value: 'blue', label: 'Blue noise' },
        { value: 'random', label: 'Random' },
      ],
    },
    colours: {
      type: 'select',
      label: 'Colours from',
      group: 'color',
      hint: 'The layer palette is used from darkest to lightest.',
      default: 'picture',
      options: [
        { value: 'picture', label: 'The picture' },
        { value: 'palette', label: 'The layer palette' },
      ],
    },
    levels: {
      type: 'int',
      label: 'Shades per channel',
      group: 'color',
      hint: '2 gives eight colours in total, 3 gives 27.',
      default: 2,
      min: 2,
      max: 8,
      rand: [2, 3],
      when: (p) => p.colours === 'picture',
    },
    pixel: {
      type: 'float',
      label: 'Pixel size',
      group: 'shape',
      hint: 'Relative to the artwork, rounded to whole pixels so the pattern stays crisp.',
      default: 4,
      min: 1,
      max: 24,
      rand: [3, 6],
    },
    contrast: { type: 'float', label: 'Contrast', group: 'color', default: 1, min: 0.5, max: 2.5, rand: [1, 1.3] },
    spread: {
      type: 'float',
      label: 'Dither amount',
      group: 'texture',
      hint: '0 gives flat bands of colour.',
      default: 1,
      min: 0,
      max: 1,
      rand: [0.85, 1],
    },
  },
  frag: /* glsl */ `
${SEED}
${PALETTE_RANK}

// Bayer threshold matrix of size 2^n, built from the bits of the pixel position.
float bayer(ivec2 p, int n) {
  int v = 0;
  for (int i = 0; i < 3; i++) {
    if (i >= n) break;
    int x = (p.x >> i) & 1, y = (p.y >> i) & 1;
    v = v * 4 + 2 * (x ^ y) + y;
  }
  return (float(v) + 0.5) / float(1 << (2 * n));
}

float white(ivec2 p) { return unorm(hash2U(p + ivec2(int(seedInt())))); }

float bell(float z) { return z / (1.0 + exp(-1.702 * z)) + exp(-0.5 * z * z) * 0.39894; }

// White noise with its low frequencies removed, so the pixels spread out evenly instead of clumping,
// then reshaped so every threshold is equally likely.
float blueish(ivec2 p) {
  float near = white(p + ivec2(1, 0)) + white(p - ivec2(1, 0)) + white(p + ivec2(0, 1)) + white(p - ivec2(0, 1));
  float far = white(p + ivec2(1, 1)) + white(p + ivec2(-1, 1)) + white(p + ivec2(1, -1)) + white(p - ivec2(1, 1));
  float b = white(p) - (2.0 * near + far) / 12.0;
  const float s = 0.1076;
  return clamp(s * (bell((b + 0.5) / s) - bell((b - 0.5) / s)), 0.0, 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float size = max(1.0, floor(u_pixel * u_unit + 0.5));
  vec2 cellf = floor(fragCoord / size);
  ivec2 cell = ivec2(cellf);
  vec4 src = backdrop((cellf + 0.5) * size / u_resolution);
  vec3 c = clamp((src.rgb - 0.5) * u_contrast + 0.5, 0.0, 1.0);

  float t;
  if (u_pattern == 0) t = bayer(cell, 1);
  else if (u_pattern == 1) t = bayer(cell, 2);
  else if (u_pattern == 2) t = bayer(cell, 3);
  else if (u_pattern == 3) t = blueish(cell);
  else t = white(cell);
  t = 0.5 + (t - 0.5) * u_spread;

  vec3 col;
  if (u_colours == 1) {
    int n = max(u_colorCount, 2);
    float x = luma(c) * float(n - 1);
    col = paletteByRank(int(clamp(floor(x + t), 0.0, float(n - 1))));
  } else {
    float steps = float(u_levels - 1);
    col = clamp(floor(c * steps + t) / steps, 0.0, 1.0);
  }
  return vec4(col, src.a);
}
`,
});

/** Pen hatching: more layers of lines, and heavier lines, where the picture is darker. */
const crosshatch = defineShader({
  id: 'texture.crosshatch',
  name: 'Crosshatch',
  effect: true,
  params: {
    spacing: { type: 'float', label: 'Line spacing', group: 'shape', default: 10, min: 3, max: 40, rand: [8, 15] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 45, rand: [20, 70] },
    weight: { type: 'float', label: 'Line weight', group: 'shape', default: 0.5, min: 0.1, max: 1, rand: [0.38, 0.62] },
    darkness: {
      type: 'float',
      label: 'Ink amount',
      group: 'texture',
      hint: 'How readily the picture turns into lines.',
      default: 1.15,
      min: 0.4,
      max: 2,
      rand: [1, 1.4],
    },
    wobble: {
      type: 'float',
      label: 'Hand wobble',
      group: 'distort',
      hint: 'Uneven, broken strokes, as if drawn by hand.',
      default: 0.5,
      min: 0,
      max: 1,
      rand: [0.3, 0.8],
    },
    tint: {
      type: 'float',
      label: 'Keep colour',
      group: 'color',
      hint: 'Lets the lines take the colour of the picture.',
      default: 0,
      min: 0,
      max: 1,
      rand: [0, 0.6],
    },
    ink: { type: 'color', label: 'Ink', group: 'color', default: '#1c1a27' },
    paper: { type: 'color', label: 'Paper', group: 'color', default: '#f5f1e6' },
  },
  frag: /* glsl */ `
${SEED}

// One layer of parallel pen strokes. 'tone' 0..1 is how strongly this layer is drawn here.
float strokes(vec2 p, float angle, float layer, float tone) {
  vec2 so = seedShift(layer + 1.0);
  vec2 q = rot(angle) * p;
  float sp = u_spacing * (1.0 + 0.07 * layer);
  q.y += u_wobble * sp * 1.1 * (vnoise(q * vec2(0.011, 0.045) + so) - 0.5);
  float row = floor(q.y / sp);
  float f = abs(fract(q.y / sp) - 0.5) * 2.0;                       // 0 on the middle of the stroke
  float along = q.x / (sp * 16.0) + hash21(vec2(row, layer) + so) * 9.0;
  float pressure = 1.0 + u_wobble * (1.4 * vnoise(vec2(along * 3.0, row * 7.0) + so) - 0.7);
  float lifts = mix(1.0, smoothstep(0.2, 0.36, vnoise(vec2(along, row * 3.0) + so + 11.0)), u_wobble);
  float width = tone * u_weight * 0.85 * pressure;
  float aa = 1.5 / (sp * u_unit);
  return (1.0 - smoothstep(width - aa, width + aa, f)) * clamp(tone * 6.0, 0.0, 1.0) * lifts;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec2 p = fragCoord / u_unit;
  float dark = clamp((1.0 - luma(src.rgb)) * u_darkness * 1.5 - 0.22, 0.0, 1.0);

  float cover = 0.0;
  float a = strokes(p, u_angle, 0.0, smoothstep(0.04, 0.5, dark));
  cover = a;
  a = strokes(p, u_angle + 1.45, 1.0, smoothstep(0.3, 0.72, dark));
  cover = 1.0 - (1.0 - cover) * (1.0 - a);
  a = strokes(p, u_angle + 0.72, 2.0, smoothstep(0.52, 0.88, dark));
  cover = 1.0 - (1.0 - cover) * (1.0 - a);
  a = strokes(p, u_angle - 0.62, 3.0, smoothstep(0.72, 1.0, dark));
  cover = 1.0 - (1.0 - cover) * (1.0 - a);

  vec3 ink = mix(u_ink, src.rgb * 0.6, u_tint);
  return vec4(mix(u_paper, ink, cover), src.a);
}
`,
});

/** Risograph: a few spot inks, each printed in its own pass, slightly out of register and grainy. */
const riso = defineShader({
  id: 'texture.riso',
  name: 'Risograph',
  effect: true,
  // Each ink reads the picture at its own small offset.
  caps: { tile: 'none' },
  palette: { mode: 'discrete', min: 1, max: 4, default: ['#ff48b0', '#0078bf', '#ffe800'], moods: ['vivid'] },
  params: {
    misregister: {
      type: 'float',
      label: 'Misregistration',
      group: 'distort',
      hint: 'How far each ink lands from where it should.',
      default: 5,
      min: 0,
      max: 24,
      rand: [3, 8],
    },
    grain: { type: 'float', label: 'Grain', group: 'texture', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
    grainSize: { type: 'float', label: 'Grain size', group: 'texture', default: 1.8, min: 0.6, max: 6, rand: [1.4, 2.6] },
    density: { type: 'float', label: 'Ink density', group: 'texture', default: 0.94, min: 0.3, max: 1, rand: [0.85, 1] },
    uneven: {
      type: 'float',
      label: 'Uneven ink',
      group: 'texture',
      hint: 'Patchy coverage and faint roller bands.',
      default: 0.45,
      min: 0,
      max: 1,
      rand: [0.25, 0.65],
    },
    paper: { type: 'color', label: 'Paper', group: 'color', default: '#f5f0e3' },
  },
  frag: /* glsl */ `
${SEED}

// How much of each ink is needed to print a colour: a few rounds of fitting one ink at a time,
// treating every ink as something that removes light from white paper.
vec4 separate(vec3 rgb, int n) {
  vec3 want = 1.0 - rgb;
  vec4 x = vec4(0.0);
  for (int pass = 0; pass < 5; pass++) {
    for (int i = 0; i < 4; i++) {
      if (i >= n) break;
      vec3 a = 1.0 - u_colors[i];
      vec3 rest = want;
      for (int j = 0; j < 4; j++) {
        if (j >= n) break;
        if (j != i) rest -= x[j] * (1.0 - u_colors[j]);
      }
      x[i] = clamp(dot(rest, a) / max(dot(a, a), 0.02), 0.0, 1.0);
    }
  }
  return x;
}

// Soft random threshold for one ink's grain.
float grainAt(vec2 fragCoord, float ink) {
  vec2 g = fragCoord / max(u_grainSize * u_unit, 0.75);
  float z = ink * 17.0 + seedInt();
  vec2 i = floor(g - 0.5), f = fract(g - 0.5);
  f = f * f * (3.0 - 2.0 * f);
  float smoothN = mix(mix(hash31(vec3(i, z)), hash31(vec3(i + vec2(1, 0), z)), f.x),
                      mix(hash31(vec3(i + vec2(0, 1), z)), hash31(vec3(i + vec2(1, 1), z)), f.x), f.y);
  return mix(hash31(vec3(floor(g), z)), smoothN, 0.5);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec2 p = fragCoord / u_unit;
  int n = clamp(u_colorCount, 1, 4);

  // Paper with a little tooth.
  vec3 col = u_paper * (1.0 - 0.035 * (vnoise(p / 1.7 + seedShift(9.0)) - 0.5) - 0.03 * (vnoise(p / 90.0 + seedShift(8.0)) - 0.5));

  for (int i = 0; i < 4; i++) {
    if (i >= n) break;
    float fi = float(i);
    // Each pass lands a little off, in its own direction.
    float ang = hash11(seedInt() + fi * 7.0 + 3.0) * TAU;
    float reach = 0.45 + 0.55 * hash11(seedInt() + fi * 7.0 + 5.0);
    vec2 off = vec2(cos(ang), sin(ang)) * reach * u_misregister * u_unit / u_resolution;
    float want = separate(backdrop(uv + off).rgb, n)[i];

    // Patchy ink: slow blotches plus faint bands along the drum.
    vec2 so = seedShift(fi + 2.0);
    float patchy = 0.5 + 0.5 * fbm(vec3(p / 170.0 + so, fi), 3);
    float bands = vnoise(vec2(p.y / 26.0 + so.x, fi * 3.0)) * vnoise(vec2(p.y / 190.0 + so.y, fi + 7.0));
    want *= 1.0 - u_uneven * (0.3 * patchy + 0.3 * bands);

    const float w = 0.14;
    float g = grainAt(fragCoord, fi);
    float screened = smoothstep(g - w, g + w, want * (1.0 + 2.0 * w) - w);
    float cover = mix(want, screened, u_grain) * u_density;
    col *= mix(vec3(1.0), u_colors[i], cover);
  }
  return vec4(col, src.a);
}
`,
});

/** Screenprint: the picture is cut into a few flat inks, with rough hand-cut edges. */
const screenprint = defineShader({
  id: 'texture.screenprint',
  name: 'Screenprint',
  effect: true,
  palette: { mode: 'discrete', min: 2, max: 6, default: ['#1f2a44', '#d8412f', '#f2a53a', '#f5ead0'] },
  params: {
    colours: {
      type: 'select',
      label: 'Inks',
      group: 'color',
      hint: 'The layer palette is laid down from darkest to lightest, following the brightness of the picture.',
      default: 'inks',
      options: [
        { value: 'inks', label: 'The layer palette' },
        { value: 'picture', label: 'The picture’s colours, flattened' },
      ],
    },
    levels: {
      type: 'int',
      label: 'Steps',
      group: 'color',
      hint: 'How many flat steps each colour is cut into.',
      default: 3,
      min: 2,
      max: 8,
      rand: [3, 4],
      when: (p) => p.colours === 'picture',
    },
    rough: { type: 'float', label: 'Rough edges', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
    roughSize: { type: 'float', label: 'Edge size', group: 'distort', default: 34, min: 4, max: 160, rand: [20, 55] },
    overlap: {
      type: 'float',
      label: 'Overprint lines',
      group: 'texture',
      hint: 'A darker line where two inks overlap.',
      default: 0.5,
      min: 0,
      max: 1,
      rand: [0.25, 0.8],
    },
    wear: {
      type: 'float',
      label: 'Ink texture',
      group: 'texture',
      hint: 'Uneven ink and pinholes where the paper shows through.',
      default: 0.45,
      min: 0,
      max: 1,
      rand: [0.25, 0.7],
    },
    paper: { type: 'color', label: 'Paper', group: 'color', default: '#f2ead8', when: (p) => (p.wear as number) > 0 },
  },
  frag: /* glsl */ `
${SEED}
${PALETTE_RANK}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec2 p = fragCoord / u_unit;
  vec2 so = seedShift(1.0);

  // The cut edge wanders (large) and frays (small).
  float wander = fbm(vec3(p / u_roughSize + so, 1.0), 3);
  float fray = vnoise(p / 2.6 + so * 3.0) - 0.5;
  float jitter = (wander * 0.75 + fray * 0.28) * u_rough;

  vec3 col;
  float edge;                                   // 1 right on a boundary between two inks
  if (u_colours == 1) {
    float steps = float(u_levels - 1);
    vec3 x = clamp(src.rgb, 0.0, 1.0) * steps + 0.5 + jitter;
    vec3 b = floor(x), f = x - b, w = max(fwidth(x), 1e-5);
    col = clamp((b - 1.0 + smoothstep(vec3(0.0), w, f)) / steps, 0.0, 1.0);
    vec3 d = min(f, 1.0 - f) / w;
    edge = 1.0 - smoothstep(0.6 * u_unit, 2.0 * u_unit, min(d.x, min(d.y, d.z)));
  } else {
    int n = max(u_colorCount, 2);
    float x = clamp(luma(src.rgb) * float(n) + jitter * 1.3, 0.0, float(n) - 0.001);
    float b = floor(x), f = x - b, w = max(fwidth(x), 1e-5);
    col = mix(paletteByRank(int(max(b - 1.0, 0.0))), paletteByRank(int(b)), smoothstep(0.0, w, f));
    float d = min(f + (b < 0.5 ? 1.0 : 0.0), 1.0 - f + (b > float(n) - 1.5 ? 1.0 : 0.0)) / w;
    edge = 1.0 - smoothstep(0.6 * u_unit, 2.0 * u_unit, d);
  }

  col *= 1.0 - 0.16 * u_overlap * edge;
  // Ink sits unevenly and leaves pinholes.
  float mottle = fbm(vec3(p / 60.0 + so, 5.0), 3) * 0.6 + (vnoise(p / 1.6 + so) - 0.5);
  col *= 1.0 - 0.09 * u_wear * mottle;
  float holes = smoothstep(0.80 - 0.1 * u_wear, 0.92, vnoise(p / 2.2 + so * 5.0) * (0.75 + 0.5 * vnoise(p / 45.0 + so)));
  col = mix(col, u_paper, holes * u_wear * 0.75);
  return vec4(col, src.a);
}
`,
});

/** Photocopy: hard black and white, with gritty toner, streaks along the paper feed and dust. */
const photocopy = defineShader({
  id: 'texture.photocopy',
  name: 'Photocopy',
  effect: true,
  params: {
    threshold: {
      type: 'float',
      label: 'Exposure',
      group: 'color',
      hint: 'Higher turns more of the picture black.',
      default: 0.58,
      min: 0.1,
      max: 0.9,
      rand: [0.5, 0.66],
    },
    contrast: { type: 'float', label: 'Contrast', group: 'color', default: 0.7, min: 0, max: 1, rand: [0.55, 0.85] },
    noise: { type: 'float', label: 'Toner noise', group: 'texture', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
    streaks: { type: 'float', label: 'Streaks', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
    fade: {
      type: 'float',
      label: 'Worn toner',
      group: 'texture',
      hint: 'Patchy, greyed-out areas in the solid black.',
      default: 0.45,
      min: 0,
      max: 1,
      rand: [0.2, 0.7],
    },
    dust: { type: 'float', label: 'Dust and specks', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.15, 0.65] },
    toner: { type: 'color', label: 'Toner', group: 'color', default: '#18181b' },
    paper: { type: 'color', label: 'Paper', group: 'color', default: '#f1efe8' },
  },
  frag: /* glsl */ `
${SEED}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec2 p = fragCoord / u_unit;
  vec2 so = seedShift(1.0);
  float l = luma(src.rgb);

  float fine = hash21(floor(p / 1.2) + so) - 0.5;
  float clump = vnoise(p / 3.4 + so * 3.0) - 0.5;
  float cloud = fbm(vec3(p / 150.0 + so, 3.0), 3);

  // Streaks run the way the paper travels: top to bottom.
  float sx = p.x + so.x * 10.0;
  float streak = (vnoise(vec2(sx / 5.0, so.y)) - 0.5) + 0.8 * (vnoise(vec2(sx / 27.0, so.y + 9.0)) - 0.5);
  streak *= 0.5 + 0.5 * vnoise(vec2(sx / 5.0, p.y / 260.0 + so.y));

  float v = (l - u_threshold) * mix(2.5, 16.0, u_contrast)
          + (fine * 1.2 + clump) * u_noise * 2.2
          + cloud * 0.5
          + streak * u_streaks * 1.5;
  float ink = 1.0 - smoothstep(-0.5, 0.5, v);

  // Solid black wears thin in patches and along the streaks.
  float worn = smoothstep(0.05, 0.6, fbm(vec3(p / 48.0 + so, 7.0), 4) + streak * u_streaks);
  ink *= 1.0 - u_fade * worn * (0.45 + 0.55 * (fine + 0.5)) * 0.8;

  // Pinholes in the black, specks and drum scratches on the white.
  ink *= 1.0 - step(1.0 - 0.03 * u_dust, hash21(floor(p / 1.7) + so + 77.0));
  float speck = step(1.0 - 0.012 * u_dust, hash21(floor(p / 2.3) + so + 41.0));
  float blob = smoothstep(0.93 - 0.05 * u_dust, 0.97, vnoise(p / 6.0 + so * 7.0)) * step(0.5, vnoise(p / 70.0 + so));
  float column = floor(sx / 1.6);
  float scratch = step(0.991, hash11(column + seedInt())) * smoothstep(0.35, 0.6, vnoise(vec2(column * 3.7, p.y / 210.0 + so.y)));
  ink = max(ink, max(max(speck, blob) * 0.85 * step(0.001, u_dust), scratch * 0.5 * u_streaks));

  return vec4(mix(u_paper, u_toner, clamp(ink, 0.0, 1.0)), src.a);
}
`,
});

export const generators = [halftone, dither, crosshatch, riso, screenprint, photocopy];
