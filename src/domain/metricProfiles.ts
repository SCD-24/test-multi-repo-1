import type { Metric } from './reading.js';

/**
 * Per-metric behaviour of a healthy device.
 *
 * Values are modelled as a baseline plus a bounded noise band rather than a raw
 * min/max range, because the anomaly injector needs a notion of "how far out is
 * far enough" — expressed as multiples of that band — for a k=3 z-score
 * detector downstream to reliably flag the spike.
 */
export interface MetricProfile {
  readonly metric: Metric;
  /** Centre of the healthy band. */
  readonly baseline: number;
  /** Half-width of the healthy band: values stay within baseline ± band. */
  readonly band: number;
  /** Decimal places the emitted value is rounded to. */
  readonly precision: number;
}

export const METRIC_PROFILES: Readonly<Record<Metric, MetricProfile>> = {
  temperature: { metric: 'temperature', baseline: 22, band: 3, precision: 2 },
  humidity: { metric: 'humidity', baseline: 45, band: 8, precision: 1 },
  power_draw: { metric: 'power_draw', baseline: 120, band: 15, precision: 1 },
};

/** Inclusive healthy bounds for a metric. */
export function profileBounds(profile: MetricProfile): { min: number; max: number } {
  return { min: profile.baseline - profile.band, max: profile.baseline + profile.band };
}

export function profileFor(metric: Metric): MetricProfile {
  return METRIC_PROFILES[metric];
}
