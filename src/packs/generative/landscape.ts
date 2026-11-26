import { defineVector } from '@/engine/vector';
import { TAU, cycles, darkToLight, disc, ground, mix } from './shared';

/**
 * A layered landscape: ranges of mountains one behind the other, lighter and hazier with
 * distance (aerial perspective), under a banded sky with a low sun. Each ridge is seeded noise
 * sampled around a circle, so it repeats seamlessly and the near ranges can drift past the far
 * ones and still loop exactly.
 */
export const generators = [
  defineVector({
    id: 'generative.landscape',
    name: 'Layered landscape',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#1d1433', '#3f2b5b', '#7c4a77', '#d9727a', '#f7b48b', '#fde3bd'] },
    params: {
      style: {
        type: 'select',
        label: 'Terrain',
        group: 'shape',
        default: 'peaks',
        options: [
          { value: 'peaks', label: 'Sharp peaks' },
          { value: 'hills', label: 'Rolling hills' },
          { value: 'mesas', label: 'Mesas' },
        ],
        rand: ['peaks', 'peaks', 'hills', 'mesas'],
      },
      layers: { type: 'int', label: 'Ranges', group: 'shape', default: 6, min: 2, max: 10, rand: [4, 7], animatable: false },
      height: { type: 'float', label: 'Height', group: 'shape', default: 1, min: 0.3, max: 2, rand: [0.75, 1.3] },
      roughness: { type: 'float', label: 'Roughness', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      haze: { type: 'float', label: 'Haze', group: 'light', hint: 'Mist settling between the ranges.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8] },
      sun: { type: 'point', label: 'Sun', group: 'light', default: [0.68, 0.36], rand: { x: [0.2, 0.8], y: [0.2, 0.42] } },
      sunSize: { type: 'float', label: 'Sun size', group: 'light', default: 1, min: 0, max: 2.5, rand: [0.6, 1.5] },
      bands: { type: 'int', label: 'Sky bands', group: 'color', hint: 'Steps in the sky. 0 gives a smooth sky.', default: 9, min: 0, max: 24, rand: [0, 12] },
      speed: { type: 'float', label: 'Drift', group: 'motion', hint: 'How quickly the near ranges slide past.', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const tone = darkToLight(f.colors);
      const rng = f.rng;
      const noise = f.noise;
      ground(s, tone(0.5));

      // Sky: from a mid tone at the top to the lightest colour at the horizon.
      const horizon = H * 0.62;
      const bands = Number(p.bands);
      const steps = bands > 0 ? bands : 72;
      for (let b = 0; b < steps; b++) {
        const t = b / Math.max(1, steps - 1);
        const y0 = (horizon * b) / steps;
        const y1 = b === steps - 1 ? H : (horizon * (b + 1)) / steps + 1;
        s.rect(0, y0, W, y1 - y0, { fill: tone(0.5 + 0.5 * Math.pow(t, 0.8)) });
      }

      // Sun with a soft halo.
      const sun = p.sun as [number, number];
      const sr = 70 * s.unit * Number(p.sunSize);
      const sunCol = mix(tone(1), '#ffffff', 0.35);
      if (sr > 0) {
        for (let k = 4; k >= 1; k--) disc(s, sun[0] * W, sun[1] * H, sr * (1 + k * 0.45), { fill: sunCol, opacity: 0.07 });
        disc(s, sun[0] * W, sun[1] * H, sr, { fill: sunCol });
      }

      const L = Number(p.layers);
      const style = String(p.style);
      const gain = 0.35 + 0.3 * Number(p.roughness);
      const haze = Number(p.haze);
      const fog = mix(tone(0.92), '#ffffff', 0.15);
      const maxK = cycles(0.1 * Number(p.speed), f.duration);
      const samples = Math.max(120, Math.min(260, Math.round(W / (4 * s.unit))));
      const pts = new Float64Array((samples + 3) * 2);

      for (let i = 0; i < L; i++) {
        const depth = L === 1 ? 1 : i / (L - 1);
        const base = H * (0.5 + 0.4 * Math.pow(depth, 1.1));
        const amp = H * 0.26 * Number(p.height) * (0.55 + 0.6 * depth);
        const freq = 7 - 4.5 * depth;
        const shift = Math.round(Math.pow(depth, 1.5) * maxK) * f.phase;
        const ox = rng.range(-500, 500);
        const oy = rng.range(-500, 500);
        let k = 0;
        for (let n = 0; n <= samples; n++) {
          const u = n / samples + shift;
          const a = TAU * u;
          let h = 0;
          let wsum = 0;
          let w = 1;
          let r = freq / TAU;
          for (let o = 0; o < 5; o++) {
            const v = noise.n3(ox + r * Math.cos(a), oy + r * Math.sin(a), i * 3.1 + o * 7.7);
            h += w * (style === 'peaks' ? 1 - Math.abs(v) * 1.6 : 0.5 + 0.8 * v);
            wsum += w;
            w *= gain;
            r *= 2.05;
          }
          h /= wsum;
          if (style === 'peaks') h = h * h;
          else if (style === 'mesas') {
            const q = h * 3.2;
            const fl = Math.floor(q);
            const fr = q - fl;
            h = (fl + (fr < 0.72 ? 0 : (fr - 0.72) / 0.28)) / 3.2;
          }
          pts[k++] = (n / samples) * W;
          pts[k++] = base - amp * Math.max(0, Math.min(1.2, h));
        }
        pts[k++] = W;
        pts[k++] = H + 2;
        pts[k++] = 0;
        pts[k++] = H + 2;
        const col = mix(tone(0.82 - 0.82 * depth), fog, haze * 0.35 * (1 - depth));
        s.poly(pts, { fill: col }, true);
        // A faint rim light along the crest.
        s.poly(pts.subarray(0, (samples + 1) * 2), { stroke: mix(col, sunCol, 0.5), width: 1.4 * s.unit, opacity: 0.35 * (1 - depth * 0.6), join: 'round' });
        // Mist gathering at the foot of each range, in front of it.
        if (i < L - 1 && haze > 0) {
          for (let b = 0; b < 5; b++) {
            const y = base - amp * (0.42 - b * 0.09);
            s.rect(0, y, W, H - y, { fill: fog, opacity: haze * 0.075 });
          }
        }
      }
    },
  }),
];
