/**
 * GeneratedObject is the minimal data item produced by the object stream.
 *
 * Per the declared schema in docs/reference/data-model.md, the object payload
 * is the bare envelope only — deviceId, siteId, metric, value and unit are
 * telemetry-only fields and are not emitted here.
 */

import type { Envelope } from './dataItem.js';

/** A generic object item, carrying only the shared envelope fields. */
export interface GeneratedObject extends Envelope {
  readonly type: 'object';
}

let sequence = 0;

/**
 * Monotonic, collision-free id for generated objects.
 *
 * A process-local counter ensures two objects produced within the same
 * millisecond never share an id, and tests can assert deterministic ids after
 * resetObjectIdSequence().
 */
export function nextObjectId(ts: number): string {
  sequence += 1;
  return `obj:${ts}:${sequence}`;
}

/** Reset the id sequence; exists so tests can assert deterministic ids. */
export function resetObjectIdSequence(): void {
  sequence = 0;
}

/** Assemble a GeneratedObject, carrying only the bare envelope fields. */
export function createGeneratedObject(input: { ts: number }): GeneratedObject {
  return {
    id: nextObjectId(input.ts),
    type: 'object',
    ts: input.ts,
  };
}
