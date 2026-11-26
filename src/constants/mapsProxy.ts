import { API_BASE_URL } from '@/constants/api';

/**
 * Google Places + Geocoding through OUR backend (server-side key).
 *
 * The Android Maps SDK key is restricted to "Android apps" + "Maps SDK for Android", so it cannot
 * call Places/Geocoding REST — and no REST-capable key may ship inside the APK. These routes are
 * therefore a PROPOSED backend contract: they are NOT on the live Help page yet.
 *
 * Keep `MAPS_PROXY_AVAILABLE = false` until the backend team ships them (contract in
 * docs/maps-proxy-contract.md). While false, the app uses the on-device Android Geocoder for
 * coordinates→address and address→coordinates, plus the local catalogue; there is no
 * type-ahead Places autocomplete.
 */
export const MAPS_PROXY_AVAILABLE = false;

export const MAPS_PROXY_API = {
  placesAutocomplete: `${API_BASE_URL}/api/values/PlacesAutocomplete`,
  placeDetails: `${API_BASE_URL}/api/values/PlaceDetails`,
  reverseGeocode: `${API_BASE_URL}/api/values/ReverseGeocode`,
  geocode: `${API_BASE_URL}/api/values/Geocode`,
} as const;
