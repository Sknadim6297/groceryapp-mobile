import type { DeliveryCoordinates } from '@/types/order';

export type OrderTrackingMapProps = {
  delivery: DeliveryCoordinates | null;
  /** Only pass real backend rider coordinates. Never simulated. */
  rider: DeliveryCoordinates | null;
  caption: string;
  /** Extra bottom inset so the recenter control clears the sheet. */
  bottomClearance?: number;
  /** Extra top inset so overlays clear the floating header. */
  topClearance?: number;
};
