import { describe, expect, it } from 'vitest';
import { METRIC_PROFILES, profileBounds, profileFor } from '../../src/domain/metricProfiles.js';
import { METRICS } from '../../src/domain/reading.js';

describe('metric profiles', () => {
  it('declares a profile for every metric', () => {
    for (const metric of METRICS) {
      expect(profileFor(metric).metric).toBe(metric);
    }
  });

  it('uses a strictly positive band so healthy values can vary', () => {
    for (const metric of METRICS) {
      expect(METRIC_PROFILES[metric].band).toBeGreaterThan(0);
    }
  });

  it('derives bounds symmetrically around the baseline', () => {
    expect(profileBounds(profileFor('temperature'))).toEqual({ min: 19, max: 25 });
  });
});
