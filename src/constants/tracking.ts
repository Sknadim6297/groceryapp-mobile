/**
 * Live rider tracking switch.
 *
 * The documented contract (docs/api-requirements) proposes
 * `GET /api/values/orders/{orderId}/tracking` with a `riderLocation`, but that route
 * returned 404 on the previous deployment; availability on the current API host is unverified.
 *
 * Keep this `false` until the backend ships it AND a service that reads it exists.
 * While `false`, the tracking map shows only the customer's saved delivery pin —
 * never a moving rider, never a fabricated route or ETA.
 */
export const LIVE_RIDER_TRACKING_AVAILABLE = false;
