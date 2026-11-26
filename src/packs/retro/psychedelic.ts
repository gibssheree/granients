import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Psychedelic art: a sixties concert-poster swirl. Concentric bands, bent into petals near the
 * middle and melted by slow domain warping, are cut into flat, clashing colours with dark keylines.
 * Rays can split the rings so neighbouring colours vibrate. Bands flow outward in a seamless loop.
 */
export const generators = [
  defineShader({
    id: 'retro.psychedelic',
    name: 'Psychedelic swirl',
    palette: { mode: 'discrete', min: 3, max: 8, default: ['#ff2d55', '#ffb000', '#00c2a8', '#5b2ecc', '#ff7ad9', '#fff1c7'], moods: ['vivid', 'warm'] },
    params: {
      bands: { type: 'float', label: 'Bands', group: 'shape', hint: 'How many rings of colour fit across the picture.', default: 9, min: 3, max: 24, rand: [7, 13] },
      petals: { type: 'int', label: 'Petals', group: 'shape', default: 7, min: 0, max: 14, rand: [5, 9] },
      petalDepth: { type: 'float', label: 'Petal depth', group: 'shape', default: 0.6, min: 0, max: 1.5, rand: [0.4, 0.9] },
      rays: { type: 'int', label: 'Rays', group: 'shape', hint: 'Pairs of rays that shift the colours, 0 for none.', default: 0, min: 0, max: 16, rand: [0, 8] },
      melt: { type: 'float', label: 'Melt', group: 'distort', hint: 'How much the bands flow and drip.', default: 0.55, min: 0, max: 1.2, rand: [0.35, 0.8] },
      centre: { type: 'point', label: 'Centre', group: 'shape', default: [0.5, 0.5], rand: { x: [0.4, 0.6], y: [0.42, 0.58] } },
      outline: { type: 'float', label: 'Keylines', group: 'texture', default: 1, min: 0, max: 3, rand: [0.6, 1.6] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

vec3 bandColour(float b) {
  int n = max(u_colorCount, 1);
  return u_colors[int(mod(b, float(n)))];
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  sortPalette();
  float ar = u_resolution.x / u_resolution.y;
  vec2 p = (uv - u_centre) * vec2(ar, 1.0);
  float travel = 0.5 * u_speed;
  vec2 so = seedShift(1.0);
  // Melt: bend space with slow looping noise, more towards the edges.
  float r0 = length(p);
  vec2 w = vec2(loopFbm(p * 1.4 + so, travel, 3), loopFbm(p * 1.4 + so.yx + 7.3, travel, 3));
  vec2 q = p + w * u_melt * (0.12 + 0.25 * r0);
  q.y += u_melt * 0.06 * smoothstep(0.1, 0.8, r0) * (0.5 + 0.5 * loopNoise(vec2(q.x * 3.0, 1.7) + so, travel));
  float r = length(q);
  float a = atan(q.y, q.x);
  // Turning and flowing use the fractional phase, so the loop's ends match exactly.
  float spinA = TAU * fract(u_phase * cyc(0.05 * u_speed));
  float n = float(max(u_colorCount, 1));
  float flow = fract(u_phase * cyc(0.6 * u_speed / n)) * n;
  float petal = u_petals > 0 ? cos(float(u_petals) * a - spinA) : 0.0;
  float f = r * u_bands * (1.0 + 0.15 * petal * u_petalDepth * exp(-r * 2.2))
          + u_petalDepth * 1.1 * petal * exp(-r * 3.0) - flow;
  // Rays shift the colour by two steps in every other wedge.
  float shift = 0.0;
  float rayEdge = 1e3;
  if (u_rays > 0) {
    float nr = float(u_rays * 2);
    float sa = (a + PI) / TAU * nr + 0.25 * sin(r * 4.0 - spinA);
    shift = mod(floor(sa), 2.0);
    float fs = fract(sa);
    // Angle wraps around at the left, so measure the pixel size of 'sa' from the radius instead of fwidth.
    float dsa = nr / TAU * 1.5 / (u_resolution.y * max(r, 1e-3)) + 1.0 / u_resolution.y * 2.0;
    rayEdge = min(fs, 1.0 - fs) / dsa;
  }
  float b = floor(f) + shift * 2.0;
  float t = fract(f);
  float dpx = max(fwidth(f), 1e-5);
  vec3 col = mix(bandColour(b - 1.0), bandColour(b), clamp(t / dpx + 0.5, 0.0, 1.0));
  // Dark keylines at band and ray edges.
  float edge = min(t, 1.0 - t) / dpx;
  float lw = u_outline * 1.3 * u_unit;
  float line = u_outline > 0.0 ? 1.0 - smoothstep(lw - 0.6, lw + 0.6, min(edge, rayEdge)) : 0.0;
  col = mix(col, sp_cols[0] * 0.35, line);
  // A faint mottle like poster ink.
  col *= 0.95 + 0.05 * vnoise(fragCoord / (u_unit * 2.0) + so);
  return vec4(col, 1.0);
}
`,
  }),
];
