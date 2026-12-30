import { router } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, BackHandler, Keyboard, Linking, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeliveryDetailsSheet } from '@/components/location/DeliveryDetailsSheet';
import { DeliveryMap } from '@/components/location/DeliveryMap';
import { LocationPickerHeader, type PickerInputHandle } from '@/components/location/LocationPickerHeader';
import {
  CenterPin,
  CurrentLocationButton,
  ManualAddressButton,
} from '@/components/location/LocationPickerMapControls';
import { LocationPickerPanel, type PanelNotice } from '@/components/location/LocationPickerPanel';
import { LocationPickerResults, type PickerSearchState } from '@/components/location/LocationPickerResults';
import type { DeliveryMapHandle, MapRegion } from '@/components/location/mapRegion';
import { MapUnavailable } from '@/components/location/MapStatus';
import { useToast } from '@/components/ui/AppToast';
import { colors, homeLayout } from '@/constants/theme';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { useConfirmDeliveryLocation } from '@/hooks/useConfirmDeliveryLocation';
import { useNetworkConnectivity } from '@/hooks/useNetworkConnectivity';
import { changePickedLocationHref, locationRoutes } from '@/navigation/locationRoutes';
import { navigateBackOrReplace } from '@/navigation/safeBack';
import {
  readCurrentLocation,
  reverseGeocodeCoords,
  searchDeliveryLocationsDetailed,
  type ApproximateReason,
  type ReverseGeocodeOutcome,
} from '@/services/location/locationService';
import type { DeliveryLocation, LocationSearchResult } from '@/types/location';
import { asManualMapPin } from '@/utils/addressSelectionRules';
import { contentColumnWidth } from '@/utils/contentWidth';
import {
  addressTrustOf,
  applyDeliveryDetails,
  assessGpsAccuracy,
  deliveryDetailsOf,
  hasDeliveryDetails,
  normalizeDeliveryDetails,
  type DeliveryDetails,
} from '@/utils/deliveryDetails';
import {
  addressLookupNotice,
  approximateFixNotice,
  gpsIssueNotice,
  hasNoReadableAddress,
  localityTitle,
  type GpsIssue,
} from '@/utils/locationPickerCopy';
import { isValidMapCoordinate, regionsNearlyEqual } from '@/utils/mapCameraGuards';
import { decideRegionChange, shouldApplyGpsResult } from '@/utils/mapPinDecision';
import { createPinAddressLookup, type PinCoords, type PinLookupHandlers } from '@/utils/pinAddressLookup';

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
/** Safety net in case a drag ends without the map reporting that it settled. */
const DRAG_STALL_MS = 8000;

const IS_WEB = Platform.OS === 'web';

/** `retryOf` keeps a GPS or search pick's origin when only its address is being reloaded. */
type LookupTarget = PinCoords & { retryOf?: DeliveryLocation };

type SearchOutcome = { query: string; attempt: number; results: LocationSearchResult[]; failed: boolean };
const EMPTY_SEARCH: SearchOutcome = { query: '', attempt: 0, results: [], failed: false };

function coordsOf(location: DeliveryLocation | null | undefined): PinCoords | null {
  return location && isValidMapCoordinate(location.latitude, location.longitude)
    ? { latitude: location.latitude!, longitude: location.longitude! }
    : null;
}

function buildInitialRegion(selection: DeliveryLocation | null): MapRegion {
  const coords = coordsOf(selection);
  return coords ? { ...coords, latitudeDelta: 0.012, longitudeDelta: 0.012 } : DEFAULT_REGION;
}

/** A fresh pin for these coordinates only. Nothing is carried over from an earlier address. */
function coordinateOnlyPin(coords: PinCoords): DeliveryLocation {
  const latitude = coords.latitude.toFixed(5);
  const longitude = coords.longitude.toFixed(5);
  return asManualMapPin(
    {
      id: `map-${latitude}-${longitude}`,
      label: 'Pinned location',
      addressLine1: `${latitude}, ${longitude}`,
      source: 'map',
    },
    coords,
  );
}

function withReloadedAddress(base: DeliveryLocation, found: DeliveryLocation): DeliveryLocation {
  return {
    ...base,
    label: base.source === 'gps' ? base.label : found.label,
    addressLine1: found.addressLine1,
    streetName: undefined,
    locality: found.locality,
    city: found.city,
    state: found.state,
    postalCode: found.postalCode,
    country: found.country,
  };
}

function initialApproximateReason(selection: DeliveryLocation | null): ApproximateReason | null {
  if (selection?.source !== 'gps' || selection.addressConfirmed) {
    return null;
  }
  if (selection.fixKind === 'last-known') {
    return 'cached';
  }
  return selection.fixKind === 'network-or-coarse' ? 'network-accuracy' : null;
}

function buildLookupHandlers(
  apply: (location: DeliveryLocation, coords: PinCoords) => void,
  onBusyChange: (busy: boolean) => void,
): PinLookupHandlers<LookupTarget, ReverseGeocodeOutcome> {
  const settle = (target: LookupTarget, found: DeliveryLocation | null) => {
    const coords = { latitude: target.latitude, longitude: target.longitude };
    const usable = found && !hasNoReadableAddress(found) ? found : null;
    if (target.retryOf) {
      apply(usable ? withReloadedAddress(target.retryOf, usable) : target.retryOf, coords);
      return;
    }
    // Keep the customer's pin coordinates even when reverse geocode fails.
    apply(usable ? { ...usable, source: 'map' } : coordinateOnlyPin(coords), coords);
  };
  return {
    lookup: (target) =>
      reverseGeocodeCoords(target.latitude, target.longitude, target.retryOf?.source ?? 'map'),
    onResolved: (target, outcome) => settle(target, outcome.status === 'ready' ? outcome.location : null),
    onFailed: (target) => settle(target, null),
    onBusyChange,
  };
}

export default function LocationMapScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = contentColumnWidth(width) < 360;
  const gutter = compact ? 12 : homeLayout.gutter;
  const { showOfflineBanner: offline } = useNetworkConnectivity();
  const { showToast } = useToast();
  const { selection, setSelection, addressBookPick } = useDeliveryLocation();
  const { confirmLocation, isBusy } = useConfirmDeliveryLocation();
  const mapRef = useRef<DeliveryMapHandle | null>(null);
  const searchRef = useRef<PickerInputHandle | null>(null);
  const mounted = useRef(true);
  const programmaticUntil = useRef(0);
  const lastResolvedCoords = useRef<PinCoords | null>(coordsOf(selection));
  const gpsInFlight = useRef(false);
  const autoLocateRan = useRef(false);
  /** Counts customer pin moves and picks so a slow GPS fix cannot overwrite them. */
  const manualMoves = useRef(0);
  const searchPicks = useRef(0);
  const awaitingSettings = useRef(false);
  const dragTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // initialRegion is captured once — never fed back from onRegionChangeComplete.
  const [initialRegion] = useState<MapRegion>(() => buildInitialRegion(selection));
  const [preview, setPreview] = useState<DeliveryLocation | null>(selection);
  const [resolving, setResolving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fetchingGps, setFetchingGps] = useState(false);
  const [gpsIssue, setGpsIssue] = useState<GpsIssue | null>(null);
  const [approxReason, setApproxReason] = useState<ApproximateReason | null>(() =>
    initialApproximateReason(selection),
  );
  const [confirming, setConfirming] = useState(false);
  const [userLocationEnabled, setUserLocationEnabled] = useState(false);
  const [mapAvailable, setMapAvailable] = useState(false);
  const [mapLoading, setMapLoading] = useState(false);

  // Customer-typed details survive pin moves; they are never derived from GPS or geocoding.
  const [details, setDetails] = useState<DeliveryDetails>(() => deliveryDetailsOf(selection));
  const [detailsReviewed, setDetailsReviewed] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsNonce, setDetailsNonce] = useState(0);

  // Inline search through the existing geocoding service.
  const [searchText, setSearchText] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchDismissed, setSearchDismissed] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [searchOutcome, setSearchOutcome] = useState<SearchOutcome>(EMPTY_SEARCH);
  const trimmedSearch = searchText.trim();
  const activeSearch = trimmedSearch.length >= 2 ? trimmedSearch : '';
  // Results stay open after the keyboard closes, so scrolling or tapping them keeps working.
  const searchOpen = trimmedSearch.length > 0 && !searchDismissed;
  const searchState: PickerSearchState = !activeSearch
    ? 'short'
    : searchOutcome.query !== activeSearch || searchOutcome.attempt !== searchAttempt
      ? 'loading'
      : searchOutcome.failed
        ? 'failed'
        : searchOutcome.results.length === 0
          ? // Geocoders often answer with an empty list when there is no connection.
            offline
            ? 'failed'
            : 'empty'
          : 'results';

  const applyResolved = useCallback(
    (location: DeliveryLocation, coords: PinCoords) => {
      if (!mounted.current) {
        return;
      }
      lastResolvedCoords.current = coords;
      // Reverse geocode must never rewrite the pin coordinates. Map drags drop GPS accuracy metadata.
      const pinned: DeliveryLocation =
        location.source === 'map'
          ? asManualMapPin(location, coords)
          : { ...location, latitude: coords.latitude, longitude: coords.longitude };
      setPreview(pinned);
      setSelection(pinned);
    },
    [setSelection],
  );

  const [lookup] = useState(() => createPinAddressLookup(buildLookupHandlers(() => {}, setResolving)));

  useEffect(() => {
    lookup.setHandlers(buildLookupHandlers(applyResolved, setResolving));
  }, [applyResolved, lookup]);

  const endDrag = useCallback(() => {
    if (dragTimer.current) {
      clearTimeout(dragTimer.current);
      dragTimer.current = null;
    }
    setDragging(false);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      lookup.dispose();
      if (dragTimer.current) {
        clearTimeout(dragTimer.current);
      }
    };
  }, [lookup]);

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
            setSearchOutcome({
              query: activeSearch,
              attempt: searchAttempt,
              results: outcome.results,
              failed: outcome.failed,
            });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchOutcome({ query: activeSearch, attempt: searchAttempt, results: [], failed: true });
          }
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeSearch, searchAttempt]);

  function moveCamera(region: MapRegion) {
    programmaticUntil.current = Date.now() + PROGRAMMATIC_LOCK_MS;
    mapRef.current?.animateToRegion(region, 420);
  }

  function centerMapOnce(coords: PinCoords) {
    moveCamera({ ...coords, latitudeDelta: 0.006, longitudeDelta: 0.006 });
  }

  const onDragStart = useCallback(() => {
    Keyboard.dismiss();
    setDragging(true);
    // An answer for the previous spot must not land while the customer is moving away from it.
    lookup.hold();
    if (dragTimer.current) {
      clearTimeout(dragTimer.current);
    }
    dragTimer.current = setTimeout(() => {
      endDrag();
      lookup.resume(0);
    }, DRAG_STALL_MS);
  }, [endDrag, lookup]);

  const onRegionChangeComplete = useCallback(
    (next: MapRegion, isGesture: boolean | undefined) => {
      endDrag();
      const decision = decideRegionChange({
        center: next,
        isGesture,
        now: Date.now(),
        programmaticUntil: programmaticUntil.current,
        lastResolved: lastResolvedCoords.current,
      });
      if (decision.action === 'ignore') {
        if (decision.reason === 'unchanged') {
          // Back on the spot already shown: drop any lookup for somewhere else.
          const pending = lookup.pending();
          if (pending?.retryOf) {
            lookup.resume(0);
          } else {
            lookup.cancel();
          }
        } else {
          lookup.resume(REVERSE_DEBOUNCE_MS);
        }
        return;
      }
      manualMoves.current += 1;
      setGpsIssue(null);
      setApproxReason(null);
      const pending = lookup.pending();
      if (pending && !pending.retryOf && regionsNearlyEqual(pending, next)) {
        lookup.resume(REVERSE_DEBOUNCE_MS);
        return;
      }
      lookup.schedule({ latitude: next.latitude, longitude: next.longitude }, REVERSE_DEBOUNCE_MS);
    },
    [endDrag, lookup],
  );

  const onAvailabilityChange = useCallback(
    (available: boolean) => {
      setMapAvailable(available);
      if (!available) {
        endDrag();
        lookup.resume(0);
      }
    },
    [endDrag, lookup],
  );

  async function goToCurrentLocation(trigger: 'auto' | 'user' = 'user') {
    if (isBusy() || confirming || gpsInFlight.current) {
      return;
    }
    gpsInFlight.current = true;
    const movesAtStart = manualMoves.current;
    const picksAtStart = searchPicks.current;
    setFetchingGps(true);
    setGpsIssue(null);
    try {
      const outcome = await readCurrentLocation({ isCancelled: () => !mounted.current });
      if (!mounted.current) {
        return;
      }
      // A place picked from search while waiting is the newer choice.
      if (searchPicks.current !== picksAtStart) {
        return;
      }

      if (outcome.status !== 'ready' && outcome.status !== 'approximate-permission') {
        // No fallback position: the pin stays where it is (or unset) and the customer is told why.
        setGpsIssue(outcome.status);
        return;
      }
      const coords = coordsOf(outcome.location);
      if (!coords) {
        setGpsIssue('unavailable');
        return;
      }
      setUserLocationEnabled(true);

      if (outcome.status === 'approximate-permission' && outcome.reason === 'coarse-permission') {
        // Android deliberately offsets Approximate locations by up to ~3 km: never pin that as the
        // delivery address. Show the area so the customer can drag to their door.
        setGpsIssue('coarse');
        if (!lastResolvedCoords.current && !lookup.pending()) {
          moveCamera({ ...coords, latitudeDelta: 0.03, longitudeDelta: 0.03 });
        }
        return;
      }

      if (!shouldApplyGpsResult({ trigger, manualMovesAtStart: movesAtStart, manualMovesNow: manualMoves.current })) {
        // The customer moved the pin while the automatic fix was in flight — keep their choice.
        return;
      }

      // A newer GPS pick supersedes any pending map-drag reverse geocode.
      lookup.cancel();
      endDrag();
      setApproxReason(outcome.status === 'approximate-permission' ? outcome.reason : null);
      applyResolved(outcome.location, coords);
      // Single camera move to the exact fix. Do not also set controlled region state.
      centerMapOnce(coords);
    } catch {
      if (mounted.current) {
        setGpsIssue('unavailable');
      }
    } finally {
      gpsInFlight.current = false;
      if (mounted.current) {
        setFetchingGps(false);
      }
    }
  }

  const locate = useEffectEvent((trigger: 'auto' | 'user') => {
    void goToCurrentLocation(trigger);
  });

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
        if (!autoLocateRan.current && !lastResolvedCoords.current && manualMoves.current === 0) {
          autoLocateRan.current = true;
          locate('auto');
        }
      } catch {
        // Permission probe failed — keep showsUserLocation off.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Finish the customer's request when they come back from system settings.
  useEffect(() => {
    if (IS_WEB) {
      return;
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && awaitingSettings.current) {
        awaitingSettings.current = false;
        locate('user');
      }
    });
    return () => subscription.remove();
  }, []);

  function openLocationSettings(issue: GpsIssue) {
    awaitingSettings.current = true;
    const open =
      issue === 'services-off' && Platform.OS === 'android'
        ? Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => Linking.openSettings())
        : Linking.openSettings();
    open.catch(() => {
      awaitingSettings.current = false;
      showToast('warning', 'Open your device settings to turn on location.');
    });
  }

  function closeSearch() {
    searchRef.current?.blur();
    Keyboard.dismiss();
    setSearchFocused(false);
    setSearchDismissed(true);
  }

  const onHardwareBack = useEffectEvent(() => {
    closeSearch();
    return true;
  });

  useEffect(() => {
    if (IS_WEB || !searchOpen) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => onHardwareBack());
    return () => subscription.remove();
  }, [searchOpen]);

  function selectSearchResult(result: LocationSearchResult) {
    const coords = coordsOf(result.location);
    if (!coords) {
      showToast('error', 'We couldn’t place that result. Try another one.');
      return;
    }
    closeSearch();
    setSearchText('');
    setSearchOutcome(EMPTY_SEARCH);
    manualMoves.current += 1;
    searchPicks.current += 1;
    // A newer pick supersedes any in-flight reverse geocode.
    lookup.cancel();
    endDrag();
    setGpsIssue(null);
    setApproxReason(null);
    applyResolved(result.location, coords);
    centerMapOnce(coords);
  }

  function retryAddress() {
    const coords = coordsOf(preview);
    if (!preview || !coords) {
      return;
    }
    lookup.schedule({ ...coords, retryOf: preview }, 0);
  }

  function openManualEntry() {
    closeSearch();
    router.push(locationRoutes.manual);
  }

  const missingPinMessage = mapAvailable
    ? 'Select a point on the map first.'
    : 'Choose a location using search or current location first.';

  async function confirmWith(nextDetails: DeliveryDetails) {
    if (!preview || confirming || isBusy() || lookup.pending()) {
      return;
    }
    if (!coordsOf(preview)) {
      showToast('error', missingPinMessage);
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
    } catch {
      showToast('error', 'We couldn’t save this location. Please try again.');
    } finally {
      if (mounted.current) {
        setConfirming(false);
      }
    }
  }

  function onSetLocation() {
    if (!preview || confirming || isBusy() || lookup.pending() || dragging) {
      return;
    }
    if (!coordsOf(preview)) {
      showToast('error', missingPinMessage);
      return;
    }
    // Address-book add still needs house/building once; regular delivery pick sets the pin directly.
    if (addressBookPick && !detailsReviewed) {
      setDetailsNonce((value) => value + 1);
      setDetailsOpen(true);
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
    if (searchOpen) {
      closeSearch();
      return;
    }
    navigateBackOrReplace(locationRoutes.search);
  }

  function onChangeLocation() {
    if (confirming) {
      return;
    }
    router.dismissTo(changePickedLocationHref());
  }

  const hasPin = coordsOf(preview) !== null;
  const missingAddress = hasPin && hasNoReadableAddress(preview);
  const addressText = preview ? formatDeliveryAddress(preview) : '';
  const title = preview ? localityTitle(preview) : 'No location selected';
  const address = missingAddress
    ? `Location: ${preview!.addressLine1}`
    : addressText ||
      (mapAvailable ? 'Move the map or search to choose where we deliver.' : 'Search for your area or use your current location.');
  const loadingLabel =
    resolving || (dragging && mapAvailable)
      ? 'Finding address…'
      : fetchingGps && !hasPin
        ? 'Finding your location…'
        : null;
  const canSet = hasPin && !confirming && !resolving && !dragging;

  const accuracy = preview?.source === 'gps' ? assessGpsAccuracy(preview.accuracyMeters) : null;
  const meta = !hasPin
    ? preview
      ? { text: 'Choose a point to continue', positive: false }
      : null
    : accuracy && !IS_WEB
      ? { text: accuracy.label, positive: accuracy.level === 'good' }
      : null;

  let notice: PanelNotice | null = null;
  if (gpsIssue) {
    const needsSettings = !IS_WEB && (gpsIssue === 'denied' || gpsIssue === 'services-off' || gpsIssue === 'coarse');
    notice = {
      ...gpsIssueNotice(gpsIssue, { web: IS_WEB, mapAvailable }),
      id: gpsIssue,
      icon: gpsIssue === 'denied' || gpsIssue === 'coarse' ? 'lock' : 'crosshair',
      action: needsSettings
        ? { label: 'Open settings', onPress: () => openLocationSettings(gpsIssue) }
        : { label: 'Try again', onPress: () => void goToCurrentLocation() },
      onDismiss: () => setGpsIssue(null),
    };
  } else if (missingAddress && !loadingLabel) {
    notice = {
      ...addressLookupNotice(offline),
      id: offline ? 'offline' : 'address-error',
      icon: 'info',
      action: { label: 'Try again', onPress: retryAddress },
    };
  } else if (offline) {
    notice = {
      id: 'offline',
      tone: 'warning',
      icon: 'info',
      title: 'You’re offline',
      body: 'Addresses may not load until you reconnect.',
    };
  } else if (approxReason && hasPin && !loadingLabel) {
    notice = {
      ...approximateFixNotice(approxReason, mapAvailable),
      id: 'approximate',
      icon: 'info',
      onDismiss: () => setApproxReason(null),
    };
  }

  const locateButton = (floating: boolean) => (
    <CurrentLocationButton
      floating={floating}
      busy={fetchingGps}
      disabled={confirming}
      onPress={() => void goToCurrentLocation()}
    />
  );

  return (
    <View style={styles.screen}>
      <View style={styles.column}>
        <LocationPickerHeader
          gutter={gutter}
          compact={compact}
          onBack={goBack}
          inputRef={searchRef}
          query={searchText}
          focused={searchFocused}
          onChangeQuery={(next) => {
            setSearchText(next);
            setSearchDismissed(false);
          }}
          onFocusChange={(focused) => {
            setSearchFocused(focused);
            if (focused) {
              setSearchDismissed(false);
            }
          }}
          onClear={() => {
            setSearchText('');
            setSearchOutcome(EMPTY_SEARCH);
            searchRef.current?.focus();
          }}
          onSubmit={() => Keyboard.dismiss()}
          onDismiss={closeSearch}
        />

        <View style={styles.body}>
          <View
            style={styles.body}
            aria-hidden={searchOpen}
            importantForAccessibility={searchOpen ? 'no-hide-descendants' : 'auto'}>
            <View style={styles.mapArea} testID="location-map-area">
              <DeliveryMap
                ref={mapRef}
                initialRegion={initialRegion}
                onRegionChangeComplete={onRegionChangeComplete}
                onDragStart={onDragStart}
                showsUserLocation={userLocationEnabled}
                onAvailabilityChange={onAvailabilityChange}
                onLoadingChange={setMapLoading}
                renderFallback={(fallback) => (
                  <MapUnavailable {...fallback} offline={offline}>
                    {locateButton(false)}
                    <ManualAddressButton onPress={openManualEntry} />
                  </MapUnavailable>
                )}
              />
              {mapAvailable ? <CenterPin lifted={dragging} hasPin={hasPin || resolving} /> : null}
              {mapAvailable || mapLoading ? locateButton(true) : null}
            </View>

            <LocationPickerPanel
              gutter={gutter}
              title={title}
              address={address}
              meta={meta}
              loadingLabel={loadingLabel}
              notice={notice}
              canSet={canSet}
              confirming={confirming}
              onChange={onChangeLocation}
              onConfirm={onSetLocation}
            />
          </View>

          {searchOpen ? (
            <LocationPickerResults
              state={searchState}
              results={searchOutcome.results}
              gutter={gutter}
              bottomInset={insets.bottom}
              offline={offline}
              mapAvailable={mapAvailable}
              onSelect={selectSearchResult}
              onRetry={() => setSearchAttempt((value) => value + 1)}
              onManual={openManualEntry}
              onDismiss={closeSearch}
            />
          ) : null}
        </View>
      </View>

      <DeliveryDetailsSheet
        key={detailsNonce}
        visible={detailsOpen}
        initial={details}
        addressText={addressText || 'Selected location'}
        approximate={addressTrustOf(preview) !== 'confirmed'}
        mapAvailable={mapAvailable}
        busy={confirming}
        confirmLabel={addressBookPick ? 'Save details' : 'Confirm & Set Location'}
        onConfirm={onDetailsConfirmed}
        onClose={() => setDetailsOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: homeLayout.maxWidth,
    alignSelf: 'center',
    backgroundColor: colors.cream,
  },
  body: {
    flex: 1,
    minHeight: 0,
  },
  mapArea: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    backgroundColor: colors.cream,
  },
});
