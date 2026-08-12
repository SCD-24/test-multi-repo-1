import { beforeEach, describe, expect, it } from 'vitest';
import {
  createGeneratedObject,
  resetObjectIdSequence,
} from '../../src/domain/generatedObject.js';

describe('createGeneratedObject', () => {
  beforeEach(() => resetObjectIdSequence());

  it('type is always object', () => {
    const obj = createGeneratedObject({ ts: 1000 });
    expect(obj.type).toBe('object');
  });

  it('carries the supplied ts', () => {
    const obj = createGeneratedObject({ ts: 1_700_000_000_000 });
    expect(obj.ts).toBe(1_700_000_000_000);
  });

  it('ids are unique across two calls with the same ts', () => {
    const a = createGeneratedObject({ ts: 1000 });
    const b = createGeneratedObject({ ts: 1000 });
    expect(a.id).not.toBe(b.id);
  });

  it('resetObjectIdSequence makes ids deterministic again', () => {
    const first = createGeneratedObject({ ts: 1000 });
    resetObjectIdSequence();
    const second = createGeneratedObject({ ts: 1000 });
    expect(first.id).toBe(second.id);
  });

  it('returned object has exactly the keys id, type, ts', () => {
    const obj = createGeneratedObject({ ts: 5000 });
    expect(Object.keys(obj).sort()).toEqual(['id', 'ts', 'type']);
  });
});
