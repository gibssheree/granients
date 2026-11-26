import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Light beams sweeping through haze: stage spots hanging from a truss and pooling on the floor, or
 * searchlights raking a night sky. Each beam is a cone whose brightness falls off with distance,
 * shown only where there is haze to catch it, so drifting smoke runs through the light. Dust
 * glints where it crosses a beam.
 */
export const generators = [
  defineShader({
    id: 'light.beams',
    name: 'Light beams',
    palette: { mode: 'discrete', min: 1, max: 6, default: ['#ff4fa3', '#7c6bff', '#3fd0ff', '#ffb547'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      rig: {
        type: 'select',
        label: 'Lights',
        group: 'shape',
        default: 'stage',
        options: [
          { value: 'stage', label: 'Stage spots' },
          { value: 'search', label: 'Searchlights' },
        ],
        rand: ['stage', 'search'],
      },
      count: { type: 'int', label: 'Beams', group: 'shape', default: 5, min: 1, max: 8, rand: [3, 6] },
      width: { type: 'float', label: 'Beam width', group: 'shape', default: 1, min: 0.3, max: 2.5, rand: [0.7, 1.4] },
      sweep: { type: 'float', label: 'Sweep', group: 'motion', hint: 'How far the beams swing.', default: 1, min: 0, max: 2, rand: [0.6, 1.4] },
      haze: { type: 'float', label: 'Haze', group: 'texture', hint: 'How much smoke is in the air to catch the light.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      intensity: { type: 'float', label: 'Brightness', group: 'light', default: 1, min: 0.2, max: 2, rand: [0.8, 1.3] },
      dust: { type: 'float', label: 'Dust', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#07060d' },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${LIGHT}
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = uv * asp;
  float s = floor(u_seed);
  bool stage = u_rig == 0;
  float floorY = 0.8;
  float n = float(u_count);
  float travel = 0.5 * min(u_speed, 3.0);

  // Smoke: slow fractal noise, drifting and returning exactly to its start over the loop.
  float smoke = smoothstep(0.25, 0.75, loopFbm(p * vec2(2.2, 3.0) + s, travel, 4) * 0.8 + 0.5);
  float smoke2 = smoothstep(0.2, 0.8, loopFbm(p * 7.0 + 3.0 + s, travel * 1.6, 3) * 0.8 + 0.5);
  float density = mix(1.0, 0.18 + 1.7 * smoke * (0.55 + 0.8 * smoke2), u_haze);

  vec3 beams = vec3(0.0), pools = vec3(0.0), lamps = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= u_count) break;
    float f = float(i);
    float h1 = hash11(f * 7.0 + s * 3.0 + 1.0), h2 = hash11(f * 11.0 + s * 5.0 + 2.0);
    float x = asp.x * (n > 1.0 ? mix(0.12, 0.88, f / (n - 1.0)) : 0.5) + (h1 - 0.5) * 0.05;
    vec2 lamp = stage ? vec2(x, 0.045) : vec2(x, 1.04);
    // Swing: each light sways on its own whole number of cycles per loop.
    float ph = TAU * (cyc((0.05 + 0.05 * floor(h2 * 2.0)) * u_speed) * u_phase + h1);
    float base = stage ? (x / asp.x - 0.5) * -0.5 : (x / asp.x - 0.5) * 0.7;
    float a = base + u_sweep * (stage ? 0.32 : 0.45) * sin(ph);
    vec2 dir = stage ? vec2(sin(a), cos(a)) : vec2(sin(a), -cos(a));
    vec2 perp = vec2(-dir.y, dir.x);
    vec2 v = p - lamp;
    float along = dot(v, dir);
    float across = dot(v, perp);
    float spread = 0.09 * u_width * (0.85 + 0.3 * h2);
    // The lens has a size, so the beam starts as wide as it.
    float k = abs(across) / max(along * spread + 0.007, 1e-4);
    float cone = along > 0.0 ? exp(-pow(k, 3.0)) : 0.0;
    float fall = 1.0 / (1.0 + along * along * (stage ? 0.6 : 0.35));
    // Brighter close to the lens, where the beam is narrow.
    float hot = exp(-along * 5.0) * 0.6;
    if (stage && p.y > floorY) cone = 0.0;
    vec3 c = palLight(i);
    float b = cone * fall * (1.0 + hot);
    beams += c * b;
    total += b;
    // The lamp itself.
    float ld = length(v);
    lamps += c * (0.06 / (1.0 + pow(ld / 0.012, 2.0)) + 0.6 * exp(-ld / 0.006));
    // Pools of light where stage beams land on the floor.
    if (stage && dir.y > 0.05) {
      float tHit = (floorY - lamp.y) / dir.y;
      vec2 hit = lamp + dir * tHit;
      float wHit = tHit * spread * 1.2 / max(dir.y, 0.3);
      vec2 q = vec2((p.x - hit.x) / wHit, (p.y - floorY - 0.02) / (wHit * 0.22));
      pools += c * exp(-pow(dot(q, q), 1.6)) * (p.y > floorY ? 1.0 : 0.0) * fall * 1.4;
    }
  }

  // Dust: specks that glint only inside a beam.
  vec2 dg = fragCoord / (u_unit * 7.0);
  vec2 did = floor(dg);
  vec2 dr = hash22(did + s * 13.0);
  float speck = step(0.93, hash21(did + 71.0 + s)) * smoothstep(0.2, 0.0, length(fract(dg) - 0.2 - 0.6 * dr));
  speck *= 0.5 + 0.5 * sin(TAU * (cyc(0.2 * u_speed) * u_phase + dr.x));

  vec3 bg = toLinear(u_background);
  vec3 col = bg * (stage ? 1.0 : (0.6 + 0.8 * uv.y));
  // Haze lit softly by all the light in the room.
  col += (beams / max(n, 1.0)) * 0.15 * u_haze + vec3(total) * 0.004;
  if (stage) {
    float fl = smoothstep(floorY - 0.002, floorY + 0.002, p.y);
    vec3 floorCol = bg * 0.7 + pools * 0.55;
    col = mix(col, floorCol, fl);
    // The truss the spots hang from.
    float truss = smoothstep(0.034, 0.03, p.y) * smoothstep(0.012, 0.016, p.y);
    float strut = step(0.5, fract(p.x * 40.0 + 0.25 * step(0.023, p.y)));
    col = mix(col, vec3(0.02, 0.02, 0.025) + vec3(0.03) * strut + total * 0.01, truss);
  }
  col += beams * density * 0.42 * u_intensity;
  col += beams * speck * u_dust * 2.5 * u_intensity;
  col += lamps * u_intensity;
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
