import { beforeEach, describe, expect, it } from 'vitest';
import {
  createObjectGenerator,
} from '../../src/generator/objectGenerator.js';
import { resetObjectIdSequence } from '../../src/domain/generatedObject.js';

describe('createObjectGenerator', () => {
  beforeEach(() => resetObjectIdSequence());

  it('tick() always returns an item, never undefined', () => {
    const gen = createObjectGenerator();
    expect(gen.tick()).toBeDefined();
  });

  it('the injected clock supplies ts', () => {
    const gen = createObjectGenerator({ clock: () => 9999 });
    expect(gen.tick().ts).toBe(9999);
  });

  it('successive ticks have distinct ids', () => {
    const gen = createObjectGenerator({ clock: () => 1000 });
    const a = gen.tick();
    const b = gen.tick();
    expect(a.id).not.toBe(b.id);
  });
});
