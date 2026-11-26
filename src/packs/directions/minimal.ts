import { defineVector } from '@/engine/vector';
import { cleanText, cycles, disc, ellipsePath, fmt, ground, inkOn, lightness, rectPath } from './shared';

/**
 * Minimalism: one form, one line, a great deal of empty space. A single disc, arch, slab or ring
 * rests on a hairline horizon at a calm, off-centre point, with a faint reflection beneath it and
 * a line of small spaced capitals. The form rises and settles very slowly.
 */
export const generators = [
  defineVector({
    id: 'directions.minimal',
    name: 'Single form',
    palette: { mode: 'discrete', min: 2, max: 3, default: ['#1d1d1b', '#c4502f', '#b9b2a6'], moods: ['soft', 'warm', 'cool', 'mono'] },
    params: {
      text: { type: 'text', label: 'Caption', group: 'shape', default: 'Less, but better', maxLength: 40, rand: ['Less, but better', 'Stillness', 'One thing, well', 'Room to breathe', 'Quiet', 'Enough'] },
      form: {
        type: 'select',
        label: 'Form',
        group: 'shape',
        default: 'disc',
        options: [
          { value: 'disc', label: 'Disc' },
          { value: 'arch', label: 'Arch' },
          { value: 'slab', label: 'Slab' },
          { value: 'ring', label: 'Ring' },
        ],
        rand: ['disc', 'disc', 'arch', 'slab', 'ring'],
      },
      place: { type: 'float', label: 'Position', group: 'shape', hint: 'Where the form stands along the line.', default: 0.62, min: 0.15, max: 0.85, rand: [0.32, 0.7] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.4, max: 1.8, rand: [0.75, 1.25] },
      horizon: { type: 'float', label: 'Horizon', group: 'shape', default: 0.64, min: 0.35, max: 0.85, rand: [0.58, 0.7] },
      reflection: { type: 'float', label: 'Reflection', group: 'light', default: 0.12, min: 0, max: 0.4, rand: [0.06, 0.18] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#ebe7df', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      if (p.ground) ground(s, paper);
      const lp = lightness(paper);
      const ink = f.colors.find((c) => Math.abs(lightness(c) - lp) > 0.45) ?? inkOn(paper);
      const accent = f.colors.find((c) => c !== ink) ?? ink;
      const quiet = f.colors.find((c) => c !== ink && c !== accent) ?? ink;
      const hy = Number(p.horizon) * H;
      const cx = Number(p.place) * W;
      const R = 0.15 * m * Number(p.size);
      const k = cycles(0.05 * Number(p.speed), f.duration);
      const lift = (0.5 - 0.5 * Math.cos(f.turn(k))) * 0.12 * R;
      const refl = Number(p.reflection);
      const form = String(p.form);

      // The form, and its faint reflection below the line (squashed, so it reads as a surface).
      const drawForm = (sign: number, style: { fill?: string; stroke?: string; width?: number; opacity?: number }) => {
        const base = hy - sign * lift;
        if (form === 'disc') {
          const cy = base - sign * R;
          s.path(sign > 0 ? `M${fmt(cx - R)} ${fmt(cy)}A${fmt(R)} ${fmt(R)} 0 1 1 ${fmt(cx + R)} ${fmt(cy)}A${fmt(R)} ${fmt(R)} 0 1 1 ${fmt(cx - R)} ${fmt(cy)}Z` : ellipsePath(cx, hy + (R + lift) * 0.55, R, R * 0.55), style);
        } else if (form === 'ring') {
          const cy = base - sign * R;
          const w = Math.max(1, 0.06 * R);
          if (sign > 0) disc(s, cx, cy, R - w / 2, { ...style, fill: null, stroke: style.fill ?? style.stroke, width: w });
          else s.path(ellipsePath(cx, hy + (R + lift) * 0.55, R - w / 2, (R - w / 2) * 0.55), { ...style, fill: null, stroke: style.fill ?? style.stroke, width: w * 0.6 });
        } else if (form === 'arch') {
          const w = R * 1.3;
          const h = R * 2.3;
          const top = base - sign * h;
          if (sign > 0) s.path(`M${fmt(cx - w / 2)} ${fmt(base)}L${fmt(cx - w / 2)} ${fmt(top + w / 2)}A${fmt(w / 2)} ${fmt(w / 2)} 0 0 1 ${fmt(cx + w / 2)} ${fmt(top + w / 2)}L${fmt(cx + w / 2)} ${fmt(base)}Z`, style);
          else s.path(rectPath(cx - w / 2, hy, w, (h + lift) * 0.5), style);
        } else {
          const w = R * 0.55;
          const h = R * 2.6;
          if (sign > 0) s.path(rectPath(cx - w / 2, base - h, w, h), style);
          else s.path(rectPath(cx - w / 2, hy, w, (h + lift) * 0.5), style);
        }
      };
      if (refl > 0) drawForm(-1, { fill: quiet, opacity: refl });
      drawForm(1, { fill: accent });

      // The horizon: one hairline from the left margin to the far edge.
      const mg = 0.08 * m;
      s.path(rectPath(mg, hy - Math.max(0.5, 0.6 * u), W - mg, Math.max(1, 1.2 * u)), { fill: ink });

      // Small spaced capitals, and an index number.
      const small = Math.max(4.5 * u, 0.016 * m);
      const cap = cleanText(p.text, 'Less, but better').toUpperCase();
      s.text(cap, mg, H - mg, { size: small, font: 'sans', weight: 500, letterSpacing: small * 0.32, fill: ink });
      s.text('01', W - mg, mg + small, { size: small, font: 'sans', weight: 500, letterSpacing: small * 0.2, fill: ink, align: 'right' });
    },
  }),
];
