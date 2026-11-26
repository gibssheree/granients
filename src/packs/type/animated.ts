import { defineVector, type TextStyle } from '@/engine/vector';
import { cleanText, clamp01, cycles, easeInBack, easeInCubic, easeOutBack, easeOutBounce, easeOutCubic, fract, ground, readable } from './shared';

/**
 * The classic staggered text animation: the letters arrive one after another (rising out of a
 * mask, popping up with an overshoot, dropping in with a bounce, or spinning into place), hold,
 * and leave in the same order, on a loop. An underline grows with the word and shrinks after it.
 */

const CAP = 0.727;

export const generators = [
  defineVector({
    id: 'type.animated',
    name: 'Staggered letters',
    palette: { mode: 'discrete', min: 1, max: 6, default: ['#ff4f1a', '#2f5bff', '#14a37f', '#e0357f'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'HELLO', maxLength: 20, rand: ['HELLO', 'WELCOME', 'BOUNCE', 'STAGGER', 'TA-DA', 'HOORAY', 'READY', 'ENTER'] },
      style: {
        type: 'select',
        label: 'Entrance',
        group: 'motion',
        default: 'rise',
        options: [
          { value: 'rise', label: 'Rise from a mask' },
          { value: 'pop', label: 'Pop' },
          { value: 'drop', label: 'Drop and bounce' },
          { value: 'spin', label: 'Spin in' },
        ],
        rand: ['rise', 'pop', 'drop', 'spin'],
      },
      stagger: { type: 'float', label: 'Stagger', group: 'motion', hint: 'How far apart the letters start.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.75] },
      hold: { type: 'float', label: 'Hold', group: 'motion', hint: 'How long the word stays complete.', default: 0.35, min: 0.05, max: 0.7, rand: [0.25, 0.45] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.8, 1.4] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 850, min: 300, max: 900, rand: [700, 900] },
      colorful: { type: 'bool', label: 'Colour each letter', group: 'color', default: false, rand: 0.5 },
      background: { type: 'color', label: 'Background', group: 'color', default: '#f6d44a' },
      ink: { type: 'color', label: 'Ink', group: 'color', default: '#161414' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      const ink = String(p.ink);
      ground(s, bg);
      const word = cleanText(p.text, 'HELLO');
      const chars = [...word];
      const n = chars.length;
      const weight = Number(p.weight);
      const base: TextStyle = { size: 100, font: 'sans', weight, letterSpacing: -2.5 };
      const size = Math.min(0.32 * H, (0.8 * W * 100) / Math.max(1, s.measure(word, base)));
      const style: TextStyle = { size, font: 'sans', weight, letterSpacing: -0.025 * size };
      const cap = CAP * size;
      const baseline = H / 2 + cap / 2;
      const ls = style.letterSpacing ?? 0;
      const width = s.measure(word, style);
      const x0 = (W - width) / 2;
      const xs: number[] = [];
      const ws: number[] = [];
      let prefix = '';
      for (const ch of chars) {
        const at = prefix ? s.measure(prefix, style) + ls : 0;
        xs.push(x0 + at);
        ws.push(s.measure(ch, style));
        prefix += ch;
      }

      // One play: letters in (staggered), hold, letters out (same order), a short rest.
      const cyc = cycles(0.2 * Number(p.speed), f.duration);
      const tau = cyc > 0 ? fract(f.phase * cyc + 0.42) : 0.42;
      const dur = 0.16;
      const spread = Number(p.stagger) * 0.28;
      const hold = Number(p.hold);
      const total = 0.04 + spread + dur + hold + spread + dur + 0.06;
      const k = 1 / total;
      const inStart = 0.04 * k;
      const outStart = (0.04 + spread + dur + hold) * k;
      const kind = String(p.style);
      const accents = readable(f.colors, bg, 0.18);
      const accent = accents[0];

      chars.forEach((ch, i) => {
        if (!ch.trim()) return;
        const lag = n > 1 ? (i / (n - 1)) * spread * k : 0;
        const a = clamp01((tau - inStart - lag) / (dur * k));
        const b = clamp01((tau - outStart - lag) / (dur * k));
        if (a <= 0 || b >= 1) return;
        const fill = p.colorful ? accents[i % accents.length] : ink;
        const cx = xs[i] + ws[i] / 2;
        const cy = baseline - cap / 2;
        const draw = () => s.text(ch, -ws[i] / 2, cap / 2, { ...style, fill });
        if (kind === 'pop') {
          const sc = easeOutBack(a, 2.2) * (1 - easeInBack(b, 2.2));
          if (sc > 0.001) s.group({ translate: [cx, cy], scale: sc, rotate: (1 - easeOutCubic(a)) * -0.4 + easeInCubic(b) * 0.4 }, draw);
        } else if (kind === 'drop') {
          const y = -(1 - easeOutBounce(a)) * H * 0.7 + easeInCubic(b) * H * 0.7;
          s.group({ translate: [cx, cy + y], rotate: easeInCubic(b) * 0.6 }, draw);
        } else if (kind === 'spin') {
          const r = (1 - easeOutBack(a, 1.4)) * -Math.PI * 0.75 + easeInCubic(b) * Math.PI * 0.75;
          s.group({ translate: [cx, cy], rotate: r, scale: 0.4 + 0.6 * easeOutCubic(a) * (1 - 0.6 * easeInCubic(b)), opacity: clamp01(a * 2) * (1 - b) }, draw);
        } else {
          const y = (1 - easeOutCubic(a)) * cap * 1.5 - easeInCubic(b) * cap * 1.5;
          s.group({ clip: [xs[i] - size * 0.2, cy - cap * 0.85, ws[i] + size * 0.4, cap * 1.38] }, () => s.group({ translate: [cx, cy + y] }, draw));
        }
      });

      // Underline: grows left to right as the letters arrive, leaves the same way.
      const grow = easeOutCubic(clamp01((tau - inStart) / ((spread + dur) * k)));
      const shrink = easeInCubic(clamp01((tau - outStart) / ((spread + dur) * k)));
      const lx = x0 + width * shrink;
      const lw = width * (grow - shrink);
      if (lw > 0.5) s.path(`M${lx} ${baseline + cap * 0.18}h${lw}v${cap * 0.07}h${-lw}Z`, { fill: accent });
    },
  }),
];
