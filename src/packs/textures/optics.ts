import { defineShader } from '@/engine/shader';
import { LIGHT, SEED } from './common';

/**
 * Effects that bend, split or relight the picture beneath them.
 * All but the scanlines read the picture away from their own pixel, so they cannot be rendered in tiles.
 */

/** Digital break-up: torn bands, displaced blocks and split colour channels, changing in steps. */
const glitch = defineShader({
  id: 'texture.glitch',
  name: 'Glitch',
  effect: true,
  caps: { tile: 'none' },
  params: {
    amount: { type: 'float', label: 'Amount', group: 'distort', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
    tear: {
      type: 'float',
      label: 'Line tearing',
      group: 'distort',
      hint: 'Bands of the picture slide sideways.',
      default: 0.6,
      min: 0,
      max: 1,
      rand: [0.35, 0.85],
    },
    blocks: { type: 'float', label: 'Broken blocks', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.25, 0.8] },
    blockSize: {
      type: 'float',
      label: 'Block size',
      group: 'shape',
      hint: 'As a share of the artwork height.',
      default: 0.11,
      min: 0.02,
      max: 0.4,
      rand: [0.07, 0.18],
    },
    split: { type: 'float', label: 'Colour split', group: 'color', default: 0.6, min: 0, max: 1, rand: [0.3, 0.9] },
    rate: {
      type: 'float',
      label: 'Changes per second',
      group: 'motion',
      hint: '0 freezes one broken frame.',
      default: 7,
      min: 0,
      max: 24,
      step: 1,
      rand: [4, 11],
    },
  },
  frag: /* glsl */ `
${SEED}

// The picture changes in steps. Step 0 comes round again exactly at the end of the loop.
float stepIndex() {
  float frames = max(1.0, floor(u_rate * u_duration + 0.5));
  return mod(floor(fract(u_phase) * frames + 1e-4), frames);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepIndex();
  float s = seedInt();
  // Mostly a mild disturbance, with sudden bad moments.
  float power = u_amount * mix(0.45, 1.0, smoothstep(0.5, 0.95, hash21(vec2(k, s + 3.0))));

  vec2 st = uv;
  float torn = 0.0;

  // Tearing: wide bands and thin lines slide sideways.
  float wide = floor(uv.y * (3.0 + floor(8.0 * hash21(vec2(k, s + 11.0)))) + hash21(vec2(k, s + 13.0)));
  vec2 rw = hash22(vec2(wide, k * 17.0 + s));
  if (rw.x < 0.42 * u_tear) {
    st.x += (rw.y - 0.5) * 0.3 * power;
    torn = 1.0;
  }
  float thin = floor(uv.y * (36.0 + floor(70.0 * hash21(vec2(k, s + 19.0)))));
  vec2 rt = hash22(vec2(thin, k * 23.0 + s + 5.0));
  if (rt.x < 0.16 * u_tear * (0.4 + power)) {
    st.x += (rt.y - 0.5) * 0.12 * power;
    torn = 1.0;
  }

  // Blocks: wide slabs and small squares jump out of place.
  float corrupt = 0.0;
  vec2 grid = uv * aspect() / u_blockSize;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 dims = i == 0 ? vec2(2.0 + floor(3.0 * hash21(vec2(k, s + 29.0))), 1.0) : vec2(0.5);
    vec2 id = floor(grid / dims + hash22(vec2(k, s + 31.0 + fi)));
    vec3 key = vec3(id, k * 3.0 + fi + s);
    if (hash31(key) < (0.05 + 0.12 * power) * u_blocks) {
      vec2 jump = hash22(id + vec2(k * 7.0 + fi, s)) - 0.5;
      st += jump * vec2(0.34, 0.07) * (0.35 + power);
      corrupt = 0.34 + 0.66 * hash31(key + 9.0);
      torn = 1.0;
    }
  }
  st = vec2(fract(st.x), clamp(st.y, 0.0, 1.0));

  // Colour channels drift apart, most where the picture is broken.
  vec2 dx = vec2((0.003 + 0.011 * power + 0.022 * torn * power) * u_split, 0.0);
  vec4 mid = backdrop(st);
  vec3 col = vec3(backdrop(vec2(fract(st.x + dx.x), st.y)).r, mid.g, backdrop(vec2(fract(st.x - dx.x), st.y)).b);

  // Broken blocks lose their colour order or their fine tones.
  if (corrupt > 0.67) col = col.gbr;
  else if (corrupt > 0.34) col = floor(col * 4.0 + 0.5) / 4.0;

  // Stray lines of static.
  float line = floor(fragCoord.y / (2.5 * u_unit));
  vec2 rl = hash22(vec2(line, k * 5.0 + s + 41.0));
  if (rl.x < 0.03 * power * u_tear) {
    float seg = floor(uv.x * 60.0 + rl.y * 60.0);
    col = mix(col, vec3(hash21(vec2(seg, line + k))), 0.55 * step(0.35, hash21(vec2(seg * 0.125, line + k + 3.0))));
  }
  return vec4(col, mid.a);
}
`,
});

/** Frosted glass: every point shows a scatter of the picture around it, with a milky haze. */
const frosted = defineShader({
  id: 'texture.frosted',
  name: 'Frosted glass',
  effect: true,
  caps: { tile: 'none' },
  params: {
    blur: {
      type: 'float',
      label: 'Blur',
      group: 'distort',
      hint: 'How far the picture is scattered, relative to the artwork.',
      default: 36,
      min: 0,
      max: 160,
      rand: [22, 60],
    },
    grain: {
      type: 'float',
      label: 'Frost grain',
      group: 'texture',
      hint: '0 is a smooth blur. Higher gives the sparkle of sandblasted glass.',
      default: 0.6,
      min: 0,
      max: 1,
      rand: [0.35, 0.85],
    },
    haze: { type: 'float', label: 'Haze', group: 'color', default: 0.16, min: 0, max: 0.8, rand: [0.08, 0.28] },
    tint: { type: 'color', label: 'Glass tint', group: 'color', default: '#f2f7fa' },
    sheen: {
      type: 'float',
      label: 'Sheen',
      group: 'light',
      hint: 'Soft streaks of light across the pane.',
      default: 0.4,
      min: 0,
      max: 1,
      rand: [0.2, 0.6],
    },
  },
  frag: /* glsl */ `
${SEED}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 px = 1.0 / u_resolution;
  vec2 so = seedShift(1.0);
  vec2 cell = floor(fragCoord / max(u_unit * 1.3, 1.0)) + so;
  vec2 r = hash22(cell);
  float radius = u_blur * u_unit;

  // The frosted surface throws each point's light off to one side, then scatters it.
  float throwAngle = hash21(cell + 71.0) * TAU;
  vec2 centre = uv + vec2(cos(throwAngle), sin(throwAngle)) * radius * 0.45 * u_grain * sqrt(r.y) * px;

  vec4 acc = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float rr = sqrt((fi + 0.5 + (r.y - 0.5) * u_grain) / 16.0);
    float a = fi * 2.39996323 + r.x * TAU * u_grain;
    vec4 smp = backdrop(clamp(centre + rr * radius * vec2(cos(a), sin(a)) * px, 0.0, 1.0));
    acc += vec4(smp.rgb * smp.a, smp.a);
  }
  acc /= 16.0;
  vec3 col = acc.a > 0.0 ? acc.rgb / acc.a : vec3(0.0);

  // Milky haze, a little uneven, with fine sparkle.
  vec2 p = fragCoord / u_unit;
  float cloudy = 0.5 + 0.5 * fbm(vec3(p / 260.0 + so, 2.0), 3);
  col = mix(col, u_tint, u_haze * (0.8 + 0.4 * cloudy));
  col += (r.x - 0.5) * 0.06 * u_grain;

  // Soft diagonal streaks of reflected light.
  float sweep = (uv.x * aspect().x * 0.8 - uv.y) * 2.6 + 0.6 * fbm(vec3(p / 420.0 + so, 5.0), 2) + hash11(seedInt() + 3.0) * 6.0;
  float lightBand = pow(0.5 + 0.5 * sin(sweep), 5.0) + 0.5 * pow(0.5 + 0.5 * sin(sweep * 2.3 + 1.7), 9.0);
  col += u_sheen * 0.13 * lightBand * (1.0 - 0.5 * col);
  return vec4(col, acc.a);
}
`,
});

/** Chromatic aberration: the colours of the picture separate, more toward the edges, like a cheap lens. */
const chromatic = defineShader({
  id: 'texture.chromatic',
  name: 'Chromatic aberration',
  effect: true,
  caps: { tile: 'none' },
  params: {
    amount: {
      type: 'float',
      label: 'Amount',
      group: 'distort',
      hint: 'How far red and blue drift apart at the edge, as a percentage of the artwork.',
      default: 2.4,
      min: 0,
      max: 10,
      unit: '%',
      rand: [1.4, 3.6],
    },
    mode: {
      type: 'select',
      label: 'Direction',
      group: 'shape',
      default: 'radial',
      options: [
        { value: 'radial', label: 'Outward from a centre' },
        { value: 'linear', label: 'One direction' },
      ],
    },
    center: {
      type: 'point',
      label: 'Centre',
      group: 'shape',
      default: [0.5, 0.5],
      rand: { x: [0.35, 0.65], y: [0.35, 0.65] },
      when: (p) => p.mode === 'radial',
    },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 90, rand: [0, 360], when: (p) => p.mode === 'linear' },
    falloff: {
      type: 'float',
      label: 'Edge focus',
      group: 'shape',
      hint: 'Higher keeps the middle clean and pushes the fringes to the edges.',
      default: 1.3,
      min: 0,
      max: 4,
      rand: [0.8, 2],
      when: (p) => p.mode === 'radial',
    },
    soft: {
      type: 'bool',
      label: 'Rainbow fringes',
      group: 'color',
      hint: 'Spreads the colours through the whole spectrum instead of three hard copies.',
      default: true,
    },
    barrel: {
      type: 'float',
      label: 'Lens bulge',
      group: 'distort',
      hint: 'Bends the picture like a wide lens.',
      default: 0.12,
      min: -0.5,
      max: 0.5,
      rand: [0, 0.2],
      when: (p) => p.mode === 'radial',
    },
  },
  frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 d = (uv - u_center) * asp;
  float reach = 0.5 * length(asp);                 // centre to corner
  float dist = length(d) / reach;

  vec2 dir;
  float grow;
  vec2 at = uv;
  if (u_mode == 1) {
    dir = vec2(sin(u_angle), -cos(u_angle));
    grow = 1.0;
  } else {
    dir = d / max(length(d), 1e-5);
    grow = pow(dist, u_falloff);
    // A simple lens: push points outward (or inward) more the farther they are from the centre.
    at = u_center + d * (1.0 - u_barrel * 0.35 * (1.0 - dist * dist)) / asp;
  }
  vec2 shift = dir / asp * u_amount * 0.01 * grow;

  vec3 acc = vec3(0.0), total = vec3(0.0);
  if (u_soft) {
    for (int i = 0; i < 11; i++) {
      float t = float(i) / 10.0;
      vec3 w = max(vec3(0.0), 1.0 - abs(2.0 * t - vec3(0.0, 1.0, 2.0)));
      acc += backdrop(clamp(at + shift * (2.0 * t - 1.0), 0.0, 1.0)).rgb * w;
      total += w;
    }
    acc /= total;
  } else {
    acc = vec3(backdrop(clamp(at - shift, 0.0, 1.0)).r, backdrop(clamp(at, 0.0, 1.0)).g, backdrop(clamp(at + shift, 0.0, 1.0)).b);
  }
  return vec4(acc, backdrop(clamp(at, 0.0, 1.0)).a);
}
`,
});

/** Scanlines: the dark gaps between the lines of an old screen, with optional colour stripes and a rolling band. */
const scanlines = defineShader({
  id: 'texture.scanlines',
  name: 'Scanlines',
  effect: true,
  params: {
    spacing: {
      type: 'float',
      label: 'Line spacing',
      group: 'shape',
      hint: 'Relative to the artwork. Very fine lines blend into an even dimming on small previews.',
      default: 9,
      min: 2,
      max: 60,
      rand: [7, 14],
    },
    thickness: { type: 'float', label: 'Gap width', group: 'shape', default: 0.45, min: 0.05, max: 0.9, rand: [0.35, 0.55] },
    intensity: { type: 'float', label: 'Darkness', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.4, 0.75] },
    softness: { type: 'float', label: 'Softness', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.25, 0.8] },
    direction: {
      type: 'select',
      label: 'Direction',
      group: 'shape',
      default: 'horizontal',
      options: [
        { value: 'horizontal', label: 'Horizontal' },
        { value: 'vertical', label: 'Vertical' },
      ],
    },
    mask: {
      type: 'float',
      label: 'Colour stripes',
      group: 'color',
      hint: 'Red, green and blue stripes like the dots of a tube television.',
      default: 0.3,
      min: 0,
      max: 1,
      rand: [0.1, 0.5],
    },
    roll: {
      type: 'float',
      label: 'Rolling band',
      group: 'motion',
      hint: 'A brighter band that travels across the picture.',
      default: 0.5,
      min: 0,
      max: 1,
      rand: [0.3, 0.7],
    },
    vignette: { type: 'float', label: 'Dark corners', group: 'light', default: 0.3, min: 0, max: 1, rand: [0.15, 0.45] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
  },
  frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  bool vertical = u_direction == 1;
  float across = vertical ? fragCoord.x : fragCoord.y;     // counts lines
  float along = vertical ? fragCoord.y : fragCoord.x;
  float sp = u_spacing * u_unit;                            // pixels per line

  // The lines crawl by a whole number of lines per loop.
  float x = across / sp + cyc(0.25 * u_speed) * u_phase;
  float tri = abs(fract(x) - 0.5) * 2.0;                    // 0 mid-line, 1 mid-gap
  float soft = max(0.5 * u_softness * u_thickness + 0.02, 1.0 / sp);
  float gap = smoothstep(1.0 - u_thickness - soft, 1.0 - u_thickness + soft, tri);
  // Lines too fine for the pixels become their average instead of a moiré.
  gap = mix(u_thickness, gap, smoothstep(1.3, 2.6, sp));

  vec3 col = src.rgb * (1.0 - u_intensity * gap);
  col *= 1.0 + 0.55 * u_intensity * u_thickness;            // the lit lines glow a little to make up for the gaps

  // Colour stripes at right angles to the lines.
  float pitch = max(sp, 3.0);
  vec3 stripes = 0.5 + 0.5 * cos(TAU * (along / pitch - vec3(0.0, 1.0, 2.0) / 3.0));
  col *= mix(vec3(1.0), 0.6 + 0.8 * stripes, u_mask * smoothstep(2.0, 4.0, u_spacing * u_unit) * 0.8);

  // A bright band rolls through, a whole number of times per loop.
  float d = (vertical ? uv.x : uv.y) - fract(cyc(0.07 * u_speed) * u_phase + 0.18);
  d -= floor(d + 0.5);
  col *= 1.0 + u_roll * (0.4 * exp(-d * d / 0.008) - 0.06);

  vec2 c = (uv - 0.5) * 2.0;
  col *= 1.0 - u_vignette * 0.55 * pow(dot(c, c) * 0.5, 1.6);
  return vec4(col, src.a);
}
`,
});

/** Noise displacement: the picture is pushed around by a slowly changing noise field. */
const noiseWarp = defineShader({
  id: 'texture.noisewarp',
  name: 'Noise displacement',
  effect: true,
  caps: { tile: 'none' },
  params: {
    amount: {
      type: 'float',
      label: 'Amount',
      group: 'distort',
      hint: 'How far the picture is pushed, relative to the artwork.',
      default: 90,
      min: 0,
      max: 400,
      rand: [50, 150],
    },
    scale: { type: 'float', label: 'Noise scale', group: 'distort', hint: 'Higher gives smaller, busier ripples.', default: 2.4, min: 0.4, max: 16, rand: [1.4, 4.5] },
    detail: { type: 'int', label: 'Detail', group: 'texture', default: 2, min: 1, max: 5, rand: [1, 3] },
    style: {
      type: 'select',
      label: 'Style',
      group: 'distort',
      default: 'push',
      rand: ['push', 'swirl'],
      options: [
        { value: 'push', label: 'Push and pull' },
        { value: 'swirl', label: 'Stir' },
      ],
    },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
  },
  frag: /* glsl */ `
${SEED}

float mirror(float x) { return 1.0 - abs(1.0 - abs(x)); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = uv * aspect() * u_scale + seedShift(1.0);
  float travel = 0.08 * u_speed * u_duration;
  vec2 w;
  if (u_style == 1) {
    // Turn the slope of one noise field a quarter turn: the picture is stirred without being squeezed.
    const float e = 0.06;
    float ny = loopFbm(p + vec2(0.0, e), travel, u_detail) - loopFbm(p - vec2(0.0, e), travel, u_detail);
    float nx = loopFbm(p + vec2(e, 0.0), travel, u_detail) - loopFbm(p - vec2(e, 0.0), travel, u_detail);
    w = vec2(ny, -nx) / (2.0 * e) * 0.55;
  } else {
    w = vec2(loopFbm(p + vec2(3.1, 7.7), travel, u_detail), loopFbm(p + vec2(8.3, 1.9), travel, u_detail)) * 1.7;
  }
  vec2 at = uv + w * u_amount * u_unit / u_resolution;
  return backdrop(vec2(mirror(at.x), mirror(at.y)));
}
`,
});

/** Bump mapping: the brightness of the picture is read as height, and the resulting relief is lit. */
const bump = defineShader({
  id: 'texture.bump',
  name: 'Bump map',
  effect: true,
  caps: { tile: 'none' },
  params: {
    depth: {
      type: 'float',
      label: 'Depth',
      group: 'light',
      hint: 'How tall the brightest parts stand. Smooth pictures need more.',
      default: 420,
      min: 0,
      max: 1500,
      rand: [280, 620],
    },
    smoothing: {
      type: 'float',
      label: 'Smoothing',
      group: 'light',
      hint: 'Reads the slope over a wider area, which ignores fine noise.',
      default: 5,
      min: 1,
      max: 40,
      rand: [3, 9],
    },
    light: { type: 'angle', label: 'Light direction', group: 'light', hint: 'Where the light comes from: 0 is the top.', default: 315, rand: [0, 360] },
    lightHeight: {
      type: 'float',
      label: 'Light height',
      group: 'light',
      hint: 'Low light rakes across the surface and shows more relief.',
      default: 0.5,
      min: 0.1,
      max: 1,
      rand: [0.35, 0.65],
    },
    gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
    invert: { type: 'bool', label: 'Dark is high', group: 'light', default: false },
  },
  frag: /* glsl */ `
${LIGHT}

float heightAt(vec2 uv) {
  vec4 c = backdrop(clamp(uv, 0.0, 1.0));
  return luma(c.rgb) * c.a;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec2 e = u_smoothing * u_unit / u_resolution;
  float tl = heightAt(uv + vec2(-e.x, -e.y)), tc = heightAt(uv + vec2(0.0, -e.y)), tr = heightAt(uv + vec2(e.x, -e.y));
  float ml = heightAt(uv + vec2(-e.x, 0.0)), mr = heightAt(uv + vec2(e.x, 0.0));
  float bl = heightAt(uv + vec2(-e.x, e.y)), bc = heightAt(uv + vec2(0.0, e.y)), br = heightAt(uv + vec2(e.x, e.y));
  vec2 slope = vec2(tr + 2.0 * mr + br - tl - 2.0 * ml - bl, bl + 2.0 * bc + br - tl - 2.0 * tc - tr) / 8.0;
  slope *= (u_invert ? -1.0 : 1.0) * u_depth / u_smoothing;

  vec3 n = normalFrom(slope);
  vec3 l = lightFrom(u_light, u_lightHeight);
  // Flat areas keep the picture's own brightness; slopes facing the light brighten, the others darken.
  float shade = clamp(dot(n, l) / l.z, 0.0, 2.2);
  vec3 h = normalize(l + vec3(0.0, 0.0, 1.0));
  float shine = pow(max(dot(n, h), 0.0), mix(18.0, 90.0, u_gloss)) - pow(h.z, mix(18.0, 90.0, u_gloss));
  vec3 col = src.rgb * mix(0.25, 1.0, min(shade, 1.0)) + src.rgb * 0.45 * max(shade - 1.0, 0.0);
  col += (0.35 + 0.65 * src.rgb) * max(shine, 0.0) * u_gloss * 0.9;
  // Ease bright values toward white instead of clipping them.
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.85) col *= (0.85 + 0.15 * (1.0 - exp(-(peak - 0.85) / 0.15))) / peak;
  return vec4(col, src.a);
}
`,
});

/** Reeded glass: a row of glass ribs, each one a little lens that squeezes and shifts the picture behind it. */
const glass = defineShader({
  id: 'texture.glass',
  name: 'Reeded glass',
  effect: true,
  caps: { tile: 'none' },
  params: {
    width: { type: 'float', label: 'Rib width', group: 'shape', hint: 'Relative to the artwork.', default: 46, min: 8, max: 240, rand: [30, 80] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', hint: '0 gives upright ribs.', default: 0, rand: [-25, 25] },
    profile: {
      type: 'select',
      label: 'Rib shape',
      group: 'shape',
      default: 'round',
      rand: ['round', 'wave', 'prism'],
      options: [
        { value: 'round', label: 'Round ribs' },
        { value: 'wave', label: 'Soft waves' },
        { value: 'prism', label: 'Flat prisms' },
      ],
    },
    refraction: {
      type: 'float',
      label: 'Distortion',
      group: 'distort',
      hint: 'How strongly each rib bends the picture.',
      default: 0.75,
      min: 0,
      max: 2,
      rand: [0.5, 1.1],
    },
    blur: { type: 'float', label: 'Blur', group: 'distort', default: 0.3, min: 0, max: 1, rand: [0.1, 0.5] },
    fringe: { type: 'float', label: 'Colour fringing', group: 'color', default: 0.35, min: 0, max: 1, rand: [0.1, 0.6] },
    shine: { type: 'float', label: 'Highlights', group: 'light', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
  },
  frag: /* glsl */ `
${SEED}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  mat2 turn = rot(u_angle);
  float ribPx = u_width * u_unit;
  vec2 q = turn * (fragCoord - 0.5 * u_resolution) / ribPx;
  float id = floor(q.x);
  float f = fract(q.x) * 2.0 - 1.0;                       // -1..1 across one rib

  // Sideways slope of the glass at this point.
  float bend;
  if (u_profile == 1) bend = sin(PI * f) * 0.8;
  else if (u_profile == 2) bend = (f > 0.0 ? 0.62 : -0.62) + 0.12 * f;
  else bend = 0.5 * f / sqrt(1.25 - f * f);
  bend *= 0.85 + 0.3 * hash21(vec2(id, seedInt()));       // no two ribs are quite alike

  vec2 across = transpose(turn) * vec2(1.0, 0.0);          // artwork direction that crosses the ribs
  vec2 reach = across * (-u_refraction * 0.5 * ribPx) / u_resolution;

  // A few taps spread along the bend: they blur the picture and, weighted by colour, fringe it.
  vec3 acc = vec3(0.0), total = vec3(0.0);
  float alpha = 0.0;
  for (int i = 0; i < 7; i++) {
    float t = float(i) / 6.0;
    vec3 w = mix(vec3(1.0), max(vec3(0.0), 1.0 - abs(2.0 * t - vec3(0.0, 1.0, 2.0))) + 0.08, u_fringe);
    float k = 1.0 + (t - 0.5) * (0.9 * u_blur + 0.35 * u_fringe);
    vec4 smp = backdrop(clamp(uv + reach * bend * k + across * (t - 0.5) * u_blur * 0.25 * ribPx / u_resolution, 0.0, 1.0));
    acc += smp.rgb * w;
    total += w;
    alpha += smp.a;
  }
  vec3 col = acc / total;

  // Each rib catches the light on one flank, is shaded on the other, and meets its neighbour in a dark seam.
  float aa = 2.0 / ribPx;
  float glint = pow(max(0.0, 1.0 - abs(f + 0.5) / 0.34), 2.0) + 0.6 * pow(max(0.0, 1.0 - abs(f - 0.72) / 0.12), 2.0);
  float shadeSide = smoothstep(0.1, 1.0, f) * 0.5;
  float seam = smoothstep(1.0 - 0.1 - aa, 1.0, abs(f));
  if (u_profile == 1) { seam *= 0.25; glint *= 0.8; }
  col += u_shine * 0.2 * glint * (1.0 - 0.6 * col);
  col *= 1.0 - u_shine * (0.22 * shadeSide + 0.3 * seam);
  return vec4(col, alpha / 7.0);
}
`,
});

export const generators = [glitch, frosted, chromatic, scanlines, noiseWarp, bump, glass];
