import { defineVector } from '@/engine/vector';
import { at, circlePath, ground, lightness, mix, polyPath, taperPath } from './shared';

/**
 * Abstract Expressionism: action painting on raw canvas. Soft-edged fields of colour are scrubbed
 * in first; then broad loaded brush strokes swell and taper across them, dragging dry bristle marks,
 * with drips running down from the wettest; long poured skeins loop over everything and paint is
 * flicked on in splatters.
 */
export const generators = [
  defineVector({
    id: 'directions.gesture',
    name: 'Action painting',
    animated: false,
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#141210', '#c62f22', '#e8b33a', '#f4f0e6', '#2a4b7c'], moods: ['vivid', 'warm', 'dark', 'cool'] },
    params: {
      fields: { type: 'int', label: 'Colour fields', group: 'shape', default: 2, min: 0, max: 4, rand: [1, 3], animatable: false },
      strokes: { type: 'int', label: 'Brush strokes', group: 'shape', default: 14, min: 3, max: 30, rand: [10, 20], animatable: false },
      brush: { type: 'float', label: 'Brush size', group: 'shape', default: 1, min: 0.4, max: 2, rand: [0.8, 1.3] },
      skeins: { type: 'int', label: 'Poured lines', group: 'shape', default: 9, min: 0, max: 24, rand: [5, 14], animatable: false },
      drips: { type: 'float', label: 'Drips', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      splatter: { type: 'float', label: 'Splatter', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      ground: { type: 'bool', label: 'Canvas', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      canvas: { type: 'color', label: 'Canvas colour', group: 'color', default: '#e6dcc6', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const canvas = String(p.canvas);
      if (p.ground) ground(s, canvas);
      const rng = f.rng;
      const noise = f.noise;
      const c = f.colors;
      const dark = [...c].sort((a, b) => lightness(a) - lightness(b))[0];
      const pick = () => (rng.next() < 0.35 ? dark : at(c, rng.int(0, c.length - 1)));

      // Scrubbed fields of colour with ragged, soft edges.
      for (let i = 0; i < Number(p.fields); i++) {
        const col = at(c.filter((x) => x !== dark), i) ?? c[0];
        const x = rng.range(-0.05, 0.55) * W;
        const y = rng.range(-0.05, 0.5) * H;
        const w = rng.range(0.35, 0.65) * W;
        const h = rng.range(0.35, 0.7) * H;
        for (let k = 0; k < 4; k++) {
          const pts: number[] = [];
          const steps = 18;
          const j = 0.025 * m * (k + 1);
          const edge = (t: number, side: number) => noise.n2(t * 6 + side * 13 + k * 3, i * 7) * j;
          for (let q = 0; q <= steps; q++) pts.push(x + (w * q) / steps, y + edge(q / steps, 0));
          for (let q = 0; q <= steps; q++) pts.push(x + w + edge(q / steps, 1), y + (h * q) / steps);
          for (let q = steps; q >= 0; q--) pts.push(x + (w * q) / steps, y + h + edge(q / steps, 2));
          for (let q = steps; q >= 0; q--) pts.push(x + edge(q / steps, 3), y + (h * q) / steps);
          s.path(polyPath(pts), { fill: col, opacity: k === 0 ? 0.75 : 0.18 });
        }
      }

      // Loaded brush strokes, swelling and tapering, with dry bristle marks and drips.
      const brush = Number(p.brush);
      for (let i = 0; i < Number(p.strokes); i++) {
        const col = pick();
        let x = rng.range(0.02, 0.98) * W;
        let y = rng.range(0.05, 0.95) * H;
        let ang = rng.range(-0.9, 0.9) + (rng.next() < 0.5 ? 0 : Math.PI);
        const len = rng.range(0.2, 0.55) * m * 1.4;
        const steps = 22;
        const pts: number[] = [x, y];
        for (let k = 0; k < steps; k++) {
          ang += noise.n2(i * 3.1, k * 0.25) * 0.35;
          x += (Math.cos(ang) * len) / steps;
          y += (Math.sin(ang) * len) / steps;
          pts.push(x, y);
        }
        const base = rng.range(0.02, 0.065) * m * brush;
        const wobble = rng.range(0, 10);
        const width = (t: number) => base * (0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.45)) * (1 + 0.25 * noise.n2(t * 5, wobble));
        s.path(taperPath(pts, width), { fill: col, opacity: 0.94 });
        // Bristle marks: broken lines along the stroke, a little lighter or darker.
        for (let b = 0; b < 4; b++) {
          const off = (rng.next() - 0.5) * 0.7;
          const line: number[] = [];
          for (let k = 0; k <= steps; k++) {
            const a = Math.max(0, k - 1);
            const z = Math.min(steps, k + 1);
            const dx = pts[z * 2] - pts[a * 2];
            const dy = pts[z * 2 + 1] - pts[a * 2 + 1];
            const l = Math.hypot(dx, dy) || 1;
            const w = width(k / steps) * off;
            line.push(pts[k * 2] - (dy / l) * w, pts[k * 2 + 1] + (dx / l) * w);
          }
          const tone = mix(col, rng.next() < 0.5 ? '#ffffff' : '#000000', 0.25);
          s.path(polyPath(line, false), { stroke: tone, width: rng.range(0.6, 2) * u * brush, dash: [rng.range(4, 30) * u, rng.range(2, 12) * u], opacity: 0.55, fill: null });
        }
        // Drips run straight down from the wettest strokes.
        if (rng.next() < Number(p.drips)) {
          const k = rng.int(4, steps - 4);
          const dx = pts[k * 2];
          const dy = pts[k * 2 + 1];
          const dl = rng.range(0.05, 0.28) * H;
          const dw = rng.range(1.5, 3.5) * u * brush;
          s.path(`M${dx} ${dy}L${dx} ${dy + dl}`, { stroke: col, width: dw, fill: null, cap: 'round' });
          s.path(circlePath(dx, dy + dl, dw * 1.1), { fill: col });
        }
      }

      // Poured skeins looping over everything.
      for (let i = 0; i < Number(p.skeins); i++) {
        const col = rng.next() < 0.5 ? dark : at(c, rng.int(0, c.length - 1));
        const pts: number[] = [];
        let x = rng.range(0, 1) * W;
        let y = rng.range(0, 1) * H;
        let ang = rng.range(0, Math.PI * 2);
        for (let k = 0; k < 14; k++) {
          ang += rng.range(-1.6, 1.6);
          const step = rng.range(0.06, 0.2) * m;
          x += Math.cos(ang) * step;
          y += Math.sin(ang) * step;
          pts.push(x, y);
        }
        s.curve(pts, { stroke: col, width: rng.range(0.8, 3.2) * u, fill: null, cap: 'round', join: 'round', opacity: 0.9 }, false, 0.9);
      }

      // Flicked splatter.
      const clusters = Math.round(Number(p.splatter) * 9);
      for (let i = 0; i < clusters; i++) {
        const col = pick();
        const cx = rng.range(0.05, 0.95) * W;
        const cy = rng.range(0.05, 0.95) * H;
        const spread = rng.range(0.03, 0.1) * m;
        let d = '';
        for (let k = 0; k < 26; k++) {
          const r = spread * Math.pow(rng.next(), 1.6);
          const a = rng.range(0, Math.PI * 2);
          d += circlePath(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rng.range(0.4, 3.2) * u * (k === 0 ? 3 : 1));
        }
        s.path(d, { fill: col });
      }
    },
  }),
];
