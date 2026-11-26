import { defineShader } from '@/engine/shader';

/**
 * Polished stone. Space is bent twice by fractal noise, and veins are drawn where a third noise
 * crosses zero, so they wander, fork and fade the way mineral veins do. A second, finer set and
 * an optional metallic accent vein sit on top of a softly clouded base.
 */
export const generators = [
  defineShader({
    id: 'liquid.marble',
    name: 'Marble',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#f6f3ee', '#e6e1d9', '#b9b3ab', '#6f6b68', '#2b2a2d'] },
    params: {
      accent: { type: 'color', label: 'Accent vein', group: 'color', default: '#c9a24a' },
      accentAmount: { type: 'float', label: 'Accent amount', group: 'color', hint: 'A second vein in its own colour, like gold in the stone.', default: 0.45, min: 0, max: 1, rand: [0.15, 0.7] },
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.7, 1.5] },
      angle: { type: 'angle', label: 'Grain direction', group: 'shape', default: 25, rand: [0, 360] },
      warp: { type: 'float', label: 'Turbulence', group: 'distort', hint: 'How far the veins wander.', default: 0.8, min: 0, max: 2, rand: [0.55, 1.1] },
      veins: { type: 'float', label: 'Veins', group: 'texture', hint: 'How strong the main veins are.', default: 0.8, min: 0, max: 1, rand: [0.6, 1] },
      sharpness: { type: 'float', label: 'Vein sharpness', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      clouding: { type: 'float', label: 'Clouding', group: 'texture', hint: 'Soft tonal patches in the stone.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', hint: '0 gives a still stone; higher lets the veins drift like marbling ink.', default: 0.5, min: 0, max: 3, rand: [0.3, 0.9] },
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = rot(u_angle) * ((uv - 0.5) * aspect()) * u_scale * 2.0;
  p.x *= 0.6;                                               // veins run along one direction
  p += u_seed * 0.53;
  float travel = 0.035 * u_speed * u_duration;

  vec2 q = vec2(loopFbm(p + vec2(1.7, 9.2), travel, 3), loopFbm(p + vec2(8.3, 2.8), travel, 3));
  vec2 pr = p + 1.9 * u_warp * q;
  vec2 r = vec2(loopFbm(pr + vec2(3.1, 5.7), travel, 3), loopFbm(pr + vec2(7.9, 1.3), travel, 3));
  vec2 w = p + 1.5 * u_warp * r;

  float sharp = mix(5.0, 26.0, u_sharpness);
  float f1 = loopFbm(w * 0.85, travel, 5);
  float f2 = loopFbm(w * 2.3 + 13.1, travel * 1.3, 4);
  float vein = pow(clamp(1.0 - abs(f1) * 2.2, 0.0, 1.0), sharp);
  vein *= smoothstep(-0.45, 0.25, q.x + 0.35 * r.y);         // veins come and go
  float fine = pow(clamp(1.0 - abs(f2) * 2.6, 0.0, 1.0), sharp * 1.4) * smoothstep(-0.2, 0.4, r.x);
  float halo = pow(clamp(1.0 - abs(f1) * 1.1, 0.0, 1.0), 4.0) * smoothstep(-0.45, 0.25, q.x + 0.35 * r.y);

  float cloud = 0.5 + 0.5 * loopFbm(w * 0.45 + 21.0, travel, 3);
  // The stone takes the first part of the palette and the veins its last colour. They are mixed
  // directly, so a many-coloured palette does not put a rainbow fringe on every vein.
  vec3 col = toLinear(ramp(u_clouding * 0.3 * cloud));
  vec3 veinCol = toLinear(ramp(1.0));
  col = mix(col, toLinear(ramp(0.62)), halo * 0.3 * u_clouding * u_veins);
  col = mix(col, veinCol, clamp(vein * u_veins + fine * 0.5 * u_veins, 0.0, 1.0));

  // Accent vein: follows a different fold of the same warp, with a little metallic shimmer.
  float f3 = r.y + 0.35 * f2;
  float gold = pow(clamp(1.0 - abs(f3) * 3.0, 0.0, 1.0), sharp * 0.9) * smoothstep(0.0, 0.5, cloud + 0.4 * q.y);
  float shimmer = 0.75 + 0.5 * hash21(fragCoord / max(u_unit * 1.5, 0.25));
  col = mix(col, toLinear(u_accent) * shimmer, clamp(gold * u_accentAmount * 1.4, 0.0, 1.0));

  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
