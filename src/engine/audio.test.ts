import { describe, expect, it } from 'vitest';
import { ANALYSIS_RATE, analyseAudio, withRecordedAudio } from './audio';
import { simulatedInputs } from './motion';

const RATE = 44100;
const tone = (hz: number, seconds: number, amp = 0.5) => Float32Array.from({ length: RATE * seconds }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));
const mean = (bands: Float32Array, k: number) => {
  let s = 0;
  for (let i = k; i < bands.length; i += 4) s += bands[i];
  return s / (bands.length / 4);
};

describe('offline sound analysis', () => {
  it('produces one set of bands per sixtieth of a second', () => {
    expect(analyseAudio(tone(440, 2), RATE).length).toBe(2 * ANALYSIS_RATE * 4);
  });

  it('puts low notes in the bass and high notes in the treble', () => {
    const low = analyseAudio(tone(80, 1), RATE);
    const high = analyseAudio(tone(5000, 1), RATE);
    expect(mean(low, 1)).toBeGreaterThan(0.3);
    expect(mean(low, 3)).toBeLessThan(0.05);
    // A single tone fills a few of the treble band's many bins, so its average is modest, as in the live preview.
    expect(mean(high, 3)).toBeGreaterThan(0.02);
    expect(mean(high, 3)).toBeGreaterThan(mean(high, 1) * 4);
  });

  it('is silent for silence and repeatable', () => {
    const quiet = analyseAudio(new Float32Array(RATE), RATE);
    expect(Math.max(...quiet)).toBe(0);
    const a = analyseAudio(tone(200, 1), RATE);
    expect(analyseAudio(tone(200, 1), RATE)).toEqual(a);
  });

  it('replaces only the sound in the inputs, looping the recording', () => {
    const bands = analyseAudio(tone(80, 1), RATE);
    const inputs = withRecordedAudio(simulatedInputs(10), bands);
    const sim = simulatedInputs(10).at(3.2);
    const got = inputs.at(3.2);
    expect(got.pointer).toEqual(sim.pointer);
    expect(got.audio.bass).toBe(bands[Math.floor(0.2 * ANALYSIS_RATE) * 4 + 1]);
  });
});
