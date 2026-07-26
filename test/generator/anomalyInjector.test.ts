import { describe, expect, it } from 'vitest';
import { profileFor } from '../../src/domain/metricProfiles.js';
import { METRICS } from '../../src/domain/reading.js';
import {
  SPIKE_MIN_BANDS,
  isOutOfBand,
  maybeInjectAnomaly,
} from '../../src/generator/anomalyInjector.js';
import type { Rng } from '../../src/generator/valueSynthesizer.js';

/** Drives the injector's successive rng draws deterministically. */
function scriptedRng(draws: number[]): Rng {
  let index = 0;
  return () => draws[Math.min(index++, draws.length - 1)]!;
}

describe('maybeInjectAnomaly', () => {
  it('passes the healthy value through when the draw misses the rate', () => {
    const outcome = maybeInjectAnomaly(22.1, 'temperature', 0.02, scriptedRng([0.9]));
    expect(outcome).toEqual({ value: 22.1, anomalous: false });
  });

  it('spikes when the draw falls under the rate', () => {
    const outcome = maybeInjectAnomaly(22.1, 'temperature', 0.02, scriptedRng([0.01, 0.5, 0.9]));
    expect(outcome.anomalous).toBe(true);
    expect(outcome.value).not.toBe(22.1);
  });

  it('never spikes at rate 0 and always spikes at rate 1', () => {
    expect(maybeInjectAnomaly(22, 'temperature', 0, scriptedRng([0])).anomalous).toBe(false);
    expect(maybeInjectAnomaly(22, 'temperature', 1, scriptedRng([0.99, 0, 0])).anomalous).toBe(true);
  });

  it('spikes far enough out of band to be caught by a k=3 z-score detector', () => {
    for (const metric of METRICS) {
      const profile = profileFor(metric);
      for (const directionDraw of [0.1, 0.9]) {
        const { value } = maybeInjectAnomaly(
          profile.baseline,
          metric,
          1,
          scriptedRng([0, 0, directionDraw]),
        );
        expect(isOutOfBand(value, metric)).toBe(true);
        const distanceInBands = Math.abs(value - profile.baseline) / profile.band;
        expect(distanceInBands).toBeGreaterThanOrEqual(SPIKE_MIN_BANDS);
        // Uniform-in-band noise has sd <= band/sqrt(3); k=3 needs < 1.74 bands.
        expect(distanceInBands).toBeGreaterThan(3 / Math.sqrt(3));
      }
    }
  });

  it('spikes in both directions depending on the direction draw', () => {
    const low = maybeInjectAnomaly(22, 'temperature', 1, scriptedRng([0, 0, 0.1])).value;
    const high = maybeInjectAnomaly(22, 'temperature', 1, scriptedRng([0, 0, 0.9])).value;
    expect(low).toBeLessThan(22);
    expect(high).toBeGreaterThan(22);
  });
});

describe('isOutOfBand', () => {
  it('accepts values on the band boundary', () => {
    expect(isOutOfBand(25, 'temperature')).toBe(false);
    expect(isOutOfBand(25.1, 'temperature')).toBe(true);
    expect(isOutOfBand(18.9, 'temperature')).toBe(true);
  });
});
