/**
 * OpenStreetMap Nominatim reverse geocode — used when the Google Maps proxy is offline.
 * Gives road / neighbourhood names (BigBasket-style) that Android's Geocoder often skips.
 *
 * Policy: identify the app, keep requests infrequent (map-drag is already debounced).
 * https://operations.osmfoundation.org/policies/nominatim/
 */

import type { DeliveryLocation } from '@/types/location';

const NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse';
const REQUEST_TIMEOUT_MS = 10_000;
const USER_AGENT = 'MayapurBazaar/1.0 (grocery delivery; location pin reverse-geocode)';

type NominatimAddress = {
  road?: string;
  pedestrian?: string;
  path?: string;
  neighbourhood?: string;
  suburb?: string;
  city_district?: string;
  district?: string;
  county?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
  country?: string;
};

type NominatimReverseResponse = {
  display_name?: string;
  name?: string;
  address?: NominatimAddress;
  error?: string;
};

function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function first(...values: Array<string | undefined>): string {
  for (const value of values) {
    const next = clean(value);
    if (next) {
      return next;
    }
  }
  return '';
}

/** True when the address is only city/state/PIN — not useful for doorstep delivery. */
export function isCoarseDeliveryLocation(
  location: Pick<DeliveryLocation, 'addressLine1' | 'locality' | 'city' | 'state' | 'postalCode'> | null | undefined,
): boolean {
  if (!location) {
    return true;
  }
  const line = clean(location.addressLine1).toLowerCase();
  const city = clean(location.city).toLowerCase();
  const locality = clean(location.locality).toLowerCase();
  const state = clean(location.state).toLowerCase();
  if (!line) {
    return true;
  }
  if (/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(line)) {
    return true;
  }
  if (city && (line === city || line === `${city}, ${state}`.trim())) {
    return true;
  }
  const hasStreetHint =
    /\b(road|rd\.?|street|st\.?|lane|ln\.?|avenue|ave\.?|sarani|path|gali|para|nagar|colony|more|crossing|bypass|highway|nh\s?\d+)\b/i.test(
      location.addressLine1,
    ) ||
    (Boolean(locality) && locality !== city && locality !== state);
  if (!hasStreetHint && city && line.includes(city)) {
    return true;
  }
  return false;
}

export function deliveryLocationFromNominatim(
  data: NominatimReverseResponse,
  latitude: number,
  longitude: number,
  source: DeliveryLocation['source'],
): DeliveryLocation | null {
  const parts = data.address ?? {};
  const road = first(parts.road, parts.pedestrian, parts.path);
  const neighbourhood = first(parts.neighbourhood, parts.suburb, parts.city_district, parts.district);
  const city = first(parts.city, parts.town, parts.village, parts.municipality, parts.county);
  const state = first(parts.state, parts.state_district);
  const postalCode = clean(parts.postcode);
  const country = clean(parts.country) || 'India';

  const addressLine1 = first(
    [road, neighbourhood].filter(Boolean).join(', '),
    neighbourhood,
    road,
    clean(data.name),
    // Last resort: first 2–3 commas of display_name without country.
    clean(data.display_name)
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part && part.toLowerCase() !== country.toLowerCase())
      .slice(0, 3)
      .join(', '),
  );

  if (!addressLine1) {
    return null;
  }

  const label = first(neighbourhood, road, city, 'Selected location');
  const location: DeliveryLocation = {
    id: `${source}-osm-${latitude.toFixed(5)}-${longitude.toFixed(5)}`,
    label,
    addressLine1,
    locality: neighbourhood || undefined,
    city: city || undefined,
    state: state || undefined,
    postalCode: postalCode || undefined,
    country,
    latitude,
    longitude,
    source,
    approximate: true,
    fixKind: source === 'map' ? 'map-pin' : source === 'gps' ? 'fresh-gps' : source === 'search' ? 'search' : undefined,
    fixNote: 'Area from OpenStreetMap — drag the pin onto your door for accuracy.',
  };

  if (isCoarseDeliveryLocation(location) && !road && !neighbourhood) {
    return null;
  }
  return location;
}

export async function nominatimReverseGeocode(
  latitude: number,
  longitude: number,
  source: DeliveryLocation['source'] = 'map',
): Promise<DeliveryLocation | null> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  const url =
    `${NOMINATIM_REVERSE}?lat=${encodeURIComponent(String(latitude))}` +
    `&lon=${encodeURIComponent(String(longitude))}` +
    `&format=jsonv2&addressdetails=1&zoom=18&accept-language=en-IN`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as NominatimReverseResponse;
    if (data.error || !data.address) {
      return null;
    }
    return deliveryLocationFromNominatim(data, latitude, longitude, source);
  } catch (error) {
    if (__DEV__) {
      console.warn('[nominatim:reverse]', error);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}
