import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX } from './glsl';

/**
 * A glowing wireframe world: the camera skims a valley between wireframe mountains toward a
 * wire globe hanging over the horizon. The terrain is raymarched and its grid is drawn in world
 * space, with line widths measured against the size of a pixel so they stay crisp near and fade
 * to a soft glow far away. The landscape repeats seamlessly, so the flight loops.
 */
export const generators = [
  defineShader({
    id: 'futuristic.wireworld',
    name: 'Wire world',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#07021a', '#19e3ff', '#ff2bd6', '#ffcf3f'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      mountains: { type: 'float', label: 'Mountain height', group: 'shape', default: 1, min: 0.3, max: 1.8, rand: [0.7, 1.4] },
      valley: { type: 'float', label: 'Valley width', group: 'shape', default: 1, min: 0.4, max: 2, rand: [0.7, 1.4] },
      grid: { type: 'float', label: 'Grid size', group: 'shape', default: 1, min: 0.5, max: 2, rand: [0.8, 1.3] },
      lineWidth: { type: 'float', label: 'Line width', group: 'texture', default: 1, min: 0.4, max: 2.5, rand: [0.8, 1.5] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 1, min: 0.2, max: 2, rand: [0.7, 1.4] },
      globe: { type: 'bool', label: 'Wire globe', group: 'shape', default: true, rand: 0.75 },
      speed: { type: 'float', label: 'Flight speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
const float PERIOD = 32.0;

// Height of the wire terrain; it repeats every PERIOD units along z so the flight can loop.
float terrainH(vec2 p) {
  float th = TAU * p.y / PERIOD;
  float rr = PERIOD / TAU * 0.22;
  vec3 q = vec3(p.x * 0.22 + floor(u_seed) * 0.31, cos(th) * rr, sin(th) * rr);
  float n = 0.5 + 0.5 * gnoise(q);
  float r = 1.0 - abs(gnoise(q * 2.1 + 5.0));
  float side = smoothstep(2.2 * u_valley, 9.0 * u_valley, abs(p.x));
  return side * (n * 3.2 + r * r * 1.6) * u_mountains;
}
float map(vec3 p) { return p.y - terrainH(p.xz); }
${RAYMARCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float travel = PERIOD * fract(u_phase * cyc(0.05 * u_speed));
  vec3 ro = vec3(0.0, 1.5, -travel);
  float zoom = 1.45;
  vec3 rd = cameraRay(uv, ro, ro + vec3(0.0, -0.12, -1.0), zoom);
  float pix = 1.0 / (u_resolution.y * zoom);
  vec3 cLow = glowCol(palLin(0.35));
  vec3 cHigh = glowCol(palLin(0.7));
  vec3 cSky = glowCol(palLin(1.0));
  vec3 base = palLin(0.0);
  base *= min(1.0, 0.012 / max(luma(base), 1e-4));   // the ground and sky stay dark whatever the palette

  // sky: dark, with a glowing horizon and stars
  vec3 col = base * 0.25 + cHigh * 0.5 * exp(-max(rd.y, 0.0) * 14.0) * 0.35 + cSky * 0.25 * exp(-abs(rd.y) * 40.0);
  vec2 sc = vec2(atan(rd.x, -rd.z), rd.y) * 120.0;
  vec2 cell = floor(sc);
  float star = hash21(cell + 3.0);
  vec2 sp = fract(sc) - (vec2(hash21(cell + 7.0), hash21(cell + 11.0)) * 0.6 + 0.2);
  float tw = 0.6 + 0.4 * sin(loopAngle(0.1 * u_speed) + star * 40.0);
  col += vec3(0.9) * step(0.985, star) * smoothstep(0.08, 0.0, length(sp)) * tw * smoothstep(0.02, 0.15, rd.y);

  // wire globe floating ahead
  if (u_globe) {
    vec3 gc = ro + vec3(0.0, 5.2, -60.0);
    float gr = 7.5;
    vec2 gh = iSphere(ro, rd, gc, gr);
    if (gh.x > 0.0) {
      float spin = loopAngle(0.02 * u_speed);
      for (int s = 0; s < 2; s++) {
        float tt = s == 0 ? gh.x : gh.y;
        vec3 q = rotY(spin) * rotX(0.35) * (ro + rd * tt - gc) / gr;
        float lat = asin(clamp(q.y, -1.0, 1.0)) / PI * 12.0;
        float lon = atan(q.z, q.x) / PI * 12.0;
        vec2 g = abs(fract(vec2(lat, lon) + 0.5) - 0.5);
        float fp = tt * pix / gr * 12.0 / PI * 1.5;
        float w = 0.025 * u_lineWidth;
        float lineD = min(g.x, g.y * sqrt(max(1.0 - q.y * q.y, 0.0)));
        float core = smoothstep(w + fp, w, lineD);
        float halo = exp(-lineD / (0.12 + fp)) * 0.25;
        col += cSky * (core * 1.4 + halo * u_glow) * (s == 0 ? 1.0 : 0.3);
      }
      col += cSky * 0.04;
    }
  }

  // terrain
  float t = 0.2, hit = -1.0;
  int steps = int(clamp(110.0 * sqrt(u_quality), 70.0, 180.0));
  for (int i = 0; i < 180; i++) {
    if (i >= steps) break;
    vec3 p = ro + rd * t;
    float d = p.y - terrainH(p.xz);
    if (d < 0.002 * t) { hit = t; break; }
    t += max(0.5 * d, 0.02 + t * 0.003);
    if (t > 90.0) break;
  }
  if (hit > 0.0) {
    vec3 p = ro + rd * hit;
    vec2 e = vec2(0.02, 0.0);
    float h0 = terrainH(p.xz);
    vec3 n = normalize(vec3(h0 - terrainH(p.xz + e.xy), e.x, h0 - terrainH(p.xz + e.yx)));
    vec2 g = p.xz / u_grid;
    vec2 gd = abs(fract(g + 0.5) - 0.5) * u_grid;
    float facing = max(abs(dot(n, rd)), 0.12);
    float fp = hit * pix / facing;
    float w = 0.018 * u_lineWidth;
    float dl = min(gd.x, gd.y);
    float fade = 1.0 - smoothstep(0.1 * u_grid, 0.45 * u_grid, fp);
    float core = smoothstep(w + fp, w, dl) * fade;
    float halo = exp(-dl / (0.08 * u_grid + fp)) * 0.35 * fade;
    float avg = (w * 2.0 + 0.1) / u_grid;
    float hn = clamp(h0 / (4.0 * u_mountains + 0.01), 0.0, 1.0);
    vec3 lc = mix(cLow, cHigh, smoothstep(0.05, 0.8, hn));
    vec3 fill = base * 0.4 + lc * 0.02;
    vec3 tc = fill + lc * (core * 1.6 + halo * u_glow + avg * (1.0 - fade) * 0.9);
    float fog = smoothstep(25.0, 85.0, hit);
    col = mix(tc, col + cHigh * 0.05, fog);
  }
  return finish(col, fragCoord);
}
`,
  }),
];
