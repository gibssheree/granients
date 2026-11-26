import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Soft shadows: matte objects on a pale floor under one broad light that sweeps slowly overhead.
 * Shadows are traced toward the light and widen with distance from the object that casts them, by
 * how large the light is, so the shadow is crisp where an object touches the floor and soft far
 * from it. A cool sky fills the shadows, with occlusion where objects meet the floor.
 */
const softShadows = defineShader({
  id: 'light.softShadows',
  name: 'Soft shadows',
  palette: { mode: 'discrete', min: 1, max: 6, default: ['#f2a48f', '#8fb4f2', '#f2d58f', '#9ed9b5', '#c9a8f0'], moods: ['soft', 'warm', 'cool', 'vivid'] },
  params: {
    lightSize: { type: 'float', label: 'Light size', group: 'light', hint: 'A bigger light gives softer, wider shadow edges.', default: 0.5, min: 0.02, max: 1, rand: [0.3, 0.75] },
    elevation: { type: 'angle', label: 'Light height', group: 'light', hint: 'Low light casts long shadows.', default: 32, rand: [24, 48] },
    warmth: { type: 'float', label: 'Light warmth', group: 'color', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    fill: { type: 'float', label: 'Sky fill', group: 'light', hint: 'How much cool light from the sky fills the shadows.', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
    floorColor: { type: 'color', label: 'Floor', group: 'color', default: '#ebe5dc' },
    spread: { type: 'float', label: 'Spread', group: 'shape', default: 1, min: 0.6, max: 1.4, rand: [0.85, 1.15] },
    speed: { type: 'float', label: 'Light sweep', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${LIGHT}
${SDF}
vec3 objPos(int i) {
  float s = floor(u_seed);
  vec2 j = (vec2(hash11(float(i) * 3.0 + s), hash11(float(i) * 5.0 + s + 1.0)) - 0.5) * 0.35;
  vec2 base = i == 0 ? vec2(-1.15, 0.35) : i == 1 ? vec2(0.25, -0.55) : i == 2 ? vec2(1.35, 0.55) : i == 3 ? vec2(0.05, 1.05) : vec2(-0.55, -0.95);
  return vec3((base + j) * u_spread, 0.0).xzy;
}
float objects(vec3 p, out int id) {
  float d = sdSphere(p - objPos(0) - vec3(0.0, 0.55, 0.0), 0.55); id = 0;
  vec3 q = rotY(0.6 + floor(u_seed) * 0.37) * (p - objPos(1) - vec3(0.0, 0.42, 0.0));
  float e = sdRoundBox(q, vec3(0.42), 0.08); if (e < d) { d = e; id = 1; }
  e = sdTorus(p - objPos(2) - vec3(0.0, 0.17, 0.0), vec2(0.48, 0.17)); if (e < d) { d = e; id = 2; }
  e = sdCapsule(p - objPos(3), vec3(0.0, 0.26, 0.0), vec3(0.0, 1.25, 0.0), 0.26); if (e < d) { d = e; id = 3; }
  e = sdCone(p - objPos(4) - vec3(0.0, 0.9, 0.0), vec2(0.45, 0.89), 0.9); if (e < d) { d = e; id = 4; }
  return d;
}
float map(vec3 p) { int id; return min(objects(p, id), p.y); }
${RAYMARCH}

// Shadow toward a light of angular radius 'w': crisp near contact, softer with distance.
float areaShadow(vec3 ro, vec3 rd, float w) {
  float res = 1.0, t = 0.02, ph = 1e10;
  for (int i = 0; i < 64; i++) {
    int id;
    float h = objects(ro + rd * t, id);
    float y = h * h / (2.0 * ph);
    float d = sqrt(max(h * h - y * y, 0.0));
    res = min(res, d / (w * max(t - y, 1e-3)));
    ph = h;
    t += clamp(h, 0.02, 0.3);
    if (res < 0.001 || t > 8.0) break;
  }
  res = clamp(res, 0.0, 1.0);
  return res * res * (3.0 - 2.0 * res);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.0, 4.6, 6.4);
  vec3 ta = vec3(0.0, 0.25, 0.0);
  vec3 rd = cameraRay(uv, ro, ta, 2.0);
  // The light swings in an arc behind the objects, so their shadows sweep across the floor toward you.
  float az = -1.45 + 0.25 * (hash11(floor(u_seed)) - 0.5) + 1.15 * sin(loopAngle(0.05 * u_speed) + 0.4);
  vec3 L = normalize(vec3(cos(u_elevation) * cos(az), sin(u_elevation), cos(u_elevation) * sin(az)));
  float w = mix(0.015, 0.32, u_lightSize);

  vec3 warm = mix(vec3(1.0, 0.98, 0.95), vec3(1.0, 0.82, 0.62), u_warmth) * 2.6;
  vec3 sky = mix(vec3(0.75, 0.82, 1.0), vec3(0.62, 0.74, 1.0), u_warmth) * (0.25 + 0.6 * u_fill);
  vec3 floorAlb = toLinear(u_floorColor);
  vec3 haze = floorAlb * (warm * 0.35 + sky * 0.9);

  vec3 col = haze;
  float t = march(ro, rd, 30.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    int id;
    float od = objects(p, id);
    bool isFloor = p.y < od;
    vec3 alb = isFloor ? floorAlb : toLinear(u_colors[id % max(u_colorCount, 1)]) * 0.9;
    float sh = areaShadow(p + n * 0.004, L, w);
    float ao = 0.3 + 0.7 * calcAO(p, n);
    float dif = clamp(dot(n, L), 0.0, 1.0);
    // Light wraps a touch around matte forms.
    float wrap = clamp((dot(n, L) + 0.15) / 1.15, 0.0, 1.0);
    vec3 lit = warm * mix(dif, wrap, 0.4) * sh;
    lit += sky * (0.55 + 0.45 * n.y) * ao;
    // Floor bounce lifts the undersides of objects.
    lit += floorAlb * warm * 0.08 * clamp(-n.y * 0.5 + 0.5, 0.0, 1.0) * ao;
    col = alb * lit;
    if (!isFloor) {
      vec3 h = normalize(L - rd);
      col += warm * 0.05 * pow(max(dot(n, h), 0.0), 40.0) * sh;
    }
    col = mix(col, haze, smoothstep(9.0, 22.0, t));
  }
  col = rolloff(col * 0.9);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
});

/**
 * Ambient occlusion: a dense field of white clay columns or pebbles under an even, overcast sky,
 * so almost all the shading comes from how much sky each point can see. Deep gaps between pieces
 * go dark, open tops stay bright. Occlusion is sampled in many directions around each point.
 */
const occlusion = defineShader({
  id: 'light.occlusion',
  name: 'Ambient occlusion',
  params: {
    style: {
      type: 'select',
      label: 'Pieces',
      group: 'shape',
      default: 'columns',
      options: [
        { value: 'columns', label: 'Clay columns' },
        { value: 'pebbles', label: 'Clay pebbles' },
      ],
      rand: ['columns', 'pebbles'],
    },
    clay: { type: 'color', label: 'Clay', group: 'color', default: '#efe9df' },
    strength: { type: 'float', label: 'Occlusion', group: 'light', hint: 'How dark the gaps and creases get.', default: 1, min: 0.2, max: 1.6, rand: [0.8, 1.25] },
    relief: { type: 'float', label: 'Relief', group: 'shape', hint: 'How much the heights vary.', default: 1, min: 0.2, max: 1.8, rand: [0.7, 1.4] },
    gap: { type: 'float', label: 'Gap', group: 'shape', default: 0.5, min: 0.1, max: 1, rand: [0.3, 0.7] },
    sun: { type: 'float', label: 'Sun', group: 'light', hint: 'A little direct light for shape.', default: 0.25, min: 0, max: 1, rand: [0.1, 0.4] },
    speed: { type: 'float', label: 'Wave', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${LIGHT}
${SDF}
const float CELL = 0.5;
float cellHeight(vec2 c) {
  float s = floor(u_seed);
  float h = hash21(c + s * 7.0);
  float wave = sin(loopAngle(0.1 * u_speed) - length(c) * 0.55 + hash21(c + 3.0) * 0.6);
  return (0.12 + u_relief * (0.2 + 0.75 * h * h + 0.16 * wave)) * smoothstep(12.0, 8.0, length(c + 0.5));
}
float piece(vec3 p, vec2 c) {
  vec2 l = p.xz - (c + 0.5) * CELL;
  float hw = CELL * 0.5 * (1.0 - 0.28 * u_gap);
  float h = cellHeight(c);
  if (u_style == 0) {
    return sdRoundBox(vec3(l.x, p.y - h * 0.5, l.y), vec3(hw, h * 0.5 + 0.05, hw), 0.05);
  }
  vec2 j = (hash22(c + 11.0 + floor(u_seed)) - 0.5) * CELL * 0.18 * u_gap;
  // Pebbles swell and settle with the same wave that moves the columns.
  float r = hw * clamp(0.6 + 0.25 * hash21(c + 5.0) + 0.22 * h, 0.4, 1.0);
  float squash = clamp(0.45 + 0.3 * hash21(c + 9.0) + 0.25 * h, 0.35, 1.0);
  vec3 q = vec3(l.x - j.x, p.y - r * squash, l.y - j.y);
  return sdEllipsoid(q, vec3(r, r * squash, r));
}
float map(vec3 p) {
  vec2 c = floor(p.xz / CELL);
  vec2 l = p.xz / CELL - c - 0.5;
  vec2 o = vec2(l.x > 0.0 ? 1.0 : -1.0, l.y > 0.0 ? 1.0 : -1.0);
  float d = piece(p, c);
  d = min(d, piece(p, c + vec2(o.x, 0.0)));
  d = min(d, piece(p, c + vec2(0.0, o.y)));
  d = min(d, piece(p, c + o));
  // Pieces outside this 2×2 block are at least this far away, so never step further.
  d = min(d, CELL * (0.52 + 0.14 * u_gap));
  return min(d, p.y);
}
${RAYMARCH}

// Occlusion sampled along many directions around the normal.
float hemiAO(vec3 p, vec3 n, vec2 fragCoord) {
  float occ = 0.0;
  float rnd = hash21(fragCoord) * TAU;
  vec3 t = normalize(abs(n.y) < 0.9 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0)));
  vec3 b = cross(n, t);
  for (int i = 0; i < 16; i++) {
    float f = (float(i) + 0.5) / 16.0;
    float a = rnd + float(i) * 2.39996;
    float z = sqrt(1.0 - f);
    float rr = sqrt(f);
    vec3 dir = normalize(t * cos(a) * rr + b * sin(a) * rr + n * z);
    float h = 0.05 + 0.45 * f;
    occ += clamp((h - map(p + dir * h)) / h, 0.0, 1.0);
  }
  float ao = clamp(1.0 - occ / 16.0 * 1.25, 0.0, 1.0);
  return pow(ao, u_strength);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = 0.75 + floor(u_seed) * 0.13;
  vec3 ro = vec3(5.4 * sin(a), 6.2, 5.4 * cos(a));
  vec3 rd = cameraRay(uv, ro, vec3(0.0, 0.2, 0.0), 1.8);
  vec3 clay = toLinear(u_clay);
  vec3 skyCol = vec3(1.0, 0.99, 0.97);
  vec3 L = normalize(vec3(-0.5, 0.8, 0.3));
  vec3 bg = clay * 0.95;
  vec3 col = bg;
  float t = march(ro, rd, 30.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    float ao = hemiAO(p + n * 0.002, n, fragCoord);
    float sky = 0.6 + 0.4 * n.y;
    float sh = u_sun > 0.0 ? softShadow(p + n * 0.003, L, 0.02, 6.0, 6.0) : 0.0;
    // Light bouncing between white surfaces keeps the deepest gaps from going black.
    vec3 lit = skyCol * (sky * ao * 1.1 + 0.07) + vec3(1.0, 0.96, 0.9) * max(dot(n, L), 0.0) * sh * u_sun * 0.8 * (0.5 + 0.5 * ao);
    col = clay * lit;
    col = mix(col, bg, smoothstep(9.0, 20.0, t));
  }
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
});

export const generators = [softShadows, occlusion];
