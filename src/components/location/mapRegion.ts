import type { ReactNode } from 'react';

export type MapRegion = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};

export type DeliveryMapProps = {
  /** Used only on first mount. Later moves must go through animateToRegion. */
  initialRegion: MapRegion;
  onRegionChangeComplete: (region: MapRegion, isGesture: boolean | undefined) => void;
  /** Only enable after foreground location permission is granted. */
  showsUserLocation?: boolean;
  /** Fires once when the customer starts moving the map. */
  onDragStart?: () => void;
  onAvailabilityChange?: (available: boolean) => void;
  /** True while the map is still loading, before it is known to be available or not. */
  onLoadingChange?: (loading: boolean) => void;
  /** Replaces the default message when the map cannot be shown. */
  renderFallback?: (fallback: MapFallbackInfo) => ReactNode;
};

export type MapFallbackInfo = {
  /** `load` covers network and start-up failures, which a retry may fix. */
  reason: 'unsupported' | 'load';
  retry?: () => void;
};

export type DeliveryMapHandle = {
  animateToRegion: (region: MapRegion, duration: number) => void;
};

/** Approximate Mercator zoom from a latitude span (matches prior react-native-maps usage). */
export function zoomFromLatitudeDelta(latitudeDelta: number): number {
  const safe = Math.max(latitudeDelta, 1e-6);
  return Math.min(20, Math.max(1, Math.log2(360 / safe)));
}

export function latitudeDeltaFromZoom(zoom: number): number {
  const safeZoom = Number.isFinite(zoom) ? zoom : 14;
  return 360 / 2 ** Math.min(20, Math.max(1, safeZoom));
}
