import type { DeliveryLocation } from '@/types/location';
import { LOW_CONFIDENCE_ACCURACY_M, TARGET_ACCURACY_M } from '@/utils/gpsFixQuality';

/** Customer-typed delivery details. Nothing here is ever derived from GPS or geocoding. */
export type DeliveryDetails = {
  houseNumber: string;
  buildingStreet: string;
  landmark: string;
  instructions: string;
};

export const DELIVERY_DETAIL_LIMITS = {
  houseNumber: 40,
  buildingStreet: 80,
  landmark: 80,
  instructions: 160,
} as const;

export function emptyDeliveryDetails(): DeliveryDetails {
  return { houseNumber: '', buildingStreet: '', landmark: '', instructions: '' };
}

function clean(value: string | undefined, max: number): string {
  return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function normalizeDeliveryDetails(input: Partial<DeliveryDetails>): DeliveryDetails {
  return {
    houseNumber: clean(input.houseNumber, DELIVERY_DETAIL_LIMITS.houseNumber),
    buildingStreet: clean(input.buildingStreet, DELIVERY_DETAIL_LIMITS.buildingStreet),
    landmark: clean(input.landmark, DELIVERY_DETAIL_LIMITS.landmark),
    // Instructions may be a sentence — keep single spaces but no newlines.
    instructions: clean(input.instructions, DELIVERY_DETAIL_LIMITS.instructions),
  };
}

export function deliveryDetailsOf(location: DeliveryLocation | null | undefined): DeliveryDetails {
  return {
    houseNumber: location?.houseNumber ?? '',
    buildingStreet: location?.buildingStreet ?? '',
    landmark: location?.landmark ?? '',
    instructions: location?.instructions ?? '',
  };
}

export function hasDeliveryDetails(details: DeliveryDetails): boolean {
  return Boolean(details.houseNumber || details.buildingStreet);
}

/** `house, building, street` — only parts the customer or the geocoder actually provided. */
export function composeDeliveryLine(parts: {
  houseNumber?: string;
  buildingStreet?: string;
  streetName?: string;
}): string {
  return [parts.houseNumber, parts.buildingStreet, parts.streetName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(', ');
}

/**
 * Apply the customer's typed details to the resolved (geocoded / searched / GPS) location.
 * The geocoded road line is preserved as `streetName`; coordinates are never touched.
 */
export function applyDeliveryDetails(
  location: DeliveryLocation,
  rawDetails: Partial<DeliveryDetails>,
  options: { confirmed: boolean },
): DeliveryLocation {
  const details = normalizeDeliveryDetails(rawDetails);
  // Re-applying details must not nest a previously composed line: use the road line only.
  // `streetName === ''` means addressLine1 is already a composed saved-address line.
  const streetName = location.streetName !== undefined ? location.streetName : location.addressLine1;
  const addressLine1 = composeDeliveryLine({
    houseNumber: details.houseNumber,
    buildingStreet: details.buildingStreet,
    streetName,
  });
  return {
    ...location,
    houseNumber: details.houseNumber || undefined,
    buildingStreet: details.buildingStreet || undefined,
    landmark: details.landmark || undefined,
    instructions: details.instructions || undefined,
    streetName,
    addressLine1: addressLine1 || location.addressLine1,
    addressConfirmed: options.confirmed,
  };
}

export type AccuracyAssessment = {
  level: 'good' | 'fair' | 'poor';
  meters: number;
  label: string;
};

/** Classify a REPORTED GPS accuracy radius. Returns null when no accuracy was reported. */
export function assessGpsAccuracy(meters: number | null | undefined): AccuracyAssessment | null {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    return null;
  }
  const rounded = Math.max(1, Math.round(meters));
  if (meters <= TARGET_ACCURACY_M) {
    return { level: 'good', meters: rounded, label: `GPS accuracy: ~${rounded} m` };
  }
  if (meters <= LOW_CONFIDENCE_ACCURACY_M) {
    return { level: 'fair', meters: rounded, label: `GPS accuracy: ~${rounded} m` };
  }
  return { level: 'poor', meters: rounded, label: `Low GPS accuracy: ~${rounded} m` };
}

export type AddressTrust = 'confirmed' | 'approximate' | 'coordinates-only';

/** Distinguishes a customer-confirmed address from an approximate geocoded one. */
export function addressTrustOf(location: DeliveryLocation | null | undefined): AddressTrust {
  if (!location) {
    return 'coordinates-only';
  }
  if (location.addressConfirmed) {
    return 'confirmed';
  }
  // Fallback text such as "23.42410, 88.39150" means reverse geocoding gave nothing readable.
  if (/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(location.addressLine1.trim())) {
    return 'coordinates-only';
  }
  return 'approximate';
}
