import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * A lens flare from a bright sun: the hot core and veiling glow, a starburst whose points follow
 * the number of aperture blades, a rainbow halo ring around the sun, an anamorphic streak, and
 * polygonal ghosts strung along the line from the sun through the centre of the frame, each
 * fringed with colour. Drag the sun and the ghosts swing around to the other side.
 */
export const generators = [
  defineShader({
    id: 'light.lensFlare',
    name: 'Lens flare',
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#64d4ff', '#9a7bff', '#ff8a5c', '#7dffb0', '#ffd36b'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      sun: { type: 'point', label: 'Sun', group: 'light', hint: 'Drag it on the canvas. The ghosts line up on the far side of the centre.', default: [0.27, 0.3], rand: { x: [0.18, 0.4], y: [0.2, 0.42] } },
      background: { type: 'color', label: 'Background', group: 'color', default: '#070912' },
      sunColor: { type: 'color', label: 'Sun colour', group: 'color', default: '#ffe2b8' },
      size: { type: 'float', label: 'Sun size', group: 'shape', default: 1, min: 0.4, max: 2, rand: [0.8, 1.3] },
      blades: { type: 'int', label: 'Aperture blades', group: 'shape', hint: 'Sets the shape of the ghosts and the points of the star.', default: 6, min: 5, max: 9, rand: [5, 8] },
      ghosts: { type: 'int', label: 'Ghosts', group: 'shape', default: 7, min: 0, max: 10, rand: [5, 9] },
      ghostSize: { type: 'float', label: 'Ghost size', group: 'shape', default: 1, min: 0.4, max: 2, rand: [0.8, 1.3] },
      starburst: { type: 'float', label: 'Starburst', group: 'light', default: 0.8, min: 0, max: 1.5, rand: [0.5, 1.1] },
      halo: { type: 'float', label: 'Halo ring', group: 'light', default: 0.6, min: 0, max: 1.5, rand: [0.3, 0.9] },
      streak: { type: 'float', label: 'Streak', group: 'light', hint: 'A thin horizontal line through the sun.', default: 0.45, min: 0, max: 1.5, rand: [0.2, 0.8] },
      fringe: { type: 'float', label: 'Colour fringing', group: 'color', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      drift: { type: 'float', label: 'Drift', group: 'motion', hint: 'The sun wanders slightly, sweeping the ghosts.', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
${LIGHT}
// Distance-like value for a regular polygon with n sides: 1 on its edge.
float polygon(vec2 p, float n, float rot) {
  float a = atan(p.y, p.x) + rot;
  float seg = TAU / n;
  return cos(floor(0.5 + a / seg) * seg - a) * length(p) / cos(0.5 * seg);
}

// One ghost: a soft polygonal disc with a brighter rim, shown a little bigger in red than in blue.
vec3 ghost(vec2 p, vec2 c, float r, float n, float rot, vec3 tint, float fringe) {
  vec3 o;
  for (int ch = 0; ch < 3; ch++) {
    float s = 1.0 + fringe * 0.06 * (float(ch) - 1.0);
    float d = polygon((p - c) / (r * s), n, rot);
    float fill = smoothstep(1.0, 0.9, d);
    float rim = smoothstep(0.72, 0.98, d) * fill;
    o[ch] = fill * (0.35 + 0.65 * rim);
  }
  return o * tint;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp;
  float ph = TAU * cyc(0.05 * u_drift) * u_phase;
  vec2 sun = (u_sun - 0.5) * asp + u_drift * 0.035 * vec2(cos(ph), 0.6 * sin(ph));
  float s = floor(u_seed);
  vec3 sunCol = emissive(u_sunColor);
  float n = float(u_blades);
  float bladeRot = 0.2 + 0.15 * hash11(s);

  vec2 d = p - sun;
  float r = length(d);
  float ang = atan(d.y, d.x);
  float sz = u_size;

  // The core and the glare around it.
  vec3 light = sunCol * (1.2 * exp(-r / (0.01 * sz)) + 0.3 / (1.0 + pow(r / (0.025 * sz), 2.0)) + 0.07 * exp(-r / (0.2 * sz)));

  // Starburst: one point per blade (two per blade when the count is odd), plus fine diffraction streaks.
  float points = mod(n, 2.0) > 0.5 ? 2.0 * n : n;
  float spin = bladeRot + 0.08 * sin(ph);
  float spikes = pow(abs(cos(0.5 * points * (ang - spin))), 400.0) + 0.12 * pow(abs(cos(0.5 * points * (ang - spin))), 40.0);
  float fineA = ang * 90.0 / PI;
  float fine = mix(hash11(floor(fineA) + s * 31.0), hash11(floor(fineA) + 1.0 + s * 31.0), smoothstep(0.0, 1.0, fract(fineA)));
  fine = pow(fine, 6.0) * (0.75 + 0.25 * sin(TAU * cyc(0.2 * u_drift) * u_phase + fineA));
  float burst = (spikes * exp(-r / (0.13 * sz)) * 0.8 + fine * exp(-r / (0.08 * sz)) * 0.6) * u_starburst;
  light += sunCol * burst * smoothstep(0.0, 0.02 * sz, r);

  // Halo: a thin ring around the sun, its radius slightly different for each colour.
  vec3 ring;
  for (int ch = 0; ch < 3; ch++) {
    float rr = 0.25 * sz * (1.0 + u_fringe * 0.05 * (float(ch) - 1.0));
    ring[ch] = exp(-pow((r - rr) / (0.008 * sz), 2.0));
  }
  light += ring * u_halo * 0.12 * vec3(1.0, 0.95, 1.05);

  // Anamorphic streak.
  float streakW = 0.0035 * sz;
  light += vec3(0.45, 0.65, 1.0) * u_streak * exp(-abs(d.y) / streakW) * exp(-abs(d.x) / (0.55 * sz)) * 0.8;

  // Ghosts along the line from the sun through the centre.
  vec2 axis = -sun;
  for (int i = 0; i < 10; i++) {
    if (i >= u_ghosts) break;
    float f = float(i);
    float h1 = hash11(f * 3.0 + s * 7.0 + 1.0), h2 = hash11(f * 5.0 + s * 13.0 + 2.0);
    float along = mix(0.4, 2.4, (f + 0.2 + 0.6 * h1) / max(float(u_ghosts), 1.0));
    vec2 c = sun + axis * along;
    float gr = mix(0.02, 0.17, pow(h2, 1.6)) * u_ghostSize * (0.6 + 0.4 * abs(along - 1.0));
    vec3 tint = palLight(i);
    float strength = mix(0.17, 0.06, h2) * (0.7 + 0.3 * h1);
    light += ghost(p, c, gr, n, bladeRot, tint, u_fringe) * strength;
  }
  // A big faint ghost ring and a small sharp spot just past the centre, as many lenses show.
  vec2 cBig = sun + axis * 1.55;
  light += palLight(1) * 0.05 * smoothstep(0.03, 0.0, abs(length(p - cBig) - 0.2 * u_ghostSize)) * u_halo;
  light += palLight(2) * 0.4 * exp(-length(p - (sun + axis * 1.15)) / (0.006 * u_ghostSize));

  // Sky: dark, lifted by the glare toward the sun.
  vec3 bg = toLinear(u_background) * (1.0 - 0.25 * length(p));
  bg += sunCol * 0.03 * exp(-r * 3.0);
  vec3 col = rolloff(bg + light);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
