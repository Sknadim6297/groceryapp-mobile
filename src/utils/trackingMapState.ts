import { LIVE_RIDER_TRACKING_AVAILABLE } from '@/constants/tracking';
import type { CustomerOrder, DeliveryCoordinates } from '@/types/order';
import { deliveryCoordinatesOf } from '@/utils/deliveryCoordinates';

export type TrackingMapState = {
  /** Customer's confirmed delivery pin, or null when the order has none. */
  delivery: DeliveryCoordinates | null;
  /** Real rider position from a backend feed. Always null while live tracking is unavailable. */
  rider: DeliveryCoordinates | null;
  riderLive: boolean;
  /** Short truthful caption for the map overlay. */
  caption: string;
};

/**
 * Decides what the order tracking map may show.
 * A rider marker needs BOTH the live-tracking switch and real coordinates from the backend.
 */
export function resolveTrackingMapState(input: {
  order: Pick<CustomerOrder, 'deliveryCoordinates' | 'status'>;
  liveRider?: { latitude?: number; longitude?: number } | null;
  liveRiderEnabled?: boolean;
}): TrackingMapState {
  const enabled = input.liveRiderEnabled ?? LIVE_RIDER_TRACKING_AVAILABLE;
  const delivery = deliveryCoordinatesOf(input.order.deliveryCoordinates);
  const rider = enabled ? (deliveryCoordinatesOf(input.liveRider) ?? null) : null;
  const riderLive = rider !== null;

  let caption: string;
  if (riderLive) {
    caption = 'Live rider location';
  } else if (delivery) {
    caption = enabled
      ? 'Delivery location · waiting for live rider GPS'
      : 'Delivery location · live rider tracking is not available yet';
  } else {
    caption = 'Delivery pin not saved for this order';
  }

  return { delivery: delivery ?? null, rider, riderLive, caption };
}
