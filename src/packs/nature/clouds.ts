import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * A sky of cumulus clouds seen from the ground. The clouds are a layer of density in 3-D:
 * flat bases at one height, puffed-up tops, billowing edges. Each view ray is marched through the
 * layer, gathering light: sunlit faces are bright, the far sides of clouds stay in their own
 * shade, edges against the sun glow, and distant clouds fade into the haze over the hills. The
 * wind carries the clouds along; two drifting copies cross-fade so the loop closes exactly.
 */
export const generators = [
  defineShader({
    id: 'nature.clouds',
    name: 'Clouds',
    palette: { mode: 'ramp', min: 3, max: 6, default: ['#2c5d9e', '#7fa9d8', '#d9e4ef', '#fff1d8'], moods: ['cool', 'warm', 'soft'] },
    params: {
      cover: { type: 'float', label: 'Cloud cover', group: 'shape', default: 0.5, min: 0.15, max: 0.9, rand: [0.35, 0.65] },
      height: { type: 'float', label: 'Cloud height', group: 'shape', hint: 'How tall the clouds tower.', default: 0.5, min: 0.1, max: 1, rand: [0.3, 0.75] },
      scale: { type: 'float', label: 'Cloud size', group: 'shape', default: 1, min: 0.5, max: 2, rand: [0.8, 1.3] },
      billow: { type: 'float', label: 'Billows', group: 'texture', hint: 'Fine puffs on the edges of the clouds.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      sun: { type: 'point', label: 'Sun', group: 'light', hint: 'Drag the sun on the canvas.', default: [0.72, 0.22], rand: { x: [0.2, 0.8], y: [0.1, 0.4] } },
      sunlight: { type: 'float', label: 'Sunlight', group: 'light', default: 1, min: 0.3, max: 1.8, rand: [0.8, 1.3] },
      horizon: { type: 'float', label: 'Horizon', group: 'shape', hint: 'Height of the horizon, from the top (0) to the bottom (1).', default: 0.72, min: 0.5, max: 1.2, rand: [0.64, 0.82] },
      wind: { type: 'float', label: 'Wind', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
${NATURE}
float g_flip;
vec3 pal(float t) { return toLinear(ramp(mix(t, 1.0 - t, g_flip))); }

const float BASE = 1.2;
float g_thick;
float g_f;
vec2 g_drift;

// Cloud cover over the ground, 0..1: two copies drifting with the wind, cross-faded.
float coverage(vec2 xz) {
  vec2 p = xz * 0.33 / u_scale + seedInt() * 0.37;
  float a = vfbm2(p - g_drift * g_f, 4);
  float b = vfbm2(p - g_drift * (g_f - 1.0), 4);
  float n = mix(a, b, g_f);
  // Keep the contrast of the mix: two blended noises are flatter than one.
  n = 0.5 + (n - 0.5) / sqrt(g_f * g_f + (1.0 - g_f) * (1.0 - g_f));
  return n;
}

float density(vec3 p) {
  float h = (p.y - BASE) / g_thick;
  if (h < 0.0 || h > 1.0) return 0.0;
  float c = coverage(p.xz);
  // Flat bases, rounded tops: the higher up, the thicker the cloud must be to reach there.
  float need = mix(1.0 - u_cover * 0.75, 1.02, pow(h, 1.4));
  float d = (c - need) * 14.0 + 0.25 * u_billow;
  d *= smoothstep(0.0, 0.035, h);
  if (d < -0.5) return 0.0;
  // Billows: small puffs eaten out of the edges. They stay put; the clouds drift through them.
  vec3 q = p * 2.4 / u_scale;
  float detail = vnoise3(q) * 0.5 + vnoise3(q * 2.7) * 0.32 + vnoise3(q * 7.1) * 0.18;
  // Only eat away: never add puffs in clear sky, which would sparkle.
  d -= max(detail - 0.3, 0.0) * 1.8 * u_billow;
  return clamp(d, 0.0, 1.0);
}

vec3 sunCol(vec3 sunDir) { return mix(pal(1.0), vec3(1.0), 0.35) * 2.2 * u_sunlight * smoothstep(0.0, 0.1, sunDir.y); }

vec3 skyAt(vec3 rd, vec3 sunDir) {
  float e = clamp(rd.y, 0.0, 1.0);
  vec3 c = mix(pal(0.45), pal(0.0), pow(e, 0.55));
  c = mix(c, pal(0.75), exp(-e * 9.0) * 0.6);
  float sd = max(dot(rd, sunDir), 0.0);
  c += pal(1.0) * (pow(sd, 12.0) * 0.12 + pow(sd, 90.0) * 0.5) * u_sunlight;
  return c;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_flip = step(luma(ramp(1.0)) + 0.02, luma(ramp(0.0)));
  g_thick = 0.6 + 2.6 * u_height;
  g_f = fract(u_phase);
  float travel = 0.09 * u_wind * u_duration;
  g_drift = vec2(travel, travel * 0.35);

  // Camera on the ground, looking a little up so the horizon sits at u_horizon.
  float ar = u_resolution.x / u_resolution.y;
  const float F = 1.3;
  vec2 s = vec2((uv.x - 0.5) * ar, 0.5 - uv.y);
  float pitch = atan((u_horizon - 0.5) / F);
  vec3 fw = vec3(0.0, sin(pitch), cos(pitch));
  vec3 up = vec3(0.0, cos(pitch), -sin(pitch));
  vec3 rd = normalize(fw * F + s.x * vec3(1.0, 0.0, 0.0) + s.y * up);
  vec2 ss = vec2((u_sun.x - 0.5) * ar, 0.5 - u_sun.y);
  vec3 sunDir = normalize(fw * F + ss.x * vec3(1.0, 0.0, 0.0) + ss.y * up);
  sunDir.y = max(sunDir.y, 0.03);
  sunDir = normalize(sunDir);

  vec3 sky = skyAt(rd, sunDir);
  vec3 col = sky;
  float sunDisc = smoothstep(0.99972, 0.99982, dot(rd, sunDir));
  col += mix(pal(1.0), vec3(1.0), 0.6) * sunDisc * 3.0 * u_sunlight;

  if (rd.y > 0.003) {
    vec3 ro = vec3(0.0);
    float t0 = BASE / rd.y;
    float t1 = (BASE + g_thick) / rd.y;
    float far = 70.0;
    if (t0 < far) {
      t1 = min(t1, far);
      int steps = int(clamp(40.0 * sqrt(u_quality), 26.0, 60.0));
      float dt = (t1 - t0) / float(steps);
      float t = t0 + dt * hash21(fragCoord);
      vec4 sum = vec4(0.0);
      vec3 sunC = sunCol(sunDir) * 0.8;
      vec3 ambTop = pal(0.15) * 0.9 + pal(0.6) * 0.35;
      vec3 ambBot = pal(0.35) * 0.3;
      float phaseFwd = pow(max(dot(rd, sunDir), 0.0), 6.0);
      for (int i = 0; i < 64; i++) {
        if (i >= steps || sum.a > 0.97) break;
        vec3 p = ro + rd * t;
        float den = density(p);
        if (den > 0.002) {
          // Light from the sun: how much cloud lies a short way toward it.
          float toward = density(p + sunDir * 0.25 * g_thick) * 0.36;
          float lit = exp(-toward * g_thick * 6.0);
          float hh = (p.y - BASE) / g_thick;
          vec3 c = sunC * lit * (0.6 + 1.4 * phaseFwd) + mix(ambBot, ambTop, smoothstep(0.0, 0.8, hh)) * (0.6 + 0.4 * lit);
          // Haze over distance.
          float fog = 1.0 - exp(-t * 0.028);
          c = mix(c, skyAt(normalize(vec3(rd.x, 0.02, rd.z)), sunDir), fog);
          float a = 1.0 - exp(-den * dt * 5.0);
          sum.rgb += (1.0 - sum.a) * a * c;
          sum.a += (1.0 - sum.a) * a;
        }
        t += dt;
      }
      // Far clouds thin out toward the horizon.
      sum *= smoothstep(0.003, 0.05, rd.y);
      col = col * (1.0 - sum.a) + sum.rgb;
    }
  }

  // The ground: fields running to the horizon, dappled by the shadows of the clouds.
  if (rd.y < 0.0) {
    float camH = 0.02;
    float t = camH / -rd.y;
    vec3 p = rd * t;
    vec2 g = p.xz;
    float fields = vnoise(g * 9.0 + seedInt()) * 0.5 + vnoise(g * 31.0) * 0.3 + vnoise(g * 2.5) * 0.2;
    vec3 groundCol = mix(vec3(0.05, 0.075, 0.035), vec3(0.11, 0.12, 0.05), fields);
    // Shadow: the cloud cover where the sunbeam through this point crosses the middle of the layer.
    vec3 sp = p + sunDir * ((BASE + 0.3 * g_thick) / sunDir.y);
    float need = 1.0 - u_cover * 0.75;
    float shadow = smoothstep(need - 0.02, need + 0.12, coverage(sp.xz));
    vec3 lit = groundCol * (sunCol(sunDir) * (1.0 - 0.8 * shadow) * max(sunDir.y, 0.15) * 2.5 + pal(0.1) * 0.25);
    float fog = 1.0 - exp(-t * 0.06);
    col = mix(lit, skyAt(normalize(vec3(rd.x, 0.0, rd.z)), sunDir) * 0.95, fog);
  }

  // Low hills on the horizon, in haze.
  float hz = (u_horizon - uv.y);
  float hill = 0.006 + 0.022 * (0.5 + 0.5 * fbm(vec3(uv.x * ar * 2.5 + seedInt(), 1.0, 0.0), 4));
  float aa = 1.5 / u_resolution.y;
  vec3 hazeCol = mix(skyAt(vec3(0.0, 0.0, 1.0), sunDir), vec3(0.05, 0.07, 0.06), 0.45);
  col = mix(col, hazeCol, smoothstep(hill + aa, hill - aa, hz) * smoothstep(-0.05, 0.0, hz));

  col = softClip(col, 0.82);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
