import { EventEmitter } from 'node:events';
import type { GeneratedObject } from '../domain/generatedObject.js';
import type { GeneratorType } from '../domain/dataItem.js';
import type { Reading } from '../domain/reading.js';

/** The single event name used for telemetry readings, as declared on the canvas. */
export const READING_EVENT = 'reading';

/** The event name used for generic object items. */
export const OBJECT_EVENT = 'object';

/** Union of all data item types this emitter can carry. */
export type DataItem = Reading | GeneratedObject;

/** Maps each generator type to its SSE event name. */
export const EVENT_FOR_TYPE: Readonly<Record<GeneratorType, string>> = {
  telemetry: READING_EVENT,
  object: OBJECT_EVENT,
};

export interface ReadingEmitter extends EventEmitter {
  /** Begin ticking; calling start twice is a no-op so wiring stays idempotent. */
  start(): void;
  /** Stop ticking and release the interval so the process can exit cleanly. */
  stop(): void;
  readonly running: boolean;
  /** Total items emitted since start — surfaced by /healthz. */
  readonly emittedCount: number;
}

export interface EmitterOptions {
  /** Generator whose tick() produces a DataItem or undefined. */
  readonly generator: { tick(): DataItem | undefined };
  readonly emitIntervalMs: number;
  /** SSE event name to emit; defaults to READING_EVENT for backwards compatibility. */
  readonly eventName?: string;
}

/**
 * Interval scheduler around the generator.
 *
 * The scheduler is separated from the generator so that emission cadence can be
 * driven by fake timers in tests without ever waiting on the wall clock.
 */
export function createEmitter(options: EmitterOptions): ReadingEmitter {
  const emitter = new EventEmitter() as ReadingEmitter;
  const eventName = options.eventName ?? READING_EVENT;
  let timer: NodeJS.Timeout | undefined;
  let emitted = 0;

  function tick(): void {
    const item: DataItem | undefined = options.generator.tick();
    if (!item) return;
    emitted += 1;
    emitter.emit(eventName, item);
  }

  Object.defineProperties(emitter, {
    running: { get: () => timer !== undefined },
    emittedCount: { get: () => emitted },
  });

  emitter.start = () => {
    if (timer) return;
    timer = setInterval(tick, options.emitIntervalMs);
    timer.unref?.();
  };

  emitter.stop = () => {
    if (!timer) return;
    clearInterval(timer);
    timer = undefined;
  };

  return emitter;
}
