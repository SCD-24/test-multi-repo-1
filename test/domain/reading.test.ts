import { beforeEach, describe, expect, it } from 'vitest';
import {
  METRICS,
  METRIC_UNITS,
  createReading,
  nextReadingId,
  resetReadingIdSequence,
} from '../../src/domain/reading.js';

describe('metric units', () => {
  it('declares a unit for every metric', () => {
    expect(METRICS.map((metric) => METRIC_UNITS[metric])).toEqual(['C', '%', 'W']);
  });
});

describe('nextReadingId', () => {
  beforeEach(() => resetReadingIdSequence());

  it('never repeats within the same millisecond', () => {
    const ids = [1, 2, 3].map(() => nextReadingId('dev-north-1', 'temperature', 1000));
    expect(new Set(ids).size).toBe(3);
  });

  it('embeds device, metric and timestamp', () => {
    expect(nextReadingId('dev-north-1', 'humidity', 42)).toBe('dev-north-1:humidity:42:1');
  });
});

describe('createReading', () => {
  beforeEach(() => resetReadingIdSequence());

  it('attaches the unit belonging to the metric', () => {
    const reading = createReading({
      deviceId: 'dev-south-2',
      siteId: 'site-south',
      metric: 'power_draw',
      value: 118.4,
      ts: 1_700_000_000_000,
    });
    expect(reading).toEqual({
      id: 'dev-south-2:power_draw:1700000000000:1',
      type: 'telemetry',
      deviceId: 'dev-south-2',
      siteId: 'site-south',
      metric: 'power_draw',
      value: 118.4,
      unit: 'W',
      ts: 1_700_000_000_000,
    });
  });

  it('returns type === telemetry', () => {
    const reading = createReading({
      deviceId: 'dev-north-1',
      siteId: 'site-north',
      metric: 'temperature',
      value: 22.5,
      ts: 1_000_000,
    });
    expect(reading.type).toBe('telemetry');
  });
});
