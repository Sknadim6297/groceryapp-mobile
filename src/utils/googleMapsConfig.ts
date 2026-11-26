/**
 * Pure helpers for Google Maps configuration — no react-native imports so Node tests can run them.
 *
 * Android-only app: the Maps SDK key (GOOGLE_MAPS_ANDROID_API_KEY) is injected into
 * AndroidManifest at build time by app.config.ts and surfaced as `extra.googleMapsAndroidConfigured`.
 * That key is restricted to Android apps + Maps SDK for Android and is never used for REST.
 *
 * Expo Go never carries this project's AndroidManifest key — mounting PROVIDER_GOOGLE there
 * throws "API key not found" from the Maps SDK.
 */

export type MapsExtra = {
  googleMapsConfigured?: boolean;
  googleMapsAndroidConfigured?: boolean;
} | null | undefined;

/** True when the installed Android build was compiled with a Maps SDK key. */
export function hasNativeGoogleMapsKey(os: string, extra: MapsExtra): boolean {
  return os === 'android' && Boolean(extra?.googleMapsAndroidConfigured);
}

/**
 * Whether it is safe to mount a Google MapView on this runtime.
 * Pass `isExpoGo: true` for Expo Go / storeClient — JS `extra` alone is not enough because
 * Metro can see a key from `.env.local` while the running binary has none.
 */
export function canMountGoogleMapView(
  os: string,
  extra: MapsExtra,
  options?: { isExpoGo?: boolean },
): boolean {
  if (options?.isExpoGo) {
    return false;
  }
  return hasNativeGoogleMapsKey(os, extra);
}
