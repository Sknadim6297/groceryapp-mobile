import { distanceKmBetween } from '@/utils/deliveryAddress';
import { isValidMapCoordinate, regionsNearlyEqual } from '@/utils/mapCameraGuards';

type Coords = { latitude: number; longitude: number };

export type RegionChangeDecision =
  | { action: 'resolve-manual'; reason: 'gesture' | 'user-move' }
  | { action: 'ignore'; reason: 'invalid' | 'programmatic' | 'initial-camera' | 'unchanged' };

/**
 * Decide what a settled map camera means for the center-pin picker.
 *
 * Only a customer gesture can create or move the delivery pin. Programmatic camera moves (initial
 * default region, GPS centering, search centering) never become a selection — otherwise the
 * default map region silently turns into a "detected" address.
 */
export function decideRegionChange(input: {
  center: Coords;
  /** `details.isGesture` from react-native-maps (Google provider), or our pan-drag flag. */
  isGesture: boolean | undefined;
  now: number;
  programmaticUntil: number;
  lastResolved: Coords | null;
}): RegionChangeDecision {
  const { center, isGesture, now, programmaticUntil, lastResolved } = input;
  if (!isValidMapCoordinate(center.latitude, center.longitude)) {
    return { action: 'ignore', reason: 'invalid' };
  }
  const unchanged = lastResolved != null && regionsNearlyEqual(lastResolved, center);

  if (isGesture === true) {
    return unchanged ? { action: 'ignore', reason: 'unchanged' } : { action: 'resolve-manual', reason: 'gesture' };
  }
  if (isGesture === false || now < programmaticUntil) {
    return { action: 'ignore', reason: 'programmatic' };
  }
  // Gesture flag unknown and no programmatic move pending.
  if (!lastResolved) {
    return { action: 'ignore', reason: 'initial-camera' };
  }
  return unchanged ? { action: 'ignore', reason: 'unchanged' } : { action: 'resolve-manual', reason: 'user-move' };
}

/** Meters between two coordinates (diagnostics: GPS vs pin vs map center). */
export function metersBetween(a: Coords | null | undefined, b: Coords | null | undefined): number | null {
  if (!a || !b || !isValidMapCoordinate(a.latitude, a.longitude) || !isValidMapCoordinate(b.latitude, b.longitude)) {
    return null;
  }
  const km = distanceKmBetween(a, b);
  return km == null ? null : Math.round(km * 1000);
}

/**
 * An automatic (on-open) GPS fix must not overwrite a pin the customer moved while GPS was
 * still searching. An explicit "Go to current location" tap always applies.
 */
export function shouldApplyGpsResult(input: {
  trigger: 'auto' | 'user';
  manualMovesAtStart: number;
  manualMovesNow: number;
}): boolean {
  return input.trigger === 'user' || input.manualMovesNow === input.manualMovesAtStart;
}
