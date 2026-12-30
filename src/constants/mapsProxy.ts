import Constants from 'expo-constants';

import { API_BASE_URL } from '@/constants/api';

/**
 * Google Places + Geocoding through OUR backend (server-side key).
 *
 * Routes exist on the local API. They require `GoogleMapsServerApiKey` in
 * PhonebookApiProject AppSettings.Local.config (Geocoding + Places server key —
 * never the Android Maps SDK key).
 *
 * Enable the client proxy only after that key is configured and verified:
 *   EXPO_PUBLIC_MAPS_PROXY=on
 */
function mapsProxyFlagEnabled(): boolean {
  const fromEnv = (process.env.EXPO_PUBLIC_MAPS_PROXY ?? '').trim().toLowerCase();
  if (['on', 'true', '1', 'yes'].includes(fromEnv)) {
    return true;
  }
  const fromExtra = Boolean(
    (Constants.expoConfig?.extra as { mapsProxyEnabled?: boolean } | undefined)?.mapsProxyEnabled,
  );
  return fromExtra;
}

export const MAPS_PROXY_AVAILABLE = mapsProxyFlagEnabled();

export const MAPS_PROXY_API = {
  placesAutocomplete: `${API_BASE_URL}/api/values/PlacesAutocomplete`,
  placeDetails: `${API_BASE_URL}/api/values/PlaceDetails`,
  reverseGeocode: `${API_BASE_URL}/api/values/ReverseGeocode`,
  geocode: `${API_BASE_URL}/api/values/Geocode`,
} as const;
