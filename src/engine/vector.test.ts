import { describe, expect, it } from 'vitest';
import { contourLines } from './contours';
import { createNoise } from './noise';
import { SvgSurface, smoothPath } from './vector';

describe('SVG surface', () => {
  it('writes shapes, styles and groups as SVG markup', () => {
    const s = new SvgSurface(200, 100, 'a');
    s.background('#101010');
    s.circle(50, 50, 10, { fill: '#ff0000', opacity: 0.5 });
    s.line(0, 0, 10.004, 20.996, { stroke: '#00ff00', width: 2, cap: 'round' });
    s.group({ translate: [10, 20], rotate: Math.PI / 2, scale: 2, opacity: 0.8, clip: [0, 0, 50, 50] }, () => {
      s.rect(1, 2, 3, 4, { stroke: '#0000ff', width: 1.5, dash: [4, 2] }, 1);
    });
    const out = s.markup();
    expect(out).toContain('<rect x="0" y="0" width="200" height="100" fill="#101010"/>');
    expect(out).toContain('<circle cx="50" cy="50" r="10" fill="#ff0000" opacity="0.5"/>');
    expect(out).toContain('<path d="M0 0L10 21" fill="none" stroke="#00ff00" stroke-width="2" stroke-linecap="round"/>');
    expect(out).toContain('<defs><clipPath id="a-clip0"><rect x="0" y="0" width="50" height="50"/></clipPath></defs>');
    expect(out).toContain('<g transform="translate(10 20) rotate(90) scale(2 2)" opacity="0.8" clip-path="url(#a-clip0)">');
    expect(out).toContain('<rect x="1" y="2" width="3" height="4" rx="1" fill="none" stroke="#0000ff" stroke-width="1.5" stroke-dasharray="4 2"/></g>');
    expect(s.unit).toBeCloseTo(0.1);
  });

  it('skips empty paths and zero-radius circles', () => {
    const s = new SvgSurface(10, 10);
    s.path('', { fill: '#fff' });
    s.circle(1, 1, 0, { fill: '#fff' });
    s.poly([1, 2], { stroke: '#fff' });
    expect(s.markup()).toBe('');
  });

  it('draws a smooth curve through every point', () => {
    const d = smoothPath([0, 0, 10, 10, 20, 0, 30, 10]);
    expect(d.startsWith('M0 0C')).toBe(true);
    expect(d.match(/C/g)).toHaveLength(3);
    expect(d.endsWith(' 30 10')).toBe(true);
    expect(smoothPath([0, 0, 10, 0, 10, 10, 0, 10], true).endsWith('Z')).toBe(true);
    expect(smoothPath([0, 0, 5, 5])).toBe('M0 0L5 5');
  });
});

describe('contour lines', () => {
  it('traces one closed loop around a single peak', () => {
    const cols = 6;
    const rows = 6;
    const values = new Float32Array((cols + 1) * (rows + 1));
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) values[j * (cols + 1) + i] = 10 - Math.hypot(i - 3, j - 3) * 3;
    const lines = contourLines(values, cols, rows, 5);
    expect(lines).toHaveLength(1);
    expect(lines[0].closed).toBe(true);
    for (let k = 0; k < lines[0].points.length; k += 2) {
      expect(Math.hypot(lines[0].points[k] - 3, lines[0].points[k + 1] - 3)).toBeCloseTo(5 / 3, 0);
    }
  });

  it('traces an open line across a slope and nothing on flat ground', () => {
    const values = new Float32Array(25);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) values[j * 5 + i] = i;
    const lines = contourLines(values, 4, 4, 1.5);
    expect(lines).toHaveLength(1);
    expect(lines[0].closed).toBe(false);
    expect(lines[0].points.filter((_, k) => k % 2 === 0).every((x) => Math.abs(x - 1.5) < 1e-6)).toBe(true);
    expect(contourLines(new Float32Array(25).fill(3), 4, 4, 1)).toHaveLength(0);
  });
});

describe('JavaScript noise', () => {
  it('is repeatable per seed, bounded, and loops exactly', () => {
    const a = createNoise(5);
    const b = createNoise(5);
    const c = createNoise(6);
    expect(a.n3(1.3, 2.7, 0.4)).toBe(b.n3(1.3, 2.7, 0.4));
    expect(a.n3(1.3, 2.7, 0.4)).not.toBe(c.n3(1.3, 2.7, 0.4));
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 2000; i++) {
      const v = a.n3(i * 0.173, i * 0.091, i * 0.037);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(lo).toBeGreaterThan(-1.1);
    expect(hi).toBeLessThan(1.1);
    expect(hi - lo).toBeGreaterThan(1);
    expect(a.loop2(0.4, 0.9, 0, 3)).toBeCloseTo(a.loop2(0.4, 0.9, 1, 3), 10);
    expect(a.loop2(0.4, 0.9, 0.25, 3)).toBeCloseTo(a.loop2(0.4, 0.9, 1.25, 3), 10);
  });
});

describe('SVG text', () => {
  it('writes escaped text with font, size, anchor and spacing', () => {
    const s = new SvgSurface(100, 100);
    s.text('A < B & C', 50, 40, { size: 24, weight: 700, align: 'center', baseline: 'middle', letterSpacing: 2, fill: '#ff0000', font: 'serif' });
    const out = s.markup();
    expect(out).toContain('>A &lt; B &amp; C</text>');
    expect(out).toContain('font-size="24" font-weight="700"');
    expect(out).toContain('text-anchor="middle"');
    expect(out).toContain('dominant-baseline="central"');
    expect(out).toContain('letter-spacing="2"');
    expect(out).toContain("font-family='Georgia");
    expect(out).toContain('fill="#ff0000"');
  });
});

describe('SVG clipping', () => {
  it('clips a group to a rectangle or to any path', () => {
    const s = new SvgSurface(100, 100, 'x');
    s.group({ clip: [10, 10, 50, 40] }, () => s.circle(30, 30, 20, { fill: '#000' }));
    s.group({ clip: 'M0 0 L100 0 L50 90 Z', translate: [5, 5] }, () => s.rect(0, 0, 100, 100, { fill: '#f00' }));
    const out = s.markup();
    expect(out).toContain('<clipPath id="x-clip0"><rect x="10" y="10" width="50" height="40"/></clipPath>');
    expect(out).toContain('<clipPath id="x-clip1"><path d="M0 0 L100 0 L50 90 Z"/></clipPath>');
    expect(out).toContain('<g transform="translate(5 5)" clip-path="url(#x-clip1)">');
  });
});
