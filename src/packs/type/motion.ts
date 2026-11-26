import { defineVector, type Surface, type TextStyle } from '@/engine/vector';
import { cleanText, clamp01, contrast, easeInBack, easeInCubic, easeInOut, easeOutBack, easeOutCubic, easeOutExpo, fract, ground, lerp, readable, rectPath } from './shared';

/**
 * A looping title sequence. Each word gets a scene: a block of colour wipes across, the word
 * arrives in that scene's style (rising out of a mask, slamming in, sliding in as two halves, or
 * tracking in from wide letter-spacing), holds, and leaves before the next wipe. A timecode,
 * scene counter and progress bar run along the bottom, like a motion-graphics edit.
 */

const CAP = 0.727;

interface Letter {
  ch: string;
  x: number;
}

function letters(s: Surface, word: string, style: TextStyle): { list: Letter[]; width: number } {
  const ls = style.letterSpacing ?? 0;
  const list: Letter[] = [];
  let prefix = '';
  for (const ch of word) {
    list.push({ ch, x: prefix ? s.measure(prefix, style) + ls : 0 });
    prefix += ch;
  }
  return { list, width: s.measure(word, style) };
}

export const generators = [
  defineVector({
    id: 'type.motion',
    name: 'Title sequence',
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#111111', '#ffe14d', '#f2efe8', '#ff4b2b'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      text: {
        type: 'text',
        label: 'Words',
        group: 'shape',
        hint: 'Each word gets its own scene.',
        default: 'MAKE IT MOVE',
        maxLength: 48,
        rand: ['MAKE IT MOVE', 'READY SET GO', 'NEW SEASON NOW', 'THINK BIG', 'HELLO THERE FRIEND', 'ONE TWO THREE'],
      },
      pace: { type: 'int', label: 'Plays per loop', group: 'motion', hint: '0 holds the first scene.', default: 1, min: 0, max: 3, rand: [1, 2] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 500, max: 900, rand: [800, 900] },
      bars: { type: 'bool', label: 'Accent bars', group: 'shape', hint: 'Thin bars that lead each wipe.', default: true, rand: 0.7 },
      hud: { type: 'bool', label: 'Timecode and counter', group: 'shape', default: true, rand: 0.75 },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const words = cleanText(p.text, 'MAKE IT MOVE').split(' ').slice(0, 8);
      const scenes = Math.max(3, words.length);
      const colors = f.colors.length > 1 ? f.colors : [...f.colors, '#111111'];
      const n = colors.length;
      const bgOf = (i: number) => colors[(((i % n) + n) % n)];
      const pace = Math.max(0, Math.round(Number(p.pace)));
      // Offset so the first frame shows the first word holding, not an empty wipe.
      const total = (pace > 0 ? fract(f.phase * pace) : 0) * scenes + 0.45;
      const idx = Math.floor(total) % scenes;
      const tau = total - Math.floor(total);
      const bg = bgOf(idx);
      const prev = bgOf(idx - 1 + scenes);
      const others = (c: string) => colors.filter((x) => x !== c);
      const textCol = contrast(others(bg), bg);
      const accent = readable(others(bg).filter((c) => c !== textCol), bg, 0.12)[0] ?? textCol;

      // 1. The wipe from the previous scene's colour.
      const wipe = easeInOut(tau / 0.16);
      ground(s, wipe >= 1 ? bg : prev);
      if (wipe < 1) {
        const dir = idx % 4;
        const lead = Boolean(p.bars);
        const barW = 0.018 * Math.min(W, H);
        if (dir === 0 || dir === 2) {
          const w = W * wipe;
          const x = dir === 0 ? 0 : W - w;
          s.path(rectPath(x, 0, w, H), { fill: bg });
          if (lead) {
            const edge = dir === 0 ? w : W - w;
            const sgn = dir === 0 ? 1 : -1;
            s.path(rectPath(edge + sgn * barW * 1.5 - barW / 2, 0, barW, H), { fill: accent });
            s.path(rectPath(edge + sgn * barW * 3.4 - barW / 4, 0, barW / 2, H), { fill: accent, opacity: 0.7 });
          }
        } else {
          const h = H * wipe;
          const y = dir === 1 ? 0 : H - h;
          s.path(rectPath(0, y, W, h), { fill: bg });
          if (lead) {
            const edge = dir === 1 ? h : H - h;
            const sgn = dir === 1 ? 1 : -1;
            s.path(rectPath(0, edge + sgn * barW * 1.5 - barW / 2, W, barW), { fill: accent });
            s.path(rectPath(0, edge + sgn * barW * 3.4 - barW / 4, W, barW / 2), { fill: accent, opacity: 0.7 });
          }
        }
      }

      // 2. The word, in this scene's style.
      const word = words[idx % words.length];
      const inT = clamp01((tau - 0.08) / 0.3);
      const outT = clamp01((tau - 0.72) / 0.2);
      if (inT > 0 && outT < 1) {
        const base: TextStyle = { size: 100, font: 'sans', weight: Number(p.weight), letterSpacing: -3 };
        const fit = s.measure(word, base);
        const size = Math.min(0.34 * H, (0.84 * W * 100) / Math.max(1, fit));
        const style: TextStyle = { size, font: 'sans', weight: Number(p.weight), letterSpacing: -0.03 * size, fill: textCol };
        const cap = CAP * size;
        const cy = H / 2;
        const baseline = cy + cap / 2;
        const hold = 1 + 0.035 * clamp01((tau - 0.38) / 0.34);
        const kind = idx % 4;
        s.group({ translate: [W / 2, cy], scale: hold }, () =>
          s.group({ translate: [-W / 2, -cy] }, () => {
            if (kind === 0) {
              // Letters rise out of a mask, then leave upward.
              const { list, width } = letters(s, word, style);
              const x0 = (W - width) / 2;
              s.group({ clip: [0, cy - cap * 0.85, W, cap * 1.7] }, () => {
                list.forEach((l, i) => {
                  const k = list.length > 1 ? i / (list.length - 1) : 0;
                  const a = easeOutCubic(clamp01((inT - k * 0.35) / 0.65));
                  const b = easeInCubic(clamp01((outT - k * 0.3) / 0.7));
                  const dy = (1 - a) * cap * 1.6 - b * cap * 1.6;
                  if (l.ch.trim()) s.text(l.ch, x0 + l.x, baseline + dy, style);
                });
              });
              s.path(rectPath((W - width) / 2, baseline + cap * 0.22, width * easeOutCubic(inT) * (1 - easeInCubic(outT)), cap * 0.06), { fill: accent });
            } else if (kind === 1) {
              // Slams in from huge, then squashes flat.
              const sc = lerp(2.6, 1, easeOutExpo(inT));
              const sy = 1 - easeInBack(outT, 2.2);
              s.group({ translate: [W / 2, cy], scale: [sc, sc * Math.max(0.001, sy)] }, () =>
                s.text(word, 0, cap / 2, { ...style, align: 'center', opacity: clamp01(inT * 3) }),
              );
            } else if (kind === 2) {
              // Two halves slide in from opposite sides and leave the other way.
              const a = 1 - easeOutBack(inT, 1.2);
              const b = easeInCubic(outT);
              const shift = W * 0.9;
              s.group({ clip: [0, 0, W, cy] }, () => s.group({ translate: [-a * shift + b * shift, 0] }, () => s.text(word, W / 2, baseline, { ...style, align: 'center' })));
              s.group({ clip: [0, cy, W, H - cy] }, () => s.group({ translate: [a * shift - b * shift, 0] }, () => s.text(word, W / 2, baseline, { ...style, align: 'center' })));
              // The cut line shows only while the halves are moving.
              const cut = Math.max(Math.sin(Math.PI * inT), Math.sin(Math.PI * outT));
              const lw = W * 0.84 * cut;
              if (lw > 0.5) s.path(rectPath((W - lw) / 2, cy - 0.75 * s.unit, lw, 1.5 * s.unit), { fill: accent });
            } else {
              // Tracks in from wide spacing, then spreads out and fades.
              const spread = (1 - easeOutCubic(inT)) * 0.9 + easeInCubic(outT) * 0.9;
              const st = { ...style, letterSpacing: (-0.03 + spread) * size, opacity: clamp01(inT * 1.6) * (1 - outT) };
              s.text(word, W / 2, baseline, { ...st, align: 'center' });
              const lw = W * 0.5 * easeOutCubic(inT) * (1 - easeInCubic(outT));
              s.path(rectPath((W - lw) / 2, baseline + cap * 0.3, lw, cap * 0.05), { fill: accent });
            }
          }),
        );
      }

      // 3. Timecode, counter and progress.
      if (p.hud) {
        const hud = contrast(others(wipe >= 0.5 ? bg : prev), wipe >= 0.5 ? bg : prev);
        const m = 0.04 * Math.min(W, H);
        const small: TextStyle = { size: Math.max(6 * s.unit, 0.026 * Math.min(W, H)), font: 'sans', weight: 600, fill: hud };
        const secs = fract(f.phase) * f.duration;
        const fr = Math.floor((secs % 1) * 25);
        s.text(`00:${String(Math.floor(secs)).padStart(2, '0')}:${String(fr).padStart(2, '0')}`, m, H - m, small);
        s.text(`${String(idx + 1).padStart(2, '0')} / ${String(scenes).padStart(2, '0')}`, W - m, H - m, { ...small, align: 'right' });
        s.text(words.join(' '), m, m + small.size, { ...small, weight: 800 });
        const track = H - m - small.size * 1.9;
        s.path(rectPath(m, track, W - 2 * m, 1 * s.unit), { fill: hud, opacity: 0.25 });
        s.path(rectPath(m, track - 0.5 * s.unit, (W - 2 * m) * fract(f.phase), 2 * s.unit), { fill: hud });
      }
    },
  }),
];
