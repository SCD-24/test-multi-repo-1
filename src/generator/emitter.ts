import { EventEmitter } from 'node:events';
import type { Reading } from '../domain/reading.js';
import type { ReadingGenerator } from './readingGenerator.js';

/** The single event this component publishes, as declared on the canvas. */
export const READING_EVENT = 'reading';

export interface ReadingEmitter extends EventEmitter {
  /** Begin ticking; calling start twice is a no-op so wiring stays idempotent. */
  start(): void;
  /** Stop ticking and release the interval so the process can exit cleanly. */
  stop(): void;
  readonly running: boolean;
  /** Total Readings emitted since start — surfaced by /healthz. */
  readonly emittedCount: number;
}

export interface EmitterOptions {
  readonly generator: ReadingGenerator;
  readonly emitIntervalMs: number;
}

/**
 * Interval scheduler around the generator.
 *
 * The scheduler is separated from the generator so that emission cadence can be
 * driven by fake timers in tests without ever waiting on the wall clock.
 */
export function createEmitter(options: EmitterOptions): ReadingEmitter {
  const emitter = new EventEmitter() as ReadingEmitter;
  let timer: NodeJS.Timeout | undefined;
  let emitted = 0;

  function tick(): void {
    const reading: Reading | undefined = options.generator.tick();
    if (!reading) return;
    emitted += 1;
    emitter.emit(READING_EVENT, reading);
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
