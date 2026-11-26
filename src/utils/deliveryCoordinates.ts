import type { DeliveryCoordinates } from '@/types/order';
import { isValidMapCoordinate } from '@/utils/mapCameraGuards';

/**
 * Coordinates of the customer's confirmed delivery pin, or undefined when none were captured
 * (manual address without a map pin, legacy saved address). Never guesses a location.
 */
export function deliveryCoordinatesOf(
  location: { latitude?: number; longitude?: number } | null | undefined,
): DeliveryCoordinates | undefined {
  if (!location || !isValidMapCoordinate(location.latitude, location.longitude)) {
    return undefined;
  }
  const latitude = location.latitude as number;
  const longitude = location.longitude as number;
  // (0, 0) is "null island" — a placeholder, never a real grocery delivery address.
  if (latitude === 0 && longitude === 0) {
    return undefined;
  }
  return { latitude, longitude };
}
