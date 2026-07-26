import type { Device } from '../domain/fleet.js';
import { profileBounds, profileFor } from '../domain/metricProfiles.js';
import type { Metric } from '../domain/reading.js';

/** Randomness source in [0, 1); injected so tests can pin edge cases without seeding globals. */
export type Rng = () => number;

/** Share of the band reserved for a device's stable bias, the rest is per-tick noise. */
const BIAS_SHARE = 0.3;

/**
 * Stable per-device offset in [-1, 1].
 *
 * Devices should not all sit exactly on the baseline — a fleet where every unit
 * reports the identical mean is unrealistic and makes site-level aggregation
 * meaningless — but the offset must be deterministic so a device's own history
 * stays coherent across ticks.
 */
export function deviceBias(deviceId: string, metric: Metric): number {
  const seed = `${deviceId}:${metric}`;
  let hash = 0;
  for (const character of seed) {
    hash = (hash * 31 + character.charCodeAt(0)) % 2003;
  }
  return (hash / 2003) * 2 - 1;
}

function round(value: number, precision: number): number {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

/**
 * Produce a healthy (in-band) value for a device+metric.
 *
 * Guaranteed to land within the metric profile's bounds: the device bias takes
 * at most BIAS_SHARE of the band and the noise takes the remainder.
 */
export function synthesizeValue(device: Device, metric: Metric, rng: Rng): number {
  const profile = profileFor(metric);
  const bias = deviceBias(device.deviceId, metric) * BIAS_SHARE * profile.band;
  const noise = (rng() * 2 - 1) * (1 - BIAS_SHARE) * profile.band;
  const { min, max } = profileBounds(profile);
  const value = profile.baseline + bias + noise;
  return round(Math.min(max, Math.max(min, value)), profile.precision);
}
