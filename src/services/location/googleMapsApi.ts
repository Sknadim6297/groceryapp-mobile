import type { DeliveryLocation, LocationSearchResult } from '@/types/location';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { MAPS_PROXY_API, MAPS_PROXY_AVAILABLE } from '@/constants/mapsProxy';

/**
 * Google Geocoding + Places Autocomplete (New) via the BACKEND PROXY.
 *
 * No Google key is used or bundled here: the Android Maps SDK key cannot call REST APIs, and a
 * REST-capable key must never ship in the APK. The proxy holds the server key and returns the
 * unmodified Google response bodies, so the parsing below stays the same.
 * Disabled until `MAPS_PROXY_AVAILABLE` is true (backend routes are pending — see mapsProxy.ts).
 */

const REQUEST_TIMEOUT_MS = 10_000;

type GeocodeResult = {
  formatted_address?: string;
  address_components?: {
    long_name: string;
    short_name: string;
    types: string[];
  }[];
  geometry?: {
    location?: { lat: number; lng: number };
  };
};

type GeocodeResponse = {
  status: string;
  results?: GeocodeResult[];
  error_message?: string;
};

/** True only when the backend Places/Geocoding proxy is live. */
export function isGoogleMapsApiConfigured(): boolean {
  return MAPS_PROXY_AVAILABLE;
}

function component(
  parts: GeocodeResult['address_components'],
  type: string,
): string {
  const hit = parts?.find((part) => part.types.includes(type));
  return hit?.long_name?.trim() ?? '';
}

function addressFromGeocode(
  result: GeocodeResult,
  latitude: number,
  longitude: number,
  source: DeliveryLocation['source'],
): DeliveryLocation {
  const parts = result.address_components ?? [];
  const streetNumber = component(parts, 'street_number');
  const route = component(parts, 'route');
  const premise = component(parts, 'premise');
  const sublocality =
    component(parts, 'sublocality_level_1') ||
    component(parts, 'sublocality_level_2') ||
    component(parts, 'sublocality') ||
    component(parts, 'neighborhood');
  const locality =
    component(parts, 'locality') ||
    component(parts, 'administrative_area_level_2') ||
    sublocality;
  const street = [streetNumber, route].filter(Boolean).join(' ');
  // Prefer road + neighbourhood (BigBasket-style) over a huge formatted_address dump.
  const compactLine = [street || premise, sublocality].filter(Boolean).join(', ');
  const addressLine1 =
    compactLine ||
    street ||
    premise ||
    sublocality ||
    result.formatted_address ||
    locality;
  const city = component(parts, 'locality') || component(parts, 'administrative_area_level_2');
  const state = component(parts, 'administrative_area_level_1');
  const postalCode = component(parts, 'postal_code');
  const country = component(parts, 'country');
  const label = sublocality || route || locality || city || 'Selected location';

  return {
    id: `${source}-${latitude.toFixed(5)}-${longitude.toFixed(5)}`,
    label,
    addressLine1: addressLine1 || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
    locality: sublocality || undefined,
    city: city || undefined,
    state: state || undefined,
    postalCode: postalCode || undefined,
    country: country || undefined,
    latitude,
    longitude,
    source,
    approximate: source === 'search',
    fixKind: source === 'map' ? 'map-pin' : source === 'search' ? 'search' : undefined,
    fixNote:
      source === 'search'
        ? 'Google Places result — adjust the map pin for doorstep accuracy.'
        : undefined,
  };
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function googleReverseGeocode(
  latitude: number,
  longitude: number,
  source: DeliveryLocation['source'] = 'map',
): Promise<DeliveryLocation | null> {
  if (!MAPS_PROXY_AVAILABLE) {
    return null;
  }
  const url =
    `${MAPS_PROXY_API.reverseGeocode}?lat=${encodeURIComponent(String(latitude))}` +
    `&lng=${encodeURIComponent(String(longitude))}&language=en&region=in`;
  try {
    const data = await fetchJson<GeocodeResponse>(url);
    if (data.status !== 'OK' || !data.results?.length) {
      if (__DEV__ && data.status !== 'ZERO_RESULTS') {
        console.warn('[google-geocode:reverse]', data.status, data.error_message ?? '');
      }
      return null;
    }
    // Prefer a result with a road / neighbourhood over a coarse city-only hit.
    const ranked = [...data.results].sort((left, right) => {
      const score = (result: GeocodeResult) => {
        const parts = result.address_components ?? [];
        return (
          (parts.some((part) => part.types.includes('route')) ? 4 : 0) +
          (parts.some((part) => part.types.includes('sublocality') || part.types.includes('sublocality_level_1'))
            ? 3
            : 0) +
          (parts.some((part) => part.types.includes('neighborhood')) ? 2 : 0) +
          (parts.some((part) => part.types.includes('street_number')) ? 1 : 0)
        );
      };
      return score(right) - score(left);
    });
    return addressFromGeocode(ranked[0]!, latitude, longitude, source);
  } catch (error) {
    if (__DEV__) {
      console.warn('[google-geocode:reverse]', error);
    }
    return null;
  }
}

export async function googleForwardGeocode(query: string): Promise<LocationSearchResult[]> {
  const trimmed = query.trim();
  if (!MAPS_PROXY_AVAILABLE || trimmed.length < 2) {
    return [];
  }
  const url =
    `${MAPS_PROXY_API.geocode}?address=${encodeURIComponent(trimmed)}` +
    `&language=en&region=in&components=country:IN`;
  try {
    const data = await fetchJson<GeocodeResponse>(url);
    if (data.status !== 'OK' || !data.results?.length) {
      return [];
    }
    return data.results.slice(0, 6).map((result, index) => {
      const lat = result.geometry?.location?.lat ?? 0;
      const lng = result.geometry?.location?.lng ?? 0;
      const location = addressFromGeocode(result, lat, lng, 'search');
      return {
        id: `ggeo-${index}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
        title: location.locality || location.label || trimmed,
        subtitle: result.formatted_address || formatDeliveryAddress(location),
        location,
      };
    });
  } catch (error) {
    if (__DEV__) {
      console.warn('[google-geocode:forward]', error);
    }
    return [];
  }
}

type PlacesAutocompleteResponse = {
  suggestions?: {
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: {
        mainText?: { text?: string };
        secondaryText?: { text?: string };
      };
    };
  }[];
  error?: { message?: string; status?: string };
};

type PlaceDetailsResponse = {
  id?: string;
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  addressComponents?: {
    longText?: string;
    shortText?: string;
    types?: string[];
  }[];
  displayName?: { text?: string };
};

/**
 * Places Autocomplete (New) — preferred search UX when the key has Places API enabled.
 * Falls back to empty so callers can use Geocoding.
 */
export async function googlePlacesAutocomplete(
  query: string,
  bias?: { latitude: number; longitude: number },
): Promise<LocationSearchResult[]> {
  const trimmed = query.trim();
  if (!MAPS_PROXY_AVAILABLE || trimmed.length < 2) {
    return [];
  }

  const body: Record<string, unknown> = {
    input: trimmed,
    languageCode: 'en',
    regionCode: 'IN',
    includedRegionCodes: ['IN'],
  };
  if (bias && Number.isFinite(bias.latitude) && Number.isFinite(bias.longitude)) {
    body.locationBias = {
      circle: {
        center: { latitude: bias.latitude, longitude: bias.longitude },
        radius: 40_000,
      },
    };
  }

  try {
    const data = await fetchJson<PlacesAutocompleteResponse>(MAPS_PROXY_API.placesAutocomplete, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const predictions = (data.suggestions ?? [])
      .map((row) => row.placePrediction)
      .filter((row): row is NonNullable<typeof row> => Boolean(row?.placeId))
      .slice(0, 6);

    const resolved: LocationSearchResult[] = [];
    for (const prediction of predictions) {
      const placeId = prediction.placeId!;
      const details = await googlePlaceDetails(placeId);
      if (!details) {
        continue;
      }
      resolved.push(details);
    }
    return resolved;
  } catch (error) {
    if (__DEV__) {
      console.warn('[google-places:autocomplete]', error);
    }
    return [];
  }
}

async function googlePlaceDetails(placeId: string): Promise<LocationSearchResult | null> {
  if (!MAPS_PROXY_AVAILABLE) {
    return null;
  }
  const url = `${MAPS_PROXY_API.placeDetails}?placeId=${encodeURIComponent(placeId.replace(/^places\//, ''))}`;
  try {
    const data = await fetchJson<PlaceDetailsResponse>(url, { method: 'GET' });
    const latitude = data.location?.latitude;
    const longitude = data.location?.longitude;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return null;
    }
    const asGeocode: GeocodeResult = {
      formatted_address: data.formattedAddress,
      address_components: (data.addressComponents ?? []).map((part) => ({
        long_name: part.longText ?? '',
        short_name: part.shortText ?? part.longText ?? '',
        types: part.types ?? [],
      })),
      geometry: { location: { lat: latitude!, lng: longitude! } },
    };
    const location = addressFromGeocode(asGeocode, latitude!, longitude!, 'search');
    const title =
      data.displayName?.text || location.locality || location.label || 'Selected place';
    return {
      id: `gplace-${placeId}`,
      title,
      subtitle: data.formattedAddress || formatDeliveryAddress(location),
      location: { ...location, label: title },
    };
  } catch (error) {
    if (__DEV__) {
      console.warn('[google-places:details]', error);
    }
    return null;
  }
}
