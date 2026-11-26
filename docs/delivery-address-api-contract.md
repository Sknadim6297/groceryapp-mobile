# Delivery address & driver handoff — PROPOSED backend contract

**Status: PROPOSED. Not live. The app does not call any endpoint in this document.**

Today the backend `UpdateAddress` request only carries `Address`, `City`, `State`, `Pincode`
and `Country`. Latitude/longitude, house/building, landmark and delivery instructions are
stored **on the device only** (SecureStore). Consequences:

- Cross-device sync of delivery pins does **not** work.
- Reinstalling the app, or signing in on another phone, loses the pin and the typed details.
- The delivery partner does not receive the pin from the backend. Do not claim otherwise
  until the endpoints below ship **and** are verified end to end.

The existing production APIs must not be changed by the app until the backend confirms these fields.

## 1. Save / update a customer address (proposed additions)

Extend the existing address save endpoint (or add a new version) with:

| Field | Type | Notes |
| --- | --- | --- |
| `Latitude` | number, -90..90 | Customer-confirmed pin. Reject `0,0`. |
| `Longitude` | number, -180..180 | Customer-confirmed pin. |
| `CoordinateSource` | `gps` \| `map` \| `search` \| `manual` | How the pin was chosen. |
| `AccuracyMeters` | number, optional | Reported GPS radius at capture time. Only when `CoordinateSource = gps`. |
| `AddressConfirmed` | boolean | `true` only when the customer pressed "Set Delivery Location". |
| `HouseNumber` | string ≤ 40 | Customer typed. Never derived from GPS. |
| `BuildingStreet` | string ≤ 80 | Customer typed (building / floor / street). |
| `StreetName` | string ≤ 200 | Road line from reverse geocoding. |
| `Locality` | string | Neighbourhood / area. |
| `City`, `State`, `Pincode`, `Country` | string | Already supported. |
| `Landmark` | string ≤ 80 | Customer typed. |
| `DeliveryInstructions` | string ≤ 160 | Customer typed. |

Response must echo the stored values so the app can verify them before showing "synced".
Reading addresses (`GetAddresses`) must return the same fields.

## 2. Order creation — delivery snapshot for the driver app

The order must store an immutable snapshot of the confirmed delivery at order time. This is the
shape the app already builds locally (`DeliveryHandoff` in `src/types/order.ts`):

```json
{
  "latitude": 23.4231,
  "longitude": 88.3869,
  "fullAddress": "12, Ganga Apt, ISKCON Road, Mayapur, Nadia, West Bengal, 741313",
  "houseNumber": "12",
  "buildingStreet": "Ganga Apt",
  "landmark": "Near temple",
  "instructions": "Call on arrival",
  "addressConfirmed": true,
  "coordinateSource": "map",
  "accuracyMeters": 18,
  "navigationUrl": "https://www.google.com/maps/dir/?api=1&destination=23.423100,88.386900"
}
```

Rules:

- The server **recomputes** `navigationUrl` from the stored coordinates; it must not trust a client URL.
- The snapshot is read-only after order creation (address edits do not move an in-flight delivery).
- `addressConfirmed = false` means the pin is approximate; the driver app should show a warning.
- No route, ETA or live driver position is part of this contract. Live rider tracking stays disabled
  until a tracking endpoint exists (`LIVE_RIDER_TRACKING_AVAILABLE = false`).

## 3. Driver app usage

1. Show `fullAddress`, `houseNumber`, `buildingStreet`, `landmark`, `instructions`.
2. "Navigate" opens `navigationUrl` (Google Maps app) — turn-by-turn is done by Google Maps, not by us.
3. Show an "approximate location" badge when `addressConfirmed` is `false` or `accuracyMeters > 100`.

## 4. Places / Geocoding proxy

Unchanged: see `docs/maps-proxy-contract.md`. Keep `MAPS_PROXY_AVAILABLE = false` until those routes work.
The Android Maps SDK key must never be used for Places or Geocoding REST calls.

## 5. Verification required before enabling sync

- Save an address with a pin on device A → sign in on device B → same pin and details returned.
- Place an order → order detail API returns the identical snapshot.
- Edit the address afterwards → existing order snapshot is unchanged.
