import { defineShader } from '@/engine/shader';
import { OPTICS } from './common';

/**
 * Kinetic art: layered discs turning on their hubs, each painted with off-centre nested circles
 * (like Duchamp's Rotoreliefs), so the flat rings seem to swell and sink as they turn. Every disc
 * makes a whole number of turns per loop.
 */
const kinetic = defineShader({
  id: 'optical.kinetic',
  name: 'Kinetic discs',
  palette: { mode: 'discrete', min: 2, max: 6, default: ['#f2e8cf', '#e4572e', '#17212b', '#f0a202', '#2a7f86'] },
  params: {
    ground: { type: 'color', label: 'Background', group: 'color', default: '#1a1d24' },
    discs: { type: 'int', label: 'Discs', group: 'shape', default: 4, min: 1, max: 6, rand: [3, 5], animatable: false },
    size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.85, 1.15] },
    rings: { type: 'int', label: 'Rings per disc', group: 'shape', default: 6, min: 2, max: 10, rand: [4, 8], animatable: false },
    offCentre: { type: 'float', label: 'Off-centre', group: 'distort', hint: 'How far each ring sits from the middle of the one around it. This is what makes the discs seem to bulge.', default: 0.62, min: 0, max: 0.92, rand: [0.4, 0.8] },
    swirl: { type: 'float', label: 'Swirl', group: 'distort', hint: 'Turns each ring a little further than the last.', default: 0.35, min: 0, max: 1.5, rand: [0, 0.8] },
    shadow: { type: 'float', label: 'Shadow', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.3, 0.65] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp;
  float px = 1.0 / u_resolution.y;
  float seed = floor(u_seed);
  // On tall artwork the layout is scaled to the width instead.
  float fit = min(1.0, asp.x);

  vec3 col = toLinear(u_ground) * (1.0 - 0.35 * dot(p, p));
  float base = TAU * hash11(seed + 3.0);
  float handed = hash11(seed + 11.0) < 0.5 ? 1.0 : -1.0;

  for (int i = 0; i < 6; i++) {
    if (i >= u_discs) break;
    float f = float(i);
    float h = hash11(seed * 7.0 + f * 13.0 + 5.0);
    float R = 0.37 * u_size * fit * pow(0.74, f) * (0.92 + 0.16 * h);
    // The first disc sits near the middle; the rest step round it, smaller each time, on top.
    float a = base + handed * f * 2.3999632;
    float reach = f == 0.0 ? 0.07 : 0.3 + 0.045 * f;
    vec2 c = fit * u_size * reach * vec2(cos(a), sin(a)) * vec2(mix(1.0, asp.x, 0.55), 1.0);

    vec2 d = p - c;
    float dist = length(d);
    // Soft shadow on whatever lies beneath.
    vec2 ds = d - R * vec2(0.05, 0.08);
    col *= 1.0 - 0.6 * u_shadow * (1.0 - smoothstep(R * 0.86, R * 1.2, length(ds)));

    float turns = (mod(f, 2.0) < 0.5 ? 1.0 : -1.0) * (1.0 + mod(f, 3.0));
    float ang = TAU * turns * cyc(0.05 * u_speed) * u_phase + TAU * h;
    vec2 q = rot(ang) * d / R;
    float qpx = px / R;

    vec3 disc = palLin(f);
    int rings = u_rings;
    for (int j = 1; j < 10; j++) {
      if (j >= rings) break;
      float g = float(j);
      float rho = 1.0 - g / float(rings) * 0.9;
      float sw = u_swirl * g;
      vec2 e = u_offCentre * (1.0 - rho) * vec2(cos(sw), sin(sw));
      disc = mix(disc, palLin(f + g), edgeAA(length(q - e) - rho, qpx));
    }
    // Hub cap and a thin dark rim, so the discs read as cut-out plates.
    float hub = length(q);
    disc = mix(disc, vec3(0.02), edgeAA(hub - 0.045, qpx));
    disc = mix(disc, vec3(0.75), edgeAA(hub - 0.018, qpx));
    disc *= 1.0 - 0.55 * smoothstep(1.0 - 3.0 * qpx - 0.012, 1.0, hub);
    disc += vec3(0.09) * smoothstep(1.0 - 2.5 * qpx - 0.02, 1.0 - qpx - 0.012, hub) * (1.0 - smoothstep(1.0 - qpx - 0.012, 1.0, hub));
    col = mix(col, disc, edgeAA(dist - R, px));
  }
  return vec4(toSrgb(col), 1.0);
}
`,
});

export const generators = [kinetic];
