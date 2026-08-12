import { describe, expect, it } from 'vitest';
import { CONFIG_DEFAULTS, ConfigError, loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('applies declared defaults for an empty environment', () => {
    expect(loadConfig({})).toEqual(CONFIG_DEFAULTS);
  });

  it('treats blank values as absent', () => {
    expect(loadConfig({ EMIT_INTERVAL_MS: '  ', PORT: '' })).toEqual(CONFIG_DEFAULTS);
  });

  it('applies overrides from the environment', () => {
    const config = loadConfig({
      EMIT_INTERVAL_MS: '250',
      ANOMALY_RATE: '0.5',
      DROPOUT_RATE: '0',
      PORT: '8080',
    });
    expect(config).toEqual({
      emitIntervalMs: 250,
      anomalyRate: 0.5,
      dropoutRate: 0,
      port: 8080,
      generatorType: 'telemetry',
    });
  });

  it.each([
    ['EMIT_INTERVAL_MS', 'abc'],
    ['EMIT_INTERVAL_MS', '0'],
    ['EMIT_INTERVAL_MS', '-5'],
    ['EMIT_INTERVAL_MS', '1.5'],
    ['ANOMALY_RATE', '1.01'],
    ['ANOMALY_RATE', '-0.1'],
    ['ANOMALY_RATE', 'NaN'],
    ['DROPOUT_RATE', '2'],
    ['PORT', '70000'],
    ['PORT', 'http'],
  ])('rejects %s=%s', (key, value) => {
    expect(() => loadConfig({ [key]: value })).toThrow(ConfigError);
  });

  it('names the offending variable in the error message', () => {
    expect(() => loadConfig({ ANOMALY_RATE: '3' })).toThrow(/ANOMALY_RATE/);
  });

  it('reads process.env when no environment is supplied', () => {
    const previous = process.env.EMIT_INTERVAL_MS;
    const previousPort = process.env.PORT;
    process.env.EMIT_INTERVAL_MS = '123';
    process.env.PORT = '4444';
    try {
      expect(loadConfig()).toMatchObject({ emitIntervalMs: 123, port: 4444 });
    } finally {
      restore('EMIT_INTERVAL_MS', previous);
      restore('PORT', previousPort);
    }
  });
});

function restore(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

describe('GENERATOR_TYPE', () => {
  it('defaults to telemetry when unset', () => {
    expect(loadConfig({}).generatorType).toBe('telemetry');
  });

  it('accepts object', () => {
    expect(loadConfig({ GENERATOR_TYPE: 'object' }).generatorType).toBe('object');
  });

  it('blank string falls back to the default', () => {
    expect(loadConfig({ GENERATOR_TYPE: '' }).generatorType).toBe('telemetry');
  });

  it('rejects Telemetry (wrong case)', () => {
    expect(() => loadConfig({ GENERATOR_TYPE: 'Telemetry' })).toThrow(ConfigError);
  });

  it('rejects bogus', () => {
    expect(() => loadConfig({ GENERATOR_TYPE: 'bogus' })).toThrow(ConfigError);
  });
});

describe('config error', () => {
  it('is identifiable by name', () => {
    expect(new ConfigError('boom').name).toBe('ConfigError');
  });
});
