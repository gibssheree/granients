import { defineShader } from '@/engine/shader';

/**
 * A seascape: the sea surface is a sum of sharp-crested wave trains running in slightly different
 * directions, traced in perspective, with sky reflection, sun glitter, foam on the crests and haze
 * toward the horizon.
 */
export const generators = [
  defineShader({
    id: 'waves.ocean',
    name: 'Ocean',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#04182f', '#0a4a72', '#2a93a8', '#f3a674', '#fff0cf'], moods: ['cool', 'dark', 'warm'] },
    params: {
      horizon: { type: 'float', label: 'Horizon', group: 'shape', hint: 'Height of the horizon, from the top (0) to the bottom (1).', default: 0.4, min: 0.15, max: 0.75, rand: [0.32, 0.5] },
      sun: { type: 'point', label: 'Sun', group: 'light', hint: 'Drag the sun on the canvas. It stays above the horizon.', default: [0.62, 0.27], rand: { x: [0.25, 0.75], y: [0.14, 0.28] } },
      height: { type: 'float', label: 'Wave height', group: 'shape', default: 0.5, min: 0.05, max: 1, rand: [0.3, 0.7] },
      chop: { type: 'float', label: 'Choppiness', group: 'distort', hint: 'Calm rolling swell at 0, short sharp waves at 1.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      spread: { type: 'float', label: 'Direction spread', group: 'distort', hint: 'How far the wave trains fan out from each other.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      foam: { type: 'float', label: 'Foam', group: 'texture', default: 0.45, min: 0, max: 1, rand: [0.2, 0.7] },
      glitter: { type: 'float', label: 'Sun glitter', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      haze: { type: 'float', label: 'Haze', group: 'light', hint: 'How quickly the sea fades into the horizon.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
float g_flip;

// The palette read dark-to-light whichever way round it was given: 0 deep water, 1 the sun.
vec3 pal(float t) { return ramp(mix(t, 1.0 - t, g_flip)); }

// Sea height, 0..1, at a point on the water. Each train is a sharpened sine; the next train is
// shorter, lower and pulled toward the crests of the last, which is what makes waves look wet.
float sea(vec2 p, int trains) {
  float s = floor(u_seed);
  float h = 0.0, amp = 1.0, freq = 1.0, norm = 0.0;
  float fall = mix(0.68, 0.84, u_chop);
  for (int i = 0; i < 14; i++) {
    if (i >= trains) break;
    float f = float(i);
    float ang = (hash11(f * 3.0 + 1.0 + s) - 0.5) * 3.0 * u_spread;
    vec2 d = vec2(sin(ang), -cos(ang));                       // toward the viewer
    float x = dot(p, d) * freq - TAU * cyc(0.2 * u_speed * sqrt(freq)) * u_phase + f * 2.3;
    float w = exp(sin(x) - 1.0);
    h += amp * w;
    norm += amp;
    p -= d * w * cos(x) * amp * 0.28;
    amp *= fall;
    freq *= 1.31;
  }
  return h / norm;
}

vec3 sky(vec3 d, vec3 sunDir) {
  float e = max(d.y, 0.0);
  vec3 c = mix(pal(0.8), pal(0.46), 1.0 - exp(-e * 3.4));
  c = mix(c, pal(0.3), smoothstep(0.25, 0.9, e) * 0.5);
  float sd = max(dot(d, sunDir), 0.0);
  c += pal(1.0) * (0.3 * pow(sd, 5.0) + 0.45 * pow(sd, 40.0));
  return c;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_flip = step(luma(ramp(1.0)) + 0.02, luma(ramp(0.0)));
  float m = min(u_resolution.x, u_resolution.y);
  vec2 scale = u_resolution / m;
  float px = 1.0 / m;
  const float FOCAL = 1.25;
  vec2 q = vec2((uv.x - 0.5) * scale.x, (u_horizon - uv.y) * scale.y);
  vec3 dir = normalize(vec3(q, FOCAL));
  vec2 sq = vec2((u_sun.x - 0.5) * scale.x, max((u_horizon - u_sun.y) * scale.y, 0.012));
  vec3 sunDir = normalize(vec3(sq, FOCAL));

  vec3 col = sky(dir, sunDir);
  float sd = dot(dir, sunDir);
  col = mix(col, mix(pal(1.0), vec3(1.0), 0.7), smoothstep(0.99935, 0.9996, sd));

  if (dir.y < -1e-4) {
    const float CAM = 1.0;
    const float SC = 1.7;
    float amp = 0.06 + 0.2 * u_height;

    // Find where the ray meets the water, between the top of the crests and the bottom of the troughs.
    float tA = (CAM - amp) / -dir.y;
    float tB = CAM / -dir.y;
    float hA = amp * (1.0 - sea(dir.xz * tA * SC, 6));        // gap above the surface at tA, >= 0
    float hB = -amp * sea(dir.xz * tB * SC, 6);               // gap at tB, <= 0
    float t = tB;
    for (int i = 0; i < 7; i++) {
      t = mix(tA, tB, hA / max(hA - hB, 1e-5));
      vec3 pos = vec3(0.0, CAM, 0.0) + dir * t;
      float gap = pos.y - amp * sea(pos.xz * SC, 6);
      if (gap < 0.0) { tB = t; hB = gap; } else { tA = t; hA = gap; }
    }
    vec2 xz = dir.xz * t;

    // Slope of the water. The sample spacing grows with distance so far water stays smooth.
    float e = max(0.006, 1.1 * px * t / max(-dir.y, 0.03));
    float h0 = sea(xz * SC, 14);
    float hx = sea((xz + vec2(e, 0.0)) * SC, 14);
    float hz = sea((xz + vec2(0.0, e)) * SC, 14);
    vec3 n = normalize(vec3((h0 - hx) * amp, e, (h0 - hz) * amp));
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(6.0, 60.0, t) * 0.75));

    float facing = max(dot(n, -dir), 0.0);
    float fres = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
    vec3 r = reflect(dir, n);
    r.y = abs(r.y);
    vec3 refl = sky(r, sunDir);

    // Water colour: dark in the troughs, lit and greener through the crests.
    vec3 body = mix(pal(0.0) * 0.75, pal(0.2), 0.25 + 0.5 * facing);
    body += pal(0.4) * pow(h0, 2.2) * 0.38 * (0.5 + 0.5 * max(dot(normalize(dir.xz), normalize(sunDir.xz)), 0.0));
    vec3 water = mix(body, refl, fres);
    float glint = max(dot(r, sunDir), 0.0);
    water += mix(pal(1.0), vec3(1.0), 0.5) * (pow(glint, 320.0) * 2.6 + pow(glint, 40.0) * 0.16) * u_glitter;

    // Foam rides the highest crests, broken up by noise.
    float breakup = vnoise(xz * 7.0 + u_seed) * 0.6 + vnoise(xz * 19.0 - u_seed) * 0.4;
    float foamAt = mix(0.8, 0.55, u_foam);
    float foam = smoothstep(foamAt, foamAt + 0.12, h0 + (breakup - 0.5) * 0.3) * step(0.001, u_foam);
    foam *= 1.0 - smoothstep(10.0, 45.0, t);
    water = mix(water, mix(pal(1.0), vec3(1.0), 0.45) * (0.72 + 0.28 * facing), foam * 0.85);

    vec3 distant = sky(normalize(vec3(dir.x, 0.0, dir.z)), sunDir);
    float fog = 1.0 - exp(-t * (0.004 + 0.03 * u_haze));
    water = mix(water, distant, fog);
    col = mix(water, col, smoothstep(-1.5 * px, 0.0, q.y));
  }

  // Compress instead of clipping, so the glare around the sun keeps its colour.
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.92) col *= (0.92 + 0.08 * (1.0 - exp(-(peak - 0.92) * 6.0))) / peak;
  return vec4(col, 1.0);
}
`,
  }),
];
