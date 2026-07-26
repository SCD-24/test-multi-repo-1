import { describe, expect, it } from 'vitest';
import { DEVICES_PER_SITE, FLEET, SITE_IDS, findDevice } from '../../src/domain/fleet.js';

describe('FLEET', () => {
  it('holds exactly 12 devices', () => {
    expect(FLEET).toHaveLength(12);
  });

  it('places 4 devices in each of the 3 declared sites', () => {
    for (const siteId of SITE_IDS) {
      expect(FLEET.filter((device) => device.siteId === siteId)).toHaveLength(DEVICES_PER_SITE);
    }
  });

  it('gives every device a unique id', () => {
    expect(new Set(FLEET.map((device) => device.deviceId)).size).toBe(FLEET.length);
  });
});

describe('findDevice', () => {
  it('finds a known device', () => {
    expect(findDevice('dev-north-1')).toEqual({ deviceId: 'dev-north-1', siteId: 'site-north' });
  });

  it('returns undefined for an unknown device', () => {
    expect(findDevice('dev-nowhere-9')).toBeUndefined();
  });
});
