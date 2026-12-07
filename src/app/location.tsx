import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LocationFlowHeader } from '@/components/location/LocationFlowHeader';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { useToast } from '@/components/ui/AppToast';
import { colors, control, fonts, homeLayout, radii, shadow } from '@/constants/theme';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useSavedAddresses } from '@/context/SavedAddressesContext';
import { isLocationPickerHref, resolveLocationExitHref } from '@/navigation/locationFlow';
import { locationRoutes } from '@/navigation/locationRoutes';
import { readCurrentLocation, searchDeliveryLocations } from '@/services/location/locationService';
import {
  activateDeviceRecentLocationStore,
  loadRecentLocations,
  rememberRecentLocation,
} from '@/services/recentLocationStore';
import type { LocationSearchResult } from '@/types/location';
import type { AddressLabel, SavedAddress } from '@/types/savedAddress';
import { distanceKmBetween, formatDistanceKm } from '@/utils/deliveryAddress';
import { formatSavedAddressLines, savedAddressToDeliveryLocation } from '@/utils/savedAddressMapping';
import { displayAddressLabel } from '@/utils/savedAddressValidation';

const SEARCH_DEBOUNCE_MS = 380;

const labelIcon: Record<AddressLabel, AppIconName> = {
  Home: 'home',
  Work: 'briefcase',
  Other: 'mapPin',
};

type Origin = { latitude: number; longitude: number };

export default function LocationSearchScreen() {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { setSelection, returnTo, locationIntent, confirmed } = useDeliveryLocation();
  const { addresses, hydrated: addressesHydrated, selectAddressForDelivery, deleteAddress } =
    useSavedAddresses();
  const intentFallback: Href = locationIntent === 'registration' ? '/complete-profile' : '/home';
  const backFallback = resolveLocationExitHref(
    returnTo && !isLocationPickerHref(returnTo) ? returnTo : null,
    intentFallback,
  );
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationSearchResult[]>([]);
  const [recent, setRecent] = useState<LocationSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(() =>
    confirmed?.latitude != null && confirmed.longitude != null
      ? { latitude: confirmed.latitude, longitude: confirmed.longitude }
      : null,
  );
  const requestId = useRef(0);
  const gpsInFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestId.current += 1;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (Platform.OS !== 'web') {
        await activateDeviceRecentLocationStore();
      }
      const rows = await loadRecentLocations();
      if (!cancelled) {
        setRecent(rows);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    const id = ++requestId.current;

    if (trimmed.length < 2) {
      const clearTimer = setTimeout(() => {
        if (id !== requestId.current) {
          return;
        }
        setResults([]);
        setSearching(false);
        setError(null);
      }, 0);
      return () => {
        clearTimeout(clearTimer);
      };
    }

    const timer = setTimeout(() => {
      void (async () => {
        if (id !== requestId.current) {
          return;
        }
        setSearching(true);
        setError(null);
        try {
          const next = await searchDeliveryLocations(trimmed);
          if (id !== requestId.current) {
            return;
          }
          setResults(next);
          if (next.length === 0) {
            setError('No matching locations. Try another area or use current location.');
          }
        } catch {
          if (id !== requestId.current) {
            return;
          }
          setResults([]);
          setError('Location search is unavailable right now. Try current location or enter manually.');
        } finally {
          if (id === requestId.current) {
            setSearching(false);
          }
        }
      })();
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [query]);

  function openMap() {
    router.push(locationRoutes.map);
  }

  function exitAfterPick() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(backFallback);
  }

  async function onUseCurrentLocation() {
    if (detecting || gpsInFlight.current) {
      return;
    }
    gpsInFlight.current = true;
    setDetecting(true);
    setError(null);
    try {
      const outcome = await readCurrentLocation();
      if (!mounted.current) {
        return;
      }
      if (outcome.status !== 'ready' && outcome.status !== 'approximate-permission') {
        const message =
          outcome.status === 'denied'
            ? 'Location permission was denied. Search for an area or enter an address manually.'
            : outcome.status === 'services-off'
              ? 'Turn on location services, then try again.'
              : outcome.status === 'timeout'
                ? 'Finding your location took too long. Try again or search instead.'
                : 'Could not read your current location. Search or enter an address manually.';
        setError(message);
        showToast('error', message);
        return;
      }
      if (outcome.status === 'approximate-permission' && outcome.reason === 'coarse-permission') {
        const message =
          'Precise location is off, so your phone only gave an approximate area. Turn on "Use precise location" for Mayapur Bazaar in Settings, or search for your area.';
        setError(message);
        showToast('error', message);
        return;
      }
      if (outcome.status === 'approximate-permission') {
        showToast('error', 'Your phone gave an approximate position. Adjust the pin on the map to your door.');
      }
      if (outcome.location.latitude != null && outcome.location.longitude != null) {
        setOrigin({ latitude: outcome.location.latitude, longitude: outcome.location.longitude });
      }
      setSelection(outcome.location);
      openMap();
    } finally {
      gpsInFlight.current = false;
      if (mounted.current) {
        setDetecting(false);
      }
    }
  }

  async function onSelectResult(item: LocationSearchResult) {
    const next = await rememberRecentLocation(item);
    setRecent(next);
    setSelection(item.location);
    openMap();
  }

  function onPickSaved(address: SavedAddress) {
    const ok = selectAddressForDelivery(address.id);
    if (!ok) {
      // Fallback: open map with saved coords so the customer can still confirm.
      setSelection(savedAddressToDeliveryLocation(address));
      openMap();
      return;
    }
    exitAfterPick();
  }

  function openAddAddress() {
    router.push(locationRoutes.map);
  }

  function onSavedMenu(address: SavedAddress) {
    Alert.alert(displayAddressLabel(address), formatSavedAddressLines(address), [
      {
        text: 'Edit',
        onPress: () =>
          router.push({
            pathname: '/address-form',
            params: { id: address.id },
          }),
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void deleteAddress(address.id);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  const searchingNow = query.trim().length >= 2;
  const browseData = useMemo(() => {
    if (searchingNow) {
      return [] as const;
    }
    return ['browse'] as const;
  }, [searchingNow]);

  return (
    <View style={styles.screen}>
      <LocationFlowHeader
        title="Select Delivery Location"
        fallbackHref={backFallback}
        variant="brand"
      />

      <View style={styles.panel}>
        <View style={styles.search}>
          <AppIcon name="search" color={colors.textSecondary} size={20} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search for location"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Search for location"
            autoCorrect={false}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
              onPress={() => setQuery('')}>
              <AppIcon name="close" color={colors.textSecondary} size={18} />
            </Pressable>
          ) : null}
        </View>

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Use current location"
          accessibilityState={{ busy: detecting }}
          disabled={detecting}
          onPress={() => {
            void onUseCurrentLocation();
          }}
          style={[styles.gpsButton, detecting && styles.gpsBusy]}>
          <View style={styles.gpsIcon}>
            {detecting ? (
              <ActivityIndicator color={colors.primaryInk} />
            ) : (
              <AppIcon name="crosshair" color={colors.primaryInk} size={20} />
            )}
          </View>
          <Text style={styles.gpsLabel}>
            {detecting ? 'Finding your location…' : 'Use current location'}
          </Text>
        </AnimatedPressable>

        {error ? (
          <View style={styles.errorBox} accessibilityRole="alert">
            <Text style={styles.error}>{error}</Text>
          </View>
        ) : null}

        {searchingNow ? (
          <FlatList
            data={results}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom, 20) }]}
            ListHeaderComponent={
              searching ? (
                <ActivityIndicator color={colors.primaryInk} style={styles.listSpinner} />
              ) : results.length > 0 ? (
                <Text style={styles.section}>Search results</Text>
              ) : (
                <View />
              )
            }
            renderItem={({ item }) => (
              <PlaceRow
                title={item.title}
                subtitle={item.subtitle}
                icon="mapPin"
                tone="neutral"
                distance={distanceLabel(origin, item.location)}
                onPress={() => void onSelectResult(item)}
              />
            )}
            ListEmptyComponent={
              !searching ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Enter address manually"
                  onPress={() => router.push(locationRoutes.manual)}
                  style={({ pressed }) => [styles.manualLink, pressed && styles.pressed]}>
                  <Text style={styles.manualLabel}>Enter address manually</Text>
                </Pressable>
              ) : <View />
            }
          />
        ) : (
          <FlatList
            data={browseData}
            keyExtractor={(item) => item}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom, 20) }]}
            renderItem={() => (
              <View style={styles.browseBlock}>
                <View style={styles.sectionRow}>
                  <Text style={styles.section}>Saved addresses</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Add new address"
                    onPress={openAddAddress}
                    hitSlop={6}
                    style={({ pressed }) => pressed && styles.pressed}>
                    <Text style={styles.addLink}>+ ADD NEW ADDRESS</Text>
                  </Pressable>
                </View>

                {!addressesHydrated ? (
                  <ActivityIndicator color={colors.primaryInk} style={styles.listSpinner} />
                ) : addresses.length === 0 ? (
                  <Text style={styles.emptyHint}>No saved addresses yet. Add one for faster checkout.</Text>
                ) : (
                  addresses.map((address) => (
                    <SavedAddressRow
                      key={address.id}
                      address={address}
                      distance={distanceLabel(origin, address)}
                      onPress={() => onPickSaved(address)}
                      onMenu={() => onSavedMenu(address)}
                    />
                  ))
                )}

                {recent.length > 0 ? (
                  <>
                    <Text style={[styles.section, styles.sectionSpaced]}>Recent searches</Text>
                    {recent.map((item) => (
                      <PlaceRow
                        key={item.id}
                        title={item.title}
                        subtitle={item.subtitle}
                        icon="mapPin"
                        tone="neutral"
                        distance={distanceLabel(origin, item.location)}
                        onPress={() => void onSelectResult(item)}
                      />
                    ))}
                  </>
                ) : (
                  <Text style={[styles.emptyHint, styles.sectionSpaced]}>
                    Search an area above, or use current location to set your pin.
                  </Text>
                )}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Enter address manually"
                  onPress={() => router.push(locationRoutes.manual)}
                  style={({ pressed }) => [styles.manualLink, pressed && styles.pressed]}>
                  <Text style={styles.manualLabel}>Enter address manually</Text>
                </Pressable>
              </View>
            )}
          />
        )}
      </View>
    </View>
  );
}

function distanceLabel(
  origin: Origin | null,
  point: { latitude?: number; longitude?: number },
): string | null {
  const km = distanceKmBetween(origin, point);
  return km == null ? null : formatDistanceKm(km);
}

function SavedAddressRow({
  address,
  distance,
  onPress,
  onMenu,
}: {
  address: SavedAddress;
  distance: string | null;
  onPress: () => void;
  onMenu: () => void;
}) {
  const title = displayAddressLabel(address);
  const lines = formatSavedAddressLines(address);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${lines}`}
      onPress={onPress}
      style={({ pressed }) => [styles.placeCard, pressed && styles.pressed]}>
      <View style={styles.placeLeft}>
        <View style={styles.savedIcon}>
          <AppIcon name={labelIcon[address.label]} color={colors.primaryInk} size={18} />
        </View>
        {distance ? <Text style={styles.distanceSaved}>{distance}</Text> : null}
      </View>
      <View style={styles.placeCopy}>
        <Text numberOfLines={1} style={styles.placeTitle}>
          {title}
        </Text>
        <Text numberOfLines={2} style={styles.placeSubtitle}>
          {lines}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`More options for ${title}`}
        hitSlop={10}
        onPress={(event) => {
          event.stopPropagation?.();
          onMenu();
        }}
        style={styles.moreBtn}>
        <AppIcon name="more" color={colors.textSecondary} size={18} />
      </Pressable>
    </Pressable>
  );
}

function PlaceRow({
  title,
  subtitle,
  icon,
  tone,
  distance,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: AppIconName;
  tone: 'saved' | 'neutral';
  distance: string | null;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      onPress={onPress}
      style={({ pressed }) => [styles.placeCard, pressed && styles.pressed]}>
      <View style={styles.placeLeft}>
        <View style={[styles.placeIcon, tone === 'saved' ? styles.savedIcon : styles.neutralIcon]}>
          <AppIcon
            name={icon}
            color={tone === 'saved' ? colors.primaryInk : colors.textSecondary}
            size={18}
          />
        </View>
        {distance ? (
          <Text style={tone === 'saved' ? styles.distanceSaved : styles.distanceNeutral}>{distance}</Text>
        ) : null}
      </View>
      <View style={styles.placeCopy}>
        <Text numberOfLines={1} style={styles.placeTitle}>
          {title}
        </Text>
        <Text numberOfLines={2} style={styles.placeSubtitle}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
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
    paddingHorizontal: 16,
    paddingTop: 16,
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  search: {
    minHeight: control.input,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 12,
  },
  gpsButton: {
    marginTop: 12,
    minHeight: control.input,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  gpsBusy: {
    opacity: 0.75,
  },
  gpsIcon: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsLabel: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.primaryInk,
  },
  errorBox: {
    marginTop: 12,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  error: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
  listContent: {
    paddingTop: 8,
    flexGrow: 1,
  },
  listSpinner: {
    marginVertical: 16,
  },
  browseBlock: {
    gap: 4,
  },
  sectionRow: {
    marginTop: 14,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  section: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  sectionSpaced: {
    marginTop: 18,
    marginBottom: 8,
  },
  addLink: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.3,
    color: colors.primaryInk,
  },
  emptyHint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  placeCard: {
    minHeight: 76,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 10,
    ...shadow.soft,
  },
  placeLeft: {
    width: 56,
    alignItems: 'center',
    gap: 4,
  },
  placeIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  neutralIcon: {
    backgroundColor: colors.softBackground,
  },
  distanceSaved: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.primaryInk,
    textAlign: 'center',
  },
  distanceNeutral: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  placeCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    paddingTop: 2,
  },
  placeTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  placeSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  moreBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualLink: {
    marginTop: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  manualLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.78,
  },
});
