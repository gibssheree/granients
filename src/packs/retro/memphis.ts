import { defineVector, type Surface } from '@/engine/vector';
import { Local, TAU, at, byChroma, cycles, ground, hash, wavePoints } from './shared';

/**
 * Memphis design: loud flat shapes on a pale ground, held together by black: squiggles, zigzags,
 * dotted and striped fills, half circles, triangles and confetti, each wobbling gently on the loop.
 */

type Kind = 'circle' | 'semi' | 'triangle' | 'stripes' | 'ring' | 'squiggle' | 'zigzag' | 'dots' | 'cross';
const BIG: Kind[] = ['circle', 'semi', 'triangle', 'stripes', 'ring', 'circle', 'triangle', 'semi'];
const LINE: Kind[] = ['squiggle', 'zigzag', 'squiggle', 'dots', 'cross'];

interface Item {
  kind: Kind;
  x: number;
  y: number;
  r: number;
  a: number;
  c: string;
  c2: string;
  ph: number;
  pattern: number;
}

const INK = '#141414';

function drawItem(s: Surface, it: Item, wob: number, wave: number, u: number) {
  const L = new Local(s, it.x, it.y, it.a + wob);
  const r = it.r;
  const ink = { fill: INK };
  const lw = 4.5 * u;
  switch (it.kind) {
    case 'circle': {
      L.circle(r * 0.08, r * 0.08, r, ink);
      L.circle(0, 0, r, { fill: it.c });
      if (it.pattern > 0.5) {
        // Black polka dots, kept inside the circle.
        const g = r * 0.26;
        for (let y = -r; y <= r; y += g) for (let x = -r; x <= r; x += g) if (Math.hypot(x, y) < r - g * 0.35) L.circle(x, y, g * 0.17, ink);
      }
      break;
    }
    case 'semi': {
      const pts: number[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = Math.PI * (i / 24);
        pts.push(Math.cos(t) * r, -Math.sin(t) * r + r * 0.3);
      }
      L.poly(pts.map((v, i) => v + (i % 2 === 0 ? r * 0.07 : r * 0.07)), ink);
      L.poly(pts, { fill: it.c });
      if (it.pattern > 0.5) for (let k = 1; k < 4; k++) L.line(-r * (1 - k * 0.22), r * 0.3 - k * 0.001, r * (1 - k * 0.22), r * 0.3, { stroke: INK, width: lw * 0.6 });
      break;
    }
    case 'triangle': {
      const pts = [0, -r, r * 0.92, r * 0.62, -r * 0.92, r * 0.62];
      L.poly(pts.map((v) => v + r * 0.08), ink);
      L.poly(pts, { fill: it.c });
      if (it.pattern > 0.5) {
        for (let k = 1; k <= 3; k++) {
          const y = -r + (k * 1.62 * r) / 4;
          const half = ((y + r) / (1.62 * r)) * 0.92 * r;
          L.line(-half * 0.8, y, half * 0.8, y, { stroke: INK, width: lw * 0.55 });
        }
      }
      break;
    }
    case 'stripes': {
      const w = r * 1.5;
      const h = r * 1.0;
      L.rect(-w / 2 + r * 0.08, -h / 2 + r * 0.08, w, h, ink);
      L.rect(-w / 2, -h / 2, w, h, { fill: it.c2 });
      const n = 7;
      for (let k = 0; k < n; k += 2) L.rect(-w / 2 + (k * w) / n, -h / 2, w / n, h, { fill: it.c });
      L.rect(-w / 2, -h / 2, w, h, { stroke: INK, width: lw * 0.7 });
      break;
    }
    case 'ring':
      L.circle(0, 0, r * 0.82, { stroke: it.c, width: r * 0.32 });
      L.circle(0, 0, r * 0.82 + r * 0.16, { stroke: INK, width: lw * 0.6 });
      break;
    case 'squiggle': {
      const pts = wavePoints(-r * 1.3, r * 1.3, 0, r * 0.22, 2.5, wave * TAU, 40);
      L.curve(pts.map((v, i) => (i % 2 === 1 ? v + r * 0.06 : v + r * 0.04)), { stroke: it.c, width: r * 0.16, cap: 'round', join: 'round' });
      L.curve(pts, { stroke: INK, width: r * 0.12, cap: 'round', join: 'round' });
      break;
    }
    case 'zigzag': {
      const pts: number[] = [];
      const n = 7;
      for (let i = 0; i <= n; i++) pts.push(-r * 1.2 + (2.4 * r * i) / n, (i % 2 === 0 ? -1 : 1) * r * 0.2 * (0.75 + 0.25 * Math.sin(wave * TAU + i)));
      L.poly(pts, { stroke: it.c, width: r * 0.13, join: 'miter', cap: 'butt' }, false);
      break;
    }
    case 'dots': {
      const g = r * 0.42;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) L.circle((x - 2) * g, (y - 1.5) * g, r * 0.07 * (0.8 + 0.4 * Math.sin(wave * TAU + x * 0.7 + y)), ink);
      break;
    }
    case 'cross': {
      const t = r * 0.16;
      L.rect(-r * 0.5, -t, r, t * 2, { fill: it.c });
      L.rect(-t, -r * 0.5, t * 2, r, { fill: it.c });
      break;
    }
  }
}

export const generators = [
  defineVector({
    id: 'retro.memphis',
    name: 'Memphis pattern',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#ff5c8a', '#ffc93c', '#2ec4b6', '#6a4cff', '#ff8c42'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      shapes: { type: 'int', label: 'Shapes', group: 'shape', default: 15, min: 5, max: 24, rand: [10, 16], animatable: false },
      lines: { type: 'int', label: 'Squiggles', group: 'shape', hint: 'Squiggles, zigzags, dots and crosses.', default: 9, min: 0, max: 20, rand: [6, 12], animatable: false },
      confetti: { type: 'int', label: 'Confetti', group: 'shape', default: 40, min: 0, max: 120, rand: [25, 60], animatable: false },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.85, 1.2] },
      patterns: { type: 'float', label: 'Patterned fills', group: 'texture', hint: 'How many shapes carry dots or stripes.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      wobble: { type: 'float', label: 'Wobble', group: 'motion', default: 1, min: 0, max: 2, rand: [0.6, 1.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      background: { type: 'color', label: 'Background colour', group: 'color', default: '#f6efe2', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const u = s.unit;
      const m = Math.min(W, H);
      if (p.ground) ground(s, String(p.background));
      const colors = byChroma(f.colors);
      const rng = f.rng;
      const size = Number(p.size);
      const k = cycles(0.1 * Number(p.speed), f.duration);
      const wob = Number(p.wobble);

      // Big shapes, spread out by rejecting places that are too crowded.
      const items: Item[] = [];
      const place = (n: number, kinds: Kind[], rMin: number, rMax: number, spacing: number) => {
        for (let i = 0; i < n; i++) {
          let best: Item | null = null;
          let bestGap = -Infinity;
          for (let tries = 0; tries < 14; tries++) {
            const r = rng.range(rMin, rMax) * m * size;
            const it: Item = {
              kind: rng.pick(kinds),
              x: rng.range(-0.04, 1.04) * W,
              y: rng.range(-0.04, 1.04) * H,
              r,
              a: rng.range(-0.6, 0.6),
              c: at(colors, rng.int(0, 99)),
              c2: '#ffffff',
              ph: rng.range(0, TAU),
              pattern: rng.next() < Number(p.patterns) ? 1 : 0,
            };
            it.c2 = it.c === colors[0] ? at(colors, 1) : colors[0];
            let gap = Infinity;
            for (const o of items) gap = Math.min(gap, Math.hypot(o.x - it.x, o.y - it.y) - (o.r + r) * spacing);
            if (gap > bestGap) {
              bestGap = gap;
              best = it;
            }
          }
          if (best) items.push(best);
        }
      };
      place(Number(p.shapes), BIG, 0.075, 0.145, 0.85);
      place(Number(p.lines), LINE, 0.06, 0.1, 0.7);

      // Two big patterned panels behind everything: a grid of crosses and a field of diagonal dashes.
      for (let i = 0; i < 2; i++) {
        const L = new Local(s, rng.range(0.15, 0.85) * W, rng.range(0.2, 0.8) * H, rng.range(-0.5, 0.5) + wob * 0.04 * Math.sin(f.turn(k, i * 2)));
        const pw = rng.range(0.32, 0.46) * m * size;
        const phh = pw * rng.range(0.55, 0.8);
        L.rect(-pw / 2, -phh / 2, pw, phh, { fill: at(colors, i + 3), opacity: 0.55 });
        const g = 0.032 * m * size;
        for (let y = -phh / 2 + g * 0.6; y < phh / 2; y += g)
          for (let x = -pw / 2 + g * 0.6; x < pw / 2; x += g) {
            if (i === 0) {
              L.rect(x - g * 0.16, y - g * 0.04, g * 0.32, g * 0.08, { fill: INK });
              L.rect(x - g * 0.04, y - g * 0.16, g * 0.08, g * 0.32, { fill: INK });
            } else L.line(x - g * 0.18, y + g * 0.18, x + g * 0.18, y - g * 0.18, { stroke: INK, width: g * 0.08 });
          }
      }

      // Confetti: little dashes, triangles and dots in the gaps, drawn first so shapes sit on top.
      const n = Number(p.confetti);
      for (let i = 0; i < n; i++) {
        const x = rng.range(0, W);
        const y = rng.range(0, H);
        const c = at(colors, rng.int(0, 99));
        const kind = rng.int(0, 3);
        const a = rng.range(0, TAU) + wob * 0.25 * Math.sin(f.turn(k, hash(i, 3) * TAU));
        const L = new Local(s, x, y, a);
        const r = rng.range(0.008, 0.016) * m * size;
        if (kind === 0) L.rect(-r * 1.6, -r * 0.35, r * 3.2, r * 0.7, { fill: c });
        else if (kind === 1) L.poly([0, -r, r, r * 0.7, -r, r * 0.7], { fill: c });
        else if (kind === 2) L.circle(0, 0, r * 0.6, { fill: INK });
        else L.rect(-r * 1.6, -r * 0.3, r * 3.2, r * 0.6, { fill: INK });
      }

      for (const it of items) {
        const w = wob * 0.12 * Math.sin(f.turn(k, it.ph));
        const bob = wob * 0.012 * m * Math.sin(f.turn(k, it.ph * 1.7));
        drawItem(s, { ...it, y: it.y + bob }, w, f.phase * k + it.ph / TAU, u);
      }
    },
  }),
];
