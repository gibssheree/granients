import { describe, expect, it } from 'vitest';
import { controlLabels, feedbackPragmas } from './playground';

describe('shader playground comments', () => {
  it('names sliders from // @a comments', () => {
    const code = '// @a Flame height\n  //   @c   Heat  \nfloat x; // @b not at line start\n// @e ignored';
    expect(controlLabels(code)).toEqual({ a: 'Flame height', c: 'Heat' });
  });

  it('reads feedback steps and warm-up, within limits', () => {
    expect(feedbackPragmas('// @steps 16\n// @warmup 150')).toEqual({ steps: 16, warmup: 150 });
    expect(feedbackPragmas('void main() {}')).toEqual({ steps: 1, warmup: 0 });
    expect(feedbackPragmas('// @steps 999\n// @warmup 99999')).toEqual({ steps: 32, warmup: 600 });
  });
});
