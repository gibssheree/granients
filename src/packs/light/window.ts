import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Volumetric light: sunlight through a window into a quiet, dusty room. The view ray is marched
 * through the air, and at every step the way to the sun is traced back to the window wall: only
 * where it passes through a pane does the dust light up, so the shafts take the exact shape of the
 * window and its bars, and land on the floor as a bright copy of it. The patch on the floor bounces
 * warm light back into the room. Dust drifts through the shafts and glints.
 */
export const generators = [
  defineShader({
    id: 'light.window',
    name: 'Window light',
    params: {
      window: {
        type: 'select',
        label: 'Window',
        group: 'shape',
        default: 'panes',
        options: [
          { value: 'panes', label: 'Panes' },
          { value: 'blinds', label: 'Blinds' },
          { value: 'arch', label: 'Arched' },
        ],
        rand: ['panes', 'blinds', 'arch'],
      },
      elevation: { type: 'angle', label: 'Sun height', group: 'light', default: 34, rand: [26, 42] },
      azimuth: { type: 'angle', label: 'Sun direction', group: 'light', default: 18, rand: [5, 30] },
      dust: { type: 'float', label: 'Dust', group: 'texture', hint: 'How thick the air is with dust: thicker air shows the shafts more.', default: 0.6, min: 0.1, max: 1, rand: [0.45, 0.8] },
      sunColor: { type: 'color', label: 'Sunlight', group: 'color', default: '#ffd9a8' },
      wall: { type: 'color', label: 'Walls', group: 'color', default: '#b9aea2' },
      floorColor: { type: 'color', label: 'Floor', group: 'color', default: '#7a5638' },
      speed: { type: 'float', label: 'Drift', group: 'motion', hint: 'How fast the dust drifts through the light.', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${LIGHT}
const vec3 RMIN = vec3(-3.0, 0.0, -4.5);
const vec3 RMAX = vec3(3.0, 3.2, 2.5);
const vec2 WZ = vec2(-3.2, -0.8);   // window extent along the left wall (z)
const vec2 WY = vec2(0.9, 2.7);     // and its height

// How open the window is at a point (y, z) on the left wall, with soft edges of width w.
float opening(vec2 yz, float w) {
  float inY = smoothstep(WY.x - w, WY.x + w, yz.x) * smoothstep(WY.y + w, WY.y - w, yz.x);
  float inZ = smoothstep(WZ.x - w, WZ.x + w, yz.y) * smoothstep(WZ.y + w, WZ.y - w, yz.y);
  float o = inY * inZ;
  vec2 c = vec2(0.5 * (WY.x + WY.y), 0.5 * (WZ.x + WZ.y));
  if (u_window == 0) {
    // Three panes across, two down, with bars between.
    float bz = abs(fract((yz.y - WZ.x) / ((WZ.y - WZ.x) / 3.0) + 0.5) - 0.5) * (WZ.y - WZ.x) / 3.0;
    float by = abs(yz.x - c.x);
    o *= smoothstep(0.05 - w, 0.05 + w, bz) * smoothstep(0.05 - w, 0.05 + w, by);
  } else if (u_window == 1) {
    float slat = abs(fract((yz.x - WY.x) / 0.16) - 0.5) * 0.16;
    o *= smoothstep(0.045 - w, 0.045 + w, slat);
  } else {
    float r = 0.5 * (WZ.y - WZ.x);
    vec2 q = vec2(yz.x - (WY.y - r), yz.y - c.y);
    float arch = q.x > 0.0 ? smoothstep(r + w, r - w, length(q)) : 1.0;
    float bar = abs(yz.y - c.y);
    o *= arch * smoothstep(0.03 - w, 0.03 + w, bar) * smoothstep(0.03 - w, 0.03 + w, abs(yz.x - (WY.y - r)));
  }
  return o;
}

// Is p in sunlight? Trace toward the sun to the window wall and look through the opening.
float sunlit(vec3 p, vec3 L) {
  if (L.x > -1e-3) return 0.0;
  float t = (RMIN.x - p.x) / L.x;
  vec3 h = p + L * t;
  return opening(h.yz, 0.008 + 0.012 * t);
}

// Room surfaces: returns distance, normal and which surface (0 floor, 1 ceiling, 2 walls, 3 window).
float room(vec3 ro, vec3 rd, out vec3 n, out int kind) {
  vec3 tA = (RMIN - ro) / rd, tB = (RMAX - ro) / rd;
  vec3 tFar = max(tA, tB);
  float t = min(tFar.x, min(tFar.y, tFar.z));
  if (t == tFar.x) { n = vec3(-sign(rd.x), 0.0, 0.0); kind = 2; }
  else if (t == tFar.y) { n = vec3(0.0, -sign(rd.y), 0.0); kind = rd.y < 0.0 ? 0 : 1; }
  else { n = vec3(0.0, 0.0, -sign(rd.z)); kind = 2; }
  vec3 p = ro + rd * t;
  if (kind == 2 && n.x > 0.5 && opening(p.yz, 0.004) > 0.5) kind = 3;
  return t;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float az = u_azimuth;
  vec3 L = normalize(vec3(-cos(u_elevation) * cos(az), sin(u_elevation), -cos(u_elevation) * sin(az) * 0.9));
  vec3 sun = toLinear(u_sunColor) * 5.0;
  vec3 ro = vec3(2.1, 1.55, 2.1);
  vec3 ta = vec3(-1.3, 1.0, -2.4);
  vec2 q = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 f = normalize(ta - ro), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), up = cross(f, r);
  vec3 rd = normalize(q.x * r - q.y * up + 1.25 * f);

  vec3 n; int kind;
  float tHit = room(ro, rd, n, kind);
  vec3 p = ro + rd * tHit;

  // Where the light through the middle of the window lands: it lights the room back up.
  vec3 wc = vec3(RMIN.x, 0.5 * (WY.x + WY.y), 0.5 * (WZ.x + WZ.y));
  vec3 spot = wc - L * (wc.y / L.y);
  float spotArea = (WY.y - WY.x) * (WZ.y - WZ.x) * L.y / max(-L.x, 0.1);

  vec3 col;
  if (kind == 3) {
    // Looking out: an over-bright sky.
    col = mix(vec3(1.6, 1.7, 1.9), sun * 0.8, pow(max(dot(rd, L), 0.0), 8.0)) * 1.2;
  } else {
    vec3 alb = kind == 0 ? toLinear(u_floorColor) : toLinear(u_wall);
    if (kind == 0) {
      // Floorboards.
      float board = floor(p.x / 0.22);
      float grain = vnoise(vec2(board * 13.0, p.z * 3.0)) * 0.6 + vnoise(vec2(p.x * 60.0, p.z * 2.0)) * 0.4;
      alb *= 0.78 + 0.3 * hash11(board + 7.0) + 0.15 * grain;
      alb *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.008, abs(fract(p.x / 0.22) - 0.5) * 0.22 - 0.105));
    } else {
      alb *= 0.95 + 0.08 * vnoise(p.yz * 9.0 + p.x);
    }
    float lit = sunlit(p, L) * max(dot(n, L), 0.0);
    vec3 toPatch = spot - p;
    float dp = max(length(toPatch), 1e-3);
    float bounce = spotArea * max(dot(n, toPatch / dp), 0.0) / (1.0 + dp * dp) * 0.4;
    vec3 floorTint = emissive(u_floorColor);
    // Bounce from the sunny patch, plus a general fill from light scattered round the room.
    vec3 amb = vec3(0.1, 0.1, 0.115) + sun * floorTint * (0.12 * bounce + 0.012 * spotArea);
    // Corners are a little darker.
    float corner = smoothstep(0.0, 0.6, min(min(p.y - RMIN.y, RMAX.y - p.y) + 0.3, min(p.x - RMIN.x, RMAX.x - p.x)) );
    col = alb * (sun * lit + amb * (0.6 + 0.4 * corner));
  }

  // Dust in the air, lit where the sun reaches it.
  const int STEPS = 56;
  float dt = tHit / float(STEPS);
  float j = hash21(fragCoord);
  float cosA = dot(rd, L);
  float ph = phaseHG(cosA, 0.55) * 6.0 + 0.3;
  int cyc_ = int(cyc(0.05 * u_speed));
  // The dust noise repeats along x, and drifts by whole repeats over the loop.
  vec3 drift = vec3(float(cyc_) * fract(u_phase) * 4.0, 0.0, 0.0);
  vec3 scatter = vec3(0.0);
  float sigma = 0.03 + 0.1 * u_dust;
  float trans = 1.0;
  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + j) * dt;
    vec3 s = ro + rd * t;
    float lit = sunlit(s, L);
    if (lit > 0.001) {
      float dens = 0.7 + 0.5 * pnoise(s * 1.3 + drift, ivec3(4, 64, 64)) + 0.25 * pnoise(s * 3.1 + drift * 2.0 + 5.0, ivec3(8, 64, 64));
      dens = max(dens, 0.0);
      scatter += trans * lit * dens * ph * dt;
    }
    trans *= exp(-sigma * 0.2 * dt);
  }
  col = col * mix(1.0, trans, 0.5) + sun * scatter * sigma * 1.1;
  // A faint haze everywhere from light bouncing around the room.
  col += vec3(0.012, 0.011, 0.01) * u_dust * tHit * 0.3;

  // Glinting specks of dust: a few per cell of a screen grid, shown only where a shaft is behind them.
  vec2 g = fragCoord / (u_unit * 11.0);
  vec2 id = floor(g);
  vec2 off = hash22(id + 41.0);
  float tw = sin(TAU * (cyc(0.2 * u_speed) * u_phase + off.x));
  vec2 jiggle = 0.12 * vec2(sin(TAU * (cyc(0.05 * u_speed) * u_phase + off.y)), cos(TAU * (cyc(0.05 * u_speed) * u_phase + off.x)));
  float speck = step(0.86, hash21(id + 9.0)) * smoothstep(0.09, 0.0, length(fract(g) - 0.2 - 0.6 * off - jiggle)) * (0.5 + 0.5 * tw);
  float depth = mix(0.25, 0.95, hash21(id + 3.0)) * tHit;
  speck *= sunlit(ro + rd * depth, L);
  col += sun * speck * 0.35 * u_dust;

  col = rolloff(col * 0.85);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
