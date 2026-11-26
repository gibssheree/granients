import { defineVector } from '@/engine/vector';
import { Local, circlePath, cleanText, cycles, disc, fmt, lightness, loopArea, polyPath, rectPath, wavePoints } from './shared';

/**
 * Postmodernism: a playful facade of borrowed classical parts. The pastel sheet has a column shaft,
 * an arch and a pediment cut out of it, so the marble beneath shows through; a slab capital, a
 * keystone, a misregistered pediment outline, a dot grid, a chequer strip and a squiggle sit on top,
 * with the slogan set in stepped New Wave lines of clashing weights.
 */

/** A closed loop as path data, running anticlockwise so it cuts a hole under the non-zero rule. */
function hole(pts: number[]): string {
  const p = loopArea(pts) > 0 ? reverse(pts) : pts;
  return polyPath(p);
}
function reverse(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
}

export const generators = [
  defineVector({
    id: 'directions.postmodern',
    name: 'Postmodern facade',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#7ec4cf', '#f6d55c', '#e8603c', '#1d1d1d', '#b7a3d9'], moods: ['vivid', 'soft', 'warm'] },
    params: {
      text: { type: 'text', label: 'Slogan', group: 'shape', default: 'less is a bore', maxLength: 32, rand: ['less is a bore', 'more is more', 'form follows fun', 'irony now', 'post everything'] },
      mirror: { type: 'bool', label: 'Mirror', group: 'shape', default: false, rand: 0.4 },
      dots: { type: 'bool', label: 'Dot grid', group: 'shape', default: true, rand: 0.8 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Off shows the picture beneath everywhere.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#f5cdd3', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      const c = f.colors;
      const ink = [...c].sort((a, b) => lightness(a) - lightness(b))[0] ?? '#1d1d1d';
      const hues = c.filter((x) => x !== ink);
      const h = (i: number) => hues[((i % hues.length) + hues.length) % hues.length] ?? '#7ec4cf';
      const mir = Boolean(p.mirror);
      const X = (x: number) => (mir ? W - x : x);
      const k = cycles(0.1 * Number(p.speed), f.duration);

      // The marble windows: a column shaft, a round-headed arch and a pediment.
      const colX = W * 0.17;
      const colW = 0.1 * m;
      const capY = H * 0.22;
      const baseY = H * 0.86;
      const shaft = [X(colX - colW / 2), capY, X(colX + colW / 2), capY, X(colX + colW / 2), baseY, X(colX - colW / 2), baseY];
      const ax = W * 0.6;
      const aw = 0.34 * m;
      const aTop = H * 0.3;
      const aBot = H * 0.78;
      const archPts: number[] = [X(ax - aw / 2), aBot];
      for (let i = 0; i <= 24; i++) {
        const t = Math.PI + (Math.PI * i) / 24;
        archPts.push(X(ax + Math.cos(t) * (aw / 2)), aTop + aw / 2 + Math.sin(t) * (aw / 2));
      }
      archPts.push(X(ax + aw / 2), aBot);
      const pedX = W * 0.6;
      const ped = [X(pedX - aw * 0.75), aTop - 0.03 * m, X(pedX), aTop - 0.2 * m, X(pedX + aw * 0.75), aTop - 0.03 * m];
      if (p.ground) {
        const outer = `M-2 -2L${fmt(W + 2)} -2L${fmt(W + 2)} ${fmt(H + 2)}L-2 ${fmt(H + 2)}L-4 ${fmt(H / 2)}Z`;
        s.path(outer + hole(shaft) + hole(archPts) + hole(ped), { fill: paper });
      }

      // Column: flutes over the marble, a slab capital and a base.
      for (let i = 1; i < 5; i++) s.path(rectPath(X(colX - colW / 2 + (colW * i) / 5) - 0.6 * u, capY, 1.2 * u, baseY - capY), { fill: ink, opacity: 0.22 });
      s.path(rectPath(X(colX) - colW * 0.85, capY - 0.045 * m, colW * 1.7, 0.045 * m), { fill: h(0) });
      disc(s, X(colX - colW * 0.85), capY - 0.0225 * m, 0.0225 * m, { fill: h(0) });
      disc(s, X(colX + colW * 0.85), capY - 0.0225 * m, 0.0225 * m, { fill: h(0) });
      s.path(rectPath(X(colX) - colW * 0.75, baseY, colW * 1.5, 0.035 * m), { fill: h(1) });
      // A ball balanced on top.
      const bob = Math.sin(f.turn(k)) * 0.008 * m;
      disc(s, X(colX), capY - 0.045 * m - 0.04 * m + bob, 0.04 * m, { fill: h(2) });

      // Arch: a thick yellow band with a keystone.
      const band = 0.035 * m;
      const bandPts: number[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = Math.PI + (Math.PI * i) / 24;
        bandPts.push(X(ax + Math.cos(t) * (aw / 2 + band)), aTop + aw / 2 + Math.sin(t) * (aw / 2 + band));
      }
      for (let i = 24; i >= 0; i--) {
        const t = Math.PI + (Math.PI * i) / 24;
        bandPts.push(X(ax + Math.cos(t) * (aw / 2)), aTop + aw / 2 + Math.sin(t) * (aw / 2));
      }
      s.path(polyPath(bandPts), { fill: h(1) });
      s.path(polyPath([X(ax - 0.03 * m), aTop - band - 0.01 * m, X(ax + 0.03 * m), aTop - band - 0.01 * m, X(ax + 0.02 * m), aTop + 0.02 * m, X(ax - 0.02 * m), aTop + 0.02 * m]), { fill: h(2) });
      s.path(rectPath(Math.min(X(ax - aw / 2 - band), X(ax + aw / 2 + band)), aBot, aw + 2 * band, 0.03 * m), { fill: ink });

      // A pediment outline, knocked out of register.
      s.path(polyPath(ped.map((v, i) => v + (i % 2 === 0 ? 0.015 * m : 0.012 * m))), { fill: null, stroke: ink, width: 2.4 * u, join: 'miter' });

      // Dot grid, chequer strip and squiggle.
      if (p.dots) {
        let d = '';
        for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) d += circlePath(X(W * 0.82 + i * 0.022 * m), H * 0.62 + j * 0.022 * m, 0.0055 * m * (0.8 + 0.2 * Math.sin(f.turn(k, i + j))));
        s.path(d, { fill: ink });
      }
      let ch = '';
      const cs = 0.022 * m;
      for (let i = 0; i < 14; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) ch += rectPath(Math.min(X(W * 0.3 + i * cs), X(W * 0.3 + (i + 1) * cs)), H * 0.9 + j * cs, cs, cs);
      s.path(rectPath(Math.min(X(W * 0.3), X(W * 0.3 + 14 * cs)), H * 0.9, 14 * cs, 2 * cs), { fill: '#ffffff' });
      s.path(ch, { fill: ink });
      const sq = wavePoints(W * 0.78, W * 0.97, H * 0.2, 0.02 * m, 3, f.turn(k));
      s.path(polyPath(sq.map((v, i) => (i % 2 === 0 ? X(v) : v)), false), { stroke: h(0), width: 0.012 * m, fill: null, cap: 'round', join: 'round' });

      // Triangles of confetti.
      const tri = new Local(s, X(W * 0.4), H * 0.18, 0.4 + 0.2 * Math.sin(f.turn(k, 1)));
      tri.poly([0, -0.03 * m, 0.03 * m, 0.02 * m, -0.03 * m, 0.02 * m], { fill: h(2) });

      // The slogan in stepped New Wave lines: clashing weights, wide tracking, one word in a box.
      const words = cleanText(p.text, 'less is a bore').split(' ');
      const tsz = 0.065 * m;
      const tx = mir ? W * 0.07 : W * 0.31;
      let ty = H * 0.42;
      words.slice(0, 5).forEach((w, i) => {
        const heavy = i % 2 === 0;
        const style = { size: tsz * (heavy ? 1 : 0.75), font: 'sans' as const, weight: heavy ? 900 : 300, letterSpacing: heavy ? -0.02 * tsz : 0.25 * tsz };
        const x = tx + i * 0.035 * m;
        if (i === words.length - 1) {
          const tw = s.measure(w, style);
          s.path(rectPath(x - 0.01 * m, ty - style.size * 0.85, tw + 0.02 * m, style.size * 1.1), { fill: ink });
          s.text(w, x, ty, { ...style, fill: paper });
        } else s.text(w, x, ty, { ...style, fill: ink });
        ty += style.size * 1.05;
      });
      const small = Math.max(4.5 * u, 0.015 * m);
      s.group({ translate: [X(W * 0.95), H * 0.95], rotate: -Math.PI / 2 }, () => s.text('ARCHITETTURA · 1984 · ®', 0, 0, { size: small, font: 'sans', weight: 600, letterSpacing: small * 0.3, fill: ink }));
    },
  }),
];
