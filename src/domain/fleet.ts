/**
 * The simulated fleet.
 *
 * The fleet is fixed and declared as data (not generated at boot) so that every
 * run of the generator reports the same device ids — downstream health tracking
 * only makes sense if devices are stable across restarts.
 */

export const SITE_IDS = ['site-north', 'site-central', 'site-south'] as const;

export type SiteId = (typeof SITE_IDS)[number];

export const DEVICES_PER_SITE = 4;

export interface Device {
  readonly deviceId: string;
  readonly siteId: SiteId;
}

function devicesForSite(siteId: SiteId): Device[] {
  const shortName = siteId.replace('site-', '');
  return Array.from({ length: DEVICES_PER_SITE }, (_unused, index) => ({
    deviceId: `dev-${shortName}-${index + 1}`,
    siteId,
  }));
}

/** The fixed 12-device fleet: 4 devices in each of the 3 sites. */
export const FLEET: readonly Device[] = SITE_IDS.flatMap(devicesForSite);

/** Look up a device by id; returns undefined for ids outside the fleet. */
export function findDevice(deviceId: string): Device | undefined {
  return FLEET.find((device) => device.deviceId === deviceId);
}
