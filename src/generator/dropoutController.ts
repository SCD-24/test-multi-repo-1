import type { Device } from '../domain/fleet.js';
import type { Rng } from './valueSynthesizer.js';

/**
 * Default silence window.
 *
 * A dropout is only interesting downstream if it actually drives the device
 * through the health thresholds (online < 5s, stale < 30s, offline otherwise),
 * so the shortest silence still exceeds 30s and the device reaches "offline".
 */
export const MIN_SILENCE_MS = 35_000;
export const MAX_SILENCE_MS = 60_000;

export interface DropoutOptions {
  /** Probability [0,1] that a live device enters a silence window on a tick. */
  readonly dropoutRate: number;
  readonly rng?: Rng;
  readonly clock?: () => number;
  readonly minSilenceMs?: number;
  readonly maxSilenceMs?: number;
}

export interface DropoutController {
  /** True when the device is currently inside a silence window. */
  isSilent(deviceId: string): boolean;
  /** Roll for a new silence window (no-op if already silent); returns the silence state. */
  rollForSilence(deviceId: string): boolean;
  /** Timestamp the device's silence ends, or undefined when it is live. */
  silentUntil(deviceId: string): number | undefined;
  /** Devices not currently silent. */
  liveDevices(devices: readonly Device[]): Device[];
}

/**
 * Per-device silence state machine.
 *
 * State is kept in-process only: a restart is itself a total dropout, and the
 * generator is deliberately stateless beyond the current simulation run.
 */
export function createDropoutController(options: DropoutOptions): DropoutController {
  const rng = options.rng ?? Math.random;
  const clock = options.clock ?? Date.now;
  const minSilence = options.minSilenceMs ?? MIN_SILENCE_MS;
  const maxSilence = options.maxSilenceMs ?? MAX_SILENCE_MS;
  const silenceEnds = new Map<string, number>();

  function activeSilenceEnd(deviceId: string): number | undefined {
    const endsAt = silenceEnds.get(deviceId);
    if (endsAt === undefined) return undefined;
    if (clock() >= endsAt) {
      silenceEnds.delete(deviceId);
      return undefined;
    }
    return endsAt;
  }

  function beginSilence(deviceId: string): void {
    const duration = minSilence + rng() * Math.max(0, maxSilence - minSilence);
    silenceEnds.set(deviceId, clock() + duration);
  }

  return {
    isSilent: (deviceId) => activeSilenceEnd(deviceId) !== undefined,
    silentUntil: (deviceId) => activeSilenceEnd(deviceId),
    rollForSilence(deviceId) {
      if (activeSilenceEnd(deviceId) !== undefined) return true;
      if (rng() >= options.dropoutRate) return false;
      beginSilence(deviceId);
      return true;
    },
    liveDevices: (devices) => devices.filter((device) => activeSilenceEnd(device.deviceId) === undefined),
  };
}
