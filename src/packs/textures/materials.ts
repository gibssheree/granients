import { defineShader } from '@/engine/shader';
import { CELLS, LIGHT, SEED } from './common';

/** Surfaces that draw their own picture: paper, concrete, rough stone, brushed metal, water, crumpled paper and cloth. */

/** Uncoated paper: cloudy pulp, a fine tooth lit from one side, scattered fibres and the odd fleck. */
const paper = defineShader({
  id: 'texture.paper',
  name: 'Paper',
  palette: { mode: 'discrete', min: 2, max: 2, default: ['#efe8d9', '#7d6a4f'], moods: ['soft', 'warm', 'mono'] },
  params: {
    tooth: {
      type: 'float',
      label: 'Tooth',
      group: 'texture',
      hint: 'The fine bumpy grain you can feel on drawing paper.',
      default: 0.55,
      min: 0,
      max: 1,
      rand: [0.35, 0.8],
    },
    toothSize: { type: 'float', label: 'Grain size', group: 'texture', default: 2.4, min: 0.8, max: 12, rand: [1.8, 4] },
    fibres: { type: 'float', label: 'Fibres', group: 'texture', default: 0.55, min: 0, max: 1, rand: [0.3, 0.85] },
    fibreLength: { type: 'float', label: 'Fibre length', group: 'shape', default: 46, min: 12, max: 160, rand: [30, 75] },
    flecks: { type: 'float', label: 'Flecks', group: 'texture', hint: 'Dark specks, as in recycled paper.', default: 0.3, min: 0, max: 1, rand: [0.05, 0.6] },
    mottle: { type: 'float', label: 'Cloudiness', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
    light: { type: 'angle', label: 'Light direction', group: 'light', hint: 'Where the light comes from: 0 is the top.', default: 315, rand: [0, 360] },
  },
  frag: /* glsl */ `
${SEED}
${CELLS}

// A scatter of thin, slightly curved fibres. Returns how strongly one covers this point.
// 'p', 'len' and 'thick' are in artwork units; 'z' picks the set of fibres.
float fibreCover(vec2 p, float len, float thick, float z) {
  vec2 g = p / len;
  vec2 i = floor(g), f = fract(g);
  float px = 1.0 / u_unit;
  float w = max(thick, px);
  float cover = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      for (int k = 0; k < 2; k++) {
        vec3 key = vec3(i + o, z + float(k) * 5.0);
        vec2 r1 = vec2(hash31(key), hash31(key + vec3(0.0, 0.0, 1.0)));
        vec2 r2 = vec2(hash31(key + vec3(0.0, 0.0, 2.0)), hash31(key + vec3(0.0, 0.0, 3.0)));
        float halfLen = 0.16 + 0.3 * r2.y;
        vec2 d = rot(r2.x * PI) * (f - o - r1);
        float bend = (hash31(key + vec3(0.0, 0.0, 4.0)) - 0.5) * 1.6;
        d.y -= bend * (d.x * d.x - halfLen * halfLen);
        float dist = length(vec2(max(abs(d.x) - halfLen, 0.0), d.y)) * len;
        // A strand thinner than a pixel fades instead of flickering.
        float line = (1.0 - smoothstep(0.5 * (w - px), 0.5 * (w + px), dist)) * min(1.0, thick / px);
        cover = max(cover, line * (0.35 + 0.65 * r1.x));
      }
    }
  }
  return cover;
}

float toothAt(vec2 p) { return fbm(vec3(p / u_toothSize + seedShift(2.0), 2.0), 3); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = fragCoord / u_unit;
  vec2 so = seedShift(1.0);
  float s = seedInt();
  vec3 sheet = u_colors[0];
  vec3 strand = u_colors[1];

  // The pulp never settles evenly: slow clouds and smaller blotches.
  float cloud = fbm(vec3(p / 210.0 + so, 1.0), 4);
  float blotch = fbm(vec3(p / 34.0 + so, 6.0), 3);

  // Tooth, lit from one side.
  vec2 toLight = vec2(sin(u_light), -cos(u_light));
  float lit = toothAt(p) - toothAt(p + toLight * u_toothSize * 0.55);
  float shade = 1.0 + u_tooth * 0.3 * lit + u_mottle * (0.07 * cloud + 0.035 * blotch);
  vec3 col = sheet * shade;

  // Fibres: a few long dark ones, a felt of short ones, and pale strands.
  float longOnes = fibreCover(p + so * 40.0, u_fibreLength, 1.0, s);
  float shortOnes = fibreCover(p + so * 17.0, u_fibreLength * 0.42, 0.7, s + 20.0);
  float paleOnes = fibreCover(p + so * 71.0, u_fibreLength * 0.7, 1.3, s + 40.0);
  col = mix(col, strand, u_fibres * (0.55 * longOnes + 0.26 * shortOnes));
  col = mix(col, min(sheet * 1.1 + 0.05, vec3(1.0)), u_fibres * 0.6 * paleOnes);

  // Flecks.
  vec3 c = cellular(p / 24.0 + so, 1.0);
  float size = (0.5 + 2.4 * c.z * c.z) / 24.0;
  float keep = step(1.0 - 0.55 * u_flecks, fract(c.z * 17.3));
  float aa = 0.75 / (24.0 * u_unit);
  float fleck = keep * (1.0 - smoothstep(size - aa, size + aa, c.x)) * min(1.0, size * 24.0 * u_unit);
  col = mix(col, strand * 0.8, fleck * 0.8);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
});

/** Cast concrete: patchy tone, sandy grain, air pores lit from one side, hairline cracks and weather stains. */
const concrete = defineShader({
  id: 'texture.concrete',
  name: 'Concrete',
  palette: { mode: 'discrete', min: 2, max: 2, default: ['#a3a29c', '#7c7d7b'], moods: ['mono', 'soft'] },
  params: {
    zoom: { type: 'float', label: 'Zoom', group: 'shape', hint: 'Higher looks closer to the wall.', default: 1, min: 0.4, max: 3, rand: [0.8, 1.5] },
    patchiness: { type: 'float', label: 'Patchy colour', group: 'color', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
    grit: { type: 'float', label: 'Sand grain', group: 'texture', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
    pores: { type: 'float', label: 'Pores', group: 'texture', hint: 'Small air holes left when the concrete was poured.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8] },
    cracks: { type: 'float', label: 'Cracks', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.15, 0.7] },
    stains: { type: 'float', label: 'Weathering', group: 'texture', hint: 'Dark streaks that run down the surface.', default: 0.4, min: 0, max: 1, rand: [0.15, 0.7] },
    light: { type: 'angle', label: 'Light direction', group: 'light', hint: 'Where the light comes from: 0 is the top.', default: 320, rand: [0, 360] },
  },
  frag: /* glsl */ `
${SEED}
${CELLS}

// How deep the air pores are at p (in artwork units): a few large ones and many small ones.
float poreDepth(vec2 p) {
  vec2 so = seedShift(3.0);
  vec3 a = cellular(p / 15.0 + so, 1.0);
  float ra = 0.07 + 0.2 * a.z * a.z;
  float big = step(1.0 - 0.55 * u_pores, fract(a.z * 13.7)) * (1.0 - smoothstep(ra * 0.55, ra, a.x));
  vec3 b = cellular(p / 5.0 + so * 3.0, 1.0);
  float rb = 0.08 + 0.16 * b.z;
  float small = step(1.0 - 0.4 * u_pores, fract(b.z * 29.3)) * (1.0 - smoothstep(rb * 0.5, rb, b.x));
  return max(big, 0.7 * small);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = fragCoord / (u_unit * u_zoom);
  vec2 so = seedShift(1.0);

  // Tone: broad patches, mid-sized mottling, fine cloud.
  float broad = fbm(vec3(p / 330.0 + so, 0.5), 4);
  float mottling = fbm(vec3(p / 72.0 + so + broad * 0.6, 3.1), 5);
  float fine = fbm(vec3(p / 9.0 + so, 5.3), 3);
  vec3 col = mix(u_colors[0], u_colors[1], u_patchiness * smoothstep(-0.4, 0.45, broad + 0.35 * mottling));
  col *= 1.0 + 0.13 * mottling + 0.06 * fine;

  // Sand: light and dark grains.
  float sand = hash21(floor(p / 1.5) + so) - 0.5;
  float coarse = vnoise(p / 3.1 + so * 5.0) - 0.5;
  col *= 1.0 + u_grit * (0.13 * sand + 0.1 * coarse);

  // Weathering: stains run downward.
  float run = fbm(vec3(p.x / 46.0 + so.x, p.y / 520.0 + so.y, 2.0), 4);
  float wash = fbm(vec3(p / 240.0 + so, 8.0), 3);
  col *= 1.0 - u_stains * 0.3 * smoothstep(0.0, 0.55, run + 0.6 * wash);

  // Pores: dark inside, with the wall facing the light in shadow and the far wall catching it.
  vec2 toLight = vec2(sin(u_light), -cos(u_light));
  float pit = poreDepth(p);
  float rim = poreDepth(p + toLight * 1.3) - poreDepth(p - toLight * 1.3);
  col *= 1.0 - 0.5 * pit;
  col *= 1.0 + 0.32 * rim;

  // Hairline cracks along the borders of large warped cells, showing only here and there.
  vec2 cp = p / 230.0 + so;
  cp += 0.2 * vec2(fbm(vec3(cp * 2.6, 1.0), 4), fbm(vec3(cp * 2.6, 9.0), 4));
  vec3 cc = cellular(cp, 1.0);
  float present = smoothstep(0.55 - 0.7 * u_cracks, 0.75 - 0.7 * u_cracks, 0.5 + 0.5 * fbm(vec3(cp * 0.9, 4.0), 2));
  float w = (0.9 + 1.2 * present) / 230.0;
  float aa = 0.8 / (230.0 * u_unit * u_zoom);
  float crack = (1.0 - smoothstep(w - aa, w + aa, cc.y - cc.x)) * present * min(1.0, w / aa);
  col *= 1.0 - 0.6 * crack * step(0.001, u_cracks);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
});

/** A rough, stony surface under raking light, with shadows cast by its own bumps. */
const rough = defineShader({
  id: 'texture.rough',
  name: 'Rough surface',
  palette: { mode: 'discrete', min: 2, max: 2, default: ['#c9683f', '#4a1f17'], moods: ['warm', 'vivid', 'cool', 'soft'] },
  params: {
    scale: { type: 'float', label: 'Scale', group: 'shape', hint: 'Higher gives smaller bumps.', default: 3.2, min: 1, max: 12, rand: [2.4, 5.5] },
    roughness: { type: 'float', label: 'Roughness', group: 'texture', hint: 'How much fine, sharp detail sits on the big shapes.', default: 0.6, min: 0.3, max: 0.8, rand: [0.5, 0.7] },
    crags: { type: 'float', label: 'Crags', group: 'texture', hint: 'Sharp ridges instead of rounded lumps.', default: 0.4, min: 0, max: 1, rand: [0.15, 0.7] },
    depth: { type: 'float', label: 'Depth', group: 'light', default: 1, min: 0.2, max: 2.5, rand: [0.7, 1.4] },
    light: { type: 'angle', label: 'Light direction', group: 'light', hint: 'Where the light comes from: 0 is the top.', default: 310, rand: [0, 360] },
    lightHeight: {
      type: 'float',
      label: 'Light height',
      group: 'light',
      hint: 'Low light rakes across the surface and throws long shadows.',
      default: 0.36,
      min: 0.12,
      max: 1,
      rand: [0.26, 0.55],
    },
    gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.2, min: 0, max: 1, rand: [0.05, 0.4] },
  },
  frag: /* glsl */ `
${SEED}
${LIGHT}

// Height of the surface, roughly -1..1.
float relief(vec2 q, int octaves) {
  float h = 0.0, amp = 1.0, total = 0.0;
  for (int o = 0; o < 8; o++) {
    if (o >= octaves) break;
    float n = gnoise(vec3(q, 1.7 + float(o) * 2.3));
    h += amp * mix(n, 0.9 - 2.4 * abs(n), u_crags);
    total += amp;
    q = mat2(0.8, -0.6, 0.6, 0.8) * q * 2.02 + vec2(7.3, 2.9);
    amp *= u_roughness;
  }
  return h / total;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 q = uv * aspect() * u_scale + seedShift(1.0);
  float tall = 0.2 * u_depth;                      // height of the relief, in the same units as q
  float e = u_scale * 0.0016;
  float h0 = relief(q, 7);
  vec2 slope = vec2(relief(q + vec2(e, 0.0), 7) - h0, relief(q + vec2(0.0, e), 7) - h0) / e * tall;
  vec3 n = normalFrom(slope);
  vec3 l = lightFrom(u_light, u_lightHeight);

  // Walk toward the light: where the ground rises above the ray, this point is in shadow.
  float hs = relief(q, 4);
  vec2 dir = normalize(l.xy);
  float climb = l.z / length(l.xy);
  float shadow = 1.0;
  for (int i = 1; i <= 7; i++) {
    float t = 0.022 * float(i) * (1.0 + 0.25 * float(i));
    float above = (relief(q + dir * t, 4) - hs) * tall - t * climb;
    shadow = min(shadow, 1.0 - clamp(above * 26.0 / (1.0 + 4.0 * t), 0.0, 1.0));
  }

  float diffuse = max(dot(n, l), 0.0) / max(l.z, 0.35);
  float hollow = smoothstep(-0.55, 0.35, h0);       // hollows gather less light and take the second colour
  vec3 base = mix(u_colors[1], u_colors[0], 0.25 + 0.75 * hollow);
  vec3 col = base * (0.2 + 0.1 * hollow + 0.62 * diffuse * (0.18 + 0.82 * shadow));

  vec3 h = normalize(l + vec3(0.0, 0.0, 1.0));
  float shine = pow(max(dot(n, h), 0.0), mix(10.0, 70.0, u_gloss)) * shadow;
  col += (0.4 + 0.6 * u_colors[0]) * shine * u_gloss * 0.8;

  // Fine sparkle of the grain.
  col *= 1.0 + 0.07 * (hash21(floor(fragCoord / max(u_unit * 1.3, 1.0)) + seedShift(2.0)) - 0.5);
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.9) col *= (0.9 + 0.1 * (1.0 - exp(-(peak - 0.9) / 0.1))) / peak;
  return vec4(col, 1.0);
}
`,
});

/** Brushed metal: hair-fine grooves that stretch every highlight into a band across the grain. */
const metal = defineShader({
  id: 'texture.metal',
  name: 'Brushed metal',
  palette: { mode: 'discrete', min: 2, max: 2, default: ['#aab1bb', '#fff3df'], moods: ['mono', 'soft', 'warm', 'cool'] },
  params: {
    finish: {
      type: 'select',
      label: 'Brushing',
      group: 'shape',
      default: 'linear',
      animatable: false,
      options: [
        { value: 'linear', label: 'Straight' },
        { value: 'circular', label: 'Circular' },
      ],
    },
    angle: { type: 'angle', label: 'Grain angle', group: 'shape', default: 0, rand: [-30, 30], when: (p) => p.finish === 'linear' },
    center: {
      type: 'point',
      label: 'Centre',
      group: 'shape',
      default: [0.5, 0.5],
      rand: { x: [0.3, 0.7], y: [0.3, 0.7] },
      when: (p) => p.finish === 'circular',
    },
    grain: { type: 'float', label: 'Grain', group: 'texture', hint: 'How visible the brush marks are.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
    polish: {
      type: 'float',
      label: 'Polish',
      group: 'light',
      hint: 'Higher gives tighter, brighter highlights.',
      default: 0.55,
      min: 0,
      max: 1,
      rand: [0.35, 0.75],
    },
    glow: { type: 'float', label: 'Light', group: 'light', default: 1, min: 0.2, max: 2, rand: [0.8, 1.25] },
    speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'How fast the lights travel across the metal.', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
  },
  frag: /* glsl */ `
${SEED}

// Brush marks, about -1..1. 'along' moves slowly with the grain, 'across' is in artwork units against it.
// Marks finer than a pixel fade away instead of turning into glitter.
float brushMarks(vec2 along, float across) {
  float sum = 0.0, amp = 1.0, total = 0.0;
  float wave = 7.0;                                   // width of the marks, in units
  float stretch = 1.0;
  for (int o = 0; o < 5; o++) {
    float show = smoothstep(0.9, 2.2, wave * u_unit);
    sum += amp * show * gnoise(vec3(along * stretch + float(o) * 7.3, across / wave));
    total += amp;
    wave *= 0.45;
    stretch *= 1.7;
    amp *= 0.8;
  }
  return sum / total * 2.2;
}

// Light from a lamp at 'lamp' bouncing off grooved metal at 'pos' toward the eye.
// The grooves run along 't', so the highlight is tight along the grain and very wide across it.
float grooveShine(vec3 pos, vec3 lamp, vec3 eye, vec3 t, vec3 n, float tight) {
  vec3 l = normalize(lamp - pos), v = normalize(eye - pos);
  vec3 h = normalize(l + v);
  vec3 b = normalize(cross(n, t));
  float ht = dot(h, t) / tight, hb = dot(h, b) / 0.95, hn = max(dot(h, n), 0.05);
  return exp(-(ht * ht + hb * hb) / (hn * hn)) * max(dot(n, l), 0.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 so = seedShift(1.0);
  vec3 pos = vec3(uv * asp, 0.0);

  // Direction of the grain here, and coordinates that follow it.
  vec2 dir;
  float marks;
  if (u_finish == 1) {
    vec2 d = (uv - u_center) * asp;
    float r = length(d);
    vec2 radial = d / max(r, 1e-4);
    dir = vec2(-radial.y, radial.x);
    marks = brushMarks(radial * 1.3 + so, r * 1000.0);
  } else {
    dir = vec2(cos(u_angle), sin(u_angle));
    vec2 unitPos = fragCoord / u_unit;
    marks = brushMarks(vec2(dot(unitPos, dir) / 330.0, 0.0) + so, dot(unitPos, vec2(-dir.y, dir.x)));
  }
  marks *= u_grain;

  // Each mark tips the surface a little and turns the grain a little.
  vec3 t = normalize(vec3(dir + 0.22 * marks * vec2(-dir.y, dir.x), 0.0));
  vec3 n = normalize(vec3(vec2(-dir.y, dir.x) * 0.3 * marks, 1.0));

  // Two lamps cross the plate in opposite directions, a whole number of times per loop.
  float a = TAU * cyc(0.05 * u_speed) * u_phase + hash11(seedInt() + 5.0) * TAU;
  vec2 mid = 0.5 * asp;
  vec3 eye = vec3(mid, 1.7);
  vec3 lampA = vec3(mid + vec2(0.62 * asp.x * cos(a), 0.4 * sin(a)), 0.75);
  vec3 lampB = vec3(mid - vec2(0.5 * asp.x * cos(a + 1.1), 0.45 * sin(a + 1.1)), 0.9);
  float tight = mix(0.2, 0.055, u_polish);
  float shineA = grooveShine(pos, lampA, eye, t, n, tight);
  float shineB = grooveShine(pos, lampB, eye, t, n, tight * 1.6);

  vec3 tone = u_colors[0];
  vec3 col = tone * (0.3 + 0.1 * marks);
  col += mix(tone, u_colors[1], 0.75) * shineA * (0.75 + 0.3 * marks) * u_glow * mix(0.9, 1.5, u_polish);
  col += mix(tone, vec3(1.0), 0.3) * shineB * 0.42 * u_glow;
  // Soften the brightest part instead of clipping it.
  float peak = max(col.r, max(col.g, col.b));
  col *= (1.0 - exp(-peak * 1.5)) / max(peak, 1e-4) * 1.12;
  return vec4(col, 1.0);
}
`,
});

/** The surface of clear water seen from above: moving ripples, light gathered into bright lines, and glints. */
const liquid = defineShader({
  id: 'texture.liquid',
  name: 'Liquid surface',
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#04263f', '#0a6a99', '#2fc0d2', '#eafcff'], moods: ['cool', 'vivid', 'soft'] },
  params: {
    scale: { type: 'float', label: 'Scale', group: 'shape', hint: 'Higher gives smaller ripples.', default: 3, min: 1, max: 10, rand: [2.2, 4.5] },
    detail: { type: 'int', label: 'Ripple detail', group: 'texture', default: 3, min: 1, max: 5, rand: [2, 4] },
    swirl: { type: 'float', label: 'Swirl', group: 'distort', hint: 'How much the ripples curl around each other.', default: 0.6, min: 0, max: 1.5, rand: [0.3, 1] },
    caustics: {
      type: 'float',
      label: 'Light lines',
      group: 'light',
      hint: 'The bright net of light that ripples throw on the bottom of a pool.',
      default: 0.7,
      min: 0,
      max: 1,
      rand: [0.45, 0.9],
    },
    gloss: { type: 'float', label: 'Glints', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
    light: { type: 'angle', label: 'Light direction', group: 'light', hint: 'Where the light comes from: 0 is the top.', default: 330, rand: [0, 360] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
  },
  frag: /* glsl */ `
${SEED}
${LIGHT}

// Height of the water at q. It changes through the loop and comes back exactly to where it began.
float swell(vec2 q, float travel) {
  vec2 w = vec2(loopNoise(q * 0.55 + vec2(4.1, 1.3), travel * 0.7), loopNoise(q * 0.55 + vec2(9.7, 6.2), travel * 0.7));
  return loopFbm(q + u_swirl * 0.6 * w, travel, u_detail);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 q = uv * aspect() * u_scale + seedShift(1.0);
  float travel = 0.085 * u_speed * u_duration;
  const float e = 0.05;
  float c = swell(q, travel);
  float r = swell(q + vec2(e, 0.0), travel), l = swell(q - vec2(e, 0.0), travel);
  float d = swell(q + vec2(0.0, e), travel), u = swell(q - vec2(0.0, e), travel);
  vec2 slope = vec2(r - l, d - u) / (2.0 * e);
  float curve = (r + l + d + u - 4.0 * c) / (e * e);

  // Each ripple is a weak lens. Where the surface bulges, light is gathered below it; where it dips, spread out.
  float gather = 1.0 / max(0.14, 1.0 + curve * 0.03);
  float net = smoothstep(1.0, 3.6, gather);
  float dim = smoothstep(1.0, 0.55, gather);

  float depth = clamp(0.42 + 0.34 * c + 0.1 * (uv.y - 0.5), 0.0, 1.0);
  vec3 col = ramp(depth * 0.72) * (1.0 - 0.3 * dim * u_caustics);
  col = mix(col, ramp(0.86), 0.55 * u_caustics * smoothstep(1.0, 2.2, gather));
  col = mix(col, ramp(1.0), 0.8 * u_caustics * net);

  // Glints of the light itself on the surface.
  vec3 n = normalFrom(slope * 0.35);
  vec3 lightDir = lightFrom(u_light, 0.62);
  float glint = pow(max(dot(reflect(-lightDir, n), vec3(0.0, 0.0, 1.0)), 0.0), 90.0);
  float sheen = pow(max(dot(reflect(-lightDir, n), vec3(0.0, 0.0, 1.0)), 0.0), 9.0);
  col += (1.0 - col) * u_gloss * (0.85 * glint + 0.16 * sheen);
  return vec4(col, 1.0);
}
`,
});

/** Paper that was crumpled into a ball and flattened again: flat facets, sharp creases, lit from one side. */
const crumpled = defineShader({
  id: 'texture.crumpled',
  name: 'Crumpled paper',
  palette: { mode: 'discrete', min: 2, max: 2, default: ['#f3efe6', '#6f7890'], moods: ['soft', 'mono', 'warm', 'cool'] },
  params: {
    scale: { type: 'float', label: 'Scale', group: 'shape', hint: 'Higher gives smaller creases.', default: 4.2, min: 1.5, max: 14, rand: [3, 6.5] },
    detail: {
      type: 'int',
      label: 'Crease layers',
      group: 'texture',
      hint: 'Large folds only, or large folds broken up by smaller ones.',
      default: 3,
      min: 1,
      max: 3,
      rand: [2, 3],
    },
    depth: { type: 'float', label: 'Crumple', group: 'light', hint: 'How strongly the paper was crushed.', default: 1, min: 0.2, max: 2, rand: [0.7, 1.4] },
    creases: { type: 'float', label: 'Crease lines', group: 'texture', hint: 'Worn, bright ridges and dark valleys along the folds.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
    grain: { type: 'float', label: 'Paper grain', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
    light: { type: 'angle', label: 'Light direction', group: 'light', hint: 'Where the light comes from: 0 is the top.', default: 315, rand: [0, 360] },
    lightHeight: { type: 'float', label: 'Light height', group: 'light', default: 0.5, min: 0.15, max: 1, rand: [0.38, 0.62] },
  },
  frag: /* glsl */ `
${SEED}
${LIGHT}

// One layer of flat, tilted facets separated by straight creases.
// xy: slope of the paper here. z: distance to the nearest crease. w: +1 if that crease is a ridge, -1 a valley.
vec4 facets(vec2 p, float z) {
  const float TILT = 0.55, CURVE = 0.2;
  vec2 i = floor(p), f = fract(p);
  float best = 1e9, second = 1e9;
  vec2 cBest = vec2(0.0), sBest = vec2(0.0), cSecond = vec2(0.0), sSecond = vec2(0.0);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 g = vec2(float(x), float(y));
      vec3 key = vec3(i + g, z);
      vec2 c = g + 0.5 + 0.8 * (vec2(hash31(key), hash31(key + vec3(0.0, 0.0, 1.0))) - 0.5);
      vec2 s = (vec2(hash31(key + vec3(0.0, 0.0, 2.0)), hash31(key + vec3(0.0, 0.0, 3.0))) - 0.5) * 2.0 * TILT;
      vec2 d = f - c;
      float v = dot(d, d) + dot(s, d);
      if (v < best) { second = best; cSecond = cBest; sSecond = sBest; best = v; cBest = c; sBest = s; }
      else if (v < second) { second = v; cSecond = c; sSecond = s; }
    }
  }
  vec2 across = 2.0 * (cBest - cSecond) + sSecond - sBest;
  float dist = (second - best) / max(length(across), 1e-4);
  float ridge = dot(sSecond - sBest, cSecond - cBest) < 0.0 ? 1.0 : -1.0;
  return vec4(sBest + 2.0 * CURVE * (f - cBest), dist, ridge);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = uv * aspect() * u_scale + seedShift(1.0);
  // Creases are never perfectly straight.
  p += 0.08 * vec2(gnoise(vec3(p * 0.7, 1.0)), gnoise(vec3(p * 0.7, 7.0)));

  vec2 slope = vec2(0.0);
  float ridges = 0.0, valleys = 0.0, weight = 1.0, freq = 1.0;
  float px = u_scale / u_resolution.y;                 // one pixel, in the same units as p
  for (int k = 0; k < 3; k++) {
    if (k >= u_detail) break;
    float fl = float(k);
    mat2 turn = rot(fl * 1.1 + 0.3);
    vec4 fc = facets(turn * p * freq + fl * 13.7, fl * 9.0 + seedInt());
    slope += weight * (transpose(turn) * fc.xy);
    float d = fc.z / freq;
    float line = 1.0 - smoothstep(0.0, 0.006 + 1.5 * px, d);
    float halo = exp(-d * 22.0);
    if (fc.w > 0.0) ridges += weight * (line + 0.25 * halo);
    else valleys += weight * (0.7 * line + 0.5 * halo);
    weight *= 0.6;
    freq *= 2.35;
  }

  vec3 n = normalFrom(slope * 0.9 * u_depth);
  vec3 l = lightFrom(u_light, u_lightHeight);
  float lit = clamp(dot(n, l) / l.z, 0.0, 1.7);      // 1 on flat paper

  vec3 sheet = u_colors[0];
  vec3 shadeTone = sheet * mix(vec3(0.5), u_colors[1], 0.55);
  vec3 col = lit < 1.0 ? mix(shadeTone, sheet, smoothstep(0.0, 1.0, lit)) : sheet + (1.0 - sheet) * 0.55 * (lit - 1.0);
  col += (1.0 - col) * 0.5 * u_creases * min(ridges, 1.0);
  col *= 1.0 - 0.3 * u_creases * min(valleys, 1.0);

  // Paper grain.
  vec2 g = fragCoord / u_unit;
  col *= 1.0 + u_grain * (0.05 * (vnoise(g / 1.8 + seedShift(3.0)) - 0.5) + 0.03 * fbm(vec3(g / 40.0, 2.0), 3));
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
});

/** Soft folds like satin or a rumpled sheet, with a broad sheen along every fold. */
const wrinkles = defineShader({
  id: 'texture.wrinkles',
  name: 'Wrinkled cloth',
  palette: { mode: 'discrete', min: 2, max: 2, default: ['#0e6b55', '#d9ffe9'], moods: ['vivid', 'cool', 'warm', 'soft'] },
  params: {
    scale: { type: 'float', label: 'Scale', group: 'shape', hint: 'Higher gives smaller folds.', default: 2.2, min: 0.8, max: 8, rand: [1.6, 3.4] },
    stretch: { type: 'float', label: 'Fold length', group: 'shape', hint: 'Pulls the folds out in one direction.', default: 2, min: 1, max: 5, rand: [1.4, 3] },
    angle: { type: 'angle', label: 'Fold direction', group: 'shape', default: 25, rand: [0, 180] },
    flow: { type: 'float', label: 'Flow', group: 'distort', hint: 'How much the folds wander and merge.', default: 0.7, min: 0, max: 1.5, rand: [0.4, 1.1] },
    softness: { type: 'float', label: 'Softness', group: 'texture', hint: 'Low gives sharp pinched creases, high gives round folds.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
    depth: { type: 'float', label: 'Depth', group: 'light', default: 1, min: 0.2, max: 2.5, rand: [0.7, 1.4] },
    sheen: { type: 'float', label: 'Sheen', group: 'light', hint: 'Low is matte cotton, high is satin.', default: 0.65, min: 0, max: 1, rand: [0.4, 0.9] },
    weave: { type: 'float', label: 'Weave', group: 'texture', hint: 'The fine pattern of threads, visible up close.', default: 0.3, min: 0, max: 1, rand: [0.1, 0.5] },
    light: { type: 'angle', label: 'Light direction', group: 'light', hint: 'Where the light comes from: 0 is the top.', default: 320, rand: [0, 360] },
  },
  frag: /* glsl */ `
${SEED}
${LIGHT}

// Height of the cloth. Folds form where layers of noise cross zero, rounded off by 'softness'.
float folds(vec2 q) {
  vec2 w = vec2(fbm(vec3(q * 0.45 + 3.1, 1.0), 3), fbm(vec3(q * 0.45 + 8.7, 5.0), 3));
  vec2 r = q + u_flow * 1.3 * w;
  float k = mix(0.04, 0.42, u_softness);
  float h = 0.0, amp = 1.0, total = 0.0;
  for (int o = 0; o < 4; o++) {
    float n = gnoise(vec3(r, 2.0 + float(o) * 3.3));
    h += amp * (1.0 - 1.7 * (sqrt(n * n + k * k) - k));
    total += amp;
    r = mat2(0.8, -0.6, 0.6, 0.8) * r * 1.9 + vec2(5.2, 1.3);
    amp *= 0.42;
  }
  return h / total;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  mat2 turn = rot(u_angle);
  vec2 squeeze = vec2(1.0 / u_stretch, 1.0);
  vec2 shift = seedShift(1.0);
  vec2 q = (turn * (uv * aspect() * u_scale)) * squeeze + shift;

  const float e = 0.012;
  // Slope in fold coordinates, then turned back to the artwork.
  vec2 local = vec2(folds(q + vec2(e, 0.0)) - folds(q - vec2(e, 0.0)), folds(q + vec2(0.0, e)) - folds(q - vec2(0.0, e))) / (2.0 * e);
  vec2 slope = transpose(turn) * (local * squeeze) * 0.3 * u_depth;
  float h = folds(q);

  vec3 n = normalFrom(slope);
  vec3 l = lightFrom(u_light, 0.55);
  float diffuse = max(dot(n, l), 0.0);
  vec3 halfway = normalize(l + vec3(0.0, 0.0, 1.0));
  float broad = pow(max(dot(n, halfway), 0.0), mix(6.0, 14.0, u_sheen));
  float tightShine = pow(max(dot(n, halfway), 0.0), 70.0);

  vec3 cloth = u_colors[0];
  vec3 col = cloth * (0.16 + 0.24 * smoothstep(-0.2, 0.9, h) + 0.7 * diffuse * diffuse);
  col += mix(cloth, u_colors[1], 0.6) * u_sheen * (0.55 * broad + 0.3 * tightShine);

  // Threads, once they are wide enough to see.
  float pitch = 2.4;
  vec2 g = fragCoord / u_unit / pitch;
  float threads = sin(TAU * g.x) * sin(TAU * g.y);
  col *= 1.0 + u_weave * 0.22 * threads * smoothstep(1.5, 3.0, pitch * u_unit);
  col *= 1.0 + u_weave * 0.06 * (vnoise(fragCoord / u_unit / 1.5 + shift) - 0.5);

  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.9) col *= (0.9 + 0.1 * (1.0 - exp(-(peak - 0.9) / 0.1))) / peak;
  return vec4(col, 1.0);
}
`,
});

export const generators = [paper, concrete, rough, metal, liquid, crumpled, wrinkles];
