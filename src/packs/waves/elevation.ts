import { defineShader } from '@/engine/shader';

/**
 * A height field shown the way elevation charts show it: colour runs smoothly from low to high
 * and is gathered into bands, with a fine line where one band meets the next.
 */
export const generators = [
  defineShader({
    id: 'waves.elevation',
    name: 'Elevation map',
    palette: {
      mode: 'ramp',
      min: 2,
      max: 12,
      default: ['#2c1e6b', '#3157c8', '#22a7c9', '#4fcb8c', '#c9e265', '#ffd23f', '#ff8c42', '#e63946'],
    },
    params: {
      bands: { type: 'int', label: 'Bands', group: 'shape', hint: 'How many height steps the colours are gathered into.', default: 14, min: 3, max: 40, rand: [9, 20] },
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.7, 1.5] },
      warp: { type: 'float', label: 'Swirl', group: 'distort', hint: 'Bends the hills into long folded shapes.', default: 0.6, min: 0, max: 1.5, rand: [0.3, 1] },
      detail: { type: 'int', label: 'Roughness', group: 'texture', default: 3, min: 1, max: 6, rand: [2, 4] },
      banding: { type: 'float', label: 'Banding', group: 'color', hint: '0 is a smooth blend, 1 is flat steps of colour.', default: 0.8, min: 0, max: 1, rand: [0.6, 1] },
      edge: { type: 'float', label: 'Edge lines', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      shading: { type: 'float', label: 'Depth', group: 'light', hint: 'A soft shadow that makes higher bands sit above lower ones.', default: 0.4, min: 0, max: 1, rand: [0.15, 0.6] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
float heightAt(vec2 p) {
  float travel = 0.05 * u_speed * u_duration;
  vec2 w = vec2(loopNoise(p * 0.7 + vec2(3.1, 7.7), travel), loopNoise(p * 0.7 + vec2(8.3, 1.9), travel));
  return clamp(0.5 + 0.86 * loopFbm(p + u_warp * 0.9 * w, travel, u_detail), 0.0, 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float m = min(u_resolution.x, u_resolution.y);
  float zoom = 1.7 * u_scale;
  vec2 p = (uv - 0.5) * u_resolution / m * zoom + vec2(u_seed * 0.37, u_seed * 0.11);
  float px = zoom / m;
  float n = float(u_bands);

  float h = heightAt(p);
  vec2 dh = vec2(heightAt(p + vec2(px, 0.0)) - h, heightAt(p + vec2(0.0, px)) - h);
  float grad = max(length(dh) * n, 1e-5);                   // bands per pixel

  float v = h * n;
  float fr = fract(v);
  float aa = clamp(grad, 0.0, 1.0);
  float band = floor(v) + smoothstep(1.0 - aa, 1.0, fr);
  float t = mix(h, (band + 0.5) / n, u_banding);
  vec3 col = ramp(t);

  float toUpper = (1.0 - fr) / grad;                        // pixels to the band above
  float toLower = fr / grad;
  // The band above casts a short shadow down onto this one.
  col *= 1.0 - u_shading * 0.4 * exp(-toUpper / (9.0 * u_unit));
  float lw = 0.5 * u_unit;
  float line = 1.0 - smoothstep(lw, lw + 1.1, min(toUpper, toLower));
  col = mix(col, col * 0.52, line * u_edge * smoothstep(1.2, 3.0, 1.0 / grad));
  return vec4(col, 1.0);
}
`,
  }),
];
