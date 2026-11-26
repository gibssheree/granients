import { defineVector } from '@/engine/vector';
import { Local, TAU, circlePath, cycles, disc, fract, mix, polyPath, rectPath } from './shared';

/**
 * Solarpunk: a hopeful green city, flat and sunlit. Rolling hills step back into haze; round-topped
 * white towers wear balconies spilling with plants and roof gardens; wind turbines turn on the far
 * ridge, a field of solar panels catches the light, an airship drifts across and big leaves frame
 * the view. The sky is left transparent for a picture beneath.
 */
export const generators = [
  defineVector({
    id: 'directions.solarpunk',
    name: 'Garden city',
    palette: { mode: 'discrete', min: 4, max: 6, default: ['#2f6b4f', '#7fb069', '#f6f1e3', '#f0bf4c', '#2c5f8a'], moods: ['soft', 'warm', 'cool', 'vivid'] },
    params: {
      towers: { type: 'int', label: 'Towers', group: 'shape', default: 6, min: 2, max: 10, rand: [4, 8], animatable: false },
      turbines: { type: 'int', label: 'Wind turbines', group: 'shape', default: 3, min: 0, max: 6, rand: [2, 4], animatable: false },
      leaves: { type: 'bool', label: 'Leaves in front', group: 'shape', default: true, rand: 0.75 },
      airship: { type: 'bool', label: 'Airship', group: 'shape', default: true, rand: 0.6 },
      sun: { type: 'float', label: 'Sun', group: 'light', default: 1, min: 0, max: 1.6, rand: [0.7, 1.2] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Sky', group: 'color', hint: 'Off leaves the sky transparent, for a picture beneath.', default: false },
      sky: { type: 'color', label: 'Sky colour', group: 'color', default: '#cfe8e0', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      if (p.ground) s.path(`M-2 -2L${W + 2} -2L${W + 2} ${H + 2}L-2 ${H + 2}L-4 ${H / 2}Z`, { fill: String(p.sky) });
      const rng = f.rng;
      const noise = f.noise;
      const c = f.colors;
      const deep = c[0];
      const leaf = c[1] ?? deep;
      const cream = c[2] ?? '#f6f1e3';
      const gold = c[3] ?? '#f0bf4c';
      const panel = c[4] ?? '#2c5f8a';
      const speed = Number(p.speed);
      const k = cycles(0.1 * speed, f.duration);
      const sway = (i: number) => Math.sin(f.turn(k, i * 1.3));

      // The sun and its halo.
      const sr = 0.09 * m * Number(p.sun);
      if (sr > 0) {
        for (let i = 4; i >= 1; i--) disc(s, W * 0.76, H * 0.24, sr * (1 + i * 0.45), { fill: gold, opacity: 0.08 });
        disc(s, W * 0.76, H * 0.24, sr, { fill: mix(gold, '#ffffff', 0.35) });
      }

      // Hills: far, middle and near, each a smooth ridge.
      const ridge = (base: number, amp: number, freq: number, seed: number) => {
        const pts: number[] = [];
        for (let i = 0; i <= 48; i++) {
          const x = (i / 48) * (W + 40) - 20;
          pts.push(x, base * H - amp * H * (0.5 + 0.5 * noise.fbm2((x / W) * freq + seed, seed, 3)));
        }
        return pts;
      };
      const hillY = (pts: number[], x: number) => {
        const t = Math.max(0, Math.min(47.999, ((x + 20) / (W + 40)) * 48));
        const i = Math.floor(t);
        return pts[i * 2 + 1] + (pts[i * 2 + 3] - pts[i * 2 + 1]) * (t - i);
      };
      const close = (pts: number[]) => polyPath([...pts, W + 20, H + 4, -20, H + 4]);
      const far = ridge(0.62, 0.16, 1.6, 3.1);
      s.path(close(far), { fill: mix(leaf, cream, 0.45) });

      // Wind turbines on the far ridge.
      for (let i = 0; i < Number(p.turbines); i++) {
        const x = W * (0.08 + 0.22 * i + 0.06 * rng.next());
        const y = hillY(far, x);
        const h = 0.16 * m;
        s.path(polyPath([x - 0.004 * m, y, x - 0.0015 * m, y - h, x + 0.0015 * m, y - h, x + 0.004 * m, y]), { fill: cream });
        const hub = new Local(s, x, y - h, f.turn(k * (2 + (i % 2))) + i);
        for (let b = 0; b < 3; b++) {
          const a = (b / 3) * TAU;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const L = 0.075 * m;
          const wb = 0.006 * m;
          hub.poly([-sa * wb, ca * wb, ca * L, sa * L, sa * wb, -ca * wb], { fill: cream });
        }
        disc(s, x, y - h, 0.005 * m, { fill: mix(cream, deep, 0.2) });
      }

      const mid = ridge(0.74, 0.12, 1.2, 7.7);
      s.path(close(mid), { fill: mix(leaf, deep, 0.25) });

      // Towers rising from the middle hills, with planted balconies and roof gardens.
      const n = Number(p.towers);
      const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => ((a * 7919) % n) - ((b * 7919) % n));
      for (const i of order) {
        const x = W * (0.1 + (0.8 * (i + 0.5)) / n) + (rng.next() - 0.5) * 0.04 * W;
        const yb = hillY(mid, x) + 0.02 * H;
        let greens = '';
        let darker = '';
        const plant = (bx: number, by: number, r: number) => {
          if (rng.next() < 0.5) greens += circlePath(bx, by, r);
          else darker += circlePath(bx, by, r);
        };
        if (rng.next() < 0.35) {
          // A terraced block: stepped tiers, each edged with planting.
          const tiers = 3 + rng.int(0, 2);
          const bw = rng.range(0.16, 0.24) * m;
          const tierH = rng.range(0.045, 0.065) * m;
          for (let t = 0; t < tiers; t++) {
            const w = bw * (1 - t * 0.2);
            const y = yb - (t + 1) * tierH;
            s.path(rectPath(x - w / 2, y, w, tierH + 1), { fill: t % 2 ? mix(cream, panel, 0.06) : cream });
            for (let q = 0; q < 5; q++) s.path(rectPath(x - w / 2 + w * (0.08 + q * 0.18), y + tierH * 0.35, w * 0.08, tierH * 0.4), { fill: mix(panel, deep, 0.4), opacity: 0.6 });
            for (let q = 0; q < Math.round(w / (0.018 * m)); q++) plant(x - w / 2 + (q + 0.5) * 0.018 * m, y, rng.range(0.008, 0.013) * m);
          }
        } else {
          // A round-topped tower with planted balconies and a roof garden.
          const tw = rng.range(0.06, 0.12) * m;
          const th = rng.range(0.2, 0.52) * H;
          const top = yb - th;
          s.path(`M${x - tw / 2} ${yb}L${x - tw / 2} ${top + tw / 2}A${tw / 2} ${tw / 2} 0 0 1 ${x + tw / 2} ${top + tw / 2}L${x + tw / 2} ${yb}Z`, { fill: cream });
          s.path(rectPath(x + tw * 0.18, top + tw / 2, tw * 0.32, th - tw / 2), { fill: mix(cream, panel, 0.12) });
          const step = 0.034 * m;
          for (let y = top + tw * 0.75; y < yb - step * 0.5; y += step) {
            s.path(rectPath(x - tw * 0.56, y, tw * 1.12, 0.006 * m), { fill: mix(cream, deep, 0.35) });
            for (let b = 0; b < Math.round(tw / (0.025 * m)) + 1; b++) {
              if (rng.next() < 0.3) continue;
              const r = rng.range(0.008, 0.015) * m;
              plant(x - tw * 0.45 + rng.next() * tw * 0.9, y - r * 0.4, r);
            }
          }
          for (let b = 0; b < 6; b++) plant(x + (rng.next() - 0.5) * tw * 0.8, top + tw * 0.3 - rng.next() * 0.025 * m, rng.range(0.012, 0.024) * m);
          if (rng.next() < 0.4) {
            const crown = new Local(s, x, top - 0.012 * m, -0.35);
            crown.rect(-tw * 0.55, -0.006 * m, tw * 1.1, 0.012 * m, { fill: panel });
          }
        }
        s.path(darker, { fill: deep });
        s.path(greens, { fill: leaf });
      }

      // Near meadow with a field of solar panels and round trees.
      const near = ridge(0.86, 0.1, 0.9, 12.4);
      s.path(close(near), { fill: deep });
      let panels = '';
      let shine = '';
      for (let r = 0; r < 3; r++) {
        for (let q = 0; q < 9; q++) {
          const x = W * (0.42 + q * 0.045) + r * 0.02 * W;
          const y = hillY(near, x) + 0.025 * H + r * 0.03 * H;
          const pw = 0.04 * W;
          const ph = 0.018 * H;
          panels += polyPath([x, y, x + pw, y, x + pw - 0.008 * W, y + ph, x - 0.008 * W, y + ph]);
          shine += polyPath([x + pw * 0.15, y + ph * 0.2, x + pw * 0.35, y + ph * 0.2, x + pw * 0.3, y + ph * 0.45, x + pw * 0.1, y + ph * 0.45]);
        }
      }
      s.path(panels, { fill: panel });
      s.path(shine, { fill: '#ffffff', opacity: 0.35 });
      for (let i = 0; i < 6; i++) {
        const x = W * (0.04 + 0.07 * i) + (rng.next() - 0.5) * 0.02 * W;
        const y = hillY(near, x) + 0.03 * H;
        const r = rng.range(0.025, 0.04) * m;
        s.path(rectPath(x - 0.003 * m, y - r, 0.006 * m, r * 1.6), { fill: mix(deep, '#000000', 0.3) });
        disc(s, x + sway(i) * 0.004 * m, y - r * 1.4, r, { fill: i % 2 ? leaf : mix(leaf, gold, 0.25) });
      }

      // An airship drifting across, once per loop.
      if (p.airship) {
        const ax = (fract(0.35 + f.phase * (speed > 0 ? 1 : 0)) * 1.4 - 0.2) * W;
        const ay = H * 0.16;
        const ar = 0.06 * m;
        s.path(`M${ax - ar * 1.6} ${ay}A${ar * 1.6} ${ar * 0.6} 0 1 0 ${ax + ar * 1.6} ${ay}A${ar * 1.6} ${ar * 0.6} 0 1 0 ${ax - ar * 1.6} ${ay}Z`, { fill: cream });
        s.path(rectPath(ax - ar * 1.6, ay - ar * 0.06, ar * 3.2, ar * 0.12), { fill: gold, opacity: 0.8 });
        s.path(rectPath(ax - ar * 0.35, ay + ar * 0.62, ar * 0.7, ar * 0.22), { fill: deep });
        s.path(polyPath([ax - ar * 1.55, ay, ax - ar * 1.95, ay - ar * 0.4, ax - ar * 1.95, ay + ar * 0.4]), { fill: leaf });
      }

      // Big leaves framing the view from the lower corners.
      if (p.leaves) {
        const leafShape = (x: number, y: number, ang: number, L: number, col: string, i: number) => {
          const loc = new Local(s, x, y, ang + 0.05 * sway(i + 4));
          const w = L * 0.32;
          loc.curve([0, 0, L * 0.35, -w, L, 0, L * 0.35, w], { fill: col }, true, 0.8);
          loc.line(0, 0, L * 0.92, 0, { stroke: mix(col, '#ffffff', 0.25), width: 1.5 * u });
        };
        leafShape(-0.02 * W, H * 1.02, -0.85, 0.32 * m, deep, 0);
        leafShape(-0.02 * W, H * 0.95, -0.35, 0.26 * m, mix(deep, leaf, 0.5), 1);
        leafShape(W * 1.02, H * 1.02, Math.PI + 0.75, 0.34 * m, deep, 2);
        leafShape(W * 1.02, H * 0.92, Math.PI + 0.3, 0.24 * m, mix(deep, leaf, 0.4), 3);
      }
    },
  }),
];
