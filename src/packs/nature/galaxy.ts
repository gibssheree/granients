import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * A spiral galaxy as a telescope sees it. The disk is tilted toward the viewer; logarithmic spiral
 * arms carry blue young stars, pink star-forming knots and dark dust lanes along their inner edges,
 * around a warm glowing bulge. The near side of the disk dims the bulge behind it. Stars and dust
 * flow around the centre faster near the middle than at the rim (differential rotation), while the
 * arm pattern stays put, as density waves do.
 */
export const generators = [
  defineShader({
    id: 'nature.galaxy',
    name: 'Galaxy',
    palette: { mode: 'ramp', min: 3, max: 6, default: ['#3a56c8', '#8fb4ff', '#ff7fae', '#ffe6bf'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      arms: { type: 'int', label: 'Arms', group: 'shape', default: 2, min: 2, max: 4, rand: [2, 3] },
      winding: { type: 'float', label: 'Winding', group: 'shape', hint: 'How tightly the arms wrap around the centre.', default: 0.5, min: 0.1, max: 1, rand: [0.35, 0.7] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.85, 1.2] },
      tilt: { type: 'angle', label: 'Tilt', group: 'shape', hint: 'Face-on at 0°, nearly edge-on at 75°.', default: 56, rand: [30, 68] },
      turn: { type: 'angle', label: 'Rotation', group: 'shape', default: -24, rand: [-40, 40] },
      dust: { type: 'float', label: 'Dust lanes', group: 'texture', default: 0.65, min: 0, max: 1, rand: [0.4, 0.85] },
      knots: { type: 'float', label: 'Star clusters', group: 'texture', hint: 'Pink star-forming regions and blue clusters along the arms.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      core: { type: 'float', label: 'Core glow', group: 'light', default: 0.6, min: 0.1, max: 1, rand: [0.4, 0.8] },
      speed: { type: 'float', label: 'Orbit speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
${NATURE}
float g_flip;
vec3 pal(float t) { return toLinear(ramp(mix(t, 1.0 - t, g_flip))); }

// Rotation of the material at radius r (radians per loop): fast near the middle, slower outside.
float orbit(float r) { return u_speed * 1.6 / (r + 0.22); }

// Two copies of a pattern carried round by the rotation, crossfaded so the loop closes exactly.
// 'k' is the copy (0 or 1): the copy at time t is rotated by orbit(r) * (f - k).
vec2 carried(vec2 d, float r, float k) { return rot(-orbit(r) * (fract(u_phase) - k)) * d; }

float flowFbm(vec2 d, float r, float scale, int oct, float salt) {
  float f = fract(u_phase);
  float a = fbm(vec3(carried(d, r, 0.0) * scale, salt), oct);
  float b = fbm(vec3(carried(d, r, 1.0) * scale, salt), oct);
  return mix(a, b, f) / sqrt(f * f + (1.0 - f) * (1.0 - f));
}

// Bright knots and clusters riding with the disk: each copy fades in turn, like slow twinkling.
float knotsAt(vec2 d, float r, float k) {
  vec2 p = carried(d, r, k) * 34.0;
  vec2 id = floor(p);
  vec2 h = hash22(id + seedInt() * 7.0);
  float keep = step(0.6, hash21(id + 13.0));
  vec2 c = id + 0.2 + 0.6 * h;
  float dd = length(p - c);
  return keep * exp(-dd * dd * (6.0 + 20.0 * h.y)) * (0.4 + 0.8 * h.x);
}

float starsAt(vec2 fc, float cellPx, float density, float salt) {
  vec2 g = fc / (u_unit * cellPx);
  vec2 id = floor(g);
  vec2 r = hash22(id + salt + seedInt());
  float keep = step(1.0 - density, hash21(id + salt * 3.0 + 17.0));
  float d = length(fract(g) - 0.2 - 0.6 * r) * cellPx;
  return keep * exp(-d * d * 0.9) * (0.15 + 0.85 * r.y * r.y);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_flip = step(luma(ramp(1.0)) + 0.02, luma(ramp(0.0)));
  vec2 p = (uv - 0.5) * aspect();
  p.y = -p.y;
  p = rot(u_turn) * p;
  float ci = cos(clamp(u_tilt, 0.0, 1.35));
  float R = 0.5 * u_size;
  // Position in the plane of the disk, in units of the galaxy's radius.
  vec2 d = vec2(p.x, p.y / ci) / R;
  float r = length(d);

  // Spiral arms: logarithmic spirals, smoothed and roughened by the flowing gas.
  float m = float(u_arms);
  float pitch = mix(0.62, 0.2, u_winding);
  float theta = atan(d.y, d.x);
  float gas = flowFbm(d, r, 3.2, 4, 1.0);
  float phase = m * (theta - log(max(r, 0.02)) / pitch) + gas * 1.3;
  float armWave = 0.5 + 0.5 * cos(phase);
  float arm = pow(armWave, 3.0) * smoothstep(0.06, 0.28, r);
  float laneWave = 0.5 + 0.5 * cos(phase + 0.75);
  float disk = exp(-r / 0.26) * smoothstep(1.3, 0.55, r);
  float outer = exp(-r / 0.5) * smoothstep(1.4, 0.6, r);

  // Starlight from the disk: an old yellowish glow everywhere, young blue stars on the arms.
  float grain = max(0.55 + 0.9 * flowFbm(d, r, 14.0, 3, 5.0), 0.1);
  vec3 light = mix(pal(0.85), pal(1.0), 0.5) * disk * (0.25 + 0.35 * armWave);
  light += pal(0.25) * outer * arm * 2.2 * grain;
  float f = fract(u_phase);
  float kn = (knotsAt(d, r, 0.0) * (1.0 - f) + knotsAt(d, r, 1.0) * f);
  float pink = step(0.45, hash21(floor(carried(d, r, step(0.5, f)) * 34.0) + 2.0));
  light += mix(pal(0.35), pal(0.62), pink) * kn * pow(armWave, 1.5) * u_knots * 4.0 * outer * smoothstep(0.12, 0.3, r);

  // Dust: lanes along the inner edges of the arms, broken into filaments.
  float fil = flowFbm(d, r, 7.0, 5, 9.0);
  float dust = pow(laneWave, 5.0) * (0.5 + 1.0 * fil) + max(fil, 0.0) * 0.9 * armWave;
  dust *= exp(-r / 0.85) * smoothstep(0.03, 0.18, r) * smoothstep(1.2, 0.45, r) * u_dust * 4.0;
  float T = exp(-max(dust, 0.0));

  // Bulge: a soft ellipsoid that the near half of the dusty disk partly hides.
  float rb = length(vec2(p.x, p.y / mix(1.0, 0.72, sin(clamp(u_tilt, 0.0, 1.35))))) / R;
  float bulge = (exp(-rb / 0.035) * 1.6 + exp(-rb / 0.12) * 0.7 + exp(-rb / 0.3) * 0.12) * (0.4 + 1.2 * u_core);
  float behind = 0.5 + 0.5 * tanh(-p.y / (R * 0.06) * sin(clamp(u_tilt, 0.0, 1.35)));
  vec3 core = pal(1.0) * bulge * (1.0 - behind * (1.0 - T * T));

  // Dust reddens what it does not block outright.
  vec3 Tc = pow(vec3(T), vec3(0.75, 1.0, 1.35));
  vec3 col = light * Tc + core;

  // Foreground stars of our own galaxy, and a few faint galaxies far behind.
  float st = starsAt(fragCoord, 16.0, 0.1, 0.0) + 0.35 * starsAt(fragCoord, 7.0, 0.04, 41.0);
  col += starTint(hash21(floor(fragCoord / (u_unit * 16.0)) + 3.0)) * st * 0.8;
  vec2 bg = fragCoord / (u_unit * 120.0);
  vec2 bid = floor(bg);
  vec2 bh = hash22(bid + seedInt() + 91.0);
  vec2 bq = rot(bh.x * 6.0) * (fract(bg) - 0.25 - 0.5 * bh);
  col += pal(0.9) * 0.08 * step(0.7, hash21(bid + 5.0)) * exp(-dot(bq * vec2(1.0, 2.5), bq * vec2(1.0, 2.5)) * 900.0);

  col += vec3(0.004, 0.005, 0.01);
  col = softClip(col * 1.1, 0.75);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
