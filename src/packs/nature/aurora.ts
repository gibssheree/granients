import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * The northern lights over a mountain lake at night. The curtains are a thin, folded pattern of
 * light hanging in a layer of the sky: the shader steps up through that layer along each view ray,
 * so the curtains stand upright in perspective with fine rays converging overhead. Mountains and a
 * ragged line of spruce stand on the far shore, and the still lake mirrors everything, broken by
 * slow ripples.
 */
export const generators = [
  defineShader({
    id: 'nature.aurora',
    name: 'Aurora borealis',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#19ff8c', '#1fe0b0', '#7a5cff', '#ff4fa0'], moods: ['vivid', 'cool', 'soft', 'warm'] },
    params: {
      sky: { type: 'color', label: 'Night sky', group: 'color', default: '#060b1c' },
      shore: { type: 'float', label: 'Shoreline', group: 'shape', hint: 'Height of the far shore, from the top (0) to the bottom (1).', default: 0.64, min: 0.45, max: 0.8, rand: [0.58, 0.7] },
      reach: { type: 'float', label: 'Curtain height', group: 'shape', hint: 'How far the light reaches up the sky.', default: 0.55, min: 0.1, max: 1, rand: [0.35, 0.8] },
      activity: { type: 'float', label: 'Folding', group: 'distort', hint: 'Calm arcs at 0, curtains folding back on themselves at 1.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8] },
      intensity: { type: 'float', label: 'Brightness', group: 'light', default: 1, min: 0.2, max: 2, rand: [0.8, 1.3] },
      stars: { type: 'float', label: 'Stars', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      mountains: { type: 'float', label: 'Mountains', group: 'shape', hint: 'Height of the peaks behind the lake.', default: 0.5, min: 0, max: 1, rand: [0.25, 0.8] },
      ripples: { type: 'float', label: 'Ripples', group: 'distort', hint: 'How much the lake breaks up the reflection.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.65] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
${NATURE}
float g_ar;
float g_travel;
float g_starGain;

// The curtain pattern on one horizontal layer of the sky: thin folded lines that run mostly left-right.
float curtain(vec2 xz, float lift, float blur) {
  float s = seedInt();
  vec2 q = vec2(xz.x * 0.07, xz.y * 0.22) + vec2(s * 0.37, s * 0.61);
  float fold = loopNoise(q * vec2(1.4, 0.6) + vec2(11.3, 4.1), g_travel * 0.6);
  q.y += fold * (0.25 + 1.2 * u_activity) + lift;
  float n = loopNoise(q, g_travel);
  // Only some of the lines light up at once.
  float region = smoothstep(-0.25, 0.35, loopNoise(q * vec2(0.9, 0.35) + vec2(3.7, 8.1), g_travel * 0.5));
  // Far away a line is thinner than a pixel: widen it and dim it to match, so it does not sparkle.
  float k = 420.0 / (1.0 + blur * blur);
  return exp(-n * n * k) * region / sqrt(1.0 + blur * blur);
}

// Rays: vertical striations along the curtains, drifting sideways in whole cycles per loop.
float rays(vec2 xz) {
  float x = xz.x * 0.9 + 0.35 * sin(xz.y * 0.7);
  float r = sin(x * 3.0 + TAU * cyc(0.08 * u_speed) * u_phase + seedInt());
  r += 0.7 * sin(x * 7.3 + xz.y * 0.4 - TAU * cyc(0.13 * u_speed) * u_phase + 2.0 * seedInt());
  r += 0.5 * sin(x * 17.0 - xz.y * 0.9 + TAU * cyc(0.21 * u_speed) * u_phase);
  return 0.45 + 0.55 * clamp(0.5 + r * 0.3, 0.0, 1.0);
}

vec3 auroraLight(vec3 rd, float jitter, int steps) {
  vec3 acc = vec3(0.0);
  if (rd.y < 0.003) return acc;
  float height = 0.5 + 2.0 * u_reach;
  for (int i = 0; i < 64; i++) {
    if (i >= steps) break;
    float h = (float(i) + jitter) / float(steps);       // 0 at the lower edge .. 1 at the top
    float alt = 1.0 + height * h;
    float t = alt / rd.y;
    vec2 xz = rd.xz * t;
    // Depth covered by one pixel, or by the gap between layers, at this distance, in line widths.
    float pixel = t / max(rd.y, 0.02) / (1.25 * u_resolution.y);
    float gap = height / float(steps) / max(rd.y, 0.02);
    float blur = max(pixel * 2.0, gap * 1.1) * 0.22 / 0.033;
    float c = curtain(xz, h * 0.12, blur);
    float fall = exp(-h * 3.0) * smoothstep(0.0, 0.04, h);
    acc += toLinear(ramp(h)) * c * fall * rays(xz);
  }
  acc *= 9.0 / float(steps) * u_intensity;
  return acc * smoothstep(0.01, 0.12, rd.y);
}

float starField(vec2 fc) {
  vec2 g = fc / (u_unit * 6.5);
  vec2 id = floor(g);
  vec2 r = hash22(id + seedInt() * 13.0);
  float keep = step(0.86, hash21(id + 31.0 + seedInt()));
  float d = length(fract(g) - 0.2 - 0.6 * r);
  float twinkle = 0.75 + 0.25 * sin(TAU * cyc((0.3 + 0.4 * r.x) * u_speed) * u_phase + r.y * TAU);
  float mag = pow(r.y, 3.0);
  return keep * smoothstep(0.09 + 0.08 * mag, 0.0, d) * twinkle * (0.25 + 1.4 * mag);
}

// Height of the far mountains and of the tree line above the shore, in uv (positive = up).
float ridge(float x) {
  float s = seedInt();
  float m = 0.0, amp = 0.55, f = 1.1;
  for (int i = 0; i < 6; i++) {
    float r = 1.0 - abs(gnoise(vec3(x * f + s * 0.7, 2.3 + float(i), s)));
    m += amp * r * r;
    amp *= 0.45;
    f *= 2.2;
  }
  return max(m - 0.2, 0.0) * 1.4;   // about 0..1
}
float trees(float xw) {
  // xw in units of short side: one tree every few thousandths, of random height.
  float w = 0.0075;
  float cell = floor(xw / w);
  float best = 0.0;
  for (int k = -1; k <= 1; k++) {
    float c = cell + float(k);
    float hsh = hash11(c * 1.7 + seedInt());
    float clump = 0.35 + 0.65 * smoothstep(-0.45, 0.2, gnoise(vec3(c * 0.045, 3.0, seedInt())));
    float hgt = (0.008 + 0.03 * hsh * hsh) * clump * step(0.08, hash11(c * 5.3 + 1.0));
    float cx = (c + 0.5 + 0.6 * (hash11(c * 3.1 + 7.0) - 0.5)) * w;
    float dx = abs(xw - cx);
    // A spruce: a narrow cone with ragged tiers.
    float halfW = hgt * 0.22;
    float y = max(0.0, hgt - dx / halfW * hgt);
    y *= 0.88 + 0.12 * sin(dx / halfW * 9.0 + hsh * 6.0);
    best = max(best, y);
  }
  return best;
}

// Everything above the waterline, for a point on screen. 'fc' is the artwork pixel, for stars.
vec3 scene(vec2 uv, vec2 fc, float jitter, int steps) {
  float x = (uv.x - 0.5) * g_ar;
  float up = u_shore - uv.y;                      // height above the waterline, in frame heights
  vec3 rd = normalize(vec3(x, up + 0.02, 1.25));

  vec3 sky = toLinear(u_sky);
  float e = clamp(rd.y, 0.0, 1.0);
  vec3 col = sky * (0.45 + 1.3 * exp(-e * 5.0));
  // A faint Milky Way across the sky.
  vec2 mw = rot(0.55 + 0.3 * hash11(seedInt())) * vec2(x, up);
  float band = exp(-pow(mw.y - 0.12, 2.0) / 0.012) * (0.5 + 0.5 * fbm(vec3(mw * 6.0, seedInt()), 4));
  col += vec3(0.05, 0.055, 0.07) * band * u_stars;
  col += vec3(0.95, 0.95, 1.0) * starField(fc) * u_stars * g_starGain * smoothstep(0.0, 0.25, e);

  vec3 light = auroraLight(rd, jitter, steps);
  col += light;
  // The aurora lights the haze near the horizon.
  vec3 glow = toLinear(ramp(0.05)) * 0.04 * u_intensity * exp(-e * 7.0);
  col += glow;

  // Mountains: two ranges, the far one hazier.
  float mh = 0.015 + 0.17 * u_mountains;
  float far = 0.008 + mh * ridge(x * 2.2);
  float near = 0.004 + mh * 0.4 * ridge(x * 4.5 + 9.0);
  float aa = 1.5 / u_resolution.y;
  // Snow on the high peaks catches a little of the aurora's light.
  vec3 auroraAmb = toLinear(ramp(0.1)) * 0.05 * u_intensity;
  float snow = smoothstep(0.55 * mh, 0.9 * mh, up) * smoothstep(far - 0.5 * mh, far, up);
  snow *= 0.6 + 0.4 * vnoise(vec2(x * 160.0, up * 300.0));
  vec3 farCol = sky * 0.32 + auroraAmb * (0.15 + 0.8 * snow) + vec3(0.012, 0.014, 0.02) * snow;
  col = mix(col, farCol, smoothstep(far + aa, far - aa, up));
  vec3 nearCol = sky * 0.2 + auroraAmb * 0.25;
  col = mix(col, nearCol, smoothstep(near + aa, near - aa, up));
  float tr = trees(uv.x * g_ar * (u_resolution.y / min(u_resolution.x, u_resolution.y)));
  col = mix(col, sky * 0.05, smoothstep(tr + aa, tr - aa, up));
  return col;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_ar = u_resolution.x / u_resolution.y;
  g_travel = 0.12 * u_speed * u_duration;
  float jitter = hash21(fragCoord + 0.5);
  g_starGain = 1.0;
  int steps = int(clamp(28.0 * sqrt(u_quality), 18.0, 44.0));
  vec3 col;
  if (uv.y < u_shore) {
    col = scene(uv, fragCoord, jitter, steps);
  } else {
    // The lake mirrors the scene about the waterline. Ripples grow toward the viewer.
    float dy = uv.y - u_shore;
    float z = 0.35 / (dy + 0.004);
    vec2 w = vec2(uv.x * g_ar * z * 2.0, z * 9.0);
    float n = loopNoise(w * vec2(1.0, 0.6) + seedInt(), 0.08 * u_speed * u_duration);
    float n2 = loopNoise(w * 3.1 + 5.0, 0.15 * u_speed * u_duration);
    float amp = u_ripples * (0.4 * dy + 0.004);
    vec2 m = vec2(uv.x + (n * 0.08 + n2 * 0.03) * amp, u_shore - dy - (n * 0.6 + n2 * 0.25) * amp);
    m.y = min(m.y, u_shore - 0.0005);
    vec2 mfc = vec2(fragCoord.x, m.y * u_resolution.y);
    g_starGain = 0.35;
    vec3 refl = scene(m, mfc, jitter, steps * 2 / 3);
    float fres = mix(0.85, 0.42, smoothstep(0.0, 0.3, dy));
    col = refl * fres + toLinear(u_sky) * 0.08;
    // A breath of mist lying on the water, lit by the aurora.
    col += toLinear(ramp(0.05)) * 0.025 * u_intensity * exp(-dy * 60.0);
  }
  col = softClip(col, 0.8);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
