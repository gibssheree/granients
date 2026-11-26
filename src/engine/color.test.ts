import { describe, expect, it } from 'vitest';
import { bakeRamp, formatColor, hexToOklch, hexToRgb, maxChroma, mixOklab, oklchToHex, paletteFromColors, parseColor, rgbToHex } from './color';

describe('colour conversion', () => {
  it('round-trips hex through sRGB and OKLCH', () => {
    for (const hex of ['#000000', '#ffffff', '#ff1fa8', '#35e04f', '#2f5bff', '#7b3bff', '#808080']) {
      expect(rgbToHex(hexToRgb(hex))).toBe(hex);
      expect(oklchToHex(hexToOklch(hex))).toBe(hex);
    }
  });

  it('gives known OKLCH values', () => {
    const white = hexToOklch('#ffffff');
    expect(white.l).toBeCloseTo(1, 3);
    expect(white.c).toBeLessThan(0.001);
    const red = hexToOklch('#ff0000');
    expect(red.l).toBeCloseTo(0.628, 2);
    expect(red.c).toBeCloseTo(0.2577, 2);
    expect(red.h).toBeCloseTo(29.23, 0);
  });

  it('keeps out-of-gamut colours in sRGB by lowering chroma only', () => {
    const hex = oklchToHex({ l: 0.7, c: 0.37, h: 150 });
    const back = hexToOklch(hex);
    expect(back.l).toBeCloseTo(0.7, 1);
    expect(Math.abs(back.h - 150)).toBeLessThan(4);
    expect(back.c).toBeLessThanOrEqual(maxChroma(0.7, 150) + 0.01);
  });

  it('reads hex, rgb, hsl, oklch and names', () => {
    expect(parseColor('#f0a')).toBe('#ff00aa');
    expect(parseColor('ff00aa')).toBe('#ff00aa');
    expect(parseColor('rgb(255 0 170)')).toBe('#ff00aa');
    expect(parseColor('hsl(120 100% 50%)')).toBe('#00ff00');
    expect(parseColor('rebeccapurple')).toBe('#663399');
    expect(parseColor(formatColor('#3a6bff', 'oklch'))).toBe('#3a6bff');
    expect(parseColor('not a colour')).toBeNull();
  });

  it('formats in each notation', () => {
    expect(formatColor('#FF00AA', 'hex')).toBe('#ff00aa');
    expect(formatColor('#ff00aa', 'rgb')).toBe('rgb(255 0 170)');
    expect(formatColor('#00ff00', 'hsl')).toMatch(/^hsl\(120/);
    expect(formatColor('#ffffff', 'oklch')).toMatch(/^oklch\(100\.0% 0\.000/);
  });
});

describe('palette ramps', () => {
  it('starts and ends on the stop colours and is 256 pixels wide', () => {
    const ramp = bakeRamp(paletteFromColors(['#ff0000', '#0000ff']));
    expect(ramp).toHaveLength(256 * 4);
    expect([...ramp.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...ramp.slice(255 * 4)]).toEqual([0, 0, 255, 255]);
  });

  it('blends through OKLab, so the midpoint matches mixOklab', () => {
    const ramp = bakeRamp(paletteFromColors(['#ff0000', '#0000ff']), 3);
    expect(rgbToHex([ramp[4] / 255, ramp[5] / 255, ramp[6] / 255])).toBe(mixOklab('#ff0000', '#0000ff', 0.5));
  });

  it('honours stop positions and holds the end colours outside them', () => {
    const ramp = bakeRamp({ stops: [{ color: '#000000', pos: 0.5 }, { color: '#ffffff', pos: 0.75 }] }, 5);
    expect([ramp[0], ramp[4], ramp[8]]).toEqual([0, 0, 0]);
    expect([ramp[12], ramp[16]]).toEqual([255, 255]);
  });
});
