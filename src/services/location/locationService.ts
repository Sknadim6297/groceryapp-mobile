import { Platform } from 'react-native';
import * as Location from 'expo-location';

import { formatDeliveryAddress, referenceLocations } from '@/data/referenceLocations';
import {
  googleForwardGeocode,
  googlePlacesAutocomplete,
  googleReverseGeocode,
  isGoogleMapsApiConfigured,
} from '@/services/location/googleMapsApi';
import {
  isCoarseDeliveryLocation,
  nominatimReverseGeocode,
} from '@/services/location/nominatimGeocode';
import type { DeliveryLocation, LocationSearchResult } from '@/types/location';
import {
  addressFromGeocodedPlaces,
  pickBestGeocodedPlace,
  summarizeGeocodedPlaces,
} from '@/utils/geocodedAddress';
import {
  approximateReasonOf,
  classifyGpsFix,
  fixAgeMs,
  type ApproximateReason,
  type GpsSampleOrigin,
  isFreshEnough,
  isFreshFix,
  LOW_CONFIDENCE_ACCURACY_M,
  MAX_ACCEPTABLE_FIX_AGE_MS,
  pickBestGpsSample,
  TARGET_ACCURACY_M,
  type GpsFixSample,
} from '@/utils/gpsFixQuality';

const ONESHOT_TIMEOUT_MS = 8_000;
const WATCH_IMPROVE_WINDOW_MS = 10_000;
const HIGHEST_FALLBACK_TIMEOUT_MS = 6_000;
const REVERSE_TIMEOUT_MS = 10_000;
const SEARCH_TIMEOUT_MS = 10_000;

export type { ApproximateReason, GpsSampleOrigin };

/** Safe-to-display GPS diagnostics (coordinates of the customer's own device only, no keys). */
export type GpsDiagnostics = {
  at: number;
  permission: 'granted' | 'denied' | 'undetermined' | 'unknown';
  precise: boolean | null;
  servicesEnabled: boolean | null;
  gpsProvider: boolean | null;
  networkProvider: boolean | null;
  origin: GpsSampleOrigin | null;
  sampleCount: number;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  timestamp: number | null;
  ageMs: number | null;
  fresh: boolean;
  mocked: boolean;
  fixKind: DeliveryLocation['fixKind'] | null;
  note: string;
};

export type ReverseGeocodeDiagnostics = {
  at: number;
  latitude: number;
  longitude: number;
  provider: 'android-geocoder' | 'google-proxy' | 'nominatim';
  resultCount: number;
  pickedIndex: number | null;
  results: string[];
  localityVerified: boolean;
  address: string | null;
  error?: string;
};

export type CurrentLocationOutcome = (
  | { status: 'ready'; location: DeliveryLocation }
  /** Fix obtained, but it is not a verified precise position (coarse permission, cached, mocked…). */
  | { status: 'approximate-permission'; location: DeliveryLocation; reason: ApproximateReason }
  | { status: 'denied' }
  | { status: 'services-off' }
  | { status: 'timeout' }
  | { status: 'unavailable' }
) & { diagnostics: GpsDiagnostics; geocode?: ReverseGeocodeDiagnostics };

export type ReverseGeocodeOutcome = (
  | { status: 'ready'; location: DeliveryLocation }
  | { status: 'unavailable' }
) & { diagnostics?: ReverseGeocodeDiagnostics };

function emptyDiagnostics(patch: Partial<GpsDiagnostics> = {}): GpsDiagnostics {
  return {
    at: Date.now(),
    permission: 'unknown',
    precise: null,
    servicesEnabled: null,
    gpsProvider: null,
    networkProvider: null,
    origin: null,
    sampleCount: 0,
    latitude: null,
    longitude: null,
    accuracyMeters: null,
    timestamp: null,
    ageMs: null,
    fresh: false,
    mocked: false,
    fixKind: null,
    note: '',
    ...patch,
  };
}

function withCoords(
  base: Omit<DeliveryLocation, 'id' | 'source' | 'latitude' | 'longitude' | 'approximate'> &
    Partial<
      Pick<
        DeliveryLocation,
        'id' | 'source' | 'approximate' | 'accuracyMeters' | 'fixAgeMs' | 'fixKind' | 'fixNote'
      >
    >,
  latitude: number,
  longitude: number,
  source: DeliveryLocation['source'],
  approximate?: boolean,
): DeliveryLocation {
  return {
    id: base.id ?? `${source}-${latitude.toFixed(5)}-${longitude.toFixed(5)}`,
    label: base.label,
    addressLine1: base.addressLine1,
    landmark: base.landmark,
    locality: base.locality,
    city: base.city,
    state: base.state,
    postalCode: base.postalCode,
    country: base.country,
    latitude,
    longitude,
    source,
    approximate,
    accuracyMeters: base.accuracyMeters,
    fixAgeMs: base.fixAgeMs,
    fixKind: base.fixKind,
    fixNote: base.fixNote,
  };
}

export function isPreciseLocationGranted(permission: Location.LocationPermissionResponse): boolean {
  if (permission.status !== 'granted') {
    return false;
  }
  if (Platform.OS === 'ios' && permission.ios?.accuracy === 'reduced') {
    return false;
  }
  if (Platform.OS === 'android' && permission.android?.accuracy === 'coarse') {
    return false;
  }
  return true;
}


function raceTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}-timeout`)), ms);
    }),
  ]).finally(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });
}

/**
 * Reverse geocode the EXACT coordinates given. The returned location always carries those
 * coordinates; address text never moves the pin.
 */
export async function reverseGeocodeCoords(
  latitude: number,
  longitude: number,
  source: DeliveryLocation['source'] = 'map',
): Promise<ReverseGeocodeOutcome> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { status: 'unavailable' };
  }

  // 1) Google Geocoding via backend proxy (when live).
  if (isGoogleMapsApiConfigured()) {
    const google = await googleReverseGeocode(latitude, longitude, source);
    if (google && !isCoarseDeliveryLocation(google)) {
      return {
        status: 'ready',
        location: { ...google, latitude, longitude },
        diagnostics: {
          at: Date.now(),
          latitude,
          longitude,
          provider: 'google-proxy',
          resultCount: 1,
          pickedIndex: 0,
          results: [formatDeliveryAddress(google)],
          localityVerified: true,
          address: formatDeliveryAddress(google),
        },
      };
    }
  }

  // 2) OpenStreetMap Nominatim — road / neighbourhood when Google proxy is offline.
  const osm = await nominatimReverseGeocode(latitude, longitude, source);
  if (osm && !isCoarseDeliveryLocation(osm)) {
    return {
      status: 'ready',
      location: { ...osm, latitude, longitude },
      diagnostics: {
        at: Date.now(),
        latitude,
        longitude,
        provider: 'nominatim',
        resultCount: 1,
        pickedIndex: 0,
        results: [formatDeliveryAddress(osm)],
        localityVerified: Boolean(osm.locality),
        address: formatDeliveryAddress(osm),
      },
    };
  }

  const base: Omit<ReverseGeocodeDiagnostics, 'resultCount' | 'pickedIndex' | 'results' | 'localityVerified' | 'address'> = {
    at: Date.now(),
    latitude,
    longitude,
    provider: 'android-geocoder',
  };

  // 3) Device Android Geocoder (often city/PIN-only — keep as last resort).
  try {
    const places = await raceTimeout(
      Location.reverseGeocodeAsync({ latitude, longitude }),
      REVERSE_TIMEOUT_MS,
      'reverse-geocode',
    );
    const address = addressFromGeocodedPlaces(places);
    const picked = pickBestGeocodedPlace(places);
    if (!address) {
      if (osm) {
        return {
          status: 'ready',
          location: { ...osm, latitude, longitude },
          diagnostics: {
            at: Date.now(),
            latitude,
            longitude,
            provider: 'nominatim',
            resultCount: 1,
            pickedIndex: 0,
            results: [formatDeliveryAddress(osm)],
            localityVerified: Boolean(osm.locality),
            address: formatDeliveryAddress(osm),
          },
        };
      }
      const fallback = withCoords(
        {
          label: 'Pinned location',
          addressLine1: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          fixKind: 'map-pin',
        },
        latitude,
        longitude,
        source,
        true,
      );
      const diagnostics: ReverseGeocodeDiagnostics = {
        ...base,
        resultCount: places.length,
        pickedIndex: null,
        results: summarizeGeocodedPlaces(places),
        localityVerified: false,
        address: null,
      };
      return { status: 'ready', location: fallback, diagnostics };
    }
    const location = withCoords(
      {
        label: address.label,
        addressLine1: address.addressLine1,
        locality: address.locality,
        city: address.city,
        state: address.state,
        postalCode: address.postalCode,
        country: address.country,
        fixKind: source === 'map' ? 'map-pin' : undefined,
      },
      latitude,
      longitude,
      source,
      address.localityVerified ? undefined : true,
    );

    // Prefer OSM road/neighbourhood over a coarse Android city/PIN line.
    if (isCoarseDeliveryLocation(location) && osm) {
      return {
        status: 'ready',
        location: { ...osm, latitude, longitude },
        diagnostics: {
          at: Date.now(),
          latitude,
          longitude,
          provider: 'nominatim',
          resultCount: 1,
          pickedIndex: 0,
          results: [formatDeliveryAddress(osm)],
          localityVerified: Boolean(osm.locality),
          address: formatDeliveryAddress(osm),
        },
      };
    }

    const diagnostics: ReverseGeocodeDiagnostics = {
      ...base,
      resultCount: places.length,
      pickedIndex: picked?.index ?? null,
      results: summarizeGeocodedPlaces(places),
      localityVerified: address.localityVerified,
      address: formatDeliveryAddress(location),
    };
    return { status: 'ready', location, diagnostics };
  } catch (error) {
    if (osm) {
      return {
        status: 'ready',
        location: { ...osm, latitude, longitude },
        diagnostics: {
          at: Date.now(),
          latitude,
          longitude,
          provider: 'nominatim',
          resultCount: 1,
          pickedIndex: 0,
          results: [formatDeliveryAddress(osm)],
          localityVerified: Boolean(osm.locality),
          address: formatDeliveryAddress(osm),
        },
      };
    }
    const diagnostics: ReverseGeocodeDiagnostics = {
      ...base,
      resultCount: 0,
      pickedIndex: null,
      results: [],
      localityVerified: false,
      address: null,
      error: error instanceof Error ? error.message : 'reverse-geocode-failed',
    };
    return { status: 'unavailable', diagnostics };
  }
}

function sampleFromPosition(position: Location.LocationObject, coarsePermission: boolean): GpsFixSample {
  const accuracy = position.coords.accuracy;
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracyMeters: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
    timestamp: position.timestamp,
    coarsePermission,
    mocked: position.mocked === true,
  };
}

type Acquired = {
  sample: GpsFixSample;
  origin: GpsSampleOrigin;
  sampleCount: number;
};

type AcquireOptions = {
  /** Stop GPS work as soon as the screen goes away. */
  isCancelled?: () => boolean;
};

/**
 * Fresh fix first: one-shot BestForNavigation, then a short watch so accuracy can improve,
 * `Highest` as a fallback when the watch cannot start, and last-known ONLY as a flagged cached
 * position. No continuous tracking: every subscription is removed before returning.
 */
async function acquireBestPosition(coarsePermission: boolean, options: AcquireOptions): Promise<Acquired | null> {
  const cancelled = () => options.isCancelled?.() === true;
  const entries: { sample: GpsFixSample; origin: GpsSampleOrigin }[] = [];

  const push = (position: Location.LocationObject, origin: GpsSampleOrigin) => {
    const sample = sampleFromPosition(position, coarsePermission);
    if (isFreshEnough(sample)) {
      entries.push({ sample, origin });
    }
  };
  const bestEntry = () => {
    const best = pickBestGpsSample(entries.map((entry) => entry.sample));
    return best ? (entries.find((entry) => entry.sample === best) ?? null) : null;
  };
  const isGoodEnough = () => {
    const best = bestEntry()?.sample;
    return Boolean(
      best &&
        !coarsePermission &&
        typeof best.accuracyMeters === 'number' &&
        best.accuracyMeters <= TARGET_ACCURACY_M &&
        isFreshFix(best),
    );
  };

  try {
    push(
      await raceTimeout(
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation,
          mayShowUserSettingsDialog: true,
        }),
        ONESHOT_TIMEOUT_MS,
        'oneshot',
      ),
      'oneshot',
    );
  } catch {
    // Continue into the watch window.
  }
  if (cancelled()) {
    return null;
  }

  if (!isGoodEnough()) {
    const watchStarted = await new Promise<boolean>((resolve) => {
      let done = false;
      let started = false;
      let subscription: Location.LocationSubscription | null = null;
      const finish = () => {
        if (done) {
          return;
        }
        done = true;
        clearTimeout(timer);
        clearInterval(poll);
        try {
          subscription?.remove();
        } catch {
          // Already removed.
        }
        resolve(started);
      };
      const timer = setTimeout(finish, WATCH_IMPROVE_WINDOW_MS);
      const poll = setInterval(() => {
        if (cancelled()) {
          finish();
        }
      }, 250);
      Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1000,
          distanceInterval: 0,
          mayShowUserSettingsDialog: true,
        },
        (position) => {
          if (done) {
            return;
          }
          push(position, 'watch');
          if (isGoodEnough()) {
            finish();
          }
        },
      )
        .then((sub) => {
          started = true;
          subscription = sub;
          if (done) {
            try {
              sub.remove();
            } catch {
              // Already removed.
            }
          }
        })
        .catch(() => finish());
    });

    if (!watchStarted && !cancelled() && !isGoodEnough()) {
      try {
        push(
          await raceTimeout(
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest }),
            HIGHEST_FALLBACK_TIMEOUT_MS,
            'highest',
          ),
          'highest-fallback',
        );
      } catch {
        // Fall through to last-known.
      }
    }
  }
  if (cancelled()) {
    return null;
  }

  const best = bestEntry();
  if (best) {
    return { sample: best.sample, origin: best.origin, sampleCount: entries.length };
  }

  // Last-known is never a fresh fix — only a flagged, recent cached position.
  try {
    const last = await Location.getLastKnownPositionAsync({
      maxAge: MAX_ACCEPTABLE_FIX_AGE_MS,
      requiredAccuracy: LOW_CONFIDENCE_ACCURACY_M * 5,
    });
    if (last) {
      const sample = sampleFromPosition(last, coarsePermission);
      if (isFreshEnough(sample)) {
        return { sample, origin: 'last-known', sampleCount: entries.length };
      }
    }
  } catch {
    // No cached position.
  }
  return null;
}

async function buildGpsLocation(
  acquired: Acquired,
): Promise<{ location: DeliveryLocation; geocode?: ReverseGeocodeDiagnostics }> {
  const { sample, origin } = acquired;
  const classified = classifyGpsFix(sample, {
    fromWatch: origin === 'watch',
    fromLastKnown: origin === 'last-known',
  });
  const reversed = await reverseGeocodeCoords(sample.latitude, sample.longitude, 'gps');
  const base =
    reversed.status === 'ready'
      ? reversed.location
      : withCoords(
          {
            label: 'Current location',
            addressLine1: `${sample.latitude.toFixed(5)}, ${sample.longitude.toFixed(5)}`,
          },
          sample.latitude,
          sample.longitude,
          'gps',
          true,
        );

  const webBrowser =
    Platform.OS === 'web'
      ? {
          // Browser Geolocation is often Wi‑Fi/IP — never present it as verified doorstep GPS.
          approximate: true as const,
          fixKind:
            classified.kind === 'fresh-gps' || classified.kind === 'watched-gps'
              ? ('network-or-coarse' as const)
              : classified.kind,
          fixNote:
            classified.reason ||
            'Browser geolocation can be 1–5 km off on Wi‑Fi/IP. Adjust the delivery pin before confirming.',
        }
      : null;

  return {
    geocode: reversed.diagnostics,
    location: {
      ...base,
      id: 'gps',
      label: 'Current location',
      source: 'gps',
      // Always the raw GPS numbers — never replaced by geocoded approximations.
      latitude: sample.latitude,
      longitude: sample.longitude,
      accuracyMeters: sample.accuracyMeters ?? undefined,
      fixAgeMs: fixAgeMs(sample.timestamp),
      fixKind: webBrowser?.fixKind ?? classified.kind,
      fixNote: webBrowser?.fixNote ?? classified.reason,
      approximate: webBrowser?.approximate || classified.approximate || base.approximate || reversed.status !== 'ready',
    },
  };
}

export async function readCurrentLocation(options: AcquireOptions = {}): Promise<CurrentLocationOutcome> {
  let servicesEnabled = false;
  try {
    servicesEnabled = await Location.hasServicesEnabledAsync();
  } catch {
    return { status: 'unavailable', diagnostics: emptyDiagnostics({ note: 'Could not read location services state.' }) };
  }
  if (!servicesEnabled) {
    const diagnostics = emptyDiagnostics({ servicesEnabled: false, note: 'Device location services are off.' });
    return { status: 'services-off', diagnostics };
  }

  let permission: Location.LocationPermissionResponse;
  try {
    // On Android 12+ this also offers the "Precise" upgrade when only Approximate was granted.
    permission = await Location.requestForegroundPermissionsAsync();
  } catch {
    return { status: 'unavailable', diagnostics: emptyDiagnostics({ servicesEnabled, note: 'Permission request failed.' }) };
  }
  if (permission.status !== 'granted') {
    const diagnostics = emptyDiagnostics({
      permission: permission.status === 'undetermined' ? 'undetermined' : 'denied',
      servicesEnabled,
      note: 'Foreground location permission denied.',
    });
    return { status: 'denied', diagnostics };
  }
  const precise = isPreciseLocationGranted(permission);

  let gpsProvider: boolean | null = null;
  let networkProvider: boolean | null = null;
  if (Platform.OS === 'android') {
    try {
      // Google Play "improve location accuracy" (Wi‑Fi + cell assisted) — needs permission first.
      await Location.enableNetworkProviderAsync();
    } catch {
      // Dismissed: GPS alone still works, just slower indoors.
    }
    try {
      const status = await Location.getProviderStatusAsync();
      gpsProvider = status.gpsAvailable ?? null;
      networkProvider = status.networkAvailable ?? null;
    } catch {
      // Provider status is diagnostics only.
    }
  }

  const common = { permission: 'granted' as const, precise, servicesEnabled, gpsProvider, networkProvider };

  try {
    const acquired = await acquireBestPosition(!precise, options);
    if (options.isCancelled?.()) {
      return { status: 'unavailable', diagnostics: emptyDiagnostics({ ...common, note: 'Cancelled.' }) };
    }
    if (!acquired) {
      const diagnostics = emptyDiagnostics({
        ...common,
        note: 'No usable GPS sample within the acquisition window (no fallback location used).',
      });
      return { status: 'timeout', diagnostics };
    }

    const { location, geocode } = await buildGpsLocation(acquired);
    const diagnostics = emptyDiagnostics({
      ...common,
      origin: acquired.origin,
      sampleCount: acquired.sampleCount,
      latitude: acquired.sample.latitude,
      longitude: acquired.sample.longitude,
      accuracyMeters: acquired.sample.accuracyMeters,
      timestamp: acquired.sample.timestamp,
      ageMs: fixAgeMs(acquired.sample.timestamp),
      fresh: acquired.origin !== 'last-known' && isFreshFix(acquired.sample),
      mocked: acquired.sample.mocked === true,
      fixKind: location.fixKind ?? null,
      note: location.fixNote ?? '',
    });

    const reason = approximateReasonOf({
      precise,
      sample: acquired.sample,
      origin: acquired.origin,
      fixKind: location.fixKind,
    });
    if (reason) {
      return { status: 'approximate-permission', location, reason, diagnostics, geocode };
    }
    return { status: 'ready', location, diagnostics, geocode };
  } catch (error) {
    const diagnostics = emptyDiagnostics({
      ...common,
      note: error instanceof Error ? error.message : 'Location read failed.',
    });
    if (error instanceof Error && error.message.includes('timeout')) {
      return { status: 'timeout', diagnostics };
    }
    return { status: 'unavailable', diagnostics };
  }
}

/**
 * Forward search: Google Places Autocomplete → Geocoding → OS geocode → local catalog.
 */
export type DeliverySearchOutcome = {
  results: LocationSearchResult[];
  /** True when the on-device geocoder failed (offline / unavailable) and nothing else matched. */
  failed: boolean;
};

export async function searchDeliveryLocations(
  query: string,
  bias?: { latitude: number; longitude: number },
): Promise<LocationSearchResult[]> {
  return (await searchDeliveryLocationsDetailed(query, bias)).results;
}

/** Same search, but reports a failed lookup so the UI can show an error instead of "no results". */
export async function searchDeliveryLocationsDetailed(
  query: string,
  bias?: { latitude: number; longitude: number },
): Promise<DeliverySearchOutcome> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { results: [], failed: false };
  }
  let deviceGeocodeFailed = false;

  const needle = trimmed.toLowerCase();
  const localHits: LocationSearchResult[] = referenceLocations
    .filter((place) => `${place.label} ${formatDeliveryAddress(place)}`.toLowerCase().includes(needle))
    .map((place) => ({
      id: `ref-${place.id}`,
      title: place.label,
      subtitle: formatDeliveryAddress(place),
      location: { ...place, source: 'search' as const, fixKind: 'search' as const, approximate: true },
    }));

  let remote: LocationSearchResult[] = [];

  if (isGoogleMapsApiConfigured()) {
    try {
      const places = await Promise.race([
        googlePlacesAutocomplete(trimmed, bias),
        new Promise<LocationSearchResult[]>((resolve) => {
          setTimeout(() => resolve([]), SEARCH_TIMEOUT_MS);
        }),
      ]);
      if (places.length > 0) {
        remote = places;
      } else {
        remote = await Promise.race([
          googleForwardGeocode(trimmed),
          new Promise<LocationSearchResult[]>((resolve) => {
            setTimeout(() => resolve([]), SEARCH_TIMEOUT_MS);
          }),
        ]);
      }
    } catch {
      remote = [];
    }
  }

  if (remote.length === 0) {
    try {
      const coords = await Promise.race([
        Location.geocodeAsync(trimmed),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('timeout')), SEARCH_TIMEOUT_MS);
        }),
      ]);

      const limited = coords.slice(0, 6);
      const resolved: LocationSearchResult[] = [];
      for (let index = 0; index < limited.length; index += 1) {
        const point = limited[index]!;
        const reversed = await reverseGeocodeCoords(point.latitude, point.longitude, 'search');
        if (reversed.status !== 'ready') {
          continue;
        }
        const location = reversed.location;
        const title = location.locality || location.label || trimmed;
        const subtitle = formatDeliveryAddress(location);
        resolved.push({
          id: `geo-${index}-${point.latitude.toFixed(4)}-${point.longitude.toFixed(4)}`,
          title,
          subtitle,
          location: {
            ...location,
            id: `search-${point.latitude.toFixed(5)}-${point.longitude.toFixed(5)}`,
            label: title,
            source: 'search',
            fixKind: 'search',
            approximate: true,
            fixNote: 'Search/geocode result — adjust the map pin for doorstep accuracy.',
          },
        });
      }
      remote = resolved;
    } catch {
      // OS geocode unavailable (offline / timeout / denied). Local catalog may still match.
      deviceGeocodeFailed = true;
    }
  }

  const seen = new Set<string>();
  const merged: LocationSearchResult[] = [];
  for (const item of [...remote, ...localHits]) {
    const key = `${item.title}|${item.subtitle}`.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(item);
  }
  return { results: merged, failed: deviceGeocodeFailed && merged.length === 0 };
}
