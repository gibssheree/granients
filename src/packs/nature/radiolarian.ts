import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * A radiolarian: the glassy skeleton of a single-celled sea creature, as under a dark-field
 * microscope. Two nested lattice shells (a gyroid surface cut down to a spherical shell) are joined
 * by radial bars that run on out as tapering spines with octahedral symmetry. Glass catches light
 * at its edges, so the form glows at its rims against the dark. It turns slowly in whole turns.
 */
export const generators = [
  defineShader({
    id: 'nature.radiolarian',
    name: 'Radiolarian',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#0f3b5a', '#3fa7c9', '#bff3ff', '#fff6e0'], moods: ['cool', 'warm', 'vivid', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#04060b' },
      lattice: { type: 'float', label: 'Lattice', group: 'shape', hint: 'How fine the holes in the shell are.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      bars: { type: 'float', label: 'Bar thickness', group: 'shape', default: 0.5, min: 0.1, max: 1, rand: [0.35, 0.7] },
      spines: { type: 'float', label: 'Spines', group: 'shape', hint: 'Length of the spines. 0 hides them.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.9] },
      inner: { type: 'bool', label: 'Inner shell', group: 'shape', default: true, rand: 0.75 },
      glow: { type: 'float', label: 'Edge glow', group: 'light', default: 0.7, min: 0.2, max: 1, rand: [0.5, 0.9] },
      zoom: { type: 'float', label: 'Zoom', group: 'shape', default: 1, min: 0.6, max: 1.6, rand: [0.85, 1.15] },
      speed: { type: 'float', label: 'Turning', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${NATURE}
${SDF}
mat3 g_rot;

float lattice(vec3 p, float k, float w) {
  vec3 q = p * k;
  float g = sin(q.x) * cos(q.y) + sin(q.y) * cos(q.z) + sin(q.z) * cos(q.x);
  return (abs(g) - w) / (k * 1.6);
}

float spine(vec3 q, vec3 dir, float r0, float len, float base, float tip) {
  float t = clamp(dot(q, dir), r0, len);
  float rad = mix(base, tip, (t - r0) / max(len - r0, 1e-3));
  return length(q - dir * t) - rad;
}

float map(vec3 p) {
  p = g_rot * p;
  float r = length(p);
  float k = 8.0 + 10.0 * u_lattice;
  float w = 0.3 + 0.5 * u_bars;
  float outer = max(abs(r - 1.0) - 0.035, lattice(p, k, w));
  float d = outer;
  if (u_inner) {
    float in2 = max(abs(r - 0.58) - 0.025, lattice(p + 0.37, k * 1.35, w * 0.9));
    d = min(d, in2);
  }
  // Bars and spines along the axes and the diagonals of a cube (octahedral symmetry).
  vec3 q = abs(p);
  if (q.x < q.y) q.xy = q.yx;
  if (q.x < q.z) q.xz = q.zx;
  if (q.y < q.z) q.yz = q.zy;
  float len = 1.0 + 0.9 * u_spines;
  float bar = 0.02 + 0.02 * u_bars;
  d = min(d, spine(q, vec3(1.0, 0.0, 0.0), 0.3, len * 1.08, bar * 1.4, 0.004));
  d = min(d, spine(q, normalize(vec3(1.0, 1.0, 1.0)), 0.3, len, bar * 1.2, 0.004));
  // The soft central capsule, where the living cell sits.
  d = min(d, length(p) - 0.2);
  return d;
}
${RAYMARCH}

vec3 pal(float t) { return toLinear(ramp(t)); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // fract() makes the end of the loop exactly equal to its start.
  float a = TAU * fract(cyc(0.04 * u_speed) * u_phase);
  float b = 0.35 + 0.25 * min(u_speed, 1.0) * sin(TAU * fract(u_phase));
  g_rot = rotY(a + hash11(seedInt()) * TAU) * rotX(b) * rotZ(0.3 * hash11(seedInt() + 3.0));
  vec3 ro = vec3(0.0, 0.0, -4.2 / u_zoom);
  vec3 rd = cameraRay(uv, ro, vec3(0.0), 1.6);
  vec3 bg = toLinear(u_background);
  vec2 c = (uv - 0.5) * aspect();
  // Dark-field: the background is dark, with a faint halo of scattered light.
  vec3 col = bg + pal(0.3) * 0.03 * exp(-dot(c, c) * 3.0);

  float t = march(ro, rd, 8.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    float ao = calcAO(p, n);
    float fr = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    vec3 L = normalize(vec3(-0.5, 0.7, -0.4));
    float diff = max(dot(n, L), 0.0);
    float rad = length(g_rot * p);
    // Glass in dark-field: edges glow, faces facing the viewer stay dim and coloured.
    vec3 body = pal(clamp(0.15 + 0.6 * (rad - 0.2), 0.0, 1.0)) * (0.03 + 0.14 * diff) * ao;
    vec3 rim = mix(pal(0.6), pal(1.0), fr) * fr * (0.8 + 1.6 * u_glow) * (0.3 + 0.7 * ao);
    vec3 spec = vec3(1.0) * pow(max(dot(reflect(rd, n), L), 0.0), 60.0) * 0.35;
    col = body + rim + spec;
    // The central capsule glows softly from within.
    if (rad < 0.21) col = pal(0.5) * 0.6 + pal(0.9) * fr * 0.8;
    col = mix(col, bg, smoothstep(3.5, 6.5, t) * 0.6);
  }
  col = softClip(col, 0.8);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
