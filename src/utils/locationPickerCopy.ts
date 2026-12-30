/**
 * Customer-facing wording for the delivery location picker.
 * Technical GPS diagnostics (`fixNote`) are never shown here.
 */

import type { DeliveryLocation } from '@/types/location';
import type { ApproximateReason } from '@/utils/gpsFixQuality';

export type GpsIssue = 'denied' | 'services-off' | 'timeout' | 'unavailable' | 'coarse';

export type PickerNotice = {
  title: string;
  body: string;
  tone: 'warning' | 'error' | 'info';
};

export function gpsIssueNotice(issue: GpsIssue, options: { web: boolean; mapAvailable: boolean }): PickerNotice {
  const alternative = options.mapAvailable ? 'search above or move the map' : 'search above';
  switch (issue) {
    case 'denied':
      return {
        tone: 'error',
        title: 'Location access is off',
        body: options.web
          ? `Allow location for this site in your browser settings, or ${alternative}.`
          : `Allow location access for Mayapur Bazaar, or ${alternative}.`,
      };
    case 'services-off':
      return {
        tone: 'error',
        title: 'Location services are off',
        body: `Turn on location on your device, or ${alternative}.`,
      };
    case 'timeout':
      return {
        tone: 'warning',
        title: 'Couldn’t find you in time',
        body: `Try again in an open area, or ${alternative}.`,
      };
    case 'coarse':
      return {
        tone: 'warning',
        title: 'Precise location is off',
        body: `We only got your general area. Turn on precise location, or ${alternative}.`,
      };
    default:
      return {
        tone: 'warning',
        title: 'Couldn’t get your location',
        body: `Try again, or ${alternative}.`,
      };
  }
}

export function approximateFixNotice(reason: ApproximateReason, mapAvailable: boolean): PickerNotice {
  const check = mapAvailable
    ? 'Check the address and move the map if needed.'
    : 'Check the address before you continue.';
  switch (reason) {
    case 'cached':
      return { tone: 'info', title: 'Using your last known location', body: check };
    case 'mocked':
      return { tone: 'warning', title: 'Check this location', body: `Another app may be changing it. ${check}` };
    default:
      return { tone: 'info', title: 'This location is approximate', body: check };
  }
}

export function addressLookupNotice(offline: boolean): PickerNotice {
  return offline
    ? {
        tone: 'warning',
        title: 'You’re offline',
        body: 'Reconnect to load the address for this spot, or continue with just the location.',
      }
    : {
        tone: 'warning',
        title: 'Couldn’t get this address',
        body: 'Try again, choose another place, or continue with just this location.',
      };
}

const COORDINATE_TEXT = /^-?\d+\.\d+,\s*-?\d+\.\d+$/;

/** True when reverse geocoding produced only coordinate text. */
export function hasNoReadableAddress(location: Pick<DeliveryLocation, 'addressLine1'> | null | undefined): boolean {
  return Boolean(location && COORDINATE_TEXT.test((location.addressLine1 ?? '').trim()));
}

const GENERIC_LABELS = new Set(['current location', 'pinned location', 'selected location']);

/** Short heading for the address panel, preferring the locality. */
export function localityTitle(location: DeliveryLocation): string {
  const locality = location.locality?.trim();
  if (locality) {
    return locality;
  }
  const label = location.label?.trim() ?? '';
  const city = location.city?.trim();
  if (label && !GENERIC_LABELS.has(label.toLowerCase())) {
    return label;
  }
  return city || label || 'Selected location';
}
