import { defineShader } from '@/engine/shader';
import type { ParamSchema } from '@/engine/types';
import { CELLS, SEED } from './common';

/** Pictures that are data: plain noise, a greyscale height map, and a normal map made from the same height fields. */

/** Classic procedural noise in several flavours, mapped through the palette. */
const noise = defineShader({
  id: 'texture.noise',
  name: 'Noise texture',
  palette: { mode: 'ramp', min: 2, max: 8, default: ['#07070b', '#f6f4ee'] },
  params: {
    type: {
      type: 'select',
      label: 'Noise type',
      group: 'texture',
      default: 'perlin',
      animatable: false,
      rand: ['perlin', 'value', 'cells', 'ridged', 'billow'],
      options: [
        { value: 'perlin', label: 'Smooth (Perlin)' },
        { value: 'value', label: 'Soft blocks (value)' },
        { value: 'cells', label: 'Cells (Worley)' },
        { value: 'ridged', label: 'Ridges' },
        { value: 'billow', label: 'Billows' },
        { value: 'static', label: 'Static (white)' },
      ],
    },
    scale: { type: 'float', label: 'Scale', group: 'shape', hint: 'Higher gives smaller features.', default: 5, min: 1, max: 40, rand: [3, 9] },
    detail: {
      type: 'int',
      label: 'Detail',
      group: 'texture',
      hint: 'Layers of ever finer noise. 1 is a single smooth layer.',
      default: 4,
      min: 1,
      max: 8,
      rand: [2, 5],
      when: (p) => p.type !== 'static',
    },
    roughness: {
      type: 'float',
      label: 'Roughness',
      group: 'texture',
      hint: 'How strongly the fine layers show.',
      default: 0.5,
      min: 0.2,
      max: 0.85,
      rand: [0.4, 0.62],
      when: (p) => p.type !== 'static',
    },
    contrast: { type: 'float', label: 'Contrast', group: 'color', default: 1.2, min: 0.3, max: 3, rand: [1, 1.5] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
  },
  frag: /* glsl */ `
${SEED}

int wrapi(int a, int n) { int m = a % n; return m < 0 ? m + n : m; }

// Gradient noise that repeats every 'pz' steps along z: travelling 'pz' along z makes an exact loop.
float gradLoop(vec3 x, int pz) {
  ivec3 i = ivec3(floor(x));
  vec3 f = fract(x);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  int z0 = wrapi(i.z, pz), z1 = wrapi(i.z + 1, pz);
  float a = dot(grad3(ivec3(i.xy, z0)), f);
  float b = dot(grad3(ivec3(i.x + 1, i.y, z0)), f - vec3(1, 0, 0));
  float c = dot(grad3(ivec3(i.x, i.y + 1, z0)), f - vec3(0, 1, 0));
  float d = dot(grad3(ivec3(i.x + 1, i.y + 1, z0)), f - vec3(1, 1, 0));
  float e = dot(grad3(ivec3(i.xy, z1)), f - vec3(0, 0, 1));
  float g = dot(grad3(ivec3(i.x + 1, i.y, z1)), f - vec3(1, 0, 1));
  float h = dot(grad3(ivec3(i.x, i.y + 1, z1)), f - vec3(0, 1, 1));
  float k = dot(grad3(ivec3(i.x + 1, i.y + 1, z1)), f - vec3(1, 1, 1));
  return 1.6 * mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
}

float corner(ivec3 p) { return unorm(hash3U(p)); }

// Value noise, 0..1, repeating along z in the same way.
float valueLoop(vec3 x, int pz) {
  ivec3 i = ivec3(floor(x));
  vec3 f = fract(x);
  vec3 u = f * f * (3.0 - 2.0 * f);
  int z0 = wrapi(i.z, pz), z1 = wrapi(i.z + 1, pz);
  float lo = mix(mix(corner(ivec3(i.xy, z0)), corner(ivec3(i.x + 1, i.y, z0)), u.x),
                 mix(corner(ivec3(i.x, i.y + 1, z0)), corner(ivec3(i.x + 1, i.y + 1, z0)), u.x), u.y);
  float hi = mix(mix(corner(ivec3(i.xy, z1)), corner(ivec3(i.x + 1, i.y, z1)), u.x),
                 mix(corner(ivec3(i.x, i.y + 1, z1)), corner(ivec3(i.x + 1, i.y + 1, z1)), u.x), u.y);
  return mix(lo, hi, u.z);
}

// Distance to the nearest of a scatter of points. Each point circles its cell once per 'turn'.
float cellsLoop(vec2 p, float turn) {
  vec2 i = floor(p), f = fract(p);
  float best = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 r = hash22(i + g);
      float a = TAU * r.x + turn * (r.y > 0.5 ? 1.0 : -1.0);
      vec2 d = g + 0.5 + (0.14 + 0.28 * r.y) * vec2(cos(a), sin(a)) - f;
      best = min(best, dot(d, d));
    }
  }
  return sqrt(best);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = uv * aspect() * u_scale + seedShift(1.0);
  float n;
  if (u_type == 5) {
    // A fresh field of random cells several times a second.
    float frames = max(1.0, floor(12.0 * u_speed * u_duration + 0.5));
    float frame = mod(floor(fract(u_phase) * frames + 1e-4), frames);
    n = hash31(vec3(floor(p * 28.0), frame + seedInt())) * 1.6 - 0.8;
  } else {
    int cycles = int(cyc(0.1 * u_speed));
    int pz = max(cycles, 1);
    float z = float(cycles) * u_phase;
    float turn = TAU * cyc(0.05 * u_speed) * u_phase;
    float sum = 0.0, amp = 1.0, total = 0.0;
    vec2 q = p;
    for (int o = 0; o < 8; o++) {
      if (o >= u_detail) break;
      float v;
      if (u_type == 1) v = valueLoop(vec3(q, z), pz) * 2.0 - 1.0;
      else if (u_type == 2) v = clamp(cellsLoop(q, turn), 0.0, 1.0) * 2.6 - 1.1;
      else if (u_type == 3) { v = 1.0 - abs(gradLoop(vec3(q, z), pz)); v = v * v * 2.6 - 1.45; }
      else if (u_type == 4) v = abs(gradLoop(vec3(q, z), pz)) * 3.2 - 0.85;
      else v = gradLoop(vec3(q, z), pz) * 1.35;
      sum += amp * v;
      total += amp;
      q = mat2(0.8, -0.6, 0.6, 0.8) * q * 2.0 + vec2(17.13, 3.71);
      z *= 2.0;
      pz *= 2;
      turn *= 2.0;
      amp *= u_roughness;
    }
    n = sum / total;
  }
  return vec4(ramp(0.5 + 0.5 * n * u_contrast), 1.0);
}
`,
});

/* ------------------------------------------------------------ height fields */

/**
 * Procedural height fields shared by the height map and the normal map, so the two can be made to match:
 * give both layers the same pattern, scale, detail and seed.
 */
const HEIGHT = /* glsl */ `
${SEED}
${CELLS}

// Mountains: ridged noise whose detail gathers on the ridges, leaving the valleys smooth.
float hTerrain(vec2 p) {
  vec2 q = p * 0.55 + seedShift(1.0);
  float h = 0.0, amp = 0.5, carry = 1.0, total = 0.0;
  for (int o = 0; o < 7; o++) {
    float n = 1.0 - abs(gnoise(vec3(q, 3.7)));
    n *= n;
    h += amp * n * carry;
    total += amp;
    carry = clamp(n * 1.7, 0.0, 1.0);
    q = mat2(0.8, -0.6, 0.6, 0.8) * q * 2.07 + vec2(11.3, 4.9);
    amp *= mix(0.3, 0.56, u_detail);
  }
  return clamp(h / total * 1.5 - 0.22, 0.0, 1.0);
}

// Dunes: long windward slopes and short slip faces, bending and merging, with fine wind ripples.
float hDunes(vec2 p) {
  vec2 q = p * 0.75 + seedShift(2.0);
  float bend = 1.5 * fbm(vec3(q * 0.42, 1.3), 3) + 0.3 * gnoise(vec3(q.x * 0.9, q.y * 0.3, 5.0));
  float tall = 0.5 + 0.5 * fbm(vec3(q * 0.3 + 7.0, 2.1), 2);
  float t = fract(q.y * 0.9 + bend);
  const float crest = 0.72;
  float rise = t / crest;
  float prof = t < crest ? rise * rise * (3.0 - 2.0 * rise) : 1.0 - smoothstep(crest, 1.0, t);
  float ripples = sin(TAU * (q.y * 13.0 + bend * 3.0 + 0.6 * gnoise(vec3(q * 2.2, 8.0))));
  return clamp(prof * (0.45 + 0.5 * tall) + 0.05 + 0.035 * u_detail * ripples * (0.3 + prof), 0.0, 1.0);
}

// Pebbles: rounded stones of different heights, packed together.
float hPebbles(vec2 p) {
  vec2 q = p * 1.5 + seedShift(3.0);
  vec3 c = cellular(q, 0.95);
  float stone = smoothstep(0.0, 0.5, c.y - c.x);
  stone = 1.0 - (1.0 - stone) * (1.0 - stone);
  float lump = 1.0 - 0.55 * c.x * c.x;                    // a stone is highest near its middle
  float rough = fbm(vec3(q * 7.0, 4.4), 3);
  return clamp(stone * lump * (0.6 + 0.4 * c.z) * (1.0 + 0.16 * u_detail * rough) + 0.03 * u_detail * rough, 0.0, 1.0);
}

// Ripples: rings spreading from a handful of points and crossing each other.
float hRipples(vec2 p) {
  float sum = 0.0, total = 0.0;
  float s = seedInt();
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec2 c = hash22(vec2(fi * 3.0 + 1.0, s)) * aspect() * u_scale;
    vec2 r = hash22(vec2(fi * 5.0 + 2.0, s + 9.0));
    float d = length(p - c);
    float a = (0.5 + 0.5 * r.x) / (1.0 + 0.45 * d);
    sum += a * cos((7.0 + 5.0 * r.y) * d + TAU * r.x);
    total += a;
  }
  float chop = fbm(vec3(p * 5.0 + seedShift(4.0), 2.0), 3);
  return clamp(0.5 + 0.62 * sum / total + 0.06 * u_detail * chop, 0.0, 1.0);
}

// Bricks: a running bond with recessed mortar and worn faces.
float hBricks(vec2 p) {
  vec2 so = seedShift(5.0);
  vec2 size = vec2(1.0, 0.4);
  float row = floor(p.y / size.y);
  float qx = p.x + 0.5 * mod(row, 2.0) + 0.08 * (hash11(row + seedInt()) - 0.5);
  vec2 id = vec2(floor(qx), row);
  vec2 f = vec2(fract(qx), fract(p.y / size.y) * size.y);
  vec2 e = min(f, size - f);
  float rough = fbm(vec3(p * 6.0 + so, 2.2), 4);
  float edge = min(e.x, e.y) - 0.028 + 0.02 * u_detail * rough;
  float face = smoothstep(0.0, 0.05, edge);
  float tall = 0.72 + 0.26 * hash21(id + so);
  float tilt = (hash21(id + so + 31.0) - 0.5) * (f.x - 0.5) * 0.12;
  float mortar = 0.16 + 0.08 * u_detail * fbm(vec3(p * 22.0 + so, 6.0), 2);
  return clamp(mix(mortar, tall + tilt + 0.1 * u_detail * rough, face), 0.0, 1.0);
}

// Height 0..1 at p, where p = uv * aspect() * u_scale.
float heightField(vec2 p) {
  if (u_pattern == 1) return hDunes(p);
  if (u_pattern == 2) return hPebbles(p);
  if (u_pattern == 3) return hRipples(p);
  if (u_pattern == 4) return hBricks(p);
  return hTerrain(p);
}
`;

function fieldParams(pattern: string, rand: string[]): ParamSchema {
  return {
    pattern: {
      type: 'select',
      label: 'Surface',
      group: 'shape',
      default: pattern,
      animatable: false,
      rand,
      options: [
        { value: 'terrain', label: 'Mountains' },
        { value: 'dunes', label: 'Dunes' },
        { value: 'pebbles', label: 'Pebbles' },
        { value: 'ripples', label: 'Ripples' },
        { value: 'bricks', label: 'Bricks' },
      ],
    },
    scale: { type: 'float', label: 'Scale', group: 'shape', hint: 'Higher gives smaller features.', default: 4, min: 1, max: 16, rand: [3, 6] },
    detail: {
      type: 'float',
      label: 'Fine detail',
      group: 'texture',
      hint: 'Small-scale roughness on top of the main shapes.',
      default: 0.6,
      min: 0,
      max: 1,
      rand: [0.35, 0.85],
    },
  };
}

/** A greyscale height map: white is high, black is low. */
const heightMap = defineShader({
  id: 'texture.heightmap',
  name: 'Height map',
  params: {
    ...fieldParams('dunes', ['terrain', 'dunes', 'pebbles', 'ripples', 'bricks']),
    contrast: { type: 'float', label: 'Contrast', group: 'color', default: 1, min: 0.3, max: 2.5, rand: [0.9, 1.3] },
    level: { type: 'float', label: 'Level', group: 'color', hint: 'Raises or lowers the whole surface.', default: 0, min: -0.5, max: 0.5, rand: [-0.05, 0.05] },
    terraces: {
      type: 'int',
      label: 'Terraces',
      group: 'shape',
      hint: 'Cuts the height into flat steps, like a contour model. 0 is smooth.',
      default: 0,
      min: 0,
      max: 24,
      rand: [0, 0],
    },
    invert: { type: 'bool', label: 'Invert', group: 'color', default: false },
  },
  frag: /* glsl */ `
${HEIGHT}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float h = heightField(uv * aspect() * u_scale);
  h = clamp((h - 0.5) * u_contrast + 0.5 + u_level, 0.0, 1.0);
  if (u_terraces > 1) {
    float n = float(u_terraces);
    float f = fract(h * n);
    h = (floor(h * n) + smoothstep(0.82, 1.0, f)) / n;
  }
  if (u_invert) h = 1.0 - h;
  return vec4(vec3(h), 1.0);
}
`,
});

/** A tangent-space normal map: each pixel stores which way the surface faces, as colour. */
const normalMap = defineShader({
  id: 'texture.normalmap',
  name: 'Normal map',
  params: {
    ...fieldParams('pebbles', ['terrain', 'dunes', 'pebbles', 'ripples', 'bricks']),
    strength: { type: 'float', label: 'Strength', group: 'light', hint: 'How steep the surface is taken to be.', default: 1, min: 0.1, max: 4, rand: [0.7, 1.6] },
    softness: {
      type: 'float',
      label: 'Softness',
      group: 'texture',
      hint: 'Measures the slope over a wider area, which rounds off sharp edges.',
      default: 1,
      min: 0.5,
      max: 8,
      rand: [0.8, 2],
    },
    green: {
      type: 'select',
      label: 'Green channel',
      group: 'render',
      hint: 'Which way green points. Most 3D tools expect one or the other.',
      default: 'up',
      animatable: false,
      options: [
        { value: 'up', label: 'Up (OpenGL, Blender, Unity)' },
        { value: 'down', label: 'Down (DirectX, Unreal)' },
      ],
    },
  },
  frag: /* glsl */ `
${HEIGHT}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = uv * aspect() * u_scale;
  float e = u_scale * 0.0013 * u_softness;
  vec2 slope = vec2(heightField(p + vec2(e, 0.0)) - heightField(p - vec2(e, 0.0)),
                    heightField(p + vec2(0.0, e)) - heightField(p - vec2(0.0, e))) / (2.0 * e);
  slope *= 0.22 * u_strength;
  float len = sqrt(dot(slope, slope) + 1.0);
  // x: right is positive. y: up is positive (the artwork's y runs down), or down for DirectX. z: out of the surface.
  vec3 n = vec3(-slope.x, u_green == 0 ? slope.y : -slope.y, 1.0) / len;
  return vec4(n * 0.5 + 0.5, 1.0);
}
`,
});

export const generators = [noise, heightMap, normalMap];
