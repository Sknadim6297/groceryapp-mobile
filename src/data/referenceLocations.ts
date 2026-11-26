import type { DeliveryLocation } from '@/types/location';

/**
 * Offline catalog suggestions for Select Delivery Location.
 * Not customer saved addresses. Used when device geocoding is empty or as supplemental matches.
 * Coordinates are approximate city/locality centers — not doorstep accuracy.
 */
export const referenceLocations: readonly DeliveryLocation[] = [
  {
    id: 'mayapur',
    label: 'Mayapur',
    addressLine1: 'Mayapur',
    locality: 'Mayapur',
    city: 'Nadia',
    state: 'West Bengal',
    postalCode: '741313',
    country: 'India',
    latitude: 23.4241,
    longitude: 88.3915,
    source: 'search',
  },
  {
    id: 'kestopur',
    label: 'Kestopur',
    addressLine1: 'Kestopur',
    locality: 'Kestopur',
    city: 'Kolkata',
    state: 'West Bengal',
    postalCode: '700102',
    country: 'India',
    latitude: 22.5958,
    longitude: 88.4332,
    source: 'search',
  },
  {
    id: 'rajarhat',
    label: 'Rajarhat',
    addressLine1: 'Rajarhat',
    locality: 'Rajarhat',
    city: 'Kolkata',
    state: 'West Bengal',
    postalCode: '700135',
    country: 'India',
    latitude: 22.6231,
    longitude: 88.4471,
    source: 'search',
  },
  {
    id: 'charbagh',
    label: 'Charbagh',
    addressLine1: 'Charbagh',
    locality: 'Charbagh',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    postalCode: '226004',
    country: 'India',
    latitude: 26.8322,
    longitude: 80.9214,
    source: 'search',
  },
];

function cleanAddressPart(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (trimmed.length === 0) {
    return null;
  }
  // Reject raw JSON blobs / fragments that leaked from ASP.NET varchar storage or a
  // comma-split of JSON (city became `"City":"Mayapur"`, header showed "Deliver to {").
  if (
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('"') ||
    /"[A-Za-z]+"\s*:/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Human-readable delivery line for Home header, cart, and checkout.
 * Never renders JSON leftovers such as `{"Address":...` (which looked like "Deliver to {").
 */
export function formatDeliveryAddress(location: DeliveryLocation): string {
  const street = cleanAddressPart(location.addressLine1);
  const locality = cleanAddressPart(location.locality);
  const landmark = cleanAddressPart(location.landmark);
  const city = cleanAddressPart(location.city);
  const state = cleanAddressPart(location.state);
  const postalCode = cleanAddressPart(location.postalCode);
  const includeLocality =
    Boolean(locality) && (!street || !street.toLowerCase().includes(locality!.toLowerCase()));

  return [street, includeLocality ? locality : null, landmark, city, state, postalCode]
    .filter((part): part is string => Boolean(part && part.length > 0))
    .join(', ');
}
