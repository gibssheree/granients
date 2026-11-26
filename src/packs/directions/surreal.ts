import { defineVector } from '@/engine/vector';
import { TAU, circlePath, disc, ellipsePath, ground, hash, lightness, mix, polyPath, rectPath } from './shared';

/**
 * Digital surrealism: a dreamlike stage set to lay over a sky. A chequered floor runs to the
 * horizon under a huge pale moon; a lone doorway stands open onto a night full of stars; a
 * staircase climbs into nothing; a glossy sphere floats above its own shadow, and a tiny figure
 * gives the scale. Long soft shadows fall towards the viewer.
 */
export const generators = [
  defineVector({
    id: 'directions.surreal',
    name: 'Dream stage',
    palette: { mode: 'discrete', min: 4, max: 6, default: ['#f3c6bd', '#b7a6e6', '#78c3d3', '#fbe9d3', '#2a2b5e'], moods: ['soft', 'cool', 'warm'] },
    params: {
      horizon: { type: 'float', label: 'Horizon', group: 'shape', default: 0.6, min: 0.45, max: 0.75, rand: [0.55, 0.66] },
      moon: { type: 'float', label: 'Moon', group: 'shape', default: 1, min: 0, max: 1.6, rand: [0.7, 1.3] },
      door: { type: 'float', label: 'Doorway', group: 'shape', hint: 'Where the doorway stands, across the picture.', default: 0.32, min: 0.1, max: 0.9, rand: [0.2, 0.42] },
      stairs: { type: 'bool', label: 'Stairs', group: 'shape', default: true, rand: 0.8 },
      sphere: { type: 'bool', label: 'Floating sphere', group: 'shape', default: true, rand: 0.85 },
      tiles: { type: 'int', label: 'Floor tiles', group: 'shape', default: 14, min: 6, max: 28, rand: [10, 18], animatable: false },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Sky', group: 'color', hint: 'Off leaves the sky transparent, for a picture beneath.', default: false },
      sky: { type: 'color', label: 'Sky colour', group: 'color', default: '#f6d6cf', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      if (p.ground) ground(s, String(p.sky));
      const c = f.colors;
      const sorted = [...c].sort((a, b) => lightness(a) - lightness(b));
      const night = sorted[0];
      const pale = sorted[sorted.length - 1];
      const tileA = c[0];
      const tileB = c[1] ?? night;
      const accent = c[2] ?? tileA;
      const hy = Number(p.horizon) * H;
      const k = Math.max(1, Math.round(0.1 * Number(p.speed) * f.duration)) * (Number(p.speed) > 0 ? 1 : 0);
      const bob = Math.sin(f.turn(k));

      // A huge pale moon sitting on the horizon (the floor covers its lower part).
      const mr = 0.3 * m * Number(p.moon);
      if (mr > 0) {
        disc(s, W * 0.7, hy - mr * 0.35, mr * 1.25, { fill: pale, opacity: 0.25 });
        disc(s, W * 0.7, hy - mr * 0.35, mr, { fill: pale, opacity: 0.92 });
      }

      // The chequered floor in perspective, running to the horizon.
      const vx = W * 0.5;
      const rows = 12;
      const cols = Number(p.tiles);
      const depth = (t: number) => hy + (H - hy) * Math.pow(t, 2.2);
      const xAt = (col: number, y: number) => vx + ((col / cols - 0.5) * W * 3.2 * (y - hy)) / (H - hy);
      s.path(rectPath(-2, hy, W + 4, H - hy + 2), { fill: tileA });
      let dB = '';
      for (let r = 0; r < rows; r++) {
        const y0 = depth(r / rows);
        const y1 = depth((r + 1) / rows);
        for (let q = 0; q < cols; q++) {
          if ((q + r) % 2 === 0) continue;
          dB += polyPath([xAt(q, y0), y0, xAt(q + 1, y0), y0, xAt(q + 1, y1), y1, xAt(q, y1), y1]);
        }
      }
      s.path(dB, { fill: tileB });
      // Haze along the horizon.
      for (let i = 0; i < 5; i++) s.path(rectPath(-2, hy - 0.005 * H, W + 4, (0.02 + 0.03 * i) * H), { fill: pale, opacity: 0.12 });

      // Long shadows fall towards the viewer.
      const shadow = (x: number, w: number, len: number) =>
        s.path(polyPath([x - w / 2, hy + 0.12 * (H - hy), x + w / 2, hy + 0.12 * (H - hy), x + w * 0.9 + len * 0.25, H * 1.02, x - w * 0.2 + len * 0.25, H * 1.02]), { fill: night, opacity: 0.18 });

      // A doorway standing alone, open onto a starry night.
      const dx = Number(p.door) * W;
      const dw = 0.16 * m;
      const dh = 0.36 * m;
      const base = hy + 0.12 * (H - hy);
      shadow(dx, dw * 1.2, H - base);
      const arch = (x: number, y: number, w: number, h: number) =>
        `M${x - w / 2} ${y}L${x - w / 2} ${y - h + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w / 2} ${y - h + w / 2}L${x + w / 2} ${y}Z`;
      const frame = 0.018 * m;
      s.path(arch(dx + frame * 0.6, base, dw + frame * 2, dh + frame), { fill: mix(accent, night, 0.35) });
      s.path(arch(dx, base, dw + frame * 2, dh + frame), { fill: accent });
      const inner = arch(dx, base, dw, dh);
      s.group({ clip: inner }, () => {
        s.path(rectPath(dx - dw, base - dh * 1.1, dw * 2, dh * 1.2), { fill: night });
        let stars = '';
        for (let i = 0; i < 40; i++) {
          const sx = dx + (hash(i, 3) - 0.5) * dw;
          const sy = base - hash(i, 5) * dh;
          const tw = 0.6 + 0.4 * Math.sin(f.turn(k, i * 2.3));
          stars += circlePath(sx, sy, (0.4 + hash(i, 9) * 1.4) * u * tw);
        }
        s.path(stars, { fill: '#ffffff' });
        disc(s, dx + dw * 0.18, base - dh * 0.72, dw * 0.12, { fill: pale });
        disc(s, dx + dw * 0.23, base - dh * 0.75, dw * 0.1, { fill: night });
      });

      // A staircase climbing to nowhere.
      if (p.stairs) {
        const sx = Math.min(W * 0.92, dx + 0.42 * W);
        const steps = 9;
        const sw = 0.12 * m;
        const rise = 0.035 * m;
        const run = 0.03 * m;
        shadow(sx - steps * run * 0.5, sw, H - base);
        for (let i = 0; i < steps; i++) {
          const x = sx - i * run;
          const y = base - i * rise;
          s.path(rectPath(x - sw / 2, y - rise, sw, rise), { fill: mix(tileA, '#ffffff', 0.35) });
          s.path(rectPath(x - sw / 2, y - rise, sw, rise * 0.28), { fill: '#ffffff', opacity: 0.7 });
          s.path(polyPath([x + sw / 2, y - rise, x + sw / 2 + run * 0.6, y - rise - run * 0.4, x + sw / 2 + run * 0.6, y + rise * 0.4 - run * 0.4, x + sw / 2, y]), { fill: mix(tileB, night, 0.2) });
        }
      }

      // A glossy floating sphere over its shadow.
      if (p.sphere) {
        const cx = W * 0.56;
        const R = 0.075 * m;
        const fy = hy + 0.5 * (H - hy);
        const cy = fy - 0.22 * m - bob * 0.02 * m;
        s.path(ellipsePath(cx + 0.01 * m, fy, R * (1.1 - bob * 0.08), R * 0.24), { fill: night, opacity: 0.22 });
        for (let i = 0; i < 7; i++) {
          const t = i / 6;
          disc(s, cx - R * 0.28 * t, cy - R * 0.3 * t, R * (1 - 0.82 * t), { fill: mix(mix(accent, night, 0.3), '#ffffff', t * 0.85) });
        }
        // Rim light.
        s.path(circlePath(cx, cy, R), { fill: null, stroke: pale, width: 1.2 * u, opacity: 0.5 });
      }

      // A tiny figure for scale.
      const fx = dx + dw * 0.9;
      const fy = base + 0.02 * m;
      const fh = 0.05 * m;
      s.path(polyPath([fx - fh * 0.14, fy, fx - fh * 0.1, fy - fh * 0.62, fx + fh * 0.1, fy - fh * 0.62, fx + fh * 0.14, fy]), { fill: night });
      disc(s, fx, fy - fh * 0.76, fh * 0.13, { fill: night });
      s.path(polyPath([fx - fh * 0.1, fy, fx + fh * 0.1, fy, fx + fh * 0.5, fy + fh * 0.9, fx + fh * 0.3, fy + fh * 0.9]), { fill: night, opacity: 0.18 });
      void TAU;
    },
  }),
];
