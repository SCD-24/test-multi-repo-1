import { describe, expect, it } from 'vitest';
import { FLEET } from '../../src/domain/fleet.js';
import {
  MIN_SILENCE_MS,
  createDropoutController,
} from '../../src/generator/dropoutController.js';

/** Fake clock so silence entry and exit are pinned, never wall-clock dependent. */
function fakeClock(start = 1_000_000): { now: () => number; advance: (ms: number) => void } {
  let current = start;
  return {
    now: () => current,
    advance: (ms) => {
      current += ms;
    },
  };
}

describe('dropoutController', () => {
  it('keeps a device live when the dice miss the dropout rate', () => {
    const controller = createDropoutController({ dropoutRate: 0.01, rng: () => 0.9, clock: () => 0 });
    expect(controller.rollForSilence('dev-north-1')).toBe(false);
    expect(controller.isSilent('dev-north-1')).toBe(false);
    expect(controller.silentUntil('dev-north-1')).toBeUndefined();
  });

  it('silences a device when the dice hit, and releases it when the window expires', () => {
    const clock = fakeClock();
    const controller = createDropoutController({
      dropoutRate: 0.5,
      rng: () => 0,
      clock: clock.now,
    });

    expect(controller.rollForSilence('dev-north-1')).toBe(true);
    expect(controller.isSilent('dev-north-1')).toBe(true);
    expect(controller.silentUntil('dev-north-1')).toBe(1_000_000 + MIN_SILENCE_MS);

    clock.advance(MIN_SILENCE_MS - 1);
    expect(controller.isSilent('dev-north-1')).toBe(true);

    clock.advance(1);
    expect(controller.isSilent('dev-north-1')).toBe(false);
  });

  it('stays silent long enough for health to reach offline (>30s)', () => {
    const clock = fakeClock();
    const controller = createDropoutController({ dropoutRate: 1, rng: () => 0, clock: clock.now });
    controller.rollForSilence('dev-south-1');
    clock.advance(30_000);
    expect(controller.isSilent('dev-south-1')).toBe(true);
  });

  it('does not re-roll or extend an already silent device', () => {
    const clock = fakeClock();
    const controller = createDropoutController({ dropoutRate: 1, rng: () => 0, clock: clock.now });
    controller.rollForSilence('dev-north-2');
    const firstEnd = controller.silentUntil('dev-north-2');
    clock.advance(1_000);
    expect(controller.rollForSilence('dev-north-2')).toBe(true);
    expect(controller.silentUntil('dev-north-2')).toBe(firstEnd);
  });

  it('scales the silence duration with the rng draw, within the configured bounds', () => {
    const draws = [0, 1]; // first draw hits the rate, second sizes the window
    let index = 0;
    const controller = createDropoutController({
      dropoutRate: 1,
      rng: () => draws[Math.min(index++, draws.length - 1)]!,
      clock: () => 0,
      minSilenceMs: 100,
      maxSilenceMs: 400,
    });
    controller.rollForSilence('dev-central-1');
    expect(controller.silentUntil('dev-central-1')).toBe(400);
  });

  it('excludes silent devices from the live fleet', () => {
    const clock = fakeClock();
    const controller = createDropoutController({ dropoutRate: 1, rng: () => 0, clock: clock.now });
    controller.rollForSilence(FLEET[0]!.deviceId);

    const live = controller.liveDevices(FLEET);
    expect(live).toHaveLength(FLEET.length - 1);
    expect(live.map((device) => device.deviceId)).not.toContain(FLEET[0]!.deviceId);

    clock.advance(MIN_SILENCE_MS);
    expect(controller.liveDevices(FLEET)).toHaveLength(FLEET.length);
  });

  it('defaults to Math.random and Date.now when none are injected', () => {
    const controller = createDropoutController({ dropoutRate: 0 });
    expect(controller.rollForSilence('dev-north-1')).toBe(false);
  });
});
