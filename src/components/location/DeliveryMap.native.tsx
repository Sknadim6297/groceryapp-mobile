import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { PROVIDER_DEFAULT, PROVIDER_GOOGLE, type Region } from 'react-native-maps';

import { MapCrashBoundary } from '@/components/location/MapCrashBoundary';
import type { DeliveryMapHandle, MapRegion } from '@/components/location/mapRegion';
import { GOOGLE_MAPS_ATTRIBUTION } from '@/constants/mapStyle';
import { colors, fonts } from '@/constants/theme';
import { canMountGoogleMapView } from '@/utils/googleMapsConfig';

type DeliveryMapProps = {
  /** Used only on first mount. Later moves must go through animateToRegion. */
  initialRegion: MapRegion;
  onRegionChangeComplete: (region: MapRegion, isGesture: boolean | undefined) => void;
  /** Only enable after foreground location permission is granted. */
  showsUserLocation?: boolean;
  /** Fires once when the customer starts dragging the map (lifts the center pin). */
  onDragStart?: () => void;
  onAvailabilityChange?: (available: boolean) => void;
};

/** Expo Go never embeds this app's AndroidManifest Maps key. */
const isExpoGo = isRunningInExpoGo();

function MapFallback() {
  return (
    <View style={styles.fallback} accessibilityRole="summary">
      <Text style={styles.fallbackTitle}>Map unavailable</Text>
      <Text style={styles.fallbackBody}>
        Use search or the current-location button to choose your delivery address.
      </Text>
      <Text style={styles.fallbackHint}>Your selected address will be saved for checkout.</Text>
      <Text style={styles.attribution}>{GOOGLE_MAPS_ATTRIBUTION}</Text>
    </View>
  );
}

export const DeliveryMap = forwardRef<DeliveryMapHandle, DeliveryMapProps>(function DeliveryMap(
  {
    initialRegion,
    onRegionChangeComplete,
    showsUserLocation = false,
    onDragStart,
    onAvailabilityChange,
  },
  ref,
) {
  const mapRef = useRef<MapView | null>(null);
  const [frozenInitial] = useState(() => initialRegion);
  const [crashed, setCrashed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [loadTimedOut, setLoadTimedOut] = useState(false);
  const pendingCamera = useRef<{ region: MapRegion; duration: number } | null>(null);
  const gestureActive = useRef(false);
  // iOS uses Apple Maps (no key, works in Expo Go). Android uses Google Maps with the Maps SDK key.
  const useAppleMaps = Platform.OS === 'ios';
  const hasMapsKey =
    useAppleMaps ||
    canMountGoogleMapView(Platform.OS, Constants.expoConfig?.extra, { isExpoGo });

  useEffect(() => {
    if (!hasMapsKey || crashed || loadTimedOut) {
      onAvailabilityChange?.(false);
      return;
    }
    if (mapReady) {
      onAvailabilityChange?.(true);
      return;
    }

    onAvailabilityChange?.(false);
    const timeout = setTimeout(() => {
      setLoadTimedOut(true);
      onAvailabilityChange?.(false);
    }, 15_000);
    return () => clearTimeout(timeout);
  }, [crashed, hasMapsKey, loadTimedOut, mapReady, onAvailabilityChange]);

  useImperativeHandle(ref, () => ({
    animateToRegion(region, duration) {
      if (!hasMapsKey || crashed || loadTimedOut) {
        return;
      }
      if (!mapReady) {
        pendingCamera.current = { region, duration };
        return;
      }
      try {
        mapRef.current?.animateToRegion(region as Region, duration);
      } catch {
        // Keep the screen usable if the native camera rejects moves.
      }
    },
  }));

  if (!hasMapsKey || crashed || loadTimedOut) {
    return <MapFallback />;
  }

  return (
    <MapCrashBoundary onCrash={() => setCrashed(true)}>
      <View style={StyleSheet.absoluteFill}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={useAppleMaps ? PROVIDER_DEFAULT : PROVIDER_GOOGLE}
          initialRegion={frozenInitial as Region}
          showsUserLocation={showsUserLocation}
          showsMyLocationButton={false}
          showsCompass={false}
          onMapReady={() => {
            setLoadTimedOut(false);
            setMapReady(true);
            const pending = pendingCamera.current;
            pendingCamera.current = null;
            if (pending) {
              requestAnimationFrame(() => {
                mapRef.current?.animateToRegion(pending.region as Region, pending.duration);
              });
            }
          }}
          rotateEnabled={false}
          pitchEnabled={false}
          onPanDrag={() => {
            if (!gestureActive.current) {
              onDragStart?.();
            }
            gestureActive.current = true;
          }}
          onRegionChangeComplete={(region, details) => {
            // Google Maps reports pinch/double-tap zoom as gestures too; pan-drag is the fallback.
            const isGesture = details?.isGesture ?? gestureActive.current;
            gestureActive.current = false;
            onRegionChangeComplete(
              {
                latitude: region.latitude,
                longitude: region.longitude,
                latitudeDelta: region.latitudeDelta,
                longitudeDelta: region.longitudeDelta,
              },
              isGesture,
            );
          }}
        />
      </View>
    </MapCrashBoundary>
  );
});

const styles = StyleSheet.create({
  fallback: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 8,
    backgroundColor: colors.softBackground,
  },
  fallbackTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
  },
  fallbackBody: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  fallbackHint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  attribution: {
    marginTop: 12,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
