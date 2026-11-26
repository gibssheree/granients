import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * A twisted ribbon ring and a sphere in holographic foil. The foil is a diffraction grating: for
 * each light, the angle between light, surface and eye picks a wavelength, so colour fans out in
 * rainbow streaks that slide as the object turns. In mosaic mode every little tile of foil has its
 * grooves at a different angle, like a hologram sticker.
 */
export const generators = [
  defineShader({
    id: 'futuristic.holographic',
    name: 'Holographic foil',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#7af5ff', '#b28dff', '#ff8ad8', '#fff3a3', '#8affc1'], moods: ['soft', 'vivid', 'cool'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#e3e1ec' },
      pattern: {
        type: 'select',
        label: 'Foil pattern',
        group: 'texture',
        default: 'mosaic',
        options: [
          { value: 'smooth', label: 'Smooth streaks' },
          { value: 'mosaic', label: 'Mosaic tiles' },
          { value: 'rings', label: 'Rings' },
        ],
        rand: ['smooth', 'mosaic', 'mosaic', 'rings'],
      },
      tiles: { type: 'float', label: 'Tile size', group: 'texture', default: 0.5, min: 0.2, max: 1, rand: [0.3, 0.7], when: (p) => p.pattern === 'mosaic' },
      pastel: { type: 'float', label: 'Palette colours', group: 'color', hint: 'Mix the true rainbow with the palette colours.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.8] },
      sparkle: { type: 'float', label: 'Rainbow strength', group: 'light', default: 1.25, min: 0.3, max: 2, rand: [0.9, 1.5] },
      twists: { type: 'int', label: 'Half twists', group: 'shape', default: 3, min: 0, max: 7, rand: [1, 5] },
      width: { type: 'float', label: 'Ribbon width', group: 'shape', default: 0.45, min: 0.2, max: 0.7, rand: [0.32, 0.56] },
      sphere: { type: 'bool', label: 'Centre sphere', group: 'shape', default: true, rand: 0.6 },
      speed: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
float sdRoundRect(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

mat3 objFrame() { return rotY(loopAngle(0.04 * u_speed)) * rotX(-0.95 + 0.15 * sin(loopAngle(0.04 * u_speed))) * rotZ(0.25); }

float ringD(vec3 p) {
  float ang = atan(p.z, p.x);
  vec2 q = vec2(length(p.xz) - 1.35, p.y);
  q = rot(ang * float(u_twists) * 0.5 + loopAngle(0.05 * u_speed)) * q;
  return sdRoundRect(q, vec2(u_width, 0.075), 0.07) * 0.8;
}
float map(vec3 p) {
  vec3 q = objFrame() * p;
  float d = ringD(q);
  if (u_sphere) d = min(d, length(p) - 0.62);
  return d;
}
${RAYMARCH}
${MARCH_LITE}

vec3 spectral(float nm) {
  float x = clamp((nm - 400.0) / 300.0, 0.0, 1.0);
  vec3 y = 4.0 * (x - vec3(0.75, 0.5, 0.25));
  vec3 c = clamp(1.0 - y * y, 0.0, 1.0);
  return c * smoothstep(380.0, 420.0, nm) * smoothstep(720.0, 680.0, nm);
}
vec3 foilColour(float nm) {
  vec3 s = spectral(nm);
  float x = clamp((nm - 400.0) / 300.0, 0.0, 1.0);
  vec3 p = glowCol(palLin(x)) * (s.r + s.g + s.b) * 0.55;
  return mix(s, p, u_pastel);
}

vec3 bgCol(vec2 uv) {
  vec3 bg = toLinear(u_background);
  vec2 c = (uv - 0.5) * aspect();
  vec3 col = bg * (1.08 - 0.25 * length(c));
  col = mix(col, toLinear(ramp(0.2)), 0.12 * exp(-dot(c - vec2(-0.5, -0.3), c - vec2(-0.5, -0.3)) * 3.0));
  col = mix(col, toLinear(ramp(0.8)), 0.12 * exp(-dot(c - vec2(0.55, 0.25), c - vec2(0.55, 0.25)) * 3.0));
  return col;
}

vec3 silverEnv(vec3 d) {
  vec3 bg = toLinear(u_background);
  vec3 col = mix(bg * 0.12, bg * 1.1, smoothstep(-0.6, 0.8, d.y));
  col += vec3(1.8) * smoothstep(0.75, 0.95, d.y);
  col += vec3(1.0) * smoothstep(0.9, 0.98, abs(d.x)) * smoothstep(-0.3, 0.2, d.y);
  return col;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.0, 0.3, 7.6);
  vec3 rd = cameraRay(uv, ro, vec3(0.0, 0.0, 0.0), 1.9);
  vec3 col = bgCol(uv);
  // soft shadow on the backdrop, as if it were a wall just behind
  vec2 sp = (uv - vec2(0.53, 0.6)) * aspect();
  col *= 1.0 - 0.12 * exp(-dot(sp * vec2(0.9, 2.2), sp * vec2(0.9, 2.2)) * 4.0);

  vec2 bs = iSphere(ro, rd, vec3(0.0), 2.0);
  float t = bs.y > 0.0 ? marchLite(ro, rd, max(bs.x, 0.0), bs.y, marchSteps()) : -1.0;
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec3 v = -rd;
    mat3 fr = objFrame();
    vec3 lp = fr * p;                       // object space, so the foil turns with the object
    vec3 ln = fr * n;
    bool onSphere = u_sphere && length(p) < 0.64;

    // Groove direction on the surface.
    vec3 t0 = normalize(cross(n, abs(n.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 b0 = cross(n, t0);
    float ga;
    if (u_pattern == 0) ga = atan(lp.z, lp.x) * 2.0 + lp.y * 3.0;
    else if (u_pattern == 1) {
      vec3 cell = floor(lp * (2.2 / u_tiles) + 0.5);
      ga = hash31(cell + floor(u_seed)) * TAU;
    } else ga = length(lp.xz) * 9.0 + (onSphere ? lp.y * 6.0 : 0.0);
    vec3 T = cos(ga) * t0 + sin(ga) * b0;
    vec3 B = cross(n, T);

    // Silver base: soft reflections of the room.
    vec3 r = reflect(rd, n);
    float fres = fresnel(n, rd, 0.5);
    vec3 base = silverEnv(r) * mix(vec3(0.42), vec3(0.95), fres);
    base *= 0.75 + 0.25 * calcAO(p, n);

    // Diffraction: each light spreads into a spectrum across the grooves.
    vec3 holo = vec3(0.0);
    for (int k = 0; k < 3; k++) {
      vec3 L = k == 0 ? normalize(vec3(-0.5, 0.8, 0.6)) : k == 1 ? normalize(vec3(0.75, 0.25, 0.6)) : normalize(vec3(0.0, -0.3, 1.0));
      vec3 H = L + v;
      float u = dot(H, T);
      float w = dot(H, B);
      float env = exp(-w * w * 3.0) * smoothstep(0.0, 0.3, dot(n, normalize(H)));
      for (int m = 1; m <= 3; m++) {
        float nm = 1500.0 * abs(u) / float(m);
        holo += foilColour(nm) * env / float(m);
      }
    }
    col = base * 0.5 + holo * 1.25 * u_sparkle;
    // crisp highlight
    col += vec3(1.2) * pow(max(dot(r, normalize(vec3(-0.5, 0.8, 0.6))), 0.0), 80.0);
  }
  return finish(col, fragCoord);
}
`,
  }),
];
