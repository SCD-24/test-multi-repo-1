/**
 * Environment configuration for the Data Generator.
 *
 * Config is parsed once at startup and validated eagerly: a misconfigured
 * emit interval or rate would otherwise surface much later as silent, wrong
 * telemetry, which is far harder to diagnose than a refusal to boot.
 */

import { GENERATOR_TYPES, isGeneratorType, type GeneratorType } from './domain/dataItem.js';

export interface GeneratorConfig {
  /** Milliseconds between generator ticks (one tick emits at most one Reading). */
  readonly emitIntervalMs: number;
  /** Probability [0,1] that a synthesized value is replaced by an anomalous spike. */
  readonly anomalyRate: number;
  /** Probability [0,1] that a live device enters a silence window on a given tick. */
  readonly dropoutRate: number;
  /** TCP port the HTTP/SSE server listens on. */
  readonly port: number;
  /** Which kind /stream generates when a request omits ?type. */
  readonly generatorType: GeneratorType;
}

/** Raised when the environment cannot produce a valid configuration. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export const CONFIG_DEFAULTS: GeneratorConfig = {
  emitIntervalMs: 1000,
  anomalyRate: 0.02,
  dropoutRate: 0.01,
  port: 4001,
  generatorType: 'telemetry',
};

type Env = Record<string, string | undefined>;

function parseNumber(env: Env, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new ConfigError(`${key} must be a finite number, got "${raw}"`);
  }
  return value;
}

function parsePositiveInt(env: Env, key: string, fallback: number): number {
  const value = parseNumber(env, key, fallback);
  if (!Number.isInteger(value) || value <= 0) {
    throw new ConfigError(`${key} must be a positive integer, got "${value}"`);
  }
  return value;
}

function parseRate(env: Env, key: string, fallback: number): number {
  const value = parseNumber(env, key, fallback);
  if (value < 0 || value > 1) {
    throw new ConfigError(`${key} must be between 0 and 1 inclusive, got "${value}"`);
  }
  return value;
}

function parsePort(env: Env, key: string, fallback: number): number {
  const value = parsePositiveInt(env, key, fallback);
  if (value > 65535) {
    throw new ConfigError(`${key} must be a valid TCP port (1-65535), got "${value}"`);
  }
  return value;
}

function parseGeneratorType(env: Env, key: string, fallback: GeneratorType): GeneratorType {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  if (isGeneratorType(raw)) return raw;
  throw new ConfigError(`${key} must be one of ${GENERATOR_TYPES.join(', ')}, got "${raw}"`);
}

/**
 * Build the configuration from an environment map, applying defaults.
 *
 * @throws ConfigError when any declared variable is present but invalid.
 */
export function loadConfig(env: Env = process.env): GeneratorConfig {
  return {
    emitIntervalMs: parsePositiveInt(env, 'EMIT_INTERVAL_MS', CONFIG_DEFAULTS.emitIntervalMs),
    anomalyRate: parseRate(env, 'ANOMALY_RATE', CONFIG_DEFAULTS.anomalyRate),
    dropoutRate: parseRate(env, 'DROPOUT_RATE', CONFIG_DEFAULTS.dropoutRate),
    port: parsePort(env, 'PORT', CONFIG_DEFAULTS.port),
    generatorType: parseGeneratorType(env, 'GENERATOR_TYPE', CONFIG_DEFAULTS.generatorType),
  };
}
