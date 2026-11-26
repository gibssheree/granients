import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * A star with its planets, seen from above the plane of their orbits. Each planet is a sphere lit
 * by the star, so it shows a day side and a night side with a soft terminator and a thin bright
 * atmosphere. Gas giants have bands, rocky worlds have continents and ice caps, one giant wears a
 * ring that the planet shadows, and some planets have moons. Inner planets orbit faster; every
 * orbit is a whole number of turns per loop, so the system loops exactly.
 */
export const generators = [
  defineShader({
    id: 'nature.planets',
    name: 'Planetary system',
    palette: { mode: 'discrete', min: 3, max: 8, default: ['#c97b4a', '#e8c79a', '#5b8fd8', '#7fc7a0', '#d9a066', '#9fb7e8'], moods: ['warm', 'cool', 'soft', 'vivid'] },
    params: {
      starColor: { type: 'color', label: 'Star', group: 'color', default: '#ffcf7a' },
      planets: { type: 'int', label: 'Planets', group: 'shape', default: 5, min: 2, max: 7, rand: [4, 6] },
      tilt: { type: 'float', label: 'View height', group: 'shape', hint: 'Looking along the orbits at 0, straight down on them at 1.', default: 0.35, min: 0.05, max: 0.9, rand: [0.22, 0.5] },
      sizes: { type: 'float', label: 'Planet size', group: 'shape', default: 1, min: 0.5, max: 1.8, rand: [0.8, 1.3] },
      rings: { type: 'bool', label: 'Ringed giant', group: 'shape', default: true, rand: 0.75 },
      orbits: { type: 'float', label: 'Orbit lines', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.15, 0.6] },
      glow: { type: 'float', label: 'Star glow', group: 'light', default: 0.7, min: 0.2, max: 1.5, rand: [0.5, 1] },
      speed: { type: 'float', label: 'Orbit speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${NATURE}
const int MAXP = 7;
float g_starR;

float orbitRadius(int i) { return 1.0 + float(i) * 0.62 + 0.18 * hash11(float(i) * 3.0 + seedInt()); }
float planetRadius(int i) {
  float h = hash11(float(i) * 7.0 + 2.0 + seedInt());
  float giant = max(step(0.5, hash11(float(i) * 5.0 + 11.0 + seedInt())) * step(1.5, float(i)), i == u_planets - 1 ? 1.0 : 0.0);
  return (0.07 + 0.06 * h + giant * (0.1 + 0.06 * h)) * u_sizes;
}
// Whole turns per loop: inner planets more, as Kepler's third law asks.
float turnsOf(int i) {
  float k = pow(orbitRadius(MAXP - 1) / orbitRadius(i), 1.5);
  return u_speed <= 0.0 ? 0.0 : max(1.0, floor(k * u_speed * u_duration * 0.06 + 0.5));
}
vec3 planetPos(int i) {
  // fract() of a whole number of turns is exactly 0 at the end of the loop, so it matches the start.
  float a = TAU * hash11(float(i) * 13.0 + seedInt()) + TAU * fract(turnsOf(i) * u_phase);
  return orbitRadius(i) * vec3(cos(a), 0.0, sin(a));
}
float g_px;   // one pixel as an angle

// Ray against a sphere with a soft, anti-aliased edge: distance to the surface (or to the
// silhouette for edge pixels), or -1. 'cover' is how much of the pixel the sphere covers.
float hitSoft(vec3 ro, vec3 rd, vec3 c, float r, out float cover) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float dmiss = sqrt(max(dot(oc, oc) - b * b, 0.0));
  float w = max(-b, 1e-3) * g_px;
  cover = clamp((r - dmiss) / w + 0.5, 0.0, 1.0);
  if (cover <= 0.0 || b >= 0.0) { cover = 0.0; return -1.0; }
  float rr = max(r, dmiss + 1e-5);
  return -b - sqrt(max(rr * rr - dmiss * dmiss, 0.0));
}

// Ray against a sphere: distance to the near hit, or -1.
float hitSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return -1.0;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : -1.0;
}

vec3 pcol(int i) { return toLinear(u_colors[i % max(u_colorCount, 1)]); }

// Surface colour of planet i at a direction n from its centre (in the planet's own spinning frame).
vec3 surface(int i, vec3 n, float giant) {
  float s = float(i) * 17.0 + seedInt();
  vec3 a = pcol(i), b = pcol(i + 1);
  if (giant > 0.5) {
    float lat = n.y;
    float bands = sin(lat * (14.0 + 8.0 * hash11(s)) + 2.0 * fbm(n * 3.0 + s, 3));
    vec3 c = mix(a, mix(a, b, 0.5) * 1.15, smoothstep(-0.3, 0.3, bands));
    c *= 0.85 + 0.3 * fbm(vec3(n.x * 2.0, lat * 25.0, n.z * 2.0 + s), 3);
    return c;
  }
  float land = fbm(vec3(n * 2.2 + s), 5);
  vec3 sea = mix(a, b, 0.3) * 0.55;
  vec3 ground = mix(b, a * 0.8, smoothstep(0.0, 0.35, land)) * (0.8 + 0.4 * fbm(n * 8.0 + s, 3));
  vec3 c = mix(sea, ground, smoothstep(-0.02, 0.04, land));
  float ice = smoothstep(0.72, 0.8, abs(n.y) + 0.06 * land);
  return mix(c, vec3(0.85, 0.88, 0.92), ice);
}

float starsAt(vec2 fc) {
  vec2 g = fc / (u_unit * 11.0);
  vec2 id = floor(g);
  vec2 r = hash22(id + seedInt());
  float keep = step(0.9, hash21(id + 17.0));
  float d = length(fract(g) - 0.2 - 0.6 * r) * 11.0;
  return keep * exp(-d * d * 0.8) * (0.1 + 0.9 * r.y * r.y);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_starR = 0.42;
  g_px = 1.0 / (1.9 * u_resolution.y);
  float elev = mix(0.06, 1.35, u_tilt);
  float dist = 10.5;
  vec3 ro = vec3(0.0, sin(elev), -cos(elev)) * dist;
  vec3 ta = vec3(0.0, 0.0, 0.35);
  vec2 sp = (uv - 0.5) * aspect();
  sp.y = -sp.y;
  vec3 fw = normalize(ta - ro);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(sp.x * rt + sp.y * up + 1.9 * fw);

  vec3 sc = toLinear(u_starColor);
  vec3 col = vec3(0.004, 0.005, 0.01) + vec3(0.8, 0.85, 1.0) * starsAt(fragCoord) * 0.6;

  // Nearest planet along the ray, and the star.
  float tBest = 1e9, cover = 0.0;
  int hitI = -1;
  for (int i = 0; i < MAXP; i++) {
    if (i >= u_planets) break;
    float cv;
    float t = hitSoft(ro, rd, planetPos(i), planetRadius(i), cv);
    if (t > 0.0 && t < tBest) { tBest = t; hitI = i; cover = cv; }
  }
  float coverS;
  float tStar = hitSoft(ro, rd, vec3(0.0), g_starR, coverS);
  bool planetFirst = hitI >= 0 && (tStar < 0.0 || tBest < tStar);

  // Orbit lines, where the ray crosses the plane of the orbits.
  float tPlane = -ro.y / rd.y;
  if (tPlane > 0.0 && u_orbits > 0.0) {
    vec3 q = ro + rd * tPlane;
    float r = length(q.xz);
    float w = tPlane * 1.3 * u_unit / u_resolution.y;
    float lines = 0.0;
    for (int i = 0; i < MAXP; i++) {
      if (i >= u_planets) break;
      lines += exp(-pow((r - orbitRadius(i)) / w, 2.0));
    }
    float behindStar = tStar > 0.0 && tStar < tPlane ? coverS : 0.0;
    col += sc * lines * 0.12 * u_orbits * smoothstep(g_starR, g_starR * 2.0, r) * (1.0 - behindStar);
  }

  // The star: limb-darkened and mottled.
  if (tStar > 0.0) {
    vec3 p = ro + rd * tStar;
    vec3 n = normalize(p);
    float mu = max(dot(n, -rd), 0.0);
    float gran = fbm(vec3(n * 9.0 + seedInt()), 4);
    float spots = loopNoise(n.xz * 14.0 + n.y * 3.0, 0.03 * u_duration * u_speed);
    vec3 c = sc * (0.55 + 0.45 * pow(mu, 0.6)) * (1.6 + 0.25 * gran + 0.1 * spots) * 2.0;
    col = mix(col, c, coverS);
  }

  // Its glow.
  float tc = max(dot(-ro, rd), 0.0);
  float miss = length(ro + rd * tc);
  float glow = g_starR * g_starR / (miss * miss + 0.02) * 0.07 + exp(-max(miss - g_starR, 0.0) * 3.0) * 0.25;
  col += sc * glow * u_glow;

  if (planetFirst) {
    vec3 c = planetPos(hitI);
    float pr = planetRadius(hitI);
    vec3 p = ro + rd * tBest;
    vec3 n = normalize(p - c);
    vec3 L = normalize(-p);
    float giant = step(0.135 * u_sizes, pr);
    // Spin the surface pattern in whole turns per loop.
    float spin = TAU * fract((u_speed <= 0.0 ? 0.0 : max(1.0, floor(u_speed * u_duration * 0.15 + 0.5))) * u_phase);
    vec3 ns = vec3(cos(spin) * n.x - sin(spin) * n.z, n.y, sin(spin) * n.x + cos(spin) * n.z);
    vec3 albedo = surface(hitI, ns, giant);
    float ndl = dot(n, L);
    float day = smoothstep(-0.12, 0.25, ndl);
    // Shadow of the ring on a ringed giant.
    if (u_rings && giant > 0.5 && hitI == u_planets - 1) {
      float tr = -p.y / L.y;
      vec3 rq = p + L * tr - c;
      float rr = length(rq.xz) / pr;
      if (tr > 0.0 && rr > 1.35 && rr < 2.25) day *= 0.35;
    }
    vec3 lit = albedo * sc * (day * (0.15 + 1.1 * max(ndl, 0.0)) + 0.012);
    // Thin atmosphere on the edge, brightest on the day side.
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    lit += mix(pcol(hitI + 2), vec3(0.6, 0.8, 1.0), 0.5) * rim * smoothstep(-0.2, 0.5, ndl) * 0.6;
    col = mix(col, lit, cover);
  }

  // The ring of the outermost giant, where it is not hidden by the planet or the star.
  if (u_rings) {
    int gi = u_planets - 1;
    float pr = planetRadius(gi);
    if (pr > 0.135 * u_sizes) {
      vec3 c = planetPos(gi);
      float tr = (c.y - ro.y) / rd.y;
      vec3 rq = ro + rd * tr;
      float rr = length((rq - c).xz) / pr;
      float hide = 0.0;
      if (planetFirst && tBest < tr) hide = cover;
      if (tStar > 0.0 && tStar < tr) hide = max(hide, coverS);
      if (tr > 0.0 && rr > 1.3 && rr < 2.3) {
        float bands = 0.55 + 0.45 * sin(rr * 40.0 + 3.0 * sin(rr * 9.0));
        float gap = smoothstep(0.0, 0.03, abs(rr - 1.85) - 0.03);
        float a = bands * gap * smoothstep(1.35, 1.42, rr) * smoothstep(2.25, 2.15, rr) * 0.8 * (1.0 - hide);
        // The planet's shadow falls across the ring behind it.
        float cv;
        float sh = hitSoft(rq, normalize(-rq), c, pr, cv) > 0.0 ? 1.0 - 0.85 * cv : 1.0;
        vec3 rc = mix(pcol(gi), vec3(0.9, 0.85, 0.75), 0.5) * sc * (0.35 + 0.65 * sh);
        col = mix(col, rc, a);
      }
    }
  }

  col = softClip(col, 0.8);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
