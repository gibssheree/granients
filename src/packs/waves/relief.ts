import { defineShader } from '@/engine/shader';

/**
 * A physical map: fractal terrain coloured by height (sea, lowland, upland, snow) and shaded
 * as if lit from one side, with a coastline and faint contour lines.
 */
export const generators = [
  defineShader({
    id: 'waves.relief',
    name: 'Shaded relief',
    palette: {
      mode: 'ramp',
      min: 3,
      max: 12,
      default: ['#0b2f5e', '#3f8fc4', '#8fc49a', '#cfdc9c', '#e6c98a', '#b98a5a', '#8a6a5a', '#f6f4ef'],
      moods: ['cool', 'warm', 'dark', 'vivid'],
    },
    params: {
      scale: { type: 'float', label: 'Map scale', group: 'shape', hint: 'Low values zoom in on a few hills, high values show a whole region.', default: 1, min: 0.3, max: 3, rand: [0.7, 1.5] },
      sea: { type: 'float', label: 'Sea level', group: 'shape', default: 0.42, min: 0, max: 0.8, rand: [0.3, 0.5] },
      detail: { type: 'int', label: 'Ruggedness', group: 'texture', default: 6, min: 2, max: 8, rand: [5, 7] },
      relief: { type: 'float', label: 'Relief shading', group: 'light', hint: 'How strongly the hills are lit and shadowed.', default: 0.65, min: 0, max: 1, rand: [0.45, 0.85] },
      sunAngle: { type: 'angle', label: 'Light from', group: 'light', hint: 'Maps are usually lit from the top left.', default: 225, rand: [200, 250] },
      swing: { type: 'float', label: 'Light movement', group: 'motion', hint: 'How far the light swings back and forth.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      contours: { type: 'float', label: 'Contour lines', group: 'texture', default: 0.25, min: 0, max: 1, rand: [0, 0.45] },
      drift: { type: 'float', label: 'Land movement', group: 'motion', hint: 'How quickly the terrain itself shifts. 0 keeps the land still.', default: 0.35, min: 0, max: 2, rand: [0.15, 0.6] },
    },
    frag: /* glsl */ `
float g_flip;

// The palette read dark-to-light whichever way round it was given.
vec3 pal(float t) { return ramp(mix(t, 1.0 - t, g_flip)); }

float terrain(vec2 p) {
  float travel = 0.045 * u_drift * u_duration;
  return 0.5 + 0.78 * loopFbm(p, travel, u_detail);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_flip = step(luma(ramp(1.0)) + 0.02, luma(ramp(0.0)));
  float m = min(u_resolution.x, u_resolution.y);
  float zoom = 2.3 * u_scale;
  vec2 p = (uv - 0.5) * u_resolution / m * zoom + vec2(u_seed * 0.37, u_seed * 0.11);
  float px = zoom / m;                                      // one pixel, in terrain units
  float e = max(px, 0.004);

  float h = terrain(p);
  vec2 grad = vec2(terrain(p + vec2(e, 0.0)) - h, terrain(p + vec2(0.0, e)) - h) / e;
  float slope = max(length(grad), 1e-4);

  // Colour by height: the first fifth of the palette is water, the rest is land.
  float land = clamp((h - u_sea) / max(0.86 - u_sea, 0.05), 0.0, 1.0);
  float depth = clamp((u_sea - h) / max(u_sea - 0.12, 0.05), 0.0, 1.0);
  vec3 landCol = pal(0.29 + 0.71 * pow(land, 0.85));
  vec3 seaCol = pal(0.21 * (1.0 - pow(depth, 0.7)));
  float shore = (h - u_sea) / (slope * px);                 // distance from the coast in pixels
  float isLand = clamp(shore + 0.5, 0.0, 1.0);

  // Hill shading. Water is almost flat, so it only takes a hint of it.
  float az = u_sunAngle + u_swing * 0.7 * sin(TAU * cyc(0.05 * step(0.001, u_swing)) * u_phase);
  vec3 l = normalize(vec3(cos(az), sin(az), 0.8));
  vec3 n = normalize(vec3(-grad * (0.12 + 0.5 * u_relief), 1.0));
  float shade = dot(n, l) / l.z - 1.0;                      // 0 on flat ground
  float lit = 1.0 + shade * mix(0.12, 1.0, isLand) * step(0.001, u_relief);
  vec3 col = mix(seaCol, landCol, isLand);
  col *= clamp(lit, 0.32, 1.5);

  // Contour lines on land, and a darker line along the coast.
  float lw = 0.55 * u_unit;
  float levels = 14.0;
  float cd = abs(fract(land * levels + 0.5) - 0.5) / max(slope * px * levels / max(0.86 - u_sea, 0.05), 1e-5);
  float line = (1.0 - smoothstep(lw, lw + 1.0, cd)) * isLand * smoothstep(0.02, 0.06, land);
  col *= 1.0 - 0.38 * u_contours * line;
  float coast = 1.0 - smoothstep(0.6 * u_unit, 0.6 * u_unit + 1.2, abs(shore));
  col = mix(col, pal(0.0) * 0.7, coast * 0.55);

  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),
];
