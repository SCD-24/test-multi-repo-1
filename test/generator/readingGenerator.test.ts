import { describe, expect, it } from 'vitest';
import { FLEET } from '../../src/domain/fleet.js';
import { METRICS, METRIC_UNITS } from '../../src/domain/reading.js';
import { createDropoutController } from '../../src/generator/dropoutController.js';
import { createReadingGenerator } from '../../src/generator/readingGenerator.js';

describe('readingGenerator.tick', () => {
  it('emits a well-formed Reading for a live device', () => {
    const generator = createReadingGenerator({
      anomalyRate: 0,
      dropoutRate: 0,
      rng: () => 0,
      clock: () => 1_700_000_000_000,
    });
    const reading = generator.tick();
    expect(reading).toBeDefined();
    expect(reading).toMatchObject({
      deviceId: FLEET[0]!.deviceId,
      siteId: FLEET[0]!.siteId,
      metric: 'temperature',
      unit: METRIC_UNITS.temperature,
      ts: 1_700_000_000_000,
    });
    expect(typeof reading!.id).toBe('string');
  });

  it('emits nothing when the picked device is silent', () => {
    const dropout = createDropoutController({ dropoutRate: 1, rng: () => 0, clock: () => 0 });
    dropout.rollForSilence(FLEET[0]!.deviceId);
    const generator = createReadingGenerator({
      anomalyRate: 0,
      dropoutRate: 1,
      rng: () => 0,
      clock: () => 0,
      dropout,
    });
    expect(generator.tick()).toBeUndefined();
  });

  it('never emits for a device the dropout controller reports as silent', () => {
    const generator = createReadingGenerator({ anomalyRate: 0, dropoutRate: 0.5 });
    for (let index = 0; index < 500; index += 1) {
      const reading = generator.tick();
      if (reading) expect(generator.dropout.isSilent(reading.deviceId)).toBe(false);
    }
  });

  it('spreads across the whole fleet and all metrics over many ticks', () => {
    const generator = createReadingGenerator({ anomalyRate: 0.02, dropoutRate: 0 });
    const devices = new Set<string>();
    const metrics = new Set<string>();
    for (let index = 0; index < 2_000; index += 1) {
      const reading = generator.tick();
      if (!reading) continue;
      devices.add(reading.deviceId);
      metrics.add(reading.metric);
    }
    expect(devices.size).toBe(FLEET.length);
    expect([...metrics].sort()).toEqual([...METRICS].sort());
  });

  it('produces some silence over many ticks at a high dropout rate', () => {
    const generator = createReadingGenerator({ anomalyRate: 0, dropoutRate: 0.5 });
    const emitted = Array.from({ length: 200 }, () => generator.tick()).filter(Boolean);
    expect(emitted.length).toBeLessThan(200);
  });

  it('defaults to the real fleet, clock and rng', () => {
    const generator = createReadingGenerator({ anomalyRate: 0, dropoutRate: 0 });
    const reading = generator.tick();
    expect(FLEET.some((device) => device.deviceId === reading!.deviceId)).toBe(true);
    expect(reading!.ts).toBeGreaterThan(0);
  });
});
