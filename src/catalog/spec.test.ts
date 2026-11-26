import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORIES, catalogId, slugify } from './spec';

describe('catalogue', () => {
  it('holds the 377 styles of the spec in 17 categories', () => {
    expect(CATEGORIES).toHaveLength(17);
    expect(CATALOG).toHaveLength(377);
    expect(CATEGORIES.map((c) => c.items.length)).toEqual([25, 20, 22, 20, 20, 25, 20, 25, 20, 20, 25, 20, 20, 20, 25, 25, 25]);
  });

  it('gives every item a unique id, including names shared between categories', () => {
    expect(new Set(CATALOG.map((c) => c.id)).size).toBe(CATALOG.length);
    expect(CATALOG.filter((c) => c.name === 'Liquid Chrome').map((c) => c.id)).toEqual(['liquid/liquid-chrome', 'futuristic/liquid-chrome']);
  });

  it('makes plain ids from accented and punctuated names', () => {
    expect(slugify('Möbius Strips')).toBe('mobius-strips');
    expect(slugify('Moiré Patterns')).toBe('moire-patterns');
    expect(catalogId('generative', 'L-System Art')).toBe('generative/l-system-art');
    expect(slugify('80s Graphic Design')).toBe('80s-graphic-design');
  });
});
