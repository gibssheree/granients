import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from '../retro/shared';

/**
 * A cyberpunk megacity at night: four depths of towers fading into violet smog, thousands of lit
 * windows, vertical neon signs of glyph blocks that stutter, a glowing billboard, flying traffic
 * streaking between the towers, and slanting rain. Every motion makes whole cycles, so it loops.
 */
export const generators = [
  defineShader({
    id: 'directions.megacity',
    name: 'Neon megacity',
    palette: { mode: 'discrete', min: 4, max: 6, default: ['#07040f', '#3b1052', '#ff2a6d', '#05d9e8', '#f9c80e'], moods: ['vivid', 'dark', 'cool'] },
    params: {
      density: { type: 'float', label: 'Tower height', group: 'shape', default: 1, min: 0.5, max: 1.4, rand: [0.85, 1.15] },
      windows: { type: 'float', label: 'Lit windows', group: 'light', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
      signs: { type: 'float', label: 'Neon signs', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      haze: { type: 'float', label: 'Smog', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      rain: { type: 'float', label: 'Rain', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.3, 0.9] },
      traffic: { type: 'int', label: 'Flying traffic', group: 'shape', default: 7, min: 0, max: 14, rand: [4, 10] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

vec3 neon(float k) {
  int n = max(1, u_colorCount - 2);
  int i = int(mod(floor(k * 7.0), float(n)));
  return u_colors[2 + i];
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float ar = u_resolution.x / u_resolution.y;
  vec2 p = vec2(uv.x * ar, uv.y);
  float px = 1.0 / u_resolution.y;
  float sd = seedInt();
  // A flicker clock that ticks six times a second and comes round exactly at the loop point.
  float ticks = max(1.0, floor(u_duration * 6.0 + 0.5));
  float step6 = floor(fract(u_phase) * ticks) * step(0.0001, u_speed);
  vec3 skyTop = u_colors[0];
  vec3 smog = u_colors[1];

  // Sky: near-black above, violet smog and a pink city glow towards the street.
  vec3 col = mix(skyTop, smog * 1.15, pow(uv.y, 1.6));
  col += u_colors[2] * 0.22 * exp(-abs(uv.y - 0.8) / 0.18) * u_haze;

  for (int L = 0; L < 4; L++) {
    float depth = float(L) / 3.0;
    float cw = mix(0.05, 0.16, depth);
    float xo = p.x / cw + float(L) * 17.31 + hash11(sd + float(L)) * 40.0;
    float id = floor(xo);
    float fx = fract(xo);
    float h1 = hash11(id * 1.37 + float(L) * 31.0 + sd * 3.1);
    float h2 = hash11(id * 2.11 + float(L) * 7.0 + sd * 1.7);
    float h3 = hash11(id * 3.71 + float(L) * 13.0 + sd * 2.3);
    float top = mix(0.1, 0.42, depth) + (1.0 - h1) * mix(0.42, 0.4, depth);
    top = 1.0 - (1.0 - top) * u_density;
    float g0 = 0.03 + 0.1 * h2;
    float g1 = 0.03 + 0.1 * h3;
    float ex = 0.5 * px / cw;
    float inside = smoothstep(g0 - ex, g0 + ex, fx) * (1.0 - smoothstep(1.0 - g1 - ex, 1.0 - g1 + ex, fx)) * smoothstep(top - px, top + px, uv.y);
    if (inside <= 0.0) continue;

    vec3 body = mix(smog * 0.55, skyTop * 0.6, depth);
    // Windows on a grid measured in the tower's own width.
    float pitch = cw * mix(0.11, 0.075, depth);
    vec2 wq = vec2((fx - g0) * cw, uv.y - top) / vec2(pitch, pitch * 1.35);
    vec2 wc = floor(wq);
    vec2 wf = fract(wq);
    float lit = step(1.0 - u_windows, hash21(wc + vec2(id * 7.0, float(L) * 3.0) + sd));
    float flick = step(0.04, hash21(wc + vec2(step6, id)));
    float pane = smoothstep(0.22, 0.3, wf.x) * (1.0 - smoothstep(0.7, 0.78, wf.x)) * smoothstep(0.25, 0.33, wf.y) * (1.0 - smoothstep(0.67, 0.75, wf.y));
    float wk = hash21(wc * 1.7 + id);
    vec3 wcol = wk < 0.55 ? vec3(1.0, 0.82, 0.58) : neon(wk);
    float wb = mix(0.16, 0.85, depth * depth) * (0.6 + 0.4 * hash21(wc + 9.0));
    vec3 c = body + wcol * pane * lit * flick * wb;

    // Vertical neon sign made of glyph blocks, on the nearer towers.
    if (L >= 1 && h2 > 1.0 - u_signs * 0.75) {
      float sx0 = g0 + 0.05 + 0.4 * h1 * (1.0 - g0 - g1 - 0.3);
      float sw = (0.016 + 0.012 * h3) * (0.6 + 0.6 * depth) / cw;
      float sy0 = top + 0.02 + 0.06 * h3;
      float sh = 0.1 + 0.22 * h1;
      vec2 sq = vec2((fx - sx0) / sw, (uv.y - sy0) / sh);
      vec3 nc = neon(h3 + 0.3);
      float on = step(0.12, hash11(step6 * 0.37 + id + float(L)));
      if (sq.x > 0.0 && sq.x < 1.0 && sq.y > 0.0 && sq.y < 1.0) {
        float rows = floor(sh / (sw * cw) * 2.0);
        vec2 gq = vec2(sq.x * 2.0, sq.y * max(3.0, rows));
        float glyph = step(0.42, hash21(floor(gq) + id * 5.0 + sd));
        vec2 gf = fract(gq);
        float block = smoothstep(0.08, 0.18, gf.x) * (1.0 - smoothstep(0.82, 0.92, gf.x)) * smoothstep(0.08, 0.18, gf.y) * (1.0 - smoothstep(0.82, 0.92, gf.y));
        c = mix(c, nc * 0.18, 0.85);
        c += nc * glyph * block * 1.4 * on;
      }
      // Halo around the sign within the tower.
      float dx = max(max(sx0 - fx, fx - sx0 - sw), 0.0) * cw;
      float dy = max(max(sy0 - uv.y, uv.y - sy0 - sh), 0.0);
      c += nc * 0.35 * on * exp(-length(vec2(dx, dy)) / 0.025);
    }

    // A wide billboard on some of the middle towers.
    if (L == 2 && h3 > 0.7) {
      float by0 = top + 0.04;
      float bh = cw * 0.45;
      if (fx > g0 + 0.08 && fx < 1.0 - g1 - 0.08 && uv.y > by0 && uv.y < by0 + bh) {
        float bx = (fx - g0 - 0.08) / (1.0 - g0 - g1 - 0.16);
        float by = (uv.y - by0) / bh;
        vec3 a = neon(h1);
        vec3 b = neon(h1 + 0.4);
        float sweep = fract(bx - u_phase * cyc(0.2 * u_speed));
        vec3 bill = mix(a, b, smoothstep(0.2, 0.8, by + 0.2 * sin(bx * 9.0))) * (0.55 + 0.45 * (1.0 - smoothstep(0.0, 0.1, abs(sweep - 0.5) - 0.02)));
        bill *= 0.75 + 0.25 * step(0.5, fract(by * 22.0));
        c = bill;
      }
    }

    // Red warning light on the roof.
    float blink = step(0.5, fract(u_phase * cyc(0.5 * u_speed) + h1));
    float rl = exp(-length(vec2((fx - 0.5) * cw, uv.y - top + 0.006)) / (0.004 + 0.003 * depth));
    c += vec3(1.0, 0.15, 0.1) * rl * blink * step(0.6, h3);

    // Smog thickens with distance.
    c = mix(c, smog * 1.1 + u_colors[2] * 0.08, (1.0 - depth) * u_haze * 0.55);
    col = mix(col, c, inside);
  }

  // Flying traffic: bright heads with long fading tails.
  for (int i = 0; i < 14; i++) {
    if (i >= u_traffic) break;
    float fi = float(i);
    float hy = 0.18 + 0.5 * hash11(fi * 3.1 + sd);
    float dir = hash11(fi * 5.7 + sd) < 0.5 ? -1.0 : 1.0;
    float k = cyc((0.08 + 0.1 * hash11(fi * 1.3 + sd)) * u_speed);
    float x = (fract(hash11(fi * 9.1 + sd) + dir * u_phase * k) * 1.4 - 0.2) * ar;
    vec2 d = p - vec2(x, hy);
    float along = d.x * dir;
    float tail = (1.0 - smoothstep(0.0, 0.18, -along)) * step(along, 0.0) * exp(-abs(d.y) / 0.0016);
    float head = exp(-length(d) / 0.0035);
    vec3 tc = hash11(fi + 2.0) < 0.5 ? vec3(1.0, 0.9, 0.8) : neon(hash11(fi * 4.0));
    col += tc * (head * 1.2 + tail * 0.5);
  }

  // Rain: fine slanted streaks that fall a whole number of cells per loop.
  vec2 r = vec2(p.x + p.y * 0.18, p.y);
  float fall = u_phase * cyc(0.6 * u_speed);
  vec2 rq = vec2(r.x * 140.0, r.y * 9.0 - fall * 9.0);
  vec2 rc = floor(rq);
  vec2 rf = fract(rq);
  // Row ids wrap every nine rows, so after falling a whole number of screens the rain is the same.
  float drop = step(0.82, hash21(vec2(rc.x, mod(rc.y, 9.0)) + sd)) * (1.0 - smoothstep(0.0, 0.35, abs(rf.x - 0.5))) * smoothstep(0.0, 0.3, rf.y) * (1.0 - smoothstep(0.6, 1.0, rf.y));
  col += vec3(0.6, 0.75, 1.0) * drop * 0.22 * u_rain;

  // Wet street glow.
  col += u_colors[2] * 0.35 * exp(-(1.0 - uv.y) / 0.05) + u_colors[3] * 0.12 * exp(-(1.0 - uv.y) / 0.12);
  return vec4(rolloff(col), 1.0);
}
`,
  }),
];
