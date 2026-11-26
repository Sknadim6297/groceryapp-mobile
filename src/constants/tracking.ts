/**
 * Live rider tracking switch.
 *
 * The documented contract (docs/api-requirements) proposes
 * `GET /api/values/orders/{orderId}/tracking` with a `riderLocation`, but that route
 * currently returns 404 on https://api.supertrading.online and is not on the live Help page.
 *
 * Keep this `false` until the backend ships it AND a service that reads it exists.
 * While `false`, the tracking map shows only the customer's saved delivery pin —
 * never a moving rider, never a fabricated route or ETA.
 */
export const LIVE_RIDER_TRACKING_AVAILABLE = false;
