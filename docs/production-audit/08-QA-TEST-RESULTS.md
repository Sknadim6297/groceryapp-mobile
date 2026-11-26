# 08 — QA Test Results & Customer Journey Verification

**Audit Date:** 2026-11-20  
**Environment:** Windows `win32 10.0.19045`, Node.js automated test suite, TypeScript `tsc`, Expo ESLint, `expo-doctor`, Expo CNG `prebuild`, read-only EAS CLI (`eas env:list`, `eas build:list`), and safe read-only HTTPS GET probes against `https://api.supertrading.online`.  
**Explicit Disclosure:**
- **No physical Android or iOS device testing or emulator UI session was executed during this audit.** Hardware GPS, native Google Maps `MapView`, Cashfree Native PG SDK UI, Android SMS Retriever, and Camera QR scanning are reported honestly as `NOT TESTED` on physical devices.
- **Physical-Device QA Execution Checklist Prepared:** [`docs/production-audit/ANDROID-PHYSICAL-DEVICE-QA-CHECKLIST.md`](./ANDROID-PHYSICAL-DEVICE-QA-CHECKLIST.md) (`QA-01` through `QA-30` + `QA-18A`, 31 checks — all `NOT TESTED`).
- **No production writes, real orders, or payments were executed**, and **no real customer's mobile/customer ID/order ID was probed** (safe nonexistent probe tokens only).

---

## 1. Automated Verification Results (Post-Final-Edit)

| Check | Command | Result | Details |
|---|---|---|---|
| **TypeScript Typecheck** | `npm run typecheck` (`tsc --noEmit`) | **PASS (exit 0)** | **0 type errors** across entire project. |
| **ESLint / React Compiler** | `npm run lint` (`expo lint`) | **PASS (exit 0)** | **0 errors, 0 warnings** across `src/` & `scripts/`. |
| **Expo Doctor** | `npx expo-doctor` | **PASS (20/20, exit 0)** | All 5 SDK 58 package mismatches fixed via `npx expo install --fix` (`20/20 checks passed. No issues detected!`). |
| **Android Native CNG Sync** | `npx expo prebuild --clean --platform android` | **PASS (exit 0)** | Generated `android/app/src/main/AndroidManifest.xml` with `com.google.android.geo.API_KEY` from `.env.local`, `tools:node="remove"` for `RECORD_AUDIO`/`READ_SMS`/`RECEIVE_SMS`/`READ_PHONE_STATE`, ProGuard rules (`com.cashfree.**`, `com.google.android.gms.maps.**`, `com.rnmaps.**`), and `plugins/withAndroidReleaseSigning.js` release signing guard in `android/app/build.gradle`. |
| **Unit & Guard Test Suite** | `npm test` (`node scripts/run-unit-tests.mjs`) | **PASS (64/64, exit 0)** | **All 64 unit tests passed** (`cashfree-payment.test.ts`, `production-audit-fixes.test.ts`, `phase6-frontend-guards.test.ts`, `google-maps-integration.test.ts`, `orders-api.test.ts`, `customer-address-api.test.ts`, `qr-scan.test.ts`, etc.). |

---

## 2. Live API Safe Read-Only Probe Results (`https://api.supertrading.online`)

*(Write operations `POST` were strictly skipped; only public catalogue endpoints and nonexistent-ID probes were queried.)*

| Endpoint Probed | HTTP Status | Observed Response Summary | Result |
|---|---|---|---|
| `GET /Help` + `/Help/Api/...` + `/Help/ResourceModel?...` | `200 OK` | Lists 18 ASP.NET routes (`customer/*`, `products`, `categories`, `subcategories`, `productimages`, `AddressDetails`, `UpdateAddress`, `PaymentGatway`, `VerifyPayment`, `CustomerOrderSummary`, `GetOrderDetails`); documents `CashfreePaymentRequest` DTO (`CartItems[]`, `Subtotal`, `DeliveryCharge`, `DiscountAmount`, `TotalAmount`, `DeliveryAddress`). | **PASS (schema doc)** |
| `GET /api/values/products?company=8787888888` | `200 OK` | 13 products (~6.08 MB); reveals test SKUs (`Id=10, 13` with `SellingPrice > MRP`), 8 missing `Image1`, 2 ~2.9 MB Base64 images | **DATA DEFECT (P0/P1)** |
| `GET /api/values/categories?company=8787888888` | `200 OK` | 18 categories (~5.45 MB; `CategoryImage` up to ~3.25 MB Base64) | **PASS (slow payload)** |
| `GET /api/values/subcategories?company={category}` | `200 OK` | Category children returned (up to ~4.28 MB) | **PASS (slow payload)** |
| `GET /api/values/productimages?company={id}&ProductId=...` | `200 OK` | Secondary gallery images (~945 KB) | **PASS** |
| `GET /api/values/VerifyPayment?order_id=__AUDIT_NONEXISTENT__` | `200 OK` | `{"Status":"Failed","Message":"Payment verification failed."}` (**no auth enforced**) | **AUTH GAP (P0) / Safe error** |
| `GET /api/values/CustomerOrderSummary?customer_id=__AUDIT_NONEXISTENT__&mobile=__AUDIT_NONE__` | `200 OK` | `{"Status":"Failed","Message":"Unable to retrieve customer order history."}` (**no auth enforced**; frontend integrated) | **AUTH / SCHEMA VERIFICATION NEEDED (P0)** |
| `GET /api/values/GetOrderDetails?order_id=__AUDIT_NONEXISTENT__` | `200 OK` | `{"Status":"Failed","Message":"Order not found."}` (**no auth enforced**; frontend integrated) | **AUTH / SCHEMA VERIFICATION NEEDED (P0)** |
| `GET /api/values/PlacesAutocomplete`, `PlaceDetails`, `ReverseGeocode`, `Geocode` | `404 Not Found` | Proxy routes absent (`MAPS_PROXY_AVAILABLE=false`) | **MISSING BACKEND (P1)** |

---

## 3. Critical Customer Journeys (A–H) Audit Status

| Journey | Flow | Code + Automated Test Status | Live / Device Verification | Overall Verdict |
|---|---|---|---|---|
| **A** | **Install → Register → Login → Home** | Unit tests pass for validation, OTP parser, registration payload, splash routing, onboarding scroll safety (`intro.tsx`) | Blocked by backend OTP-first unregistered `send-otp` and missing JWT session token (`.env` / `eas.json` now default `DEV_OTP=off`) | **BLOCKED (P0)** |
| **B** | **Home → Product → Cart → Checkout → COD → Order History** | Cart, checkout math, OOS filtering, live catalog, live coupon gating (`ReviewCartScreen`), and `CustomerOrderSummary`/`GetOrderDetails` integration (`orders-api.test.ts`) pass unit tests | Blocked: live COD API (`POST /orders`) does not exist (disabled in live mode); `CustomerOrderSummary` populated schema & JWT auth need backend verification | **BLOCKED / PARTIAL (P0)** |
| **C** | **Home → Product → Cart → Cashfree → Payment Verification → Order Confirmation** | Full `CashfreePaymentRequest` DTO (`CartItems[]`, `Subtotal`, `TotalAmount`, `DeliveryAddress`), double-tap lock, amount checks (`PaymentScreen` & `PaymentPendingScreen`), cart clearing, and production real-payment safety lock (`ENABLE_REAL_PAYMENTS=off`) pass unit tests | **Safe-Locked & Unverified:** Production real-money Cashfree is disabled by `LIVE_CASHFREE_CHECKOUT_BLOCKED`; server-side authoritative price calculation on `PaymentGatway`, webhook, and physical-device sandbox QA remain required | **SAFE-LOCKED / UNVERIFIED (P0)** |
| **D** | **GPS → Search Address → Select Location → Save Address → Checkout** | GPS accuracy filters, coordinate guards, and `AddressDetails` nested/string/parent-field parser pass unit tests; prebuilt `AndroidManifest.xml` now injects `com.google.android.geo.API_KEY` | Blocked/Untested: Maps Proxy 404; EAS `production` missing `GOOGLE_MAPS_ANDROID_API_KEY`; backend `AddressDetails`/`UpdateAddress` lack JWT auth & multi-address CRUD; physical device GPS/Map QA pending | **NOT TESTED / PARTIAL (P0/P1)** |
| **E** | **Order Placed → Driver Assigned → Tracking → Delivery OTP → Delivered** | Session Cashfree + `GetOrderDetails` tracking card visibility passes unit tests | Blocked by backend: zero rider GPS, delivery OTP, or order status webhook APIs exist (`liveRider` always `null`) | **BLOCKED BY BACKEND (P1)** |
| **F** | **Profile → Update Details → Logout → Login → Verify Persistence** | Validation, `updateCustomer` `Status: "Success"` confirmation fix, local profile store, and local logout clearing pass unit tests | Partial: `GET /customer/profile` does not exist on backend (email/DOB don't re-hydrate on fresh install); no server logout revocation or JWT | **PARTIALLY IMPLEMENTED (P1)** |
| **G** | **Wishlist → Add Product → Restart App → Verify Persistence** | `wishlist.test.ts` verifies persistence across simulated store reloads (`AsyncStorage`) | Works on-device locally; cross-device server sync not implemented | **VERIFIED WORKING (Local)** |
| **H** | **Network Offline → Restore Network → Retry** | `products-fetch-resilience.test.ts` & `CatalogStatusPanel` retry logic verified | Runtime device flight-mode toggle not executed on physical hardware | **PARTIAL / NOT TESTED ON DEVICE** |
