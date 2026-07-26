import { profileBounds, profileFor } from '../domain/metricProfiles.js';
import type { Metric } from '../domain/reading.js';
import type { Rng } from './valueSynthesizer.js';

/**
 * Smallest spike distance, in multiples of the healthy band.
 *
 * Healthy values are uniform within ±band, whose standard deviation is at most
 * band/√3 ≈ 0.58·band. Pushing a spike at least 6 bands away therefore lands it
 * beyond z ≈ 10 — comfortably detectable by the downstream k=3 z-score
 * detector even when its rolling window happens to be unusually wide.
 */
export const SPIKE_MIN_BANDS = 6;

/** Extra spread above the minimum so spikes are not all identical. */
export const SPIKE_SPREAD_BANDS = 4;

export interface AnomalyOutcome {
  readonly value: number;
  readonly anomalous: boolean;
}

function spikeValue(metric: Metric, rng: Rng): number {
  const profile = profileFor(metric);
  const magnitude = (SPIKE_MIN_BANDS + rng() * SPIKE_SPREAD_BANDS) * profile.band;
  const direction = rng() < 0.5 ? -1 : 1;
  const raw = profile.baseline + direction * magnitude;
  const factor = 10 ** profile.precision;
  return Math.round(raw * factor) / factor;
}

/**
 * Replace a healthy value with an out-of-band spike at the configured rate.
 *
 * Anomalies are injected deliberately: the downstream detector needs something
 * real to find, so this is a feature of the simulation rather than a fault.
 */
export function maybeInjectAnomaly(
  baseValue: number,
  metric: Metric,
  anomalyRate: number,
  rng: Rng,
): AnomalyOutcome {
  if (rng() >= anomalyRate) {
    return { value: baseValue, anomalous: false };
  }
  return { value: spikeValue(metric, rng), anomalous: true };
}

/** True when a value lies outside the metric's healthy band. */
export function isOutOfBand(value: number, metric: Metric): boolean {
  const { min, max } = profileBounds(profileFor(metric));
  return value < min || value > max;
}
