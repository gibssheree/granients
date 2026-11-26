import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Retrowave: a night drive. A highway runs to a neon city skyline under a big moon; glowing edge
 * lines and dashes rush towards the viewer, street lights and palm silhouettes pass on both sides
 * and pools of light slide over the wet road. Everything moves by whole spacings, so it loops.
 */
export const generators = [
  defineShader({
    id: 'retro.retrowave',
    name: 'Retrowave night drive',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#04021a', '#170a45', '#4b1488', '#d61f84', '#ff6ec7', '#8ff4ff'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      horizon: { type: 'float', label: 'Horizon', group: 'shape', default: 0.52, min: 0.38, max: 0.7, rand: [0.47, 0.57] },
      roadWidth: { type: 'float', label: 'Road width', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.8, 1.2] },
      city: { type: 'float', label: 'City', group: 'shape', hint: 'How tall the skyline on the horizon is. 0 removes it.', default: 1, min: 0, max: 1.6, rand: [0.7, 1.25] },
      palms: { type: 'bool', label: 'Palm trees', group: 'shape', default: true, rand: 0.85 },
      lamps: { type: 'bool', label: 'Street lights', group: 'shape', default: true, rand: 0.7 },
      moon: { type: 'float', label: 'Moon', group: 'shape', hint: 'Size of the moon. 0 hides it.', default: 1, min: 0, max: 1.8, rand: [0.6, 1.3] },
      glow: { type: 'float', label: 'Neon glow', group: 'light', default: 1, min: 0, max: 1.6, rand: [0.75, 1.25] },
      stars: { type: 'float', label: 'Stars', group: 'texture', default: 0.55, min: 0, max: 1, rand: [0.25, 0.8] },
      speed: { type: 'float', label: 'Driving speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
      sky: { type: 'bool', label: 'Sky', group: 'color', hint: 'Turn off to leave the sky transparent, for stacking over another picture.', default: true },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

float hz, px, U, ar, RW, D, along, kc;
const float FAR = 60.0;

float sdTaper(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

// Distance to a palm tree standing at screen point 'base', drawn at scale 's' (1 / distance).
float palm(vec2 p, vec2 base, float s, float side) {
  float H = 3.6 * s, L = 1.45 * s;
  float lean = -side * 0.6 * s;
  vec2 top = base + vec2(lean, -H);
  if (abs(p.x - base.x - lean * 0.5) > L * 1.3 + abs(lean) || p.y < top.y - L * 0.9 || p.y > base.y + 0.01) return 1e3;
  vec2 b = base + vec2(lean * 0.2, -H * 0.36);
  vec2 c = base + vec2(lean * 0.58, -H * 0.71);
  float d = sdTaper(p, base, b, 0.085 * s, 0.065 * s);
  d = min(d, sdTaper(p, b, c, 0.065 * s, 0.05 * s));
  d = min(d, sdTaper(p, c, top, 0.05 * s, 0.045 * s));
  if (length(p - top) < L * 1.35) {
    for (int k = 0; k < 8; k++) {
      float fk = float(k);
      float a = mix(-3.05, -0.09, fk / 7.0) + 0.12 * sin(fk * 2.7 + side);
      vec2 dir = vec2(cos(a), sin(a));
      float flat_ = abs(dir.x);
      vec2 m = top + dir * L * 0.5 + vec2(0.0, -0.16 * L * flat_);
      vec2 e = top + dir * L * (0.95 + 0.1 * sin(fk * 1.3)) + vec2(0.0, 0.5 * L * flat_ * flat_);
      d = min(d, sdTaper(p, top, m, 0.02 * s, 0.11 * s));
      d = min(d, sdTaper(p, m, e, 0.11 * s, 0.008 * s));
    }
  }
  return d;
}

float starField(vec2 fragCoord) {
  vec2 g = fragCoord / (u_unit * 10.0);
  vec2 id = floor(g);
  vec2 r = hash22(id + seedInt());
  float keep = step(0.87, hash21(id + 31.0 + seedInt()));
  float d = length(fract(g) - 0.15 - 0.7 * r);
  float tw = 0.6 + 0.4 * sin(TAU * fract(u_phase * cyc((0.3 + 0.3 * r.x) * step(0.0001, u_speed))) + r.y * TAU);
  return keep * smoothstep(0.12, 0.0, d) * tw * (0.3 + 0.7 * r.y);
}

// One layer of skyline: dark blocks with lit windows; 'layer' 0 is the far, hazy one.
vec4 skyline(vec2 p, float layer) {
  float cw = mix(0.026, 0.038, layer);
  float x = p.x + layer * 0.013 + seedShift(7.0 + layer).x;
  float id = floor(x / cw);
  float fx = fract(x / cw);
  float h1 = hash11(id * 3.1 + layer * 91.0 + seedInt());
  float h2 = hash11(id * 5.7 + layer * 37.0 + seedInt() + 11.0);
  float centre = 1.0 - 0.65 * smoothstep(0.0, 0.5 * ar, abs(p.x));
  float h = (0.012 + mix(0.1, 0.07, layer) * pow(h1, 1.8)) * centre * u_city * (1.0 + 0.4 * step(0.93, h2));
  float w0 = 0.08 + 0.12 * h2, w1 = 0.92 - 0.1 * h1;
  float inside = step(w0, fx) * step(fx, w1) * step(hz - h, p.y);
  if (inside < 0.5 || h < 0.004) return vec4(0.0);
  vec3 col = mix(pal(0.08), pal(0.35), layer < 0.5 ? 0.55 : 0.12);
  // Lit windows on a small grid, a few of them switching on and off through the loop.
  vec2 g = vec2((fx - w0) * cw, p.y - (hz - h)) / (vec2(5.0, 7.0) * U);
  vec2 wid = floor(g), wf = fract(g);
  float win = step(0.3, wf.x) * step(wf.x, 0.75) * step(0.3, wf.y) * step(wf.y, 0.72);
  float r = hash21(wid + vec2(id * 17.0, layer * 59.0 + seedInt()));
  float lit = step(0.62, r);
  float r2 = hash21(wid + vec2(id * 29.0 + 3.0, 7.0));
  if (r2 > 0.95) lit = step(0.5, fract(r2 * 9.0 + fract(u_phase * cyc(0.3 * step(0.0001, u_speed)))));
  vec3 wc = mix(pal(1.0), pal(0.78), step(0.5, fract(r * 13.0)));
  col = mix(col, wc * (layer < 0.5 ? 0.5 : 0.95), win * lit * step(0.6 * U, g.y * 7.0 * U));
  // Neon trim along some rooftops.
  float trim = step(0.8, h2) * (1.0 - smoothstep(1.2 * U, 1.2 * U + px, abs(p.y - (hz - h))));
  col += pal(0.74) * trim * u_glow * (layer < 0.5 ? 0.5 : 1.0);
  // Blinking light on top of the tallest towers.
  return vec4(col, 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  sortPalette();
  ar = u_resolution.x / u_resolution.y;
  vec2 p = vec2((uv.x - 0.5) * ar, uv.y);
  px = 1.0 / u_resolution.y;
  U = u_unit / u_resolution.y;
  hz = u_horizon;
  RW = 1.15 * u_roadWidth;
  D = 8.0;
  kc = cyc(0.22 * u_speed);
  along = fract(u_phase * kc);                  // 0..1 of one spacing travelled
  float haze = 0.0;

  vec4 acc = vec4(0.0);
  vec3 hazeCol = pal(0.62);
  if (p.y < hz) {
    float t = clamp((hz - p.y) / hz, 0.0, 1.0);
    if (u_sky) {
      vec3 sky = mix(pal(0.58), pal(0.04), smoothstep(0.0, 0.75, pow(t, 0.7)));
      sky += hazeCol * 0.55 * exp(-(hz - p.y) / 0.05);
      acc = vec4(sky, 1.0);
    }
    float st = starField(fragCoord) * u_stars * smoothstep(0.3, 0.8, t);
    acc.rgb += vec3(0.95, 0.95, 1.0) * st;
    acc.a = max(acc.a, st);
    // The moon, with a soft halo and a few darker seas.
    if (u_moon > 0.0) {
      vec2 mc = vec2(0.24 * ar, hz * 0.4);
      float mr = 0.085 * u_moon;
      float md = length(p - mc);
      float halo = 0.45 * exp(-max(md - mr, 0.0) / (0.07 * u_glow + 0.01)) * u_glow;
      acc.rgb += pal(0.8) * halo;
      acc.a = clamp(acc.a + halo * (1.0 - acc.a), 0.0, 1.0);
      vec2 q = (p - mc) / mr;
      float seas = smoothstep(0.55, 0.75, vnoise(q * 2.3 + seedShift(3.0))) * 0.25 + 0.08 * vnoise(q * 9.0);
      vec3 moon = mix(pal(1.0), vec3(1.0, 0.97, 0.95), 0.55) * (1.0 - seas) * (0.85 + 0.15 * (1.0 - length(q)));
      acc = mix(acc, vec4(moon, 1.0), fillAA(md - mr, px));
    }
    if (u_city > 0.0) {
      vec4 back = skyline(p, 0.0);
      acc = mix(acc, back, back.a);
      vec4 front = skyline(p, 1.0);
      acc = mix(acc, front, front.a);
    }
  } else {
    // The ground: a dark plain and the wet highway, seen in perspective.
    float Z = 1.0 / max(p.y - hz, 1e-5);
    float X = p.x * Z;
    haze = smoothstep(6.0, FAR, Z);
    vec3 col = pal(0.02) * 0.55;
    float onRoad = 1.0 - smoothstep(-fwidth(X), fwidth(X), abs(X) - RW);
    vec3 asphalt = pal(0.06) * 0.6 + hazeCol * 0.3 * exp(-1.6 / Z) ;
    col = mix(col, asphalt, onRoad);
    float fx = fwidth(X), fz = fwidth(Z);
    // Neon edge lines, glowing.
    float ed = abs(abs(X) - (RW - 0.09));
    float edge = 1.0 - smoothstep(0.05 - fx, 0.05 + fx, ed);
    vec3 neon = pal(0.74);
    col = mix(col, neon * 1.25, edge);
    col += neon * u_glow * 0.5 * exp(-(ed / Z) / (5.0 * U));
    // Dashes down the middle, rushing towards the viewer.
    float dz = fract((Z + along * D) / 2.0);
    float dash = (1.0 - smoothstep(0.05 - fx, 0.05 + fx, abs(X))) * smoothstep(0.0, fz, dz) * (1.0 - smoothstep(0.5 - fz, 0.5, dz));
    col = mix(col, pal(1.0), dash * (1.0 - haze));
    // Pools of light from the street lamps.
    if (u_lamps) {
      for (int i = 0; i < 8; i++) {
        float Zl = (float(i) + 1.0 - along) * D;
        for (int sd = 0; sd < 2; sd++) {
          float side = sd == 0 ? -1.0 : 1.0;
          vec2 q = vec2(X - side * (RW - 0.2), (Z - Zl) * 0.55);
          col += pal(0.86) * 0.32 * u_glow * exp(-dot(q, q) / 0.9) * (1.0 - haze);
        }
      }
    }
    col = mix(col, hazeCol * 0.55, haze * 0.85);
    acc = vec4(col, 1.0);
  }

  // Street lamps and palms on both sides, far ones first.
  for (int i = 7; i >= 0; i--) {
    for (int sd = 0; sd < 2; sd++) {
      float side = sd == 0 ? -1.0 : 1.0;
      if (u_palms) {
        float Zp = (float(i) + 1.5 - along) * D;
        if (Zp > 0.7) {
          float s = 1.0 / Zp;
          vec2 base = vec2(side * (RW + 1.25) * s, hz + s);
          float d = palm(p, base, s, side);
          float fog = smoothstep(8.0, FAR, Zp);
          vec3 pc = mix(pal(0.0) * 0.5, hazeCol * 0.5, fog);
          acc = mix(acc, vec4(pc, 1.0), fillAA(d, px));
        }
      }
      if (u_lamps) {
        float Zl = (float(i) + 1.0 - along) * D;
        if (Zl > 0.7) {
          float s = 1.0 / Zl;
          vec2 base = vec2(side * (RW + 0.35) * s, hz + s);
          vec2 top = vec2(base.x, hz - 1.5 * s);
          vec2 head = vec2(side * (RW - 0.2) * s, hz - 1.4 * s);
          float d = min(sdTaper(p, base, top, 0.035 * s, 0.025 * s), sdTaper(p, top, head, 0.025 * s, 0.03 * s));
          float fog = smoothstep(8.0, FAR, Zl);
          acc = mix(acc, vec4(mix(pal(0.05) * 0.6, hazeCol * 0.5, fog), 1.0), fillAA(d, px));
          float hd = length(p - head);
          float light = (0.9 * exp(-hd / (0.05 * s + 2.0 * U)) + 0.35 * exp(-hd / (0.25 * s + 6.0 * U))) * u_glow * (1.0 - 0.7 * fog);
          acc.rgb += pal(0.9) * light;
          acc.a = clamp(acc.a + light * (1.0 - acc.a), 0.0, 1.0);
        }
      }
    }
  }

  // A thin bright horizon.
  float hl = exp(-abs(p.y - hz) / (2.0 * U)) * 0.4 * u_glow;
  acc.rgb += hazeCol * hl;
  acc.a = clamp(acc.a + hl * (1.0 - acc.a), 0.0, 1.0);
  vec3 col = rolloff(acc.rgb / max(acc.a, 1e-4));
  return vec4(clamp(col, 0.0, 1.0), clamp(acc.a, 0.0, 1.0));
}
`,
  }),
];
