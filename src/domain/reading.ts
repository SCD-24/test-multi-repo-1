/**
 * The Reading is this component's owned contract: every downstream consumer
 * (Analytics API, and through it the Dashboard) parses exactly this shape, so
 * the type and its units live here rather than being restated per module.
 */

export const METRICS = ['temperature', 'humidity', 'power_draw'] as const;

export type Metric = (typeof METRICS)[number];

/** Unit of measure per metric, as declared in the glossary. */
export const METRIC_UNITS: Readonly<Record<Metric, string>> = {
  temperature: 'C',
  humidity: '%',
  power_draw: 'W',
};

export interface Reading {
  readonly id: string;
  readonly deviceId: string;
  readonly siteId: string;
  readonly metric: Metric;
  readonly value: number;
  readonly unit: string;
  readonly ts: number;
}

let sequence = 0;

/**
 * Monotonic, collision-free id.
 *
 * A process-local counter is used instead of randomness so that two Readings
 * produced within the same millisecond can never share an id, and so tests
 * never have to stub a random source just to assert identity.
 */
export function nextReadingId(deviceId: string, metric: Metric, ts: number): string {
  sequence += 1;
  return `${deviceId}:${metric}:${ts}:${sequence}`;
}

/** Reset the id sequence; exists so tests can assert deterministic ids. */
export function resetReadingIdSequence(): void {
  sequence = 0;
}

/** Assemble a Reading, attaching the unit that belongs to the metric. */
export function createReading(input: {
  deviceId: string;
  siteId: string;
  metric: Metric;
  value: number;
  ts: number;
}): Reading {
  return {
    id: nextReadingId(input.deviceId, input.metric, input.ts),
    deviceId: input.deviceId,
    siteId: input.siteId,
    metric: input.metric,
    value: input.value,
    unit: METRIC_UNITS[input.metric],
    ts: input.ts,
  };
}
