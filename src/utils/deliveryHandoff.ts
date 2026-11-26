import { formatDeliveryAddress } from '@/data/referenceLocations';
import type { DeliveryLocation } from '@/types/location';
import type { DeliveryHandoff } from '@/types/order';
import { deliveryCoordinatesOf } from '@/utils/deliveryCoordinates';

/** Universal Google Maps directions link (opens the Google Maps app on Android). */
export function googleMapsDirectionsUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

function clean(value: string | undefined): string | undefined {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Everything a delivery partner needs, taken ONLY from what the customer confirmed.
 * No live tracking, ETA or route is fabricated — `navigationUrl` just opens Google Maps to the pin.
 * Returns undefined when the delivery has no valid pin.
 */
export function buildDeliveryHandoff(
  location: DeliveryLocation | null | undefined,
): DeliveryHandoff | undefined {
  const coords = deliveryCoordinatesOf(location);
  if (!location || !coords) {
    return undefined;
  }
  const accuracy = location.accuracyMeters;
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    fullAddress: formatDeliveryAddress(location),
    houseNumber: clean(location.houseNumber),
    buildingStreet: clean(location.buildingStreet),
    landmark: clean(location.landmark),
    instructions: clean(location.instructions),
    addressConfirmed: location.addressConfirmed === true,
    coordinateSource: location.source,
    accuracyMeters:
      typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0 ? Math.round(accuracy) : undefined,
    navigationUrl: googleMapsDirectionsUrl(coords.latitude, coords.longitude),
  };
}

/** Defensive parse for handoff data restored from storage. */
export function parseDeliveryHandoff(value: unknown): DeliveryHandoff | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const coords = deliveryCoordinatesOf({
    latitude: typeof record.latitude === 'number' ? record.latitude : undefined,
    longitude: typeof record.longitude === 'number' ? record.longitude : undefined,
  });
  const fullAddress = typeof record.fullAddress === 'string' ? record.fullAddress.trim() : '';
  if (!coords || !fullAddress) {
    return undefined;
  }
  const text = (key: string, max: number) =>
    typeof record[key] === 'string' ? clean((record[key] as string).slice(0, max)) : undefined;
  const source = record.coordinateSource;
  const accuracy = record.accuracyMeters;
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    fullAddress: fullAddress.slice(0, 400),
    houseNumber: text('houseNumber', 40),
    buildingStreet: text('buildingStreet', 80),
    landmark: text('landmark', 80),
    instructions: text('instructions', 160),
    addressConfirmed: record.addressConfirmed === true,
    coordinateSource:
      source === 'gps' || source === 'map' || source === 'search' || source === 'manual' || source === 'saved'
        ? source
        : 'map',
    accuracyMeters: typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : undefined,
    navigationUrl: googleMapsDirectionsUrl(coords.latitude, coords.longitude),
  };
}
