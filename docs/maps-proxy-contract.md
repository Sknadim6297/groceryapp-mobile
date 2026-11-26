# Maps proxy contract (PROPOSED — not live)

**Status: pending backend.** None of these routes exist on `https://api.supertrading.online` yet.
The app keeps `MAPS_PROXY_AVAILABLE = false` (`src/constants/mapsProxy.ts`) so nothing calls them.

## Why a proxy

The Android Maps SDK key is restricted to **Android apps** + **Maps SDK for Android**. Google rejects
Places / Geocoding REST calls made with it, and a REST-capable key must never be shipped inside the APK.
Places and Geocoding therefore run on the backend with a **server-side key** (restricted by server IP,
APIs: Places API (New) + Geocoding API). The app never sees that key.

All routes return the **unmodified Google response JSON**, so the app's existing parsing is reused.
Suggested server behaviour: require the same customer auth as other `/api/values/*` calls, rate-limit
per customer/IP, cap `input` length (≤ 120 chars), restrict results to `IN`.

## Routes

### 1. `POST /api/values/PlacesAutocomplete`
Body (forwarded to `POST https://places.googleapis.com/v1/places:autocomplete`):
```json
{
  "input": "mayapur ban",
  "languageCode": "en",
  "regionCode": "IN",
  "includedRegionCodes": ["IN"],
  "locationBias": { "circle": { "center": { "latitude": 23.43, "longitude": 88.38 }, "radius": 40000 } }
}
```
Response: Google Places Autocomplete (New) body — `{ "suggestions": [{ "placePrediction": { "placeId": "...", "text": {...}, "structuredFormat": {...} } }] }`.

### 2. `GET /api/values/PlaceDetails?placeId={placeId}`
Server calls `GET https://places.googleapis.com/v1/places/{placeId}` with
`X-Goog-FieldMask: id,formattedAddress,location,addressComponents,displayName`.
Response: Google Place (New) body.

### 3. `GET /api/values/ReverseGeocode?lat={lat}&lng={lng}&language=en&region=in`
Server calls Geocoding API `?latlng={lat},{lng}`. Response: Google Geocoding JSON (`status`, `results[]`).

### 4. `GET /api/values/Geocode?address={text}&language=en&region=in&components=country:IN`
Server calls Geocoding API `?address=...`. Response: Google Geocoding JSON.

## Accuracy requirements (why this matters)
Without the proxy the app reverse-geocodes with the Android on-device Geocoder, which in Indian
cities often returns only a coarse locality or a nearby-but-wrong neighbourhood. Apps such as
BigBasket use Google's server-side Geocoding/Places, which is why they show the correct area for
the same GPS fix. The GPS coordinates themselves are the same; only the address text differs.

- **Reverse geocode**: return every `results[]` entry (do not trim to the first). The app should
  prefer `street_address` / `premise` / `route` results and read `sublocality_level_1..3` +
  `neighborhood` for the locality. Pass `language=en&region=in`.
- **Autocomplete**: accept a `sessionToken` per typing session and forward it to Place Details so
  Google bills one session; bias with `locationBias.circle` (customer's pin, radius ≤ 30 km) and
  `includedRegionCodes: ["in"]`.
- **Place Details**: must return `location` (lat/lng) — selecting a suggestion moves the pin there.
- Never return or log the server key. Rate-limit per user/IP. Responses may be cached ≤ 24 h by
  rounded coordinate (5 decimals) to save quota.

## Enabling in the app
1. Backend ships the four routes and adds them to the Help page.
2. Verify each route returns Google's JSON shape above.
3. Set `MAPS_PROXY_AVAILABLE = true` in `src/constants/mapsProxy.ts`.
