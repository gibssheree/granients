import { describe, expect, it } from 'vitest';
import { paletteFromColors } from '@/engine/color';
import { defaultParams } from '@/engine/params';
import type { Layer, Project } from '@/engine/types';
import { generators } from '@/packs/gradients/classic';
import { classicGradientCss } from './css';
import { crc32, encodePng } from './png';
import { ZipWriter } from './zip';

const classic = generators[0];

function project(): Project {
  return {
    id: 'p',
    name: 'p',
    createdAt: 0,
    updatedAt: 0,
    canvas: { width: 1600, height: 900, background: '#000000', transparent: false },
    timeline: { duration: 10, fps: 30, loop: true },
    adjust: { temperature: 0, saturation: 0, brightness: 0, contrast: 0 },
    layers: [],
  };
}

function layer(params: Record<string, unknown>, colors = ['#ff0000', '#0000ff']): Layer {
  return {
    id: 'l',
    name: 'Gradient',
    entryId: null,
    generatorId: classic.id,
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'normal',
    seed: 1,
    params: { ...defaultParams(classic.params), ...params } as Layer['params'],
    palette: paletteFromColors(colors),
    locks: {},
  };
}

describe('PNG writer', () => {
  it('writes a valid PNG whose pixels decode back exactly, alpha included', async () => {
    const pixels = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
    const blob = await encodePng(pixels, 3, 2);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(blob.type).toBe('image/png');
    expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

    const view = new DataView(bytes.buffer);
    const text = (at: number) => String.fromCharCode(...bytes.slice(at, at + 4));
    expect(text(12)).toBe('IHDR');
    expect(view.getUint32(16)).toBe(3);
    expect(view.getUint32(20)).toBe(2);
    expect([bytes[24], bytes[25]]).toEqual([8, 6]);

    const idatAt = 8 + 12 + 13;
    expect(text(idatAt + 4)).toBe('IDAT');
    const idat = bytes.slice(idatAt + 8, idatAt + 8 + view.getUint32(idatAt));
    const raw = new Uint8Array(await new Response(new Blob([idat]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    expect(raw).toHaveLength((3 * 4 + 1) * 2);
    expect([raw[0], raw[13]]).toEqual([0, 0]);
    expect([...raw.slice(1, 13), ...raw.slice(14, 26)]).toEqual([...pixels]);
    expect(text(bytes.length - 8)).toBe('IEND');
  });

  it('rejects a buffer of the wrong size', async () => {
    await expect(encodePng(new Uint8Array(10), 3, 2)).rejects.toThrow();
  });
});

describe('CSS export', () => {
  it('writes a linear gradient with OKLab blending and an sRGB fallback', () => {
    const { css } = classicGradientCss(layer({ type: 'linear', angle: 135 }), project());
    expect(css).toContain('background: linear-gradient(135deg in oklab, #ff0000 0%, #0000ff 100%);');
    expect(css.match(/background:/g)).toHaveLength(2);
    expect(css).not.toContain('@keyframes');
  });

  it('scales stop positions with Spread about the centre', () => {
    const { css } = classicGradientCss(layer({ type: 'linear', angle: 90, scale: 2 }), project());
    expect(css).toContain('linear-gradient(90deg in oklab, #ff0000 -50%, #0000ff 150%)');
  });

  it('sizes a radial gradient from the canvas diagonal', () => {
    const { css, notes } = classicGradientCss(layer({ type: 'radial', center: [0.25, 0.75], scale: 1 }), project());
    const radius = 0.5 * Math.hypot(1600, 900);
    expect(css).toContain(`radial-gradient(ellipse ${Number(((radius / 1600) * 100).toFixed(2))}% ${Number(((radius / 900) * 100).toFixed(2))}% at 25% 75% in oklab, #ff0000 0%, #0000ff 100%)`);
    expect(notes.join(' ')).toContain('1600:900');
  });

  it('writes a conic gradient from the angle', () => {
    const { css } = classicGradientCss(layer({ type: 'conic', angle: 30, center: [0.5, 0.5] }), project());
    expect(css).toContain('conic-gradient(from 30deg at 50% 50% in oklab, #ff0000 0%, #0000ff 100%)');
  });

  it('repeats and mirrors', () => {
    expect(classicGradientCss(layer({ type: 'linear', angle: 0, scale: 0.5, repeat: 'repeat' }), project()).css).toContain('repeating-linear-gradient(0deg in oklab, #ff0000 25%, #0000ff 75%)');
    expect(classicGradientCss(layer({ type: 'radial', scale: 0.5, repeat: 'mirror' }), project()).css).toContain('#ff0000 0%, #0000ff 100%, #ff0000 200%)');
  });

  it('animates spin and flow with registered properties and a reduced-motion rule', () => {
    const { css } = classicGradientCss(layer({ type: 'linear', angle: 120, spin: 2, flow: -1 }), project());
    expect(css).toContain("@property --gs-angle");
    expect(css).toContain("@property --gs-shift");
    expect(css).toContain('var(--gs-angle) in oklab');
    expect(css).toContain('animation: gs-spin 10s linear infinite, gs-flow 10s linear infinite;');
    expect(css).toContain('to { --gs-angle: 480deg; }');
    expect(css).toContain('to { --gs-shift: -200%; }');
    expect(css).toContain('prefers-reduced-motion');
  });

  it('adds end stops when the palette does not reach the edges', () => {
    const l = { ...layer({ type: 'linear', angle: 90 }), palette: { stops: [{ color: '#111111', pos: 0.2 }, { color: '#eeeeee', pos: 0.6 }] } };
    expect(classicGradientCss(l, project()).css).toContain('#111111 0%, #111111 20%, #eeeeee 60%, #eeeeee 100%');
  });
});

describe('ZIP writer', () => {
  it('uses the standard CRC-32', () => {
    expect(crc32([new TextEncoder().encode('123456789')])).toBe(0xcbf43926);
  });

  it('stores files that a ZIP reader can find, with correct checksums', async () => {
    const zip = new ZipWriter();
    const a = new TextEncoder().encode('first file');
    const b = new TextEncoder().encode('second, longer file contents');
    await zip.add('frames/a.txt', a);
    await zip.add('frames/b.txt', new Blob([b]));
    const bytes = new Uint8Array(await zip.finish().arrayBuffer());
    const view = new DataView(bytes.buffer);
    // End of central directory: the last 22 bytes.
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    let at = view.getUint32(end + 16, true);
    const found: { name: string; data: string; crc: number; expected: number }[] = [];
    for (let i = 0; i < 2; i++) {
      expect(view.getUint32(at, true)).toBe(0x02014b50);
      const size = view.getUint32(at + 20, true);
      const nameLen = view.getUint16(at + 28, true);
      const local = view.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
      expect(view.getUint32(local, true)).toBe(0x04034b50);
      const start = local + 30 + view.getUint16(local + 26, true);
      const data = bytes.subarray(start, start + size);
      found.push({ name, data: new TextDecoder().decode(data), crc: view.getUint32(at + 16, true), expected: crc32([data]) });
      at += 46 + nameLen;
    }
    expect(found.map((f) => f.name)).toEqual(['frames/a.txt', 'frames/b.txt']);
    expect(found.map((f) => f.data)).toEqual(['first file', 'second, longer file contents']);
    for (const f of found) expect(f.crc).toBe(f.expected);
  });
});
