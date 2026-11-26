/**
 * GLSL shared by the optical renderers: anti-aliased stripes and bands, and the colours of white
 * light (the spectrum, and the Newton colour series that two interfering beams produce).
 */
export const OPTICS = /* glsl */ `
// Running integral of a square wave that is 1 for the first 'duty' of every period.
float sqInt(float x, float duty) { return floor(x) * duty + min(fract(x), duty); }

// Lines centred on whole numbers of x and 'duty' wide, averaged over a footprint 'w' (box filter).
// Crisp when w is small; settles to the average tone when the lines are too fine to draw.
float stripeAA(float x, float duty, float w) {
  w = max(w, 1e-4);
  x += 0.5 * duty;
  return clamp((sqInt(x + 0.5 * w, duty) - sqInt(x - 0.5 * w, duty)) / w, 0.0, 1.0);
}

// Coverage of a shape edge: 'd' is the signed distance (negative inside), 'px' the size of a pixel.
float edgeAA(float d, float px) { return clamp(0.5 - d / max(px, 1e-6), 0.0, 1.0); }

// Linear-light colour of palette entry i, wrapping around.
vec3 palLin(float i) {
  int n = max(u_colorCount, 1);
  int k = (int(floor(i + 0.5)) + n * 4096) % n;
  return toLinear(u_colors[k]);
}

vec3 palMean() {
  int n = max(u_colorCount, 1);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 12; i++) { if (i >= n) break; sum += toLinear(u_colors[i]); }
  return sum / float(n);
}

// Bands of palette colours in turn, one colour per unit of x, averaged over a footprint 'w'. Linear light.
vec3 bandsAA(float x, float w) {
  w = max(w, 1e-4);
  float a = x - 0.5 * w, b = x + 0.5 * w;
  float ia = floor(a), ib = floor(b);
  vec3 c = ia == ib ? palLin(ia) : mix(palLin(ia), palLin(ib), clamp((b - ib) / w, 0.0, 1.0));
  if (w > 0.7) c = mix(c, palMean(), smoothstep(0.7, 1.7, w));
  return c;
}

float gauss(float x) { return exp(-x * x); }

// Approximate linear RGB of light at spectrum position t: 0 is violet (400 nm), 1 is red (700 nm).
vec3 spectrum(float t) {
  return vec3(
    gauss((t - 0.74) / 0.17) + 0.2 * gauss((t - 0.1) / 0.07),
    gauss((t - 0.47) / 0.15),
    gauss((t - 0.19) / 0.12));
}

// White light after two beams with a path difference of 'opd' nanometres interfere: black at zero,
// then the Newton colour series, paling at high orders. 'fw' is how much opd changes across a pixel,
// used to fade fringes that are too fine to draw.
vec3 fringeColor(float opd, float fw) {
  vec3 sum = vec3(0.0), norm = vec3(0.0);
  float coherence = exp(-opd * opd / (5200.0 * 5200.0));
  for (int k = 0; k < 10; k++) {
    float t = (float(k) + 0.5) / 10.0;
    float lambda = 400.0 + 300.0 * t;
    vec3 w = spectrum(t);
    float dp = TAU * fw / lambda;
    sum += w * (0.5 - 0.5 * cos(TAU * opd / lambda) * coherence * exp(-0.14 * dp * dp));
    norm += w;
  }
  return sum / norm;
}

// Compress bright light so it keeps its colour instead of burning out to white.
vec3 softLight(vec3 light, float knee) {
  float peak = max(light.r, max(light.g, light.b));
  return light * (1.0 - exp(-peak * knee)) / max(peak, 1e-4);
}
`;
