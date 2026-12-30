/**
 * Live rider tracking switch.
 *
 * Backend: GET `/api/values/GetOrderTracking` (also `/api/values/orders/{orderId}/tracking`)
 * returns `riderLocation` from `DriverLocations` when a driver assignment is active.
 * The tracking map shows a rider marker only when that coordinate is present.
 */
export const LIVE_RIDER_TRACKING_AVAILABLE = true;
