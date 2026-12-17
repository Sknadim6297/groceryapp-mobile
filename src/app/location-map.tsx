import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeliveryDetailsSheet } from '@/components/location/DeliveryDetailsSheet';
import { DeliveryMap } from '@/components/location/DeliveryMap';
import { LocationFlowHeader } from '@/components/location/LocationFlowHeader';
import type { DeliveryMapHandle, MapRegion } from '@/components/location/mapRegion';
import { picker } from '@/components/location/pickerTheme';
import { AppIcon } from '@/components/ui/AppIcon';
import { useToast } from '@/components/ui/AppToast';
import { colors, fonts, homeLayout, radii } from '@/constants/theme';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { useConfirmDeliveryLocation } from '@/hooks/useConfirmDeliveryLocation';
import { locationRoutes } from '@/navigation/locationRoutes';
import {
  readCurrentLocation,
  reverseGeocodeCoords,
  searchDeliveryLocationsDetailed,
} from '@/services/location/locationService';
import type { DeliveryLocation, LocationSearchResult } from '@/types/location';
import { asManualMapPin } from '@/utils/addressSelectionRules';
import {
  addressTrustOf,
  applyDeliveryDetails,
  deliveryDetailsOf,
  hasDeliveryDetails,
  normalizeDeliveryDetails,
  type DeliveryDetails,
} from '@/utils/deliveryDetails';
import { isValidMapCoordinate, regionsNearlyEqual } from '@/utils/mapCameraGuards';
import { decideRegionChange, shouldApplyGpsResult } from '@/utils/mapPinDecision';

/**
 * Camera-only starting view (store area) when nothing is selected yet. It is NEVER turned into a
 * delivery pin or address — only a customer gesture, GPS fix or search pick creates the pin.
 */
const DEFAULT_REGION: MapRegion = {
  latitude: 23.4241,
  longitude: 88.3915,
  latitudeDelta: 0.04,
  longitudeDelta: 0.04,
};

const REVERSE_DEBOUNCE_MS = 450;
const PROGRAMMATIC_LOCK_MS = 700;
const SEARCH_DEBOUNCE_MS = 350;
const PIN_HEIGHT = 58;
const SEARCH_HEIGHT = 44;

type GpsIssue = 'denied' | 'services-off' | 'timeout' | 'unavailable' | 'coarse';

const GPS_ISSUE_COPY: Record<GpsIssue, string> = {
  coarse:
    'Precise location is off, so Android only gave an approximate area (can be 1–3 km away). Turn on "Use precise location" or search for your address.',
  denied: 'Location permission is off. Allow location for Mayapur Bazaar or search for your address.',
  'services-off': 'GPS is turned off. Turn on location services or search for your address.',
  timeout: 'Could not get a GPS fix in time. Move outdoors and retry, or search for your address.',
  unavailable: 'Could not read your location. Retry or search for your address.',
};

function buildInitialRegion(selection: DeliveryLocation | null): MapRegion {
  if (isValidMapCoordinate(selection?.latitude, selection?.longitude)) {
    return {
      latitude: selection!.latitude!,
      longitude: selection!.longitude!,
      latitudeDelta: 0.012,
      longitudeDelta: 0.012,
    };
  }
  return DEFAULT_REGION;
}

export default function LocationMapScreen() {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { selection, setSelection, addressBookPick } = useDeliveryLocation();
  const { confirmLocation, isBusy } = useConfirmDeliveryLocation();
  const mapRef = useRef<DeliveryMapHandle | null>(null);
  const reverseRequestId = useRef(0);
  const reverseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const programmaticUntil = useRef(0);
  const lastResolvedCoords = useRef<{ latitude: number; longitude: number } | null>(
    isValidMapCoordinate(selection?.latitude, selection?.longitude)
      ? { latitude: selection!.latitude!, longitude: selection!.longitude! }
      : null,
  );
  const gpsInFlight = useRef(false);
  const autoLocateRan = useRef(false);
  /** Counts customer pin moves so a slow automatic GPS fix cannot overwrite them. */
  const manualMoves = useRef(0);

  // initialRegion is captured once — never fed back from onRegionChangeComplete.
  const [initialRegion] = useState<MapRegion>(() => buildInitialRegion(selection));
  const [preview, setPreview] = useState<DeliveryLocation | null>(selection);
  const [, setDeviceOrigin] = useState<DeliveryLocation | null>(
    selection?.source === 'gps' ? selection : null,
  );
  const [resolving, setResolving] = useState(false);
  const [fetchingGps, setFetchingGps] = useState(false);
  const [gpsIssue, setGpsIssue] = useState<GpsIssue | null>(null);
  const [geocodeError, setGeocodeError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pendingRetry, setPendingRetry] = useState<MapRegion | null>(null);
  const [userLocationEnabled, setUserLocationEnabled] = useState(false);
  const [mapAvailable, setMapAvailable] = useState(false);

  // Customer-typed details survive pin moves; they are never derived from GPS or geocoding.
  const [details, setDetails] = useState<DeliveryDetails>(() => deliveryDetailsOf(selection));
  const [detailsReviewed, setDetailsReviewed] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsNonce, setDetailsNonce] = useState(0);

  // Inline on-device search. Google Places autocomplete stays off until the backend proxy exists.
  const [searchText, setSearchText] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchOutcome, setSearchOutcome] = useState<{
    query: string;
    results: LocationSearchResult[];
    failed: boolean;
  }>({ query: '', results: [], failed: false });
  const trimmedSearch = searchText.trim();
  const activeSearch = trimmedSearch.length >= 2 ? trimmedSearch : '';
  const searchLoading = activeSearch !== '' && searchOutcome.query !== activeSearch;

  // Center pin lifts while the map is dragged.
  const [pinLift] = useState(() => new Animated.Value(0));

  const trust = addressTrustOf(preview);
  const searchOpen = searchFocused && trimmedSearch.length > 0;

  // Warm permission once so the user-location layer only shows after the customer allowed it.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { status } = await import('expo-location').then((Location) =>
          Location.getForegroundPermissionsAsync(),
        );
        if (cancelled || status !== 'granted') {
          return;
        }
        setUserLocationEnabled(true);
        // One automatic fix, only when permission was already granted and nothing is pinned yet.
        if (!autoLocateRan.current && !lastResolvedCoords.current) {
          autoLocateRan.current = true;
          void goToCurrentLocation('auto');
        }
      } catch {
        // Permission probe failed — keep showsUserLocation off.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (reverseTimer.current) {
        clearTimeout(reverseTimer.current);
      }
      reverseRequestId.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!activeSearch) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      const bias = lastResolvedCoords.current ?? undefined;
      searchDeliveryLocationsDetailed(activeSearch, bias)
        .then((outcome) => {
          if (!cancelled) {
            setSearchOutcome({ query: activeSearch, results: outcome.results, failed: outcome.failed });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchOutcome({ query: activeSearch, results: [], failed: true });
          }
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeSearch]);

  const applyResolved = useCallback(
    (location: DeliveryLocation, coords: { latitude: number; longitude: number }) => {
      if (!mounted.current) {
        return;
      }
      lastResolvedCoords.current = coords;
      // Reverse geocode must never rewrite the pin coordinates. Map drags drop GPS accuracy metadata.
      const pinned: DeliveryLocation =
        location.source === 'map'
          ? asManualMapPin(location, coords)
          : {
              ...location,
              latitude: coords.latitude,
              longitude: coords.longitude,
            };
      setPreview(pinned);
      setSelection(pinned);
      setGeocodeError(null);
      setPendingRetry(null);
    },
    [setSelection],
  );

  const applyCoordinateOnlyPin = useCallback(
    (next: MapRegion) => {
      if (!mounted.current || !isValidMapCoordinate(next.latitude, next.longitude)) {
        return;
      }
      lastResolvedCoords.current = { latitude: next.latitude, longitude: next.longitude };
      setPreview((current) => {
        const base: DeliveryLocation = current ?? {
          id: `map-${Date.now()}`,
          label: 'Pinned location',
          addressLine1: `${next.latitude.toFixed(5)}, ${next.longitude.toFixed(5)}`,
          source: 'map',
        };
        const pinned = asManualMapPin(
          {
            ...base,
            addressLine1:
              base.addressLine1?.trim().length > 0
                ? base.addressLine1
                : `${next.latitude.toFixed(5)}, ${next.longitude.toFixed(5)}`,
          },
          { latitude: next.latitude, longitude: next.longitude },
        );
        setSelection(pinned);
        return pinned;
      });
    },
    [setSelection],
  );

  const runReverseGeocode = useCallback(
    async (next: MapRegion, source: DeliveryLocation['source']) => {
      if (!isValidMapCoordinate(next.latitude, next.longitude)) {
        return;
      }
      if (lastResolvedCoords.current && regionsNearlyEqual(lastResolvedCoords.current, next)) {
        return;
      }

      const requestId = ++reverseRequestId.current;
      if (mounted.current) {
        setResolving(true);
        setGeocodeError(null);
      }

      try {
        const outcome = await reverseGeocodeCoords(next.latitude, next.longitude, source);
        if (!mounted.current || requestId !== reverseRequestId.current) {
          return;
        }
        if (outcome.status !== 'ready') {
          // Keep the customer's pin coordinates even when reverse geocode fails.
          applyCoordinateOnlyPin(next);
          setGeocodeError('Address could not be found for this pin. Retry, or confirm with the pin location.');
          setPendingRetry(next);
          return;
        }
        applyResolved(outcome.location, { latitude: next.latitude, longitude: next.longitude });
      } catch {
        if (!mounted.current || requestId !== reverseRequestId.current) {
          return;
        }
        applyCoordinateOnlyPin(next);
        setGeocodeError('Address lookup failed. Check your connection and retry.');
        setPendingRetry(next);
      } finally {
        if (mounted.current && requestId === reverseRequestId.current) {
          setResolving(false);
        }
      }
    },
    [applyCoordinateOnlyPin, applyResolved],
  );

  const scheduleReverseGeocode = useCallback(
    (next: MapRegion, source: DeliveryLocation['source'], debounceMs = REVERSE_DEBOUNCE_MS) => {
      if (reverseTimer.current) {
        clearTimeout(reverseTimer.current);
      }
      reverseTimer.current = setTimeout(() => {
        void runReverseGeocode(next, source);
      }, debounceMs);
    },
    [runReverseGeocode],
  );

  const centerMapOnce = useCallback((coords: { latitude: number; longitude: number }) => {
    const nextRegion: MapRegion = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      latitudeDelta: 0.006,
      longitudeDelta: 0.006,
    };
    programmaticUntil.current = Date.now() + PROGRAMMATIC_LOCK_MS;
    mapRef.current?.animateToRegion(nextRegion, 420);
    return nextRegion;
  }, []);

  const dropPin = useCallback(() => {
    Animated.spring(pinLift, { toValue: 0, useNativeDriver: true, friction: 6, tension: 140 }).start();
  }, [pinLift]);

  const liftPin = useCallback(() => {
    Animated.spring(pinLift, { toValue: -14, useNativeDriver: true, friction: 7, tension: 160 }).start();
  }, [pinLift]);

  const onRegionChangeComplete = useCallback(
    (next: MapRegion, isGesture: boolean | undefined) => {
      dropPin();
      const decision = decideRegionChange({
        center: next,
        isGesture,
        now: Date.now(),
        programmaticUntil: programmaticUntil.current,
        lastResolved: lastResolvedCoords.current,
      });
      if (decision.action !== 'resolve-manual') {
        return;
      }
      manualMoves.current += 1;
      scheduleReverseGeocode(next, 'map');
    },
    [dropPin, scheduleReverseGeocode],
  );

  async function goToCurrentLocation(trigger: 'auto' | 'user' = 'user') {
    if (isBusy() || confirming || gpsInFlight.current || fetchingGps) {
      return;
    }
    gpsInFlight.current = true;
    const movesAtStart = manualMoves.current;
    setFetchingGps(true);
    setGpsIssue(null);
    setGeocodeError(null);
    try {
      const outcome = await readCurrentLocation({ isCancelled: () => !mounted.current });
      if (!mounted.current) {
        return;
      }
      const hasFix =
        (outcome.status === 'ready' || outcome.status === 'approximate-permission') &&
        isValidMapCoordinate(outcome.location.latitude, outcome.location.longitude);

      if (!hasFix) {
        // No fallback position: the pin stays where it is (or unset) and the customer is told why.
        const issue: GpsIssue =
          outcome.status === 'denied' ||
          outcome.status === 'services-off' ||
          outcome.status === 'timeout'
            ? outcome.status
            : 'unavailable';
        setGpsIssue(issue);
        return;
      }

      const coords = {
        latitude: outcome.location.latitude!,
        longitude: outcome.location.longitude!,
      };
      setUserLocationEnabled(true);

      if (outcome.status === 'approximate-permission' && outcome.reason === 'coarse-permission') {
        // Android deliberately offsets Approximate locations by up to ~3 km: never pin that as the
        // delivery address. Show the area so the customer can drag to their door.
        setGpsIssue('coarse');
        if (!lastResolvedCoords.current) {
          programmaticUntil.current = Date.now() + PROGRAMMATIC_LOCK_MS;
          mapRef.current?.animateToRegion(
            { ...coords, latitudeDelta: 0.03, longitudeDelta: 0.03 },
            420,
          );
        }
        return;
      }

      if (!shouldApplyGpsResult({ trigger, manualMovesAtStart: movesAtStart, manualMovesNow: manualMoves.current })) {
        // The customer moved the pin while the automatic fix was in flight — keep their choice.
        setDeviceOrigin(outcome.location);
        return;
      }

      if (outcome.status === 'approximate-permission') {
        showToast(
          'error',
          mapAvailable
            ? outcome.location.fixNote ?? 'Your phone gave an approximate position. Adjust the map pin before confirming.'
            : 'Your phone gave an approximate position. Search for your address or enable precise location before confirming.',
        );
      }

      setDeviceOrigin(outcome.location);
      // A newer GPS pick supersedes any pending map-drag reverse geocode.
      if (reverseTimer.current) {
        clearTimeout(reverseTimer.current);
      }
      reverseRequestId.current += 1;
      setResolving(false);
      applyResolved(outcome.location, coords);
      // Single camera move to the exact fix. Do not also set controlled region state.
      centerMapOnce(coords);
    } finally {
      gpsInFlight.current = false;
      if (mounted.current) {
        setFetchingGps(false);
      }
    }
  }

  function selectSearchResult(result: LocationSearchResult) {
    const location = result.location;
    if (!isValidMapCoordinate(location.latitude, location.longitude)) {
      showToast('error', 'That result has no map position. Try another.');
      return;
    }
    Keyboard.dismiss();
    setSearchText('');
    setSearchFocused(false);
    if (reverseTimer.current) {
      clearTimeout(reverseTimer.current);
    }
    // A newer pick supersedes any in-flight reverse geocode.
    reverseRequestId.current += 1;
    setResolving(false);
    setGpsIssue(null);
    const coords = { latitude: location.latitude!, longitude: location.longitude! };
    applyResolved(location, coords);
    centerMapOnce(coords);
  }

  function openDetails() {
    setDetailsNonce((value) => value + 1);
    setDetailsOpen(true);
  }

  async function confirmWith(nextDetails: DeliveryDetails) {
    if (!preview || confirming || isBusy()) {
      return;
    }
    if (!isValidMapCoordinate(preview.latitude, preview.longitude)) {
      showToast(
        'error',
        mapAvailable
          ? 'Select a point on the map first.'
          : 'Choose a location using search or current location first.',
      );
      return;
    }
    setConfirming(true);
    try {
      // In the address-book flow the address form collects house/building itself.
      const typed = hasDeliveryDetails(nextDetails) || nextDetails.landmark || nextDetails.instructions;
      const location =
        addressBookPick && !typed
          ? { ...preview, addressConfirmed: true }
          : applyDeliveryDetails(preview, nextDetails, { confirmed: true });
      await confirmLocation(location);
    } finally {
      if (mounted.current) {
        setConfirming(false);
      }
    }
  }

  function onSetLocation() {
    if (!preview || confirming || isBusy() || resolving) {
      return;
    }
    if (!isValidMapCoordinate(preview.latitude, preview.longitude)) {
      showToast(
        'error',
        mapAvailable
          ? 'Select a point on the map first.'
          : 'Choose a location using search or current location first.',
      );
      return;
    }
    // Address-book add still needs house/building once; regular delivery pick sets the pin directly.
    if (addressBookPick && !detailsReviewed) {
      openDetails();
      return;
    }
    void confirmWith(details);
  }

  function onDetailsConfirmed(next: DeliveryDetails) {
    const normalized = normalizeDeliveryDetails(next);
    setDetails(normalized);
    setDetailsReviewed(true);
    setDetailsOpen(false);
    void confirmWith(normalized);
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(locationRoutes.search);
  }

  const hasPin = isValidMapCoordinate(preview?.latitude, preview?.longitude);
  const addressText = preview ? formatDeliveryAddress(preview) : '';
  const placeTitle =
    (preview?.locality?.trim() ||
      preview?.label?.trim() ||
      preview?.city?.trim() ||
      (resolving ? 'Finding address…' : mapAvailable ? 'Move the pin' : 'Choose a location'));
  const canSet = Boolean(preview) && hasPin && !confirming && !resolving;

  const issueMessage = gpsIssue ? GPS_ISSUE_COPY[gpsIssue] : geocodeError;
  const issueAction: { label: string; run: () => void } | null = gpsIssue
    ? gpsIssue === 'denied' || gpsIssue === 'services-off' || gpsIssue === 'coarse'
      ? { label: 'Settings', run: () => void Linking.openSettings() }
      : { label: 'Retry', run: () => void goToCurrentLocation() }
    : pendingRetry && mapAvailable
      ? { label: 'Retry', run: () => void runReverseGeocode(pendingRetry, 'map') }
      : null;

  return (
    <View style={styles.screen}>
      <LocationFlowHeader
        title="Select Delivery Location"
        fallbackHref={locationRoutes.search}
        onBack={goBack}
        variant="brand"
      />

      <View style={styles.panel}>
        <View style={styles.searchBar}>
          <AppIcon name="search" color={colors.textSecondary} size={18} />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Search for location"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Search for location"
            autoCorrect={false}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {searchText.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
              onPress={() => setSearchText('')}>
              <AppIcon name="close" color={colors.textSecondary} size={16} />
            </Pressable>
          ) : null}
        </View>

        {searchOpen ? (
          <View style={styles.results} testID="location-search-results">
            {trimmedSearch.length < 2 ? (
              <Text style={styles.resultsMessage}>Type at least 2 letters to search.</Text>
            ) : searchLoading ? (
              <View style={styles.resultsRow}>
                <ActivityIndicator color={picker.brandInk} />
                <Text style={styles.resultsMessage}>Searching…</Text>
              </View>
            ) : searchOutcome.failed ? (
              <Text accessibilityRole="alert" style={[styles.resultsMessage, styles.resultsError]}>
                Search is unavailable. Try your current location below.
              </Text>
            ) : searchOutcome.results.length === 0 ? (
              <Text style={styles.resultsMessage}>
                {mapAvailable
                  ? 'No places found. Try another area or adjust the map.'
                  : 'No places found. Try another search or use your current location below.'}
              </Text>
            ) : (
              <ScrollView keyboardShouldPersistTaps="handled" style={styles.resultsScroll}>
                {searchOutcome.results.map((result) => (
                  <Pressable
                    key={result.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Use ${result.title}`}
                    onPress={() => selectSearchResult(result)}
                    style={({ pressed }) => [styles.resultItem, pressed && styles.pressed]}>
                    <AppIcon name="mapPin" color={picker.brandInk} size={18} />
                    <View style={styles.resultCopy}>
                      <Text numberOfLines={1} style={styles.resultTitle}>
                        {result.title}
                      </Text>
                      <Text numberOfLines={2} style={styles.resultSubtitle}>
                        {result.subtitle}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
        ) : null}

        <View style={styles.mapArea}>
          <DeliveryMap
            ref={mapRef}
            initialRegion={initialRegion}
            onRegionChangeComplete={onRegionChangeComplete}
            onDragStart={liftPin}
            showsUserLocation={userLocationEnabled}
            onAvailabilityChange={setMapAvailable}
          />

          {mapAvailable ? (
            <View pointerEvents="none" style={styles.pinLayer}>
              <Animated.View style={[styles.pinGroup, { transform: [{ translateY: pinLift }] }]}>
                <View style={styles.pinTip}>
                  <Text style={styles.pinTipTitle}>Order will be delivered here</Text>
                  <Text style={styles.pinTipSub}>Drag the map to adjust</Text>
                </View>
                <View style={styles.pinTipArrow} />
                <View style={styles.pinHead} />
                <View style={styles.pinStem} />
              </Animated.View>
              <View style={styles.pinShadow} />
            </View>
          ) : null}

          {!searchOpen ? (
            <View style={styles.locateWrap} pointerEvents="box-none">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Go to current location"
                disabled={fetchingGps}
                onPress={() => {
                  void goToCurrentLocation();
                }}
                style={({ pressed }) => [styles.locateBtn, pressed && styles.pressed]}
                testID="go-to-current-location">
                {fetchingGps ? (
                  <ActivityIndicator color={picker.brandInk} />
                ) : (
                  <AppIcon name="crosshair" color={picker.brandInk} size={18} />
                )}
                <Text style={styles.locateLabel}>
                  {fetchingGps ? 'Finding…' : 'Go to current location'}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.addressRow}>
            <AppIcon name="mapPin" color={colors.ink} size={20} />
            <View style={styles.addressCopy}>
              <Text numberOfLines={1} style={styles.placeTitle}>
                {placeTitle}
              </Text>
              <Text numberOfLines={2} style={styles.placeSub}>
                {resolving && preview
                  ? 'Updating address…'
                  : addressText ||
                    (mapAvailable
                      ? 'Drag the map so the pin sits on your door'
                      : 'Search for an address or use your current location')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change location"
              onPress={goBack}
              style={({ pressed }) => [styles.changeBtn, pressed && styles.pressed]}>
              <Text style={styles.changeLabel}>Change</Text>
            </Pressable>
          </View>

          {issueMessage ? (
            <View style={styles.notice}>
              <Text accessibilityRole="alert" style={styles.noticeText} numberOfLines={3}>
                {issueMessage}
              </Text>
              {issueAction ? (
                <Pressable accessibilityRole="button" onPress={issueAction.run} hitSlop={8}>
                  <Text style={styles.noticeAction}>{issueAction.label}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Set Location"
            accessibilityState={{ disabled: !canSet, busy: confirming }}
            disabled={!canSet}
            onPress={onSetLocation}
            style={({ pressed }) => [styles.cta, pressed && styles.pressed, !canSet && styles.ctaDisabled]}
            testID="set-delivery-location">
            {confirming ? (
              <ActivityIndicator color={colors.ink} />
            ) : (
              <Text style={styles.ctaLabel}>Set Location</Text>
            )}
          </Pressable>
        </View>
      </View>

      <DeliveryDetailsSheet
        key={detailsNonce}
        visible={detailsOpen}
        initial={details}
        addressText={addressText || 'Pinned location'}
        approximate={trust !== 'confirmed'}
        busy={confirming}
        confirmLabel={addressBookPick ? 'Save details' : 'Confirm & Set Location'}
        onConfirm={(next) => {
          if (addressBookPick) {
            const normalized = normalizeDeliveryDetails(next);
            setDetails(normalized);
            setDetailsReviewed(true);
            setDetailsOpen(false);
            void confirmWith(normalized);
            return;
          }
          onDetailsConfirmed(next);
        }}
        onClose={() => setDetailsOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.ink,
  },
  panel: {
    flex: 1,
    backgroundColor: colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  searchBar: {
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 8,
    minHeight: SEARCH_HEIGHT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 10,
  },
  results: {
    marginHorizontal: 14,
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    maxHeight: 220,
    overflow: 'hidden',
  },
  resultsScroll: {
    maxHeight: 210,
  },
  resultsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  resultsMessage: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  resultsError: {
    color: colors.danger,
    fontFamily: fonts.medium,
  },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  resultCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  resultTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  resultSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  mapArea: {
    flex: 1,
    backgroundColor: colors.softBackground,
  },
  pinLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinGroup: {
    alignItems: 'center',
    height: PIN_HEIGHT + 52,
    marginBottom: PIN_HEIGHT,
  },
  pinTip: {
    maxWidth: 200,
    backgroundColor: colors.ink,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 6,
  },
  pinTipTitle: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 15,
    color: colors.white,
    textAlign: 'center',
  },
  pinTipSub: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: 'rgba(255,255,255,0.78)',
    textAlign: 'center',
  },
  pinTipArrow: {
    width: 10,
    height: 10,
    backgroundColor: colors.ink,
    transform: [{ rotate: '45deg' }],
    marginTop: -10,
    marginBottom: 6,
  },
  pinHead: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: picker.brand,
    borderWidth: 3,
    borderColor: colors.white,
  },
  pinStem: {
    width: 3,
    height: 14,
    borderRadius: 2,
    backgroundColor: picker.brand,
    marginTop: -1,
  },
  pinShadow: {
    position: 'absolute',
    width: 14,
    height: 6,
    borderRadius: 7,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  locateWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 14,
    alignItems: 'center',
  },
  locateBtn: {
    minHeight: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  locateLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: picker.brandInk,
  },
  footer: {
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 10,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  addressCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  placeTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
  },
  placeSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  changeBtn: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changeLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: picker.brandInk,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 10,
    backgroundColor: picker.dangerBg,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  noticeText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.danger,
  },
  noticeAction: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: picker.brandInk,
  },
  cta: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaDisabled: {
    opacity: 0.45,
  },
  ctaLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.ink,
  },
  pressed: {
    opacity: 0.82,
  },
});