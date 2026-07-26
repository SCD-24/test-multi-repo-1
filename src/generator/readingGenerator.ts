import { FLEET, type Device } from '../domain/fleet.js';
import { METRICS, createReading, type Metric, type Reading } from '../domain/reading.js';
import { maybeInjectAnomaly } from './anomalyInjector.js';
import { createDropoutController, type DropoutController } from './dropoutController.js';
import { synthesizeValue, type Rng } from './valueSynthesizer.js';

export interface ReadingGeneratorOptions {
  readonly anomalyRate: number;
  readonly dropoutRate: number;
  readonly fleet?: readonly Device[];
  readonly rng?: Rng;
  readonly clock?: () => number;
  /** Injectable so tests can force silence without driving the dice. */
  readonly dropout?: DropoutController;
}

export interface ReadingGenerator {
  /** One simulation tick: at most one Reading, or undefined if the picked device is silent. */
  tick(): Reading | undefined;
  readonly dropout: DropoutController;
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))]!;
}

/**
 * Produces at most one Reading per tick.
 *
 * A silent device yields nothing at all rather than a substitute Reading from
 * another device: the silence is the point — downstream health must be able to
 * observe the gap and move the device online → stale → offline.
 */
export function createReadingGenerator(options: ReadingGeneratorOptions): ReadingGenerator {
  const rng = options.rng ?? Math.random;
  const clock = options.clock ?? Date.now;
  const fleet = options.fleet ?? FLEET;
  const dropout =
    options.dropout ??
    createDropoutController({ dropoutRate: options.dropoutRate, rng, clock });

  function tick(): Reading | undefined {
    const device = pick(fleet, rng);
    const metric: Metric = pick(METRICS, rng);
    if (dropout.rollForSilence(device.deviceId)) return undefined;
    const healthy = synthesizeValue(device, metric, rng);
    const { value } = maybeInjectAnomaly(healthy, metric, options.anomalyRate, rng);
    return createReading({
      deviceId: device.deviceId,
      siteId: device.siteId,
      metric,
      value,
      ts: clock(),
    });
  }

  return { tick, dropout };
}
