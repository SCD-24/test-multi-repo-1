import { describe, expect, it } from 'vitest';
import { GENERATOR_TYPES, isGeneratorType } from '../../src/domain/dataItem.js';

describe('GENERATOR_TYPES', () => {
  it('holds exactly telemetry and object', () => {
    expect(GENERATOR_TYPES).toEqual(['telemetry', 'object']);
    expect(GENERATOR_TYPES).toHaveLength(2);
  });
});

describe('isGeneratorType', () => {
  it('accepts telemetry', () => {
    expect(isGeneratorType('telemetry')).toBe(true);
  });

  it('accepts object', () => {
    expect(isGeneratorType('object')).toBe(true);
  });

  it('rejects Telemetry (wrong case)', () => {
    expect(isGeneratorType('Telemetry')).toBe(false);
  });

  it('rejects empty string', () => {
    expect(isGeneratorType('')).toBe(false);
  });

  it('rejects undefined', () => {
    expect(isGeneratorType(undefined)).toBe(false);
  });

  it('rejects null', () => {
    expect(isGeneratorType(null)).toBe(false);
  });

  it('rejects a number', () => {
    expect(isGeneratorType(0)).toBe(false);
  });

  it('rejects a plain object', () => {
    expect(isGeneratorType({ type: 'telemetry' })).toBe(false);
  });
});
