import { defineShader } from '@/engine/shader';

/**
 * The word as a corrupted video signal. Time runs in jerky digital frames: on each one the
 * lettering is cut into horizontal slices that jump sideways, the colour channels split apart,
 * blocks of the picture are displaced or inverted, and bursts of heavy corruption flare up
 * between calmer frames. Scanlines and grain sit on top.
 */
export const generators = [
  defineShader({
    id: 'type.glitch',
    name: 'Glitch lettering',
    palette: { mode: 'discrete', min: 2, max: 3, default: ['#ff2a6d', '#05d9e8', '#f4f4f0'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'GLITCH', maxLength: 16, rand: ['GLITCH', 'ERROR', 'SIGNAL', 'DATA', 'CORRUPT', 'SYSTEM', '404', 'NULL'] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 400, max: 900, rand: [700, 900] },
      intensity: { type: 'float', label: 'Intensity', group: 'distort', default: 0.6, min: 0, max: 1, rand: [0.45, 0.85] },
      split: { type: 'float', label: 'Colour split', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      slices: { type: 'float', label: 'Slices', group: 'distort', hint: 'How many bands the picture is cut into.', default: 18, min: 4, max: 48, step: 1, rand: [10, 28] },
      blocks: { type: 'float', label: 'Block damage', group: 'distort', default: 0.45, min: 0, max: 1, rand: [0.2, 0.7] },
      scanlines: { type: 'float', label: 'Scanlines', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.25, 0.7] },
      rate: { type: 'float', label: 'Glitch rate', group: 'motion', hint: 'Digital frames per second. 0 freezes.', default: 8, min: 0, max: 24, rand: [5, 12] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#07070b' },
    },
    texts: {
      word: (p) => ({ text: String(p.text || 'GLITCH'), size: 0.38, weight: Number(p.weight), fitWidth: 0.8 }),
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float sd = floor(u_seed);
  float N = cyc(u_rate);
  float k = N > 0.0 ? floor(fract(u_phase) * N) : 0.0;
  // Some frames are calm, some burst.
  float burst = step(0.86 - 0.3 * u_intensity, hash21(vec2(k, sd + 3.0)));
  float amt = u_intensity * mix(0.25, 1.0, burst);

  // Horizontal slices that jump sideways.
  float bands = u_slices * (0.6 + 0.8 * hash21(vec2(k, sd + 11.0)));
  float band = floor(uv.y * bands + hash21(vec2(k, sd)) * 5.0);
  float moved = step(0.55 - 0.3 * amt, hash21(vec2(band, k + sd * 7.0)));
  float shift = (hash21(vec2(band + 3.0, k + sd)) - 0.5) * 0.22 * amt * moved;
  vec2 q = uv + vec2(shift, 0.0);

  // Rectangular blocks displaced from elsewhere in the picture.
  vec2 grid = vec2(10.0, 7.0) * (0.7 + 0.9 * hash21(vec2(k + 5.0, sd)));
  vec2 cell = floor(uv * grid);
  float hit = step(1.0 - 0.18 * u_blocks * (0.3 + amt), hash21(cell + vec2(k * 13.0, sd)));
  q += hit * (hash22(cell + vec2(k, sd * 3.0)) - 0.5) * vec2(0.25, 0.08);

  // Channel split.
  float off = (0.004 + 0.022 * u_split * (0.4 + amt)) * (1.0 + moved);
  float ta = textAt(u_word, q + vec2(off, 0.002 * amt));
  float tm = textAt(u_word, q);
  float tb = textAt(u_word, q - vec2(off, 0.002 * amt));

  vec3 cA = u_colors[0];
  vec3 cB = u_colors[1];
  vec3 cM = u_colors[u_colorCount > 2 ? 2 : 1];
  vec3 col = u_background;
  col = 1.0 - (1.0 - col) * (1.0 - cA * ta);
  col = 1.0 - (1.0 - col) * (1.0 - cB * tb);
  col = mix(col, cM, ta * tb * tm);

  // Inverted bands now and then.
  float inv = burst * step(0.95, hash21(vec2(band * 1.7, k + 2.0)));
  col = mix(col, 1.0 - col, inv);

  // Damaged blocks fill with coarse coloured noise.
  float junk = hit * step(0.6, hash21(cell + vec2(k, 9.0)));
  vec2 px = floor(fragCoord / max(2.0, 6.0 * u_unit));
  float nz = hash21(px + vec2(k * 31.0, sd));
  col = mix(col, mix(cA, cB, step(0.5, nz)) * step(0.55, nz), junk * 0.75);

  // Thin bright lines that flicker across.
  float yl = hash21(vec2(k, sd + 21.0));
  float lineW = 1.5 * u_unit / u_resolution.y;
  col += cB * 0.8 * burst * (1.0 - smoothstep(0.0, lineW, abs(uv.y - yl)));

  // Scanlines (only where they are wide enough not to shimmer) and grain.
  float period = 4.0 * u_unit;
  float sl = 0.5 + 0.5 * sin(fragCoord.y * TAU / max(period, 1e-3));
  col *= 1.0 - u_scanlines * 0.35 * sl * smoothstep(1.5, 3.0, period);
  col += (hash21(fragCoord + vec2(k * 17.0, sd)) - 0.5) * 0.06 * (0.4 + u_scanlines);
  return vec4(col, 1.0);
}
`,
  }),
];
