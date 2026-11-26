import { defineVector } from '@/engine/vector';
import { byLightness, chroma, cleanText, cycles, disc, fitSize, fmt, ground, lightness, mix, polyPath, shade } from './shared';

/**
 * Art Deco: a symmetrical gold-on-midnight composition. A sunburst fan of rays rises behind a
 * stepped tower crowned with chevrons, framed by stepped corners, fluted lines and a spaced-out
 * title. A band of light sweeps across the rays like a glint on polished metal.
 */
export const generators = [
  defineVector({
    id: 'retro.deco',
    name: 'Art Deco',
    palette: { mode: 'discrete', min: 3, max: 5, default: ['#d6a845', '#f3e6c4', '#1f6f68', '#0e1a2b'], moods: ['warm', 'dark', 'cool', 'vivid'] },
    params: {
      title: { type: 'text', label: 'Title', group: 'shape', default: 'THE GRAND', maxLength: 20, rand: ['THE GRAND', 'PALACE', 'METROPOLIS', 'RIVIERA', 'ODEON', 'EXPRESS', 'SAVOY'] },
      showTitle: { type: 'bool', label: 'Show title', group: 'shape', default: true, rand: 0.75 },
      rays: { type: 'int', label: 'Rays', group: 'shape', default: 28, min: 12, max: 48, rand: [20, 36], animatable: false },
      tower: { type: 'bool', label: 'Tower', group: 'shape', default: true, rand: 0.75 },
      shimmer: { type: 'float', label: 'Shimmer', group: 'light', hint: 'A band of light sweeping across the gold.', default: 0.8, min: 0, max: 1, rand: [0.5, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const sorted = byLightness(f.colors);
      const night = shade(sorted[0], lightness(sorted[0]) > 0.25 ? -0.7 : -0.15);
      const cream = sorted[sorted.length - 1];
      // Gold: the warmest, most colourful light-ish colour.
      const gold = [...f.colors].filter((c) => c !== sorted[0]).sort((a, b) => chroma(b) * (0.4 + lightness(b)) - chroma(a) * (0.4 + lightness(a)))[0] ?? '#d6a845';
      const accent = sorted.length > 3 ? sorted[1] : shade(gold, -0.5);
      if (p.ground) ground(s, night);
      const cx = W / 2;
      const speed = Number(p.speed);
      const k = cycles(0.1 * speed, f.duration);
      const sweep = (f.phase * k) % 1;
      const glint = (t: number) => Number(p.shimmer) * Math.exp(-((((t - sweep + 1.5) % 1) - 0.5) ** 2) / 0.006);

      // Sunburst fan rising from the base of the tower.
      const fy = H * 0.8;
      const R = Math.hypot(W, H);
      const n = Number(p.rays);
      for (let i = 0; i < n; i++) {
        if (i % 2) continue;
        const a0 = Math.PI + (Math.PI * i) / n;
        const a1 = Math.PI + (Math.PI * (i + 1)) / n;
        const t = (i + 0.5) / n;
        const c = mix(mix(accent, gold, 0.35), cream, glint(t) * 0.7);
        s.path(polyPath([cx, fy, cx + Math.cos(a0) * R, fy + Math.sin(a0) * R, cx + Math.cos(a1) * R, fy + Math.sin(a1) * R]), { fill: c, opacity: 0.55 });
      }
      // Concentric arcs with studs.
      for (let j = 0; j < 3; j++) {
        const r = m * (0.34 + j * 0.1);
        s.path(`M${fmt(cx - r)} ${fmt(fy)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(cx + r)} ${fmt(fy)}`, { stroke: gold, width: (j === 1 ? 3.2 : 1.6) * u });
        if (j === 1)
          for (let i = 0; i <= 12; i++) {
            const a = Math.PI + (Math.PI * i) / 12;
            disc(s, cx + Math.cos(a) * r, fy + Math.sin(a) * r, 4.5 * u, { fill: mix(gold, cream, glint(i / 12)) });
          }
      }
      // A half sun at the centre of the fan.
      s.path(`M${fmt(cx - m * 0.2)} ${fmt(fy)}A${fmt(m * 0.2)} ${fmt(m * 0.2)} 0 0 1 ${fmt(cx + m * 0.2)} ${fmt(fy)}Z`, { fill: gold });
      for (let j = 1; j < 5; j++) {
        const r = m * 0.2 * (1 - j * 0.18);
        s.path(`M${fmt(cx - r)} ${fmt(fy)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(cx + r)} ${fmt(fy)}`, { stroke: night, width: 2.4 * u });
      }

      // The stepped tower with fluting, chevrons and a spire.
      if (p.tower) {
        const tw = m * 0.26;
        const steps = 5;
        const base = H;
        const top = H * 0.22;
        const stepH = (base - top) * 0.12;
        let w = tw;
        let y = base;
        const body: number[] = [];
        const left: number[] = [];
        const right: number[] = [];
        for (let i = 0; i < steps; i++) {
          const yTop = i === steps - 1 ? top + stepH : y - (base - top - stepH) / steps;
          left.push(cx - w / 2, y, cx - w / 2, yTop);
          right.push(cx + w / 2, y, cx + w / 2, yTop);
          y = yTop;
          w *= 0.78;
        }
        body.push(...left);
        for (let i = right.length - 2; i >= 0; i -= 2) body.push(right[i], right[i + 1]);
        s.path(polyPath(body), { fill: night });
        s.path(polyPath(body), { stroke: gold, width: 2.4 * u, join: 'miter' });
        // Fluted lines down the face.
        const flutes = 7;
        for (let i = 0; i < flutes; i++) {
          const x = cx + (i - (flutes - 1) / 2) * tw * 0.07;
          s.line(x, H, x, y + stepH * 0.6, { stroke: mix(gold, cream, glint(0.5 + (i - 3) * 0.02) * 0.8), width: 1.4 * u, opacity: 0.85 });
        }
        // Chevrons on the crown and a needle spire.
        for (let i = 0; i < 4; i++) {
          const yy = y + stepH * 0.2 + i * stepH * 0.22;
          const ww = w * 1.1 * (1 - i * 0.12);
          s.poly([cx - ww / 2, yy + stepH * 0.18, cx, yy, cx + ww / 2, yy + stepH * 0.18], { stroke: gold, width: 2.2 * u, join: 'miter' });
        }
        s.path(polyPath([cx - w * 0.18, y, cx, top - H * 0.12, cx + w * 0.18, y]), { fill: gold });
        disc(s, cx, top - H * 0.12, 3.5 * u + 4 * u * glint(0.5), { fill: cream });
      }

      // Stepped frame and side flutes.
      const mg = 0.045 * m;
      const st = 0.035 * m;
      const frame = (o: number) => {
        const x0 = mg + o;
        const y0 = mg + o;
        const x1 = W - mg - o;
        const y1 = H - mg - o;
        return polyPath([x0 + st, y0, x1 - st, y0, x1 - st, y0 + st * 0.5, x1 - st * 0.5, y0 + st * 0.5, x1 - st * 0.5, y0 + st, x1, y0 + st, x1, y1 - st, x1 - st, y1 - st, x1 - st, y1, x0 + st, y1, x0 + st, y1 - st, x0, y1 - st, x0, y0 + st, x0 + st * 0.5, y0 + st, x0 + st * 0.5, y0 + st * 0.5, x0 + st, y0 + st * 0.5]);
      };
      s.path(frame(0), { stroke: gold, width: 2.6 * u, join: 'miter' });
      s.path(frame(st * 0.45), { stroke: gold, width: 1.1 * u, join: 'miter' });
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 5; i++) {
          const x = cx + side * (W * 0.36 + i * 0.012 * m);
          s.line(x, H * 0.3 + i * 0.03 * m, x, H - mg - st * 1.2, { stroke: gold, width: 1.3 * u, opacity: 0.8 });
        }
      }

      if (p.showTitle) {
        const title = cleanText(p.title, 'THE GRAND').toUpperCase();
        const style = { font: 'sans' as const, weight: 300 };
        const size = fitSize(s, title, style, W * 0.6, 0.075 * m, 0.45);
        const ty = mg + st * 1.6 + size;
        s.text(title, cx, ty, { ...style, size, letterSpacing: 0.45 * size, align: 'center', fill: cream });
        const tw = s.measure(title, { ...style, size, letterSpacing: 0.45 * size });
        s.line(cx - tw / 2 - 0.06 * m, ty - size * 0.36, cx - tw / 2 - 0.015 * m, ty - size * 0.36, { stroke: gold, width: 2 * u });
        s.line(cx + tw / 2 + 0.005 * m, ty - size * 0.36, cx + tw / 2 + 0.05 * m, ty - size * 0.36, { stroke: gold, width: 2 * u });
        disc(s, cx - tw / 2 - 0.07 * m, ty - size * 0.36, 3.5 * u, { fill: gold });
        disc(s, cx + tw / 2 + 0.06 * m, ty - size * 0.36, 3.5 * u, { fill: gold });
      }
    },
  }),
];
