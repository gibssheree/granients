import { defineVector, type Surface, type TextStyle } from '@/engine/vector';
import { TAU, byChroma, cleanText, cycles, disc, fmt, ground, inkOn, lightness, polyPath, shade, spin, starPoints } from './shared';

/**
 * Vintage print: a letterpress label in two or three inks. A round badge with lettering set around
 * its rim, a sunrise-over-mountains emblem, a ribbon banner with the title, all over slowly turning
 * sunburst rays. On its own it prints on flat paper; the library entry lays it on real paper texture.
 */

/** A ring between two radii, as one path (the inner circle runs the other way, leaving a hole). */
function annulusPath(cx: number, cy: number, r0: number, r1: number): string {
  const c = (r: number, sweep: number) => `M${fmt(cx - r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 ${sweep} ${fmt(cx + r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 ${sweep} ${fmt(cx - r)} ${fmt(cy)}Z`;
  return c(r1, 1) + c(r0, 0);
}

/** Letters set along a circle, centred on `angle` (radians, 0 = right, clockwise), reading left to right. */
function arcText(s: Surface, text: string, cx: number, cy: number, r: number, angle: number, style: TextStyle, inside: boolean) {
  const chars = [...text];
  const widths = chars.map((ch) => s.measure(ch, style) + (style.letterSpacing ?? 0));
  const total = widths.reduce((a, b) => a + b, 0);
  // On the top arc letters run clockwise; on the bottom arc they run anticlockwise so they stay upright.
  const dir = inside ? -1 : 1;
  let a = angle - (dir * total) / 2 / r;
  chars.forEach((ch, i) => {
    const mid = a + (dir * widths[i]) / 2 / r;
    const x = cx + Math.cos(mid) * r;
    const y = cy + Math.sin(mid) * r;
    s.group({ translate: [x, y], rotate: mid + (inside ? -Math.PI / 2 : Math.PI / 2) }, () => s.text(ch, 0, 0, { ...style, letterSpacing: 0, align: 'center', baseline: 'middle' }));
    a += (dir * widths[i]) / r;
  });
}

export const generators = [
  defineVector({
    id: 'retro.vintageLabel',
    name: 'Vintage label',
    palette: { mode: 'discrete', min: 2, max: 3, default: ['#a8322b', '#1f3352', '#d79a3a'], moods: ['warm', 'cool', 'vivid', 'dark'] },
    params: {
      title: { type: 'text', label: 'Title', group: 'shape', default: 'Golden Hour', maxLength: 18, rand: ['Golden Hour', 'Sunrise', 'High Country', 'Blue Ridge', 'Fine Goods', 'Old Mill', 'Northern Star'] },
      rimTop: { type: 'text', label: 'Rim text (top)', group: 'shape', default: 'QUALITY PROVISIONS', maxLength: 26, rand: ['QUALITY PROVISIONS', 'FINEST SELECTION', 'MOUNTAIN TRADING CO', 'HANDMADE GOODS'] },
      rimBottom: { type: 'text', label: 'Rim text (bottom)', group: 'shape', default: 'EST. 1924', maxLength: 18, rand: ['EST. 1924', 'SINCE 1931', 'EST. 1908', 'NO. 27'] },
      rays: { type: 'int', label: 'Rays', group: 'shape', default: 36, min: 12, max: 60, rand: [24, 44], animatable: false },
      size: { type: 'float', label: 'Badge size', group: 'shape', default: 1, min: 0.6, max: 1.2, rand: [0.9, 1.05] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off to print the inks on a transparent ground (for laying over a paper texture).', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#efe4c8' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      if (p.ground) ground(s, paper);
      const inks = byChroma(f.colors);
      const dark = [...f.colors].sort((a, b) => lightness(a) - lightness(b))[0];
      const red = inks[0] === dark && inks.length > 1 ? inks[1] : inks[0];
      const navy = lightness(dark) < 0.35 ? dark : shade(dark, -0.5);
      const ochre = f.colors.find((c) => c !== red && c !== navy) ?? shade(red, 0.35);
      const speed = Number(p.speed);
      const k = cycles(0.05 * speed, f.duration);
      const cx = W / 2;
      const cy = H / 2;
      const R = 0.44 * m * Number(p.size);

      // Sunburst rays behind the badge, turning slowly.
      const n = Number(p.rays);
      const rot = spin(f.phase, k) / n * 2;
      const far = Math.hypot(W, H);
      let d = '';
      for (let i = 0; i < n; i += 2) {
        const a0 = rot + (i * TAU) / n;
        const a1 = rot + ((i + 1) * TAU) / n;
        d += polyPath([cx, cy, cx + Math.cos(a0) * far, cy + Math.sin(a0) * far, cx + Math.cos(a1) * far, cy + Math.sin(a1) * far]);
      }
      s.path(d, { fill: ochre, opacity: 0.28 });

      // Emblem: rays of a rising sun over mountains, inside the inner disc.
      disc(s, cx, cy, R * 0.7, { fill: ochre });
      const ri = R * 0.7;
      s.group({ clip: [cx - ri, cy - ri, 2 * ri, 2 * ri] }, () => {
        const horizon = cy + ri * 0.18;
        const rise = Math.sin(spin(f.phase, k)) * ri * 0.04;
        let rays = '';
        for (let i = 0; i < 16; i += 2) {
          const a0 = Math.PI + (i * Math.PI) / 16;
          const a1 = Math.PI + ((i + 1) * Math.PI) / 16;
          rays += polyPath([cx, horizon, cx + Math.cos(a0) * ri * 1.2, horizon + Math.sin(a0) * ri * 1.2, cx + Math.cos(a1) * ri * 1.2, horizon + Math.sin(a1) * ri * 1.2]);
        }
        s.path(rays, { fill: shade(ochre, 0.25) });
        const sr = ri * 0.36;
        s.path(`M${fmt(cx - sr)} ${fmt(horizon + rise)}A${fmt(sr)} ${fmt(sr)} 0 0 1 ${fmt(cx + sr)} ${fmt(horizon + rise)}Z`, { fill: red });
        for (let j = 1; j <= 3; j++) s.rect(cx - sr, horizon + rise - sr * 0.16 * j - sr * 0.03, sr * 2, sr * 0.06, { fill: ochre });
        // Two ranges of peaks.
        s.path(polyPath([cx - ri, horizon + ri * 0.05, cx - ri * 0.55, horizon - ri * 0.32, cx - ri * 0.3, horizon - ri * 0.1, cx - ri * 0.05, horizon - ri * 0.42, cx + ri * 0.35, horizon - ri * 0.02, cx + ri * 0.6, horizon - ri * 0.3, cx + ri, horizon + ri * 0.05, cx + ri, cy + ri, cx - ri, cy + ri]), { fill: navy });
        s.path(polyPath([cx - ri * 0.05, horizon - ri * 0.42, cx - ri * 0.16, horizon - ri * 0.26, cx - ri * 0.06, horizon - ri * 0.3, cx + ri * 0.04, horizon - ri * 0.22, cx + ri * 0.1, horizon - ri * 0.3]), { fill: paper });
        s.path(polyPath([cx - ri * 0.55, horizon - ri * 0.32, cx - ri * 0.63, horizon - ri * 0.22, cx - ri * 0.55, horizon - ri * 0.25, cx - ri * 0.47, horizon - ri * 0.2]), { fill: paper });
        for (let j = 0; j < 3; j++) s.rect(cx - ri, horizon + ri * (0.2 + j * 0.11), 2 * ri, ri * 0.035, { fill: ochre, opacity: 0.8 });
      });

      // The badge rings, laid over the emblem as true rings so nothing spills past the inner circle.
      const ring = (r0: number, r1: number, fill: string) => s.path(annulusPath(cx, cy, r0, r1), { fill });
      ring(R * 0.7, R * 0.735, navy);
      ring(R * 0.735, R * 0.915, paper);
      ring(R * 0.915, R * 0.93, navy);
      ring(R * 0.93, R * 0.955, paper);
      ring(R * 0.955, R, navy);
      const ts: TextStyle = { size: R * 0.105, font: 'sans', weight: 800, fill: navy, letterSpacing: R * 0.018 };
      arcText(s, cleanText(p.rimTop, 'QUALITY PROVISIONS').toUpperCase(), cx, cy, R * 0.825, -Math.PI / 2, ts, false);
      arcText(s, cleanText(p.rimBottom, 'EST. 1924').toUpperCase(), cx, cy, R * 0.825, Math.PI / 2, ts, true);
      for (const side of [-1, 1]) s.path(polyPath(starPoints(cx + side * R * 0.825, cy, R * 0.05, R * 0.02, 5)), { fill: red });

      // The ribbon banner with the title.
      const title = cleanText(p.title, 'Golden Hour');
      const by = cy + R * 0.12;
      const bh = R * 0.27;
      const style: TextStyle = { font: 'serif', weight: 700, italic: true, size: bh * 0.62 };
      const tw = Math.max(R * 1.1, s.measure(title, style) + bh * 1.2);
      const bw = Math.min(tw, W * 0.86 - bh * 2);
      const size = Math.min(style.size, (style.size * (bw - bh * 0.8)) / Math.max(1, s.measure(title, style)));
      const flutter = Math.sin(spin(f.phase, k * 2)) * bh * 0.04;
      for (const side of [-1, 1]) {
        const x0 = cx + side * (bw / 2 - bh * 0.25);
        const x1 = cx + side * (bw / 2 + bh * 1.1);
        const y0 = by + bh * 0.28;
        s.path(polyPath([x0, y0, x1, y0 + flutter, x1 - side * bh * 0.35, y0 + bh / 2 + flutter, x1, y0 + bh + flutter, x0, y0 + bh]), { fill: shade(red, -0.35) });
        s.path(polyPath([cx + side * (bw / 2), by + bh, cx + side * (bw / 2 - bh * 0.25), by + bh + bh * 0.28, cx + side * (bw / 2 - bh * 0.25), by + bh]), { fill: navy });
      }
      s.rect(cx - bw / 2, by, bw, bh, { fill: red });
      s.rect(cx - bw / 2 + bh * 0.1, by + bh * 0.1, bw - bh * 0.2, bh * 0.8, { stroke: paper, width: 1.4 * u, fill: null });
      s.text(title, cx, by + bh * 0.53, { ...style, size, align: 'center', baseline: 'middle', fill: Math.abs(lightness(paper) - lightness(red)) > 0.3 ? paper : inkOn(red) });
    },
  }),
];
