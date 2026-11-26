import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Caustics: sunlight focused through glass balls onto a table. For every point of the table, rays
 * from the sun are traced through each ball in the plane that contains that point, bent by Snell's
 * law at both surfaces (separately for red, green and blue, so the edges split into colour), and
 * where they land their energy is spread out; where the landing points bunch up the light piles
 * into the bright focus and rings of a ball lens. The balls themselves refract and reflect the scene.
 */
export const generators = [
  defineShader({
    id: 'light.caustics',
    name: 'Caustics',
    params: {
      balls: { type: 'int', label: 'Glass balls', group: 'shape', default: 3, min: 1, max: 3, rand: [2, 3], animatable: false },
      ior: { type: 'float', label: 'Glass strength', group: 'distort', hint: 'How strongly the glass bends light: 1.33 is water, 1.5 glass, higher is crystal.', default: 1.5, min: 1.25, max: 1.8, rand: [1.42, 1.62] },
      dispersion: { type: 'float', label: 'Rainbow fringes', group: 'color', hint: 'How differently the glass bends each colour.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      tint: { type: 'color', label: 'Glass tint', group: 'color', default: '#c9ecff' },
      table: { type: 'color', label: 'Table', group: 'color', default: '#d9c2a3' },
      elevation: { type: 'angle', label: 'Sun height', group: 'light', default: 42, rand: [34, 55] },
      brightness: { type: 'float', label: 'Sunlight', group: 'light', default: 1, min: 0.4, max: 2, rand: [0.8, 1.2] },
      speed: { type: 'float', label: 'Sun movement', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${LIGHT}
vec4 ball(int i) {
  float s = floor(u_seed);
  vec2 j = (vec2(hash11(float(i) * 3.0 + s), hash11(float(i) * 7.0 + s + 2.0)) - 0.5) * 0.3;
  if (i == 0) return vec4(-0.75 + j.x, 0.0, 0.1 + j.y, 0.62);
  if (i == 1) return vec4(0.85 + j.x, 0.0, -0.35 + j.y, 0.46);
  return vec4(0.25 + j.x, 0.0, 0.95 + j.y, 0.3);
}
vec3 ballC(vec4 b) { return vec3(b.x, b.w, b.z); }

float sphereHit(vec3 ro, vec3 rd, vec3 c, float r, out float t1) {
  vec3 oc = ro - c;
  float b = dot(oc, rd), q = dot(oc, oc) - r * r;
  float h = b * b - q;
  if (h < 0.0) { t1 = -1.0; return -1.0; }
  h = sqrt(h);
  t1 = -b + h;
  return -b - h;
}
float schlick(float c, float n) { float f0 = (n - 1.0) / (n + 1.0); f0 *= f0; return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }

// Light from the sun focused by ball (c, a) onto table point X, for glass of index n. Returns
// irradiance relative to full sun on a surface facing it.
float causticAt(vec3 X, vec3 c, float a, vec3 D, float n, float h, float absorb) {
  vec3 rel = X - c;
  vec3 perp = rel - D * dot(rel, D);
  float bx = length(perp);
  if (bx > 2.2 * a || dot(rel, D) < 0.0) return 0.0;
  vec3 e = bx > 1e-5 ? perp / bx : normalize(cross(D, vec3(1.0, 0.0, 0.0)));
  // More rays at higher quality settings.
  int N = int(clamp(44.0 * sqrt(u_quality), 28.0, 64.0));
  float sum = 0.0;
  float pb = 0.0, pr = 0.0, pw = 0.0;
  bool havePrev = false;
  for (int k = 0; k <= 64; k++) {
    if (k > N) break;
    float r = a * (-0.995 + 1.99 * float(k) / float(N));
    // In the plane: x along e, y along the light. The ray enters at x = r.
    vec2 P1 = vec2(r, -sqrt(max(a * a - r * r, 0.0)));
    vec2 n1 = P1 / a;
    vec2 T1 = refract(vec2(0.0, 1.0), n1, 1.0 / n);
    float chord = -2.0 * dot(P1, T1);
    vec2 P2 = P1 + T1 * chord;
    vec2 T2 = refract(T1, -P2 / a, n);
    bool ok = dot(T2, T2) > 0.5;
    float beta = 0.0, w = 0.0;
    if (ok) {
      // Where it lands on the table (y = 0 in the world).
      float y0 = c.y + e.y * P2.x + D.y * P2.y;
      float dy = e.y * T2.x + D.y * T2.y;
      ok = dy < -1e-4;
      if (ok) {
        float t = -y0 / dy;
        beta = P2.x + T2.x * t;
        float tr = (1.0 - schlick(-n1.y, n)) * (1.0 - schlick(dot(T1, P2 / a), n));
        w = tr * exp(-absorb * chord);
      }
    }
    if (ok && havePrev) {
      // The light between two neighbouring rays is spread evenly between where they land.
      // Read through a window at least as wide as the segment, so its ends never show as hard lines.
      float b0 = min(pb, beta), b1 = max(pb, beta);
      float hw = max(h, 0.8 * (b1 - b0));
      float overlap = max(0.0, min(b1, bx + hw) - max(b0, bx - hw));
      float flux = abs(0.5 * (pr + r)) * (a * 1.99 / float(N)) * 0.5 * (pw + w);
      sum += flux * overlap / (max(b1 - b0, 1e-5) * 2.0 * hw);
    }
    havePrev = ok;
    pb = beta; pr = r; pw = w;
  }
  return sum / max(bx, 2.0 * h);
}

// The table in sunlight: direct light outside the balls' shadows, focused light inside them.
vec3 tableLight(vec3 X, vec3 L, float h, bool withCaustics) {
  vec3 D = -L;
  vec3 ior = vec3(u_ior) + vec3(-1.0, 0.0, 1.0) * 0.03 * u_dispersion;
  vec3 absorb = (1.0 - toLinear(u_tint)) * 1.2;
  float vis = 1.0;
  vec3 caus = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    if (i >= u_balls) break;
    vec4 b = ball(i);
    vec3 c = ballC(b);
    // Shadow: does the way to the sun pass through the ball? (Soft by the sun's size.)
    vec3 oc = c - X;
    float along = dot(oc, L);
    float miss = length(oc - L * along);
    float pen = 0.004 + 0.012 * max(along, 0.0);
    vis *= along > 0.0 ? smoothstep(b.w - pen, b.w + pen, miss) : 1.0;
    if (!withCaustics) continue;
    if (u_dispersion < 0.01 && absorb.r == absorb.g && absorb.g == absorb.b) caus += vec3(causticAt(X, c, b.w, D, ior.g, h, absorb.g));
    else for (int ch = 0; ch < 3; ch++) caus[ch] += causticAt(X, c, b.w, D, ior[ch], h, absorb[ch]);
  }
  return (vec3(vis) + caus) * max(L.y, 0.0);
}

vec3 sky(vec3 d, vec3 L) {
  vec3 col = mix(vec3(0.82, 0.8, 0.78), vec3(0.45, 0.6, 0.9), clamp(d.y * 1.4, 0.0, 1.0));
  col += vec3(1.0, 0.85, 0.65) * pow(max(dot(d, L), 0.0), 300.0) * 40.0;
  return col;
}

vec3 tableColor(vec3 X) {
  vec3 alb = toLinear(u_table);
  float grain = vnoise(X.xz * vec2(3.0, 40.0) + floor(u_seed)) * 0.6 + vnoise(X.xz * 90.0) * 0.4;
  return alb * (0.93 + 0.1 * grain);
}

vec3 shadeTable(vec3 X, vec3 L, float h, bool withCaustics) {
  vec3 sun = vec3(1.0, 0.93, 0.82) * 2.4 * u_brightness;
  vec3 fill = vec3(0.55, 0.62, 0.78) * 0.32;
  // A little sky is blocked close to each ball.
  float occ = 1.0;
  for (int i = 0; i < 3; i++) {
    if (i >= u_balls) break;
    vec4 b = ball(i);
    float d = length(X - ballC(b)) / b.w;
    occ *= 1.0 - 0.6 / (d * d * d);
  }
  return tableColor(X) * (sun * tableLight(X, L, h, withCaustics) + fill * clamp(occ, 0.2, 1.0));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float az = -1.25 + 0.6 * sin(loopAngle(0.05 * u_speed)) + (hash11(floor(u_seed) + 9.0) - 0.5) * 0.4;
  vec3 L = normalize(vec3(cos(u_elevation) * cos(az), sin(u_elevation), cos(u_elevation) * sin(az)));
  vec3 ro = vec3(0.0, 3.1, 4.3);
  vec3 ta = vec3(0.05, 0.25, 0.15);
  vec2 q = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 f = normalize(ta - ro), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), up = cross(f, r);
  vec3 rd = normalize(q.x * r - q.y * up + 1.9 * f);
  float pix = 1.0 / (u_resolution.y * 1.9);

  // Nearest ball along the view ray.
  float tb = 1e9; int hit = -1;
  for (int i = 0; i < 3; i++) {
    if (i >= u_balls) break;
    vec4 b = ball(i);
    float t1;
    float t = sphereHit(ro, rd, ballC(b), b.w, t1);
    if (t > 0.0 && t < tb) { tb = t; hit = i; }
  }
  float tf = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec3 col;
  vec3 hazeCol = toLinear(u_table) * 0.9;
  if (hit >= 0 && tb < tf) {
    vec4 b = ball(hit);
    vec3 c = ballC(b);
    vec3 p = ro + rd * tb;
    vec3 nrm = (p - c) / b.w;
    float n = u_ior;
    vec3 t1 = refract(rd, nrm, 1.0 / n);
    float chord = -2.0 * dot(p - c, t1);
    vec3 p2 = p + t1 * chord;
    vec3 t2 = refract(t1, -(p2 - c) / b.w, n);
    if (dot(t2, t2) < 0.5) t2 = reflect(t1, -(p2 - c) / b.w);
    vec3 through;
    if (t2.y < -1e-3) {
      vec3 X = p2 + t2 * (-p2.y / t2.y);
      through = shadeTable(X, L, 0.01, true);
    } else through = sky(t2, L);
    through *= exp(-(1.0 - toLinear(u_tint)) * 1.2 * chord);
    float fr = schlick(dot(-rd, nrm), n);
    vec3 rr = reflect(rd, nrm);
    vec3 refl = rr.y < 0.0 ? shadeTable(p + rr * (-p.y / rr.y), L, 0.02, false) * 0.9 : sky(rr, L);
    col = through * (1.0 - fr) + refl * fr;
  } else if (tf < 1e8) {
    vec3 X = ro + rd * tf;
    float h = max(tf * pix / max(-rd.y, 0.25), 0.003);
    col = shadeTable(X, L, h, true);
    col = mix(col, hazeCol * 1.6, smoothstep(6.0, 16.0, tf));
  } else {
    col = hazeCol * 1.6;
  }
  col = rolloff(col * 0.62);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
