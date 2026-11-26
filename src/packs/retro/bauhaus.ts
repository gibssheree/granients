import { defineVector } from '@/engine/vector';
import { Local, byChroma, spin, cleanText, cycles, disc, fitSize, ground, lightness } from './shared';

/**
 * A Bauhaus poster: primary circle, square and triangle on off-white paper, crossed by a heavy
 * black bar, with the title set in bold lowercase sans running up the left edge. A half disc turns
 * inside the circle and the small parts slide along the bar.
 */
export const generators = [
  defineVector({
    id: 'retro.bauhaus',
    name: 'Bauhaus poster',
    palette: { mode: 'discrete', min: 3, max: 5, default: ['#d7262b', '#1d40b5', '#f2b705', '#141414'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Title', group: 'shape', default: 'bauhaus', maxLength: 14, rand: ['bauhaus', 'form', 'kunst', 'raum', 'licht', 'bühne', 'werk', 'farbe'] },
      subtitle: { type: 'text', label: 'Small print', group: 'shape', default: 'ausstellung', maxLength: 28, rand: ['ausstellung', 'form und farbe', 'werkstatt', 'vortrag', 'neue typografie'] },
      layout: {
        type: 'select',
        label: 'Layout',
        group: 'shape',
        default: 'diagonal',
        options: [
          { value: 'diagonal', label: 'Diagonal bar' },
          { value: 'stacked', label: 'Stacked forms' },
        ],
        rand: ['diagonal', 'stacked'],
      },
      mirror: { type: 'bool', label: 'Mirror', group: 'shape', default: false, rand: 0.5 },
      scale: { type: 'float', label: 'Shape size', group: 'shape', default: 1, min: 0.7, max: 1.3, rand: [0.9, 1.12] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#efe8d8', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      if (p.ground) ground(s, paper);
      // Black is always the ink; the brightest three other colours are the primaries.
      const ink = '#141414';
      const prim = byChroma(f.colors.filter((c) => lightness(c) > 0.06));
      while (prim.length < 3) prim.push(prim.length === 0 ? '#d7262b' : prim.length === 1 ? '#1d40b5' : '#f2b705');
      const [red, blue, yellow] = [prim[0], prim[1], prim[2]];
      const mirror = Boolean(p.mirror);
      const X = (x: number) => (mirror ? W - x : x);
      const k = Number(p.scale);
      const speed = Number(p.speed);
      const turn = spin(f.phase, cycles(0.1 * speed, f.duration));
      const swing = Math.sin(f.turn(cycles(0.1 * speed, f.duration)));
      const mg = 0.07 * m;

      // Title running up the left edge.
      const word = cleanText(p.text, 'bauhaus').toLowerCase();
      const style = { font: 'sans' as const, weight: 800, letterSpacing: 0 };
      const tsize = fitSize(s, word, style, H - 2 * mg, W * 0.2, -0.02);
      s.group({ translate: [mirror ? W - mg : mg + tsize * 0.74, H - mg], rotate: -Math.PI / 2 }, () =>
        s.text(word, 0, 0, { ...style, size: tsize, letterSpacing: -0.02 * tsize, fill: ink }),
      );
      const left = mg + tsize * 1.1;
      const area = { x: left, y: mg, w: W - left - mg, h: H - 2 * mg };
      const R = Math.min(area.w, area.h) * 0.32 * k;

      if (p.layout === 'stacked') {
        // A column of forms: circle over square over triangle, with a turning half disc.
        const cx = area.x + area.w * 0.55;
        const cy = area.y + area.h * 0.36;
        disc(s, X(cx), cy, R, { fill: red });
        const half = new Local(s, X(cx), cy, mirror ? -turn : turn);
        const pts: number[] = [];
        for (let i = 0; i <= 24; i++) pts.push(Math.cos((Math.PI * i) / 24) * R * 0.62, Math.sin((Math.PI * i) / 24) * R * 0.62);
        half.poly(pts, { fill: yellow });
        const sq = R * 1.15;
        const sy = cy + R * 0.55;
        s.rect(X(cx + R * 0.1) - (mirror ? sq : 0), sy, sq, sq, { fill: blue });
        s.path(`M${X(cx - R * 1.25)} ${sy + sq}L${X(cx - R * 0.15)} ${sy + sq}L${X(cx - R * 0.7)} ${sy + sq - R * 0.95}Z`, { fill: ink });
        const bw = 0.035 * m;
        s.rect(Math.min(X(area.x), X(area.x + area.w)), area.y + area.h * 0.9 - bw / 2 + swing * 0.01 * m, area.w, bw, { fill: ink });
      } else {
        // A big circle crossed by a heavy diagonal bar; square and triangle ride along it.
        const cx = area.x + area.w * 0.6;
        const cy = area.y + area.h * 0.42;
        disc(s, X(cx), cy, R, { fill: red });
        const half = new Local(s, X(cx), cy, mirror ? -turn : turn);
        const pts: number[] = [];
        for (let i = 0; i <= 24; i++) pts.push(Math.cos((Math.PI * i) / 24) * R, Math.sin((Math.PI * i) / 24) * R);
        half.poly(pts, { fill: ink });
        disc(s, X(cx), cy, R * 0.32, { fill: paper });
        const ang = mirror ? Math.PI + Math.PI / 4 : -Math.PI / 4;
        const fy = mirror ? -1 : 1;
        const bar = new Local(s, X(area.x + area.w * 0.12), area.y + area.h * 0.94, ang);
        const len = Math.hypot(area.w, area.h) * 0.98;
        const bw = 0.06 * m;
        bar.rect(0, -bw / 2, len, bw, { fill: ink });
        const slide = (0.5 + 0.5 * swing) * 0.12 * len;
        bar.rect(len * 0.12 + slide, fy * (-bw / 2 - R * 0.62), R * 0.62, fy * R * 0.62, { fill: blue });
        bar.poly([len * 0.42 - slide, (fy * bw) / 2, len * 0.42 - slide + R * 0.7, (fy * bw) / 2, len * 0.42 - slide + R * 0.35, fy * (bw / 2 + R * 0.62)], { fill: yellow });
        // Fine rules and a few dots.
        s.rect(Math.min(X(area.x), X(area.x + area.w * 0.45)), area.y + area.h * 0.08, area.w * 0.45, 1.6 * u, { fill: ink });
        for (let i = 0; i < 4; i++) disc(s, X(area.x + area.w * (0.06 + i * 0.05)), area.y + area.h * 0.15, 0.011 * m, { fill: i === 3 ? red : ink });
      }

      // Small print, bottom right.
      const small = Math.max(6 * u, 0.026 * m);
      const sub = cleanText(p.subtitle, 'ausstellung').toLowerCase();
      const tx = mirror ? mg : W - mg;
      const align = mirror ? 'left' : 'right';
      s.text(sub, tx, H - mg - small * 1.5, { size: small, font: 'sans', weight: 700, fill: ink, align });
      s.text('form · farbe · raum  —  no. 07', tx, H - mg, { size: small * 0.8, font: 'sans', weight: 400, fill: ink, align });
    },
  }),
];
