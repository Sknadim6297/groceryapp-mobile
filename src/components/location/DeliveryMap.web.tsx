import {
  createElement,
  Fragment,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import {
  type DeliveryMapHandle,
  type DeliveryMapProps,
  type MapFallbackInfo,
  zoomFromLatitudeDelta,
} from '@/components/location/mapRegion';
import { MapLoading, MapUnavailable } from '@/components/location/MapStatus';

type GoogleMapsNamespace = {
  Map: new (
    el: HTMLElement,
    opts: {
      center: { lat: number; lng: number };
      zoom: number;
      disableDefaultUI?: boolean;
      gestureHandling?: string;
      mapTypeControl?: boolean;
      streetViewControl?: boolean;
      fullscreenControl?: boolean;
    },
  ) => GoogleMapInstance;
  event: {
    addListener: (target: unknown, name: string, handler: () => void) => { remove: () => void };
  };
};

type GoogleMapInstance = {
  setCenter: (center: { lat: number; lng: number }) => void;
  setZoom: (zoom: number) => void;
  getCenter: () => { lat: () => number; lng: () => number } | undefined;
  getZoom: () => number | undefined;
};

declare global {
  var google: { maps?: GoogleMapsNamespace } | undefined;
}

const SCRIPT_ID = 'mayapur-google-maps-js';

function googleMapsApiKey(): string {
  return (process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '').trim();
}

function loadGoogleMapsScript(apiKey: string): Promise<GoogleMapsNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('no-window'));
  }
  if (window.google?.maps?.Map) {
    return Promise.resolve(window.google.maps);
  }

  const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
  if (existing) {
    return new Promise((resolve, reject) => {
      const started = Date.now();
      const poll = () => {
        if (window.google?.maps?.Map) {
          resolve(window.google.maps);
          return;
        }
        if (Date.now() - started > 15_000) {
          reject(new Error('Google Maps script timeout'));
          return;
        }
        requestAnimationFrame(poll);
      };
      poll();
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.async = true;
    script.defer = true;
    script.src =
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}` +
      '&v=weekly&libraries=places';
    script.onload = () => {
      if (window.google?.maps?.Map) {
        resolve(window.google.maps);
      } else {
        reject(new Error('Google Maps failed to initialize'));
      }
    };
    script.onerror = () => {
      // Drop the dead tag so a retry requests the script again.
      script.remove();
      reject(new Error('Google Maps script failed to load'));
    };
    document.head.appendChild(script);
  });
}

/**
 * Interactive Google Maps surface for Expo web via Maps JavaScript API.
 * Native Google Maps stays in DeliveryMap.native — camera/region helpers stay in mapRegion.ts.
 */
export const DeliveryMap = forwardRef<DeliveryMapHandle, DeliveryMapProps>(function DeliveryMap(
  {
    initialRegion,
    onRegionChangeComplete,
    showsUserLocation: _showsUserLocation = false,
    onDragStart,
    onAvailabilityChange,
    onLoadingChange,
    renderFallback,
  },
  ref,
) {
  // Callback ref stored in state: the element is only read inside the effect, never during render.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const initialRegionRef = useRef(initialRegion);
  const onRegionChangeCompleteRef = useRef(onRegionChangeComplete);
  const programmaticUntil = useRef(0);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [missingKey] = useState(() => !googleMapsApiKey());

  const onDragStartRef = useRef(onDragStart);

  useEffect(() => {
    onRegionChangeCompleteRef.current = onRegionChangeComplete;
    onDragStartRef.current = onDragStart;
  }, [onRegionChangeComplete, onDragStart]);

  useImperativeHandle(ref, () => ({
    animateToRegion(region, duration) {
      initialRegionRef.current = region;
      const map = mapRef.current;
      if (!map) {
        return;
      }
      programmaticUntil.current = Date.now() + Math.max(duration, 200);
      map.setCenter({ lat: region.latitude, lng: region.longitude });
      map.setZoom(zoomFromLatitudeDelta(region.latitudeDelta));
    },
  }));

  useEffect(() => {
    if (typeof document === 'undefined' || missingKey || !container) {
      onAvailabilityChange?.(false);
      onLoadingChange?.(!missingKey && !failed);
      return;
    }

    let cancelled = false;
    let dragListener: { remove: () => void } | null = null;
    let idleListener: { remove: () => void } | null = null;
    let map: GoogleMapInstance | null = null;

    onAvailabilityChange?.(false);
    onLoadingChange?.(true);
    void (async () => {
      try {
        const maps = await loadGoogleMapsScript(googleMapsApiKey());
        if (cancelled) {
          return;
        }
        const start = initialRegionRef.current;
        map = new maps.Map(container, {
          center: { lat: start.latitude, lng: start.longitude },
          zoom: zoomFromLatitudeDelta(start.latitudeDelta),
          disableDefaultUI: true,
          gestureHandling: 'greedy',
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        mapRef.current = map;
        setReady(true);
        onLoadingChange?.(false);
        onAvailabilityChange?.(true);

        let userGesture = false;
        dragListener = maps.event.addListener(map, 'dragstart', () => {
          userGesture = true;
          programmaticUntil.current = 0;
          onDragStartRef.current?.();
        });
        idleListener = maps.event.addListener(map, 'idle', () => {
          const center = map?.getCenter();
          const zoom = map?.getZoom();
          if (!center || zoom == null) {
            return;
          }
          const isProgrammatic = Date.now() < programmaticUntil.current;
          const isGesture = userGesture && !isProgrammatic;
          userGesture = false;
          const latitudeDelta = 360 / 2 ** Math.min(20, Math.max(1, zoom));
          const next = {
            latitude: center.lat(),
            longitude: center.lng(),
            latitudeDelta,
            longitudeDelta: latitudeDelta,
          };
          initialRegionRef.current = next;
          onRegionChangeCompleteRef.current(next, isGesture);
        });
      } catch {
        if (!cancelled) {
          onAvailabilityChange?.(false);
          onLoadingChange?.(false);
          setFailed(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      dragListener?.remove();
      idleListener?.remove();
      mapRef.current = null;
      onAvailabilityChange?.(false);
    };
  }, [failed, missingKey, container, onAvailabilityChange, onLoadingChange]);

  if (missingKey || failed) {
    const info: MapFallbackInfo = missingKey
      ? { reason: 'unsupported' }
      : {
          reason: 'load',
          retry: () => {
            setReady(false);
            setFailed(false);
          },
        };
    return renderFallback ? renderFallback(info) : <MapUnavailable {...info} />;
  }

  return (
    <Fragment>
      {createElement('div', {
        ref: setContainer,
        style: {
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
        },
      })}
      {ready ? null : <MapLoading />}
    </Fragment>
  );
});
