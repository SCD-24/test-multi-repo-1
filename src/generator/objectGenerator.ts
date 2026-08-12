/**
 * Generator for generic object items.
 *
 * Deliberately does NOT wire in the anomaly injector or dropout controller —
 * those are scoped to the telemetry path by the architecture; an object tick
 * always returns an item (never silent).
 */

import { createGeneratedObject, type GeneratedObject } from '../domain/generatedObject.js';

/** Options accepted by createObjectGenerator. */
export interface ObjectGeneratorOptions {
  /** Injected clock for tests; defaults to Date.now. */
  readonly clock?: () => number;
}

/** Public interface of the object generator. */
export interface ObjectGenerator {
  /** One tick always produces an item — there is no dropout on this path. */
  tick(): GeneratedObject;
}

/**
 * Produces one GeneratedObject per tick.
 *
 * Unlike the reading generator, tick() never returns undefined: generic objects
 * have no concept of silence or device dropout.
 */
export function createObjectGenerator(options: ObjectGeneratorOptions = {}): ObjectGenerator {
  const clock = options.clock ?? Date.now;

  function tick(): GeneratedObject {
    return createGeneratedObject({ ts: clock() });
  }

  return { tick };
}
