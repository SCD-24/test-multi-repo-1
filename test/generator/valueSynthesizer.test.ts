import { describe, expect, it, vi } from 'vitest';
import { FLEET } from '../../src/domain/fleet.js';
import { profileBounds, profileFor } from '../../src/domain/metricProfiles.js';
import { METRICS } from '../../src/domain/reading.js';
import { deviceBias, synthesizeValue } from '../../src/generator/valueSynthesizer.js';

const device = FLEET[0]!;

describe('synthesizeValue', () => {
  it('stays inside the profile band for every device, metric and rng extreme', () => {
    for (const metric of METRICS) {
      const { min, max } = profileBounds(profileFor(metric));
      for (const rngValue of [0, 0.5, 0.999999]) {
        for (const fleetDevice of FLEET) {
          const value = synthesizeValue(fleetDevice, metric, () => rngValue);
          expect(value).toBeGreaterThanOrEqual(min);
          expect(value).toBeLessThanOrEqual(max);
        }
      }
    }
  });

  it('draws exactly once from the injected rng', () => {
    const rng = vi.fn(() => 0.42);
    synthesizeValue(device, 'temperature', rng);
    expect(rng).toHaveBeenCalledTimes(1);
  });

  it('moves the value with the rng: a low draw is below a high draw', () => {
    const low = synthesizeValue(device, 'humidity', () => 0);
    const high = synthesizeValue(device, 'humidity', () => 1);
    expect(low).toBeLessThan(high);
  });

  it('rounds to the profile precision', () => {
    const value = synthesizeValue(device, 'humidity', () => 0.3137);
    expect(value).toBe(Number(value.toFixed(1)));
  });

  it('is deterministic for a fixed device, metric and rng draw', () => {
    expect(synthesizeValue(device, 'power_draw', () => 0.7)).toBe(
      synthesizeValue(device, 'power_draw', () => 0.7),
    );
  });
});

describe('deviceBias', () => {
  it('is bounded to [-1, 1]', () => {
    for (const fleetDevice of FLEET) {
      const bias = deviceBias(fleetDevice.deviceId, 'temperature');
      expect(bias).toBeGreaterThanOrEqual(-1);
      expect(bias).toBeLessThanOrEqual(1);
    }
  });

  it('differs across devices so the fleet is not uniform', () => {
    const biases = FLEET.map((fleetDevice) => deviceBias(fleetDevice.deviceId, 'temperature'));
    expect(new Set(biases).size).toBeGreaterThan(1);
  });
});
