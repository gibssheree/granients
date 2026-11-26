import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * A thunderstorm at night. Lightning strikes on a seeded schedule that divides the loop evenly:
 * a faint leader feels its way down, then the bolt flashes two to four times as return strokes
 * run up the same channel, lighting the underside of the clouds and the hills. Each bolt is a
 * jagged channel with forking branches and sub-branches. Rain slants down through the scene.
 */
export const generators = [
  defineShader({
    id: 'nature.lightning',
    name: 'Lightning',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#0a0c1c', '#2b2c52', '#7b6fd0', '#d9d2ff'], moods: ['cool', 'vivid', 'soft', 'warm'] },
    params: {
      strikes: { type: 'int', label: 'Strikes', group: 'motion', hint: 'Lightning strikes in every ten seconds.', default: 3, min: 1, max: 8, rand: [2, 5] },
      branches: { type: 'float', label: 'Branching', group: 'shape', hint: 'How many forks each bolt throws out.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.9] },
      jag: { type: 'float', label: 'Jaggedness', group: 'shape', default: 0.55, min: 0.1, max: 1, rand: [0.35, 0.8] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.7, 1.4] },
      rain: { type: 'float', label: 'Rain', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      horizon: { type: 'float', label: 'Ground', group: 'shape', hint: 'Height of the land, from the top (0) to the bottom (1).', default: 0.8, min: 0.6, max: 0.95, rand: [0.72, 0.88] },
      speed: { type: 'float', label: 'Cloud motion', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${NATURE}
float g_ar;

// A palette colour at a fixed brightness, so any palette keeps a dark sky and a bright bolt.
vec3 tone(float t, float lum) {
  vec3 c = toLinear(ramp(t));
  return c * (lum / max(luma(c), 1e-4));
}

// A jagged 1-D walk: straight segments with sharp corners, roughly -1..1.
float jagged(float x, float seed) {
  float sum = 0.0, amp = 0.55, f = 1.0;
  for (int i = 0; i < 5; i++) {
    float xi = x * f + seed * 7.13 + float(i) * 3.7;
    float a = floor(xi);
    sum += amp * (mix(hash11(a + seed * 131.0), hash11(a + 1.0 + seed * 131.0), fract(xi)) * 2.0 - 1.0);
    amp *= 0.5;
    f *= 2.3;
  }
  return sum;
}

// Distance from p to a jagged channel from a along dir for length len. 'grow' is how much of the
// channel exists (0..1); 'fade' dims it toward its end. Returns the brightness of its core and glow.
vec2 channel(vec2 p, vec2 a, vec2 dir, float len, float seed, float wiggle, float grow, float fade) {
  vec2 n = vec2(-dir.y, dir.x);
  vec2 d = p - a;
  float s = dot(d, dir) / len;
  float w = u_unit / u_resolution.y;            // one thousandth of the short side, in frame heights
  // Skip pixels beyond the reach of the channel's wiggle and glow.
  if (s < -0.1 || s > grow + 0.1 || abs(dot(d, n)) > wiggle * len * 1.1 + 0.08) return vec2(0.0);
  float k = 7.0 + 8.0 * u_jag;
  // Distance to the channel as a polyline through a few points around s, so it has no seams.
  float step = 0.18 / k;
  float best = 1e9, bestS = 0.0;
  vec2 prev = vec2(0.0);
  for (int i = -3; i <= 3; i++) {
    float si = clamp(s + float(i) * step, 0.0, grow);
    vec2 pt = dir * si * len + n * jagged(si * k, seed) * wiggle * len * min(1.0, si * 8.0);
    if (i > -3) {
      vec2 e = pt - prev, v = d - prev;
      float h = clamp(dot(v, e) / max(dot(e, e), 1e-9), 0.0, 1.0);
      float dd = length(v - e * h);
      if (dd < best) { best = dd; bestS = si; }
    }
    prev = pt;
  }
  float b = mix(1.0, 1.0 - fade, bestS / max(grow, 1e-3));
  float core = exp(-best * best / (w * w * 3.0)) * b;
  float glow = (exp(-best / (w * 10.0)) * 0.4 + exp(-best / (w * 50.0)) * 0.15) * b;
  return vec2(core, glow);
}

// Brightness of strike k at loop time t (seconds), the time since it began, and its leader progress.
float strikeTime(int k, int count) {
  float c = float(count);
  float jit = (hash11(float(k) * 7.0 + seedInt()) - 0.5) * 0.6 / c;
  // The first strike lands about a third of the way through, so a still frame shows it.
  return fract(0.31 + float(k) / c + (k == 0 ? 0.0 : jit)) * u_duration;
}

float flashAt(float dt, float seed, out float grow) {
  grow = clamp((dt + 0.12) / 0.12, 0.0, 1.0);    // the leader, in the 0.12 s before the flash
  if (dt < -0.12 || dt > 0.9) return 0.0;
  float f = dt < 0.0 ? 0.0 : exp(-dt / 0.05);
  float strokes = 1.0 + floor(hash11(seed + 3.0) * 3.0);
  for (int i = 1; i < 4; i++) {
    if (float(i) >= strokes) break;
    float at = float(i) * (0.08 + 0.1 * hash11(seed + float(i)));
    float x = dt - at;
    if (x > 0.0) f = max(f, exp(-x / 0.045) * (0.95 - 0.15 * float(i)));
  }
  // Afterglow of the channel.
  f = max(f, dt > 0.0 ? 0.12 * exp(-dt / 0.35) : 0.0);
  return f;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_ar = u_resolution.x / u_resolution.y;
  vec2 p = vec2(uv.x * g_ar, uv.y);
  float lt = fract(u_phase) * u_duration;
  int count = int(max(1.0, floor(float(u_strikes) * u_duration / 10.0 + 0.5)));

  vec3 bolt = vec3(0.0);
  float skyFlash = 0.0;
  vec3 boltCol = mix(tone(1.0, 0.7), vec3(0.7), 0.25);
  for (int k = 0; k < 24; k++) {
    if (k >= count) break;
    float tk = strikeTime(k, count);
    float dt = lt - tk;
    if (dt < -0.5 * u_duration) dt += u_duration;
    if (dt > 0.5 * u_duration) dt -= u_duration;
    float seed = float(k) * 17.0 + seedInt() * 3.0;
    float grow;
    float fl = flashAt(dt, seed, grow);
    if (fl <= 0.0 && grow <= 0.0) continue;
    // Where it comes from and where it lands.
    vec2 a = vec2((0.15 + 0.7 * hash11(seed + 1.0)) * g_ar, 0.12 + 0.1 * hash11(seed + 2.0));
    vec2 b = vec2(a.x + (hash11(seed + 4.0) - 0.5) * 0.5, u_horizon + 0.01);
    vec2 dir = normalize(b - a);
    float len = length(b - a);
    float lead = dt < 0.0 ? 0.25 : 1.0;
    float bright = max(fl, dt < 0.0 ? 0.25 : 0.0);
    vec2 m = channel(p, a, dir, len, seed, 0.09, grow, 0.0);
    vec2 sum = m;
    // Branches leave the main channel and peter out; some fork again.
    int nb = int(2.0 + 7.0 * u_branches);
    for (int j = 0; j < 9; j++) {
      if (j >= nb) break;
      float fj = float(j);
      float sj = 0.08 + 0.75 * hash11(seed + 20.0 + fj);
      if (sj > grow) continue;
      float k2 = 7.0 + 8.0 * u_jag;
      vec2 n = vec2(-dir.y, dir.x);
      vec2 start = a + dir * sj * len + n * jagged(sj * k2, seed) * 0.09 * len * min(1.0, sj * 8.0);
      float side = hash11(seed + 40.0 + fj) < 0.5 ? -1.0 : 1.0;
      float ang = side * (0.35 + 0.6 * hash11(seed + 60.0 + fj));
      vec2 bd = rot(ang) * dir;
      float bl = len * (0.16 + 0.36 * hash11(seed + 80.0 + fj)) * (1.0 - 0.55 * sj);
      float bg = clamp((grow - sj) * len / bl, 0.0, 1.0);
      vec2 br = channel(p, start, bd, bl, seed + 100.0 + fj, 0.14, bg, 0.9) * 0.6;
      sum += br;
      // One sub-branch.
      if (hash11(seed + 120.0 + fj) < u_branches) {
        float ss = 0.3 + 0.4 * hash11(seed + 140.0 + fj);
        vec2 n2 = vec2(-bd.y, bd.x);
        vec2 st2 = start + bd * ss * bl + n2 * jagged(ss * k2, seed + 100.0 + fj) * 0.14 * bl * min(1.0, ss * 8.0);
        vec2 bd2 = rot(-side * (0.4 + 0.5 * hash11(seed + 160.0 + fj))) * bd;
        float bl2 = bl * 0.45;
        float bg2 = clamp((bg - ss) * bl / bl2, 0.0, 1.0);
        sum += channel(p, st2, bd2, bl2, seed + 200.0 + fj, 0.16, bg2, 0.95) * 0.35;
      }
    }
    bolt += (boltCol * sum.y * 1.4 + mix(boltCol, vec3(1.0), 0.6) * sum.x * 2.5) * bright * lead;
    // The flash lights the clouds around the top of the bolt, and the whole sky a little.
    vec2 top = a + vec2(0.0, 0.08);
    skyFlash += fl * (exp(-length(p - top) / 0.35) * 0.9 + 0.12);
  }

  // Sheet lightning: flickers inside the clouds between strikes, with no visible bolt.
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float tk = fract(0.62 + fk * 0.29 + 0.1 * hash11(fk + seedInt())) * u_duration;
    float dt = lt - tk;
    if (dt < -0.5 * u_duration) dt += u_duration;
    float g = dt > 0.0 && dt < 0.6 ? exp(-dt / 0.07) + 0.6 * exp(-max(dt - 0.12, 0.0) / 0.06) * step(0.12, dt) : 0.0;
    vec2 c = vec2((0.1 + 0.8 * hash11(fk * 3.0 + 7.0 + seedInt())) * g_ar, 0.15 + 0.15 * hash11(fk + 21.0));
    skyFlash += g * 0.55 * exp(-length((p - c) * vec2(0.6, 1.0)) / 0.3);
  }

  // Storm clouds rolling slowly: heavy layered banks, lighter where the ground glow reaches them.
  float travel = 0.08 * u_speed * u_duration;
  vec2 cp = vec2(p.x * 1.3, p.y * 2.6) + seedInt() * 0.31;
  float w = loopFbm(cp * 0.7 + 3.0, travel * 0.7, 3);
  float cl = loopFbm(cp + vec2(w * 0.8, w * 0.3), travel, 6) * 0.5 + 0.5;
  float cl2 = loopFbm(cp * 2.6 + 5.0 + w, travel * 1.6, 4) * 0.5 + 0.5;
  float dens = smoothstep(0.3, 0.75, cl * 0.8 + cl2 * 0.3);
  float fade = smoothstep(u_horizon + 0.02, u_horizon - 0.35, uv.y);
  vec3 skyBase = mix(tone(0.0, 0.0025), tone(0.35, 0.012), smoothstep(0.1, u_horizon, uv.y));
  vec3 col = skyBase;
  // Cloud undersides are lit faintly from below, so their lumpy bellies show against the dark.
  float belly = clamp(cl2 - cl * 0.6 + 0.3, 0.0, 1.0);
  vec3 cloudCol = tone(0.3, 0.022) * (0.3 + 0.8 * belly) + tone(0.45, 0.006) * smoothstep(0.2, u_horizon, uv.y);
  col = mix(col, cloudCol, dens * fade);
  // Cloud bellies catch the flash; denser cloud glows more.
  col += tone(0.65, 0.17) * skyFlash * (0.25 + 0.75 * dens * fade) * (0.35 + 0.8 * belly) * 1.2 * u_glow;

  col += bolt * u_glow;

  // The land: dark hills, rim-lit by the flash.
  float x = uv.x * g_ar;
  float hill = u_horizon - 0.035 * (0.5 + 0.5 * fbm(vec3(x * 2.0 + seedInt(), 0.5, 1.0), 4)) - 0.02 * (0.5 + 0.5 * fbm(vec3(x * 7.0, seedInt(), 2.0), 3));
  float aa = 1.5 / u_resolution.y;
  float land = smoothstep(hill - aa, hill + aa, uv.y);
  vec3 ground = tone(0.0, 0.0015) + tone(0.5, 0.08) * skyFlash * 0.05 * exp(-(uv.y - hill) * 30.0);
  col = mix(col, ground, land);

  // Rain: thin slanted streaks falling a whole number of cells per loop.
  if (u_rain > 0.0) {
    vec2 rp = fragCoord / u_unit;
    rp.x += rp.y * 0.18;
    float fall = cyc(0.9) * 6.0;
    vec2 g = vec2(rp.x / 4.0, rp.y / 90.0 - fall * u_phase);
    vec2 id = floor(g);
    id.y = mod(id.y, fall);   // the pattern repeats after exactly one loop's fall
    vec2 h = hash22(id + seedInt());
    float inCell = step(1.0 - u_rain * 0.45, h.x);
    float fx = abs(fract(g.x) - 0.2 - 0.6 * hash21(id + 51.0)) * 4.0;
    float fy = fract(g.y + h.y);
    float streak = inCell * smoothstep(0.6, 0.0, fx) * smoothstep(0.0, 0.05, fy) * smoothstep(0.55, 0.25, fy) * mix(1.0, 0.35, land);
    col += mix(tone(0.5, 0.08), boltCol, 0.4) * streak * (0.035 + 0.25 * min(skyFlash, 1.0));
  }

  col = softClip(col, 0.8);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
