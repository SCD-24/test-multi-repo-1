import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reading } from '../../src/domain/reading.js';
import type { GeneratedObject } from '../../src/domain/generatedObject.js';
import { READING_EVENT, OBJECT_EVENT, createEmitter } from '../../src/generator/emitter.js';
import type { ReadingGenerator } from '../../src/generator/readingGenerator.js';
import { createDropoutController } from '../../src/generator/dropoutController.js';

function fakeReading(index: number): Reading {
  return {
    id: `r-${index}`,
    type: 'telemetry',
    deviceId: 'dev-north-1',
    siteId: 'site-north',
    metric: 'temperature',
    value: 22 + index,
    unit: 'C',
    ts: index,
  };
}

function fakeObject(index: number): GeneratedObject {
  return { id: `obj-${index}`, type: 'object', ts: index };
}

function stubGenerator(results: (Reading | undefined)[]): ReadingGenerator {
  let index = 0;
  return {
    tick: () => results[Math.min(index++, results.length - 1)],
    dropout: createDropoutController({ dropoutRate: 0 }),
  };
}

describe('emitter', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('emits one reading per interval', () => {
    const emitter = createEmitter({
      generator: stubGenerator([fakeReading(1), fakeReading(2), fakeReading(3)]),
      emitIntervalMs: 1000,
    });
    const received: Reading[] = [];
    emitter.on(READING_EVENT, (reading: Reading) => received.push(reading));

    emitter.start();
    vi.advanceTimersByTime(3000);
    emitter.stop();

    expect(received.map((reading) => reading.id)).toEqual(['r-1', 'r-2', 'r-3']);
    expect(emitter.emittedCount).toBe(3);
  });

  it('emits nothing on a tick the generator skips', () => {
    const emitter = createEmitter({
      generator: stubGenerator([undefined]),
      emitIntervalMs: 500,
    });
    const listener = vi.fn();
    emitter.on(READING_EVENT, listener);

    emitter.start();
    vi.advanceTimersByTime(2000);
    emitter.stop();

    expect(listener).not.toHaveBeenCalled();
    expect(emitter.emittedCount).toBe(0);
  });

  it('uses a custom eventName when supplied', () => {
    const emitter = createEmitter({
      generator: { tick: () => fakeObject(1) },
      emitIntervalMs: 500,
      eventName: OBJECT_EVENT,
    });
    const objectListener = vi.fn();
    const readingListener = vi.fn();
    emitter.on(OBJECT_EVENT, objectListener);
    emitter.on(READING_EVENT, readingListener);

    emitter.start();
    vi.advanceTimersByTime(500);
    emitter.stop();

    expect(objectListener).toHaveBeenCalledOnce();
    expect(readingListener).not.toHaveBeenCalled();
  });

  it('reports running state and is idempotent on start/stop', () => {
    const emitter = createEmitter({ generator: stubGenerator([fakeReading(1)]), emitIntervalMs: 100 });
    expect(emitter.running).toBe(false);

    emitter.start();
    emitter.start();
    expect(emitter.running).toBe(true);

    vi.advanceTimersByTime(100);
    expect(emitter.emittedCount).toBe(1);

    emitter.stop();
    emitter.stop();
    expect(emitter.running).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(emitter.emittedCount).toBe(1);
  });
});
