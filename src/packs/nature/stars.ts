import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * Drifting slowly through a deep field of stars. Stars sit in thin slices stacked into the
 * distance; the viewer glides forward through them, so near stars swell and slide outward while
 * far ones barely move. Each star's colour follows its temperature and it twinkles gently. The
 * slices repeat after a whole number of loops' travel, so the flight loops exactly.
 */
export const generators = [
  defineShader({
    id: 'nature.stars',
    name: 'Star field',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#0b1030', '#3a2a6e', '#8a4f9e', '#e0a7c8'], moods: ['cool', 'dark', 'soft', 'vivid'] },
    params: {
      background: { type: 'color', label: 'Space', group: 'color', default: '#020309' },
      density: { type: 'float', label: 'Density', group: 'shape', hint: 'How many stars there are.', default: 0.5, min: 0.1, max: 1, rand: [0.35, 0.75] },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.8, 1.3] },
      size: { type: 'float', label: 'Star size', group: 'shape', default: 1, min: 0.5, max: 2.5, rand: [0.8, 1.4] },
      color: { type: 'float', label: 'Star colour', group: 'color', hint: 'From all white to strongly coloured by temperature.', default: 0.7, min: 0, max: 1, rand: [0.4, 0.9] },
      haze: { type: 'float', label: 'Dust clouds', group: 'texture', hint: 'Faint coloured clouds far behind the stars, in the palette colours.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      center: { type: 'point', label: 'Heading', group: 'shape', hint: 'The point the flight is heading toward. Drag it on the canvas.', default: [0.5, 0.5], rand: { x: [0.35, 0.65], y: [0.35, 0.65] } },
      streaks: { type: 'float', label: 'Motion blur', group: 'texture', default: 0.25, min: 0, max: 1, rand: [0, 0.5] },
      speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'Slices of stars passed per second.', default: 1, min: 0, max: 4, rand: [0.6, 1.8] },
    },
    frag: /* glsl */ `
${NATURE}
const float SLICES = 26.0;   // slices in view
const float PERIOD = 26.0;   // slices before the pattern repeats

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - u_center) * aspect();
  float px = 1.0 / u_resolution.y;                 // one pixel, in frame heights
  float unitH = u_unit / u_resolution.y;           // one thousandth of the short side, in frame heights

  // Distance travelled, in slices: a whole number of pattern periods per loop.
  float travel = u_speed <= 0.0 ? 0.0 : max(1.0, floor(u_speed * u_duration * 0.75 / PERIOD + 0.5)) * PERIOD;
  float camZ = travel * fract(u_phase);
  float speedPerSec = travel / u_duration;

  vec3 col = toLinear(u_background);
  // Clouds of dust and gas, far beyond the stars.
  vec2 hp = (uv - 0.5) * aspect() * 1.4;
  float h1 = fbm(vec3(hp + seedInt() * 0.1, 1.0), 5);
  float h2 = fbm(vec3(hp * 2.3 + 4.0, seedInt() * 0.3), 4);
  float cloud = smoothstep(-0.2, 0.7, h1) * (0.6 + 0.4 * h2);
  col += mix(toLinear(ramp(0.35)), toLinear(ramp(0.8)), smoothstep(0.1, 0.8, h2 * 0.5 + 0.5)) * cloud * cloud * 0.7 * u_haze;
  col += toLinear(ramp(0.15)) * smoothstep(-0.6, 0.4, h1) * 0.06 * u_haze;
  // Stars crowd more thickly where the clouds are.
  float crowd = 0.55 + 0.9 * smoothstep(-0.3, 0.6, h1);

  for (int k = 0; k < 26; k++) {
    float fk = float(k);
    float z = fk + 1.0 - fract(camZ);               // distance to this slice, in slices
    float sliceId = mod(fk + floor(camZ), PERIOD);
    // Position on the slice. Cells are one slice deep, so stars are evenly spread in depth.
    vec2 q = p * z * 0.9;
    vec2 cell = floor(q);
    vec2 f = fract(q);
    vec3 h = vec3(hash22(cell + sliceId * 37.0 + seedInt() * 11.0), hash21(cell * 1.3 + sliceId * 17.0 + 5.0));
    if (h.z > u_density * 0.22 * crowd) continue;
    vec2 sp = 0.15 + 0.7 * h.xy;
    float mag = hash21(cell + sliceId * 3.0 + 9.0);
    // Distance on screen, in frame heights.
    vec2 dv = (f - sp) / (z * 0.9);
    // Motion blur: stretch along the direction of travel, more for near stars.
    vec2 dir = normalize(p + 1e-5);
    float along = dot(dv, dir), across = dot(dv, vec2(-dir.y, dir.x));
    float smear = u_streaks * speedPerSec * length(p) / (z * z) * 0.012;
    along = along / min(1.0 + smear / max(unitH * 1.5, 1e-5), 3.0);
    float d = length(vec2(along, across));
    float r0 = max(unitH * 1.1 * u_size, px * 0.7);
    float lum = (0.2 + 3.0 * pow(mag, 5.0)) * u_brightness / (0.25 + z * z * 0.01);
    float fadeIn = smoothstep(SLICES, SLICES - 6.0, z);
    float fadeOut = smoothstep(0.15, 1.2, z);
    float twinkle = 0.8 + 0.2 * sin(TAU * cyc((0.4 + 0.6 * h.x) * u_speed) * u_phase + mag * 40.0);
    float star = exp(-d * d / (r0 * r0)) + 0.12 * pow(mag, 4.0) * exp(-d / (r0 * 4.0));
    // Fade each star's glow out in a circle that fits inside its own cell, so small renders
    // never show a glow clipped square by the cell's edges.
    vec2 room = min(sp, 1.0 - sp);
    float rmax = min(room.x, room.y);
    star *= smoothstep(rmax, rmax * 0.5, length(f - sp));
    vec3 tint = mix(vec3(1.0), starTint(fract(mag * 7.3 + h.x)), u_color);
    col += tint * star * lum * fadeIn * fadeOut * twinkle;
  }

  // A dusting of unresolved stars at infinity.
  vec2 g = fragCoord / (u_unit * 3.0);
  float dust = step(0.93, hash21(floor(g) + seedInt())) * hash21(floor(g) + 7.0);
  col += vec3(0.35) * dust * dust * u_brightness * 0.35 * u_density * crowd;

  col = softClip(col, 0.82);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
