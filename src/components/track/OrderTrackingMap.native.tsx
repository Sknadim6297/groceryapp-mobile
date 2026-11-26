import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type Region } from 'react-native-maps';

import { MapCrashBoundary } from '@/components/location/MapCrashBoundary';
import type { OrderTrackingMapProps } from '@/components/track/orderTrackingMap.types';
import { AppIcon } from '@/components/ui/AppIcon';
import { GOOGLE_MAPS_ATTRIBUTION } from '@/constants/mapStyle';
import { colors, fonts } from '@/constants/theme';
import { canMountGoogleMapView } from '@/utils/googleMapsConfig';

const DELTA = 0.008;

/** Expo Go never embeds this app's AndroidManifest Maps key. */
const isExpoGo = isRunningInExpoGo();

/**
 * Real Google Map for order tracking (react-native-maps, PROVIDER_GOOGLE).
 * Shows the customer's saved delivery pin. A rider marker appears only when real backend
 * rider coordinates are passed — there is no simulated route, GPS, or movement.
 */
export function OrderTrackingMap({
  delivery,
  rider,
  caption,
  bottomClearance = 24,
  topClearance = 12,
}: OrderTrackingMapProps) {
  const mapRef = useRef<MapView | null>(null);
  const [crashed, setCrashed] = useState(false);
  const hasKey = canMountGoogleMapView(Platform.OS, Constants.expoConfig?.extra, { isExpoGo });

  const focus = rider ?? delivery;
  const initialRegion = useMemo<Region | null>(
    () =>
      focus
        ? { latitude: focus.latitude, longitude: focus.longitude, latitudeDelta: DELTA, longitudeDelta: DELTA }
        : null,
    // Captured once; later camera moves go through recenter().
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const recenter = useCallback(() => {
    const target = rider ?? delivery;
    if (!target) {
      return;
    }
    try {
      if (rider && delivery) {
        mapRef.current?.fitToCoordinates([rider, delivery], {
          edgePadding: { top: 120, right: 60, bottom: 120 + bottomClearance, left: 60 },
          animated: true,
        });
        return;
      }
      mapRef.current?.animateToRegion(
        { latitude: target.latitude, longitude: target.longitude, latitudeDelta: DELTA, longitudeDelta: DELTA },
        350,
      );
    } catch {
      // Keep the screen usable if the native camera rejects the move.
    }
  }, [bottomClearance, delivery, rider]);

  if (!delivery && !rider) {
    return <MapFallback title="No delivery pin for this order" body={caption} />;
  }
  if (!hasKey) {
    return (
      <MapFallback
        title="Map unavailable"
        body={
          isExpoGo
            ? 'Google Maps needs a development or release build with your API key. Expo Go cannot show it.'
            : 'This build has no Google Maps native key. Add GOOGLE_MAPS_ANDROID_API_KEY and rebuild (npx expo run:android).'
        }
      />
    );
  }
  if (crashed || !initialRegion) {
    return <MapFallback title="Map unavailable" body="The map could not start. Order details below are unaffected." />;
  }

  return (
    <View style={styles.root} testID="order-tracking-map">
      <MapCrashBoundary onCrash={() => setCrashed(true)}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_GOOGLE}
          initialRegion={initialRegion}
          showsMyLocationButton={false}
          showsCompass={false}
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}>
          {delivery ? (
            <Marker
              coordinate={delivery}
              title="Delivery location"
              pinColor={colors.success}
              identifier="delivery"
            />
          ) : null}
          {rider ? (
            <Marker coordinate={rider} title="Delivery partner" pinColor={colors.ink} identifier="rider" />
          ) : null}
        </MapView>
      </MapCrashBoundary>

      <View style={[styles.captionWrap, { top: topClearance + 8 }]} pointerEvents="none">
        <Text style={styles.caption} numberOfLines={2}>
          {caption}
        </Text>
      </View>

      <Text style={[styles.attribution, { bottom: bottomClearance + 4 }]} pointerEvents="none">
        {GOOGLE_MAPS_ATTRIBUTION}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Recenter map"
        onPress={recenter}
        style={({ pressed }) => [styles.locateBtn, { bottom: bottomClearance + 24 }, pressed && styles.pressed]}
        testID="map-recenter">
        <AppIcon name="crosshair" color={colors.success} size={20} />
      </Pressable>
    </View>
  );
}

function MapFallback({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.fallback} accessibilityRole="summary" testID="order-tracking-map-fallback">
      <Text style={styles.fallbackTitle}>{title}</Text>
      <Text style={styles.fallbackBody}>{body}</Text>
      <Text style={styles.attributionInline}>{GOOGLE_MAPS_ATTRIBUTION}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.softBackground,
    overflow: 'hidden',
  },
  captionWrap: {
    position: 'absolute',
    left: 72,
    right: 72,
    alignItems: 'center',
  },
  caption: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.primaryInk,
    backgroundColor: colors.softYellow,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryDark,
    overflow: 'hidden',
    textAlign: 'center',
  },
  attribution: {
    position: 'absolute',
    left: 12,
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textSecondary,
  },
  locateBtn: {
    position: 'absolute',
    right: 16,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  pressed: {
    opacity: 0.85,
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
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
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  attributionInline: {
    marginTop: 8,
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
  },
});
