import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * An emission nebula in the false colours of a space-telescope picture. Glowing gas is folded
 * noise warped by more noise; a cluster of hot young stars lights it, so the gas nearest the
 * cluster glows in the hotter colours and dark dust filaments are rim-lit on the side that faces
 * it. Bright stars carry four-point diffraction spikes. The gas billows slowly and loops exactly.
 */
export const generators = [
  defineShader({
    id: 'nature.nebula',
    name: 'Nebula',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#5a0f2e', '#c8325a', '#f08a4b', '#7fd6c8', '#e8fbff'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Space', group: 'color', default: '#03040a' },
      light: { type: 'point', label: 'Star cluster', group: 'light', hint: 'The young stars that light the gas. Drag it on the canvas.', default: [0.58, 0.42], rand: { x: [0.3, 0.7], y: [0.3, 0.65] } },
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.4, max: 2.5, rand: [0.75, 1.4] },
      turbulence: { type: 'float', label: 'Turbulence', group: 'distort', hint: 'How much the gas is twisted into wisps.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.8, 1.3] },
      dust: { type: 'float', label: 'Dark dust', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      stars: { type: 'float', label: 'Stars', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      speed: { type: 'float', label: 'Billowing', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
${NATURE}
float g_flip;
float g_travel;
vec3 pal(float t) { return toLinear(ramp(mix(t, 1.0 - t, g_flip))); }

// Gas density (0..1) and the large-scale warp that shaped it.
float gasAt(vec2 p, out float fil) {
  vec2 s = vec2(seedInt() * 0.13, seedInt() * 0.29);
  vec2 q = vec2(loopFbm(p * 0.6 + s, g_travel, 4), loopFbm(p * 0.6 + s + vec2(5.2, 1.3), g_travel, 4));
  vec2 w = p + (0.35 + 0.9 * u_turbulence) * q;
  float body = loopFbm(w + s, g_travel * 0.6, 6);
  // Thin glowing threads where the noise crosses zero.
  float thread = 1.0 - abs(loopFbm(w * 1.7 + vec2(3.1, 7.4), g_travel * 0.5, 5));
  fil = pow(thread, 8.0);
  // The cloud is patchy on the largest scale, leaving open sky between the clumps.
  float mass = smoothstep(-0.3, 0.45, fbm(vec3(p * 0.4 + s, 2.0), 3));
  return clamp((body * 0.5 + 0.5) * mass * 1.3, 0.0, 1.0);
}

float dustAt(vec2 p) {
  float d = 1.0 - abs(fbm(vec3(p * 1.1 + 31.0, seedInt() * 0.37), 5));
  return smoothstep(0.62, 0.98, d) * smoothstep(0.0, 0.5, fbm(vec3(p * 0.45 - 7.0, seedInt()), 3));
}

float stars(vec2 fc, float cellPx, float density, float salt, out float bright) {
  vec2 g = fc / (u_unit * cellPx);
  vec2 id = floor(g);
  vec2 r = hash22(id + salt + seedInt());
  float keep = step(1.0 - density, hash21(id + salt * 3.0 + 17.0));
  vec2 dv = (fract(g) - 0.25 - 0.5 * r) * cellPx;
  float d2 = dot(dv, dv);
  bright = keep * r.y;
  return keep * exp(-d2 * 0.8) * (0.2 + 0.8 * r.y * r.y);
}

// One bright star with a halo and four diffraction spikes. 'dv' is in thousandths of the short side.
float spiky(vec2 dv, float size) {
  float d = length(dv);
  float core = exp(-d * d / (size * size * 0.5));
  float halo = exp(-d / (size * 3.0)) * 0.25;
  vec2 a = abs(dv);
  float spikes = (exp(-a.x / (size * 0.12)) * exp(-a.y / (size * 9.0)) + exp(-a.y / (size * 0.12)) * exp(-a.x / (size * 9.0))) * 0.6;
  return core + halo + spikes;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_flip = step(luma(ramp(1.0)) + 0.02, luma(ramp(0.0)));
  g_travel = 0.06 * u_speed * u_duration;
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp * 1.6 / u_scale;
  vec2 lp = (u_light - 0.5) * asp * 1.6 / u_scale;

  float fil;
  float g = gasAt(p, fil);
  float toLight = length(p - lp);
  // Starlight blows a cavity in the gas around the cluster; its walls glow brightest.
  float ragged = fbm(vec3(p * 1.6, seedInt() + 5.0), 4);
  float cavity = smoothstep(0.1, 0.55, toLight + 0.3 * ragged);
  float density = pow(g, 1.4) * cavity;
  float lit = exp(-toLight * 0.8) * 2.4 + 0.08;

  // Light adds up from separate glowing gases: red hydrogen everywhere, gold threads, and blue-green
  // oxygen only where the cluster's light is strong. Adding them keeps the colours clean.
  float heat = clamp(exp(-toLight * 1.3) * 1.3, 0.0, 1.0);
  float dd = density * density;
  vec3 col = pal(0.22) * dd * 1.9 * lit;
  col += pal(0.5) * fil * density * 0.7 * lit;
  col += pal(0.75) * dd * heat * heat * 2.2 * lit;
  col += pal(1.0) * fil * density * heat * heat * lit * 0.9;
  col *= u_glow;
  // A faint, wide glow behind everything.
  col += pal(0.12) * g * 0.05 * u_glow;

  // Dark dust: soft-edged lanes that block the glow and the stars behind them.
  float du = dustAt(p);
  float T = exp(-du * 4.0 * u_dust);
  col *= T;

  // The cluster itself.
  vec2 lc = (uv - u_light) * u_resolution / u_unit;
  float cluster = 0.0;
  for (int i = 0; i < 7; i++) {
    float f = float(i);
    vec2 off = (hash22(vec2(f, seedInt() + 4.0)) - 0.5) * 70.0 * vec2(1.0, 0.8);
    cluster += spiky(lc - off, 1.6 + 2.4 * hash11(f + 9.0 + seedInt())) * (0.4 + 0.6 * hash11(f + 3.0));
  }
  col += mix(pal(1.0), vec3(1.0), 0.5) * cluster * 0.9;
  col += pal(0.9) * exp(-length(lc) / 90.0) * 0.12 * u_glow;

  // Field stars: many faint ones, a few bright ones with spikes, partly hidden by dust.
  float b;
  float st = stars(fragCoord, 7.0, 0.12, 0.0, b);
  vec3 sc = starTint(hash21(floor(fragCoord / (u_unit * 7.0)) + 5.0));
  col += sc * st * u_stars * 0.8 * mix(1.0, T, 0.6);
  vec2 cellB = floor(fragCoord / (u_unit * 140.0));
  vec2 hb = hash22(cellB + seedInt() * 3.0 + 77.0);
  if (hash21(cellB + 19.0) > 0.55) {
    vec2 cpos = (cellB + 0.2 + 0.6 * hb) * u_unit * 140.0;
    vec2 dv = (fragCoord - cpos) / u_unit;
    float twinkle = 0.85 + 0.15 * sin(TAU * cyc(0.3 * u_speed) * u_phase + hb.x * TAU);
    col += starTint(hb.y) * spiky(dv, 1.2 + 2.0 * hb.y * hb.y) * u_stars * twinkle * mix(1.0, T, 0.4);
  }

  col = max(vibrance(col, 1.3), 0.0);
  col += toLinear(u_background);
  col = softClip(col, 0.78);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
