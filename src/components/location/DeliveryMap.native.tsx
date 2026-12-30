import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { PROVIDER_DEFAULT, PROVIDER_GOOGLE, type Region } from 'react-native-maps';

import { MapCrashBoundary } from '@/components/location/MapCrashBoundary';
import type {
  DeliveryMapHandle,
  DeliveryMapProps,
  MapFallbackInfo,
  MapRegion,
} from '@/components/location/mapRegion';
import { MapLoading, MapUnavailable } from '@/components/location/MapStatus';
import { canMountGoogleMapView } from '@/utils/googleMapsConfig';

const MAP_READY_TIMEOUT_MS = 25_000;

/** Expo Go never embeds this app's AndroidManifest Maps key. */
const isExpoGo = isRunningInExpoGo();

type FailureReason = 'no-key' | 'timeout' | 'crash';

/** Technical causes stay in the developer console; customers only see MapUnavailable. */
function logFailure(reason: FailureReason) {
  if (!__DEV__) {
    return;
  }
  const detail =
    reason === 'no-key'
      ? isExpoGo
        ? 'Expo Go cannot load this project’s Google Maps Android key. Use a development build (npx expo run:android).'
        : 'This build has no com.google.android.geo.API_KEY. Set GOOGLE_MAPS_ANDROID_API_KEY and rebuild.'
      : reason === 'timeout'
        ? 'MapView did not become ready within 25s (network, Play Services or Maps SDK).'
        : 'react-native-maps crashed while mounting.';
  console.info(`[DeliveryMap] ${detail}`);
}

export const DeliveryMap = forwardRef<DeliveryMapHandle, DeliveryMapProps>(function DeliveryMap(
  {
    initialRegion,
    onRegionChangeComplete,
    showsUserLocation = false,
    onDragStart,
    onAvailabilityChange,
    onLoadingChange,
    renderFallback,
  },
  ref,
) {
  const mapRef = useRef<MapView | null>(null);
  const [mountRegion, setMountRegion] = useState(initialRegion);
  const [crashed, setCrashed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [loadTimedOut, setLoadTimedOut] = useState(false);
  const pendingCamera = useRef<{ region: MapRegion; duration: number } | null>(null);
  /** Latest camera, so a retry reopens where the customer was. */
  const latestRegion = useRef(initialRegion);
  const gestureActive = useRef(false);
  // iOS uses Apple Maps (no key, works in Expo Go). Android uses Google Maps with the Maps SDK key.
  const useAppleMaps = Platform.OS === 'ios';
  const hasMapsKey =
    useAppleMaps ||
    canMountGoogleMapView(Platform.OS, Constants.expoConfig?.extra, { isExpoGo });

  const failure: FailureReason | null = !hasMapsKey
    ? 'no-key'
    : crashed
      ? 'crash'
      : loadTimedOut
        ? 'timeout'
        : null;

  useEffect(() => {
    if (failure) {
      logFailure(failure);
      onLoadingChange?.(false);
      onAvailabilityChange?.(false);
      return;
    }
    if (mapReady) {
      onLoadingChange?.(false);
      onAvailabilityChange?.(true);
      return;
    }

    onAvailabilityChange?.(false);
    onLoadingChange?.(true);
    const timeout = setTimeout(() => setLoadTimedOut(true), MAP_READY_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [failure, mapReady, onAvailabilityChange, onLoadingChange]);

  useImperativeHandle(ref, () => ({
    animateToRegion(region, duration) {
      if (!hasMapsKey) {
        return;
      }
      latestRegion.current = region;
      if (failure) {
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

  if (failure) {
    const info: MapFallbackInfo =
      failure === 'no-key'
        ? { reason: 'unsupported' }
        : {
            reason: 'load',
            retry: () => {
              pendingCamera.current = null;
              gestureActive.current = false;
              setMountRegion(latestRegion.current);
              setMapReady(false);
              setCrashed(false);
              setLoadTimedOut(false);
            },
          };
    return renderFallback ? renderFallback(info) : <MapUnavailable {...info} />;
  }

  function beginGesture() {
    if (!gestureActive.current) {
      gestureActive.current = true;
      onDragStart?.();
    }
  }

  return (
    <MapCrashBoundary onCrash={() => setCrashed(true)}>
      <View style={StyleSheet.absoluteFill}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={useAppleMaps ? PROVIDER_DEFAULT : PROVIDER_GOOGLE}
          initialRegion={mountRegion as Region}
          showsUserLocation={showsUserLocation}
          showsMyLocationButton={false}
          showsCompass={false}
          toolbarEnabled={false}
          moveOnMarkerPress={false}
          onMapReady={() => {
            setLoadTimedOut(false);
            setMapReady(true);
            const pending = pendingCamera.current;
            pendingCamera.current = null;
            if (pending) {
              requestAnimationFrame(() => {
                try {
                  mapRef.current?.animateToRegion(pending.region as Region, pending.duration);
                } catch {
                  // Keep the screen usable if the native camera rejects moves.
                }
              });
            }
          }}
          rotateEnabled={false}
          pitchEnabled={false}
          onRegionChangeStart={(_region, details) => {
            // Covers pinch and double-tap zoom, which never fire onPanDrag.
            if (!useAppleMaps && details?.isGesture) {
              beginGesture();
            }
          }}
          onPanDrag={beginGesture}
          onRegionChangeComplete={(region, details) => {
            // Google Maps reports pinch/double-tap zoom as gestures too; pan-drag is the fallback.
            const isGesture = details?.isGesture ?? gestureActive.current;
            gestureActive.current = false;
            const next: MapRegion = {
              latitude: region.latitude,
              longitude: region.longitude,
              latitudeDelta: region.latitudeDelta,
              longitudeDelta: region.longitudeDelta,
            };
            latestRegion.current = next;
            onRegionChangeComplete(next, isGesture);
          }}
        />
        {mapReady ? null : <MapLoading />}
      </View>
    </MapCrashBoundary>
  );
});
