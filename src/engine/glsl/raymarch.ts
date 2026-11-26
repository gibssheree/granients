/**
 * Building blocks for raymarched 3D in a fragment shader. Include them in a renderer's `frag`:
 *
 *   frag: `${SDF}
 *   float map(vec3 p) { return opSmoothUnion(sdSphere(p, 1.0), sdTorus(p, vec2(1.2, 0.3)), 0.4); }
 *   ${RAYMARCH}
 *   vec4 mainImage(vec2 uv, vec2 fragCoord) { … }`
 *
 * SDF needs nothing. RAYMARCH must come after your `float map(vec3 p)`.
 */

/** Signed distance functions and operators. Distances are in scene units; shapes sit at the origin. */
export const SDF = /* glsl */ `
float sdSphere(vec3 p, float r) { return length(p) - r; }
float sdBox(vec3 p, vec3 b) { vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float sdRoundBox(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float sdTorus(vec3 p, vec2 t) { vec2 q = vec2(length(p.xz) - t.x, p.y); return length(q) - t.y; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) { vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - r; }
float sdCylinder(vec3 p, float h, float r) { vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)); }
float sdOctahedron(vec3 p, float s) { p = abs(p); return (p.x + p.y + p.z - s) * 0.57735027; }
float sdPlane(vec3 p, vec3 n, float h) { return dot(p, n) + h; }
float sdEllipsoid(vec3 p, vec3 r) { float k0 = length(p / r); float k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-6); }
float sdCone(vec3 p, vec2 c, float h) { vec2 q = h * vec2(c.x / c.y, -1.0); vec2 w = vec2(length(p.xz), p.y); vec2 a = w - q * clamp(dot(w, q) / dot(q, q), 0.0, 1.0); vec2 b = w - q * vec2(clamp(w.x / q.x, 0.0, 1.0), 1.0); float k = sign(q.y); float d = min(dot(a, a), dot(b, b)); float s = max(k * (w.x * q.y - w.y * q.x), k * (w.y - q.y)); return sqrt(d) * sign(s); }
float sdLink(vec3 p, float le, float r1, float r2) { vec3 q = vec3(p.x, max(abs(p.y) - le, 0.0), p.z); return length(vec2(length(q.xy) - r1, q.z)) - r2; }

float opUnion(float a, float b) { return min(a, b); }
float opSubtract(float a, float b) { return max(a, -b); }   // a with b cut away
float opIntersect(float a, float b) { return max(a, b); }
float opSmoothUnion(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float opSmoothSubtract(float a, float b, float k) { float h = clamp(0.5 - 0.5 * (a + b) / k, 0.0, 1.0); return mix(a, -b, h) + k * h * (1.0 - h); }
float opSmoothIntersect(float a, float b, float k) { float h = clamp(0.5 - 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
float opRound(float d, float r) { return d - r; }
float opShell(float d, float t) { return abs(d) - t; }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0, -s, 0, 1, 0, s, 0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0, -s, c, 0, 0, 0, 1); }
// Repeat space every 'c' units (infinite copies).
vec3 opRepeat(vec3 p, vec3 c) { return mod(p + 0.5 * c, c) - 0.5 * c; }
// Twist around the y axis by 'k' radians per unit of height.
vec3 opTwist(vec3 p, float k) { float c = cos(k * p.y), s = sin(k * p.y); return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z); }
`;

/**
 * Marching, normals, shadows, occlusion, a camera and lighting helpers. Requires `float map(vec3 p)`
 * declared before it. Step counts scale with the quality setting (`u_quality`).
 */
export const RAYMARCH = /* glsl */ `
// Camera looking from 'ro' toward 'ta'. 'zoom' is the focal length (1.5 is a normal lens).
// Uses aspect-correct coordinates, so nothing stretches.
vec3 cameraRay(vec2 uv, vec3 ro, vec3 ta, float zoom) {
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  p.y = -p.y;
  vec3 f = normalize(ta - ro);
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
  vec3 u = cross(f, r);
  return normalize(p.x * r + p.y * u + zoom * f);
}

int marchSteps() { return int(clamp(96.0 * sqrt(u_quality), 48.0, 160.0)); }

// Distance along the ray to the surface, or -1.0 if it misses within 'far'.
float march(vec3 ro, vec3 rd, float far) {
  float t = 0.0;
  int steps = marchSteps();
  for (int i = 0; i < 160; i++) {
    if (i >= steps) break;
    float d = map(ro + rd * t);
    if (abs(d) < 0.0005 * (1.0 + t)) return t;
    t += d * 0.9;
    if (t > far) break;
  }
  return -1.0;
}

vec3 calcNormal(vec3 p) {
  const vec2 k = vec2(1.0, -1.0);
  float e = 0.0008;
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}

// Soft shadow toward a light: 1 lit, 0 fully shadowed. 'k' sets the softness (8 soft, 32 sharp).
float softShadow(vec3 ro, vec3 rd, float tmin, float tmax, float k) {
  float res = 1.0, t = tmin;
  for (int i = 0; i < 48; i++) {
    float h = map(ro + rd * t);
    res = min(res, k * h / t);
    t += clamp(h, 0.01, 0.25);
    if (res < 0.002 || t > tmax) break;
  }
  return clamp(res, 0.0, 1.0);
}

// Ambient occlusion: darker in creases.
float calcAO(vec3 p, vec3 n) {
  float occ = 0.0, w = 1.0;
  for (int i = 1; i <= 5; i++) {
    float h = 0.02 + 0.06 * float(i);
    occ += (h - map(p + n * h)) * w;
    w *= 0.85;
  }
  return clamp(1.0 - 2.2 * occ, 0.0, 1.0);
}

float fresnel(vec3 n, vec3 rd, float f0) { return f0 + (1.0 - f0) * pow(1.0 - max(dot(n, -rd), 0.0), 5.0); }

// A soft photographic studio for reflections: bright overhead softbox, rim strips, dark floor. Linear colour.
vec3 studioEnv(vec3 d) {
  float up = clamp(d.y, -1.0, 1.0);
  vec3 col = mix(vec3(0.02), vec3(0.18, 0.19, 0.22), smoothstep(-0.2, 0.6, up));
  col += vec3(2.4) * smoothstep(0.88, 0.97, up);                                   // softbox above
  col += vec3(1.3) * smoothstep(0.92, 0.99, abs(d.x)) * smoothstep(-0.2, 0.3, up); // side strips
  col += vec3(0.6) * smoothstep(0.75, 0.95, -d.z) * smoothstep(0.0, 0.4, up);      // light behind the camera
  return col;
}

// Colour of a thin film (soap bubble, oil, anodised metal) for a film thickness in nanometres. Linear colour.
vec3 thinFilm(float thicknessNm, float cosTheta) {
  float opd = 2.0 * 1.33 * thicknessNm * sqrt(max(0.0, 1.0 - (1.0 - cosTheta * cosTheta) / (1.33 * 1.33)));
  vec3 lambda = vec3(650.0, 532.0, 450.0);
  return 0.5 + 0.5 * cos(TAU * opd / lambda);
}
`;
