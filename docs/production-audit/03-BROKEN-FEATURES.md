# 03 — Broken, Incomplete & Blocked Features Defect Register

**Audit Date:** 2026-11-20  
**Scope:** Every **P0, P1, and P2** defect identified during Phases 1–9 (both unfixed remaining blockers and defects already resolved in Phase 5).

---

## Severity Definitions

- **P0 (Critical Release Blocker):** Security flaw, broken payment/order persistence, missing auth/session integrity, broken Play Store policy/legal/account-deletion compliance, or critical crash/config blocker. **Must be 0 before launch.**
- **P1 (High Priority / Major Flow Gap):** Core customer experience degraded or missing backend sync, stale local env config, or build hygiene failure.
- **P2 (Medium / Secondary Polish):** Missing secondary features (Wallet, Coupons, Stores, Reviews, Referrals) that can be hidden before MVP launch.

---

## A. Remaining Unfixed Defects (Action Required Before Launch)

### [DEF-01] `PaymentGatway` Backend Price Authority & Runtime Verification Required (P0)
- **File Path:** Backend `POST /api/values/PaymentGatway` + `src/services/paymentsApi.ts` + `src/components/payment/PaymentScreen.tsx`
- **Root Cause:** The frontend DTO (`CashfreePaymentRequest`) was updated to send `CartItems[]`, `Subtotal`, `DeliveryCharge`, `DiscountAmount`, `TotalAmount`, `DeliveryAddress`, `PaymentMode`, and `Currency` matching `/Help`. **However, a `/Help` DTO sample does not prove backend security or functionality:** the server must ignore client-supplied `TotalAmount`/`Subtotal`, recompute authoritative prices and check `StockQty` from the DB using `CartItems[]`, persist a pending order row, and be verified in a sandbox transaction.
- **Severity:** **P0**
- **Proposed Fix:** Backend team must enforce JWT auth + server-side price/stock calculation on `PaymentGatway`, ignore tampered `Amount`/`TotalAmount`, and verify sandbox order creation + Cashfree session return.
- **Test Evidence:** Live `GET /Help/Api/POST-api-values-PaymentGatway` DTO inspection + `scripts/cashfree-payment.test.ts` (offline DTO validation only; no live payment executed).
- **Remaining Dependencies:** Backend server-side authoritative validation + JWT auth + sandbox end-to-end QA.

### [DEF-02] `CustomerOrderSummary` & `GetOrderDetails` Populated Schema & Auth Verification (P0)
- **File Path:** Backend `GET /api/values/CustomerOrderSummary` & `GET /api/values/GetOrderDetails`; client `src/services/ordersApi.ts`, `orders.tsx`, `order/[id].tsx`, `buy-again.tsx`, `ProfileScreenView.tsx`, `OrderTrackingScreen.tsx`
- **Root Cause:** Frontend integration is now complete (`ordersApi.ts`), **but** `/Help` marks both endpoints *"Sample not available."* Safe read-only probes with nonexistent IDs (`customer_id=__AUDIT_NONEXISTENT__&mobile=__AUDIT_NONE__` and `order_id=__AUDIT_NONEXISTENT__`) both returned `HTTP 200` `Status: "Failed"` **without requiring any JWT/Bearer authentication** (IDOR risk), and the populated JSON field structure for real orders has not been verified against a real test order.
- **Severity:** **P0**
- **Proposed Fix:** Enforce Bearer JWT ownership checks on both endpoints (`CustomerId` from token claims; verify order belongs to authenticated user), document/verify populated response shapes (`Orders[]`, `Items[]`, `DeliveryAddress`), and ensure `PaymentGatway`/`VerifyPayment` persist orders visible in both endpoints.
- **Test Evidence:** Safe nonexistent-ID probes (`HTTP 200 {"Status":"Failed","Message":"Unable to retrieve customer order history."}` and `{"Status":"Failed","Message":"Order not found."}`) + `scripts/orders-api.test.ts`.
- **Remaining Dependencies:** Backend JWT authorization + populated test-account verification.

### [DEF-03] Missing Server Authentication Tokens (`AccessToken` / `RefreshToken` / `Logout`) (P0)
- **File Path:** `src/services/customerAuth.ts` (`verifyCustomerOtp`, `registerCustomer`), `src/services/temporaryUiLogin.ts`, `src/services/api/http.ts`
- **Root Cause:** `POST /api/values/customer/verify-otp` and `register` do not return a JWT/Bearer token or refresh token; `temporaryUiLogin.ts` grants device-local access (`basis: 'temporary-ui'`) based solely on `"Status": "Success"`. Consequently, `apiClient` sends **zero `Authorization` headers**, has no session expiration/refresh mechanism, and `UpdateAddress` / `CustomerOrderSummary` / `PaymentGatway` trust client-supplied `Mobile` or `CustomerId` (IDOR vulnerability).
- **Severity:** **P0**
- **Proposed Fix:** Backend must issue signed `AccessToken` (short-lived) and `RefreshToken` on `verify-otp` and `register`, validate Bearer JWT on all customer/address/order/payment APIs, derive `CustomerId` from the verified token claims, and expose `/customer/refresh-token` and `/customer/logout`. Frontend `http.ts` must attach `Authorization: Bearer <token>` and refresh on `401`.
- **Test Evidence:** `customerAuth.ts`, `temporaryUiLogin.ts`, `http.ts` code inspection + `docs/api-requirements/FINALIZED_P0_BACKEND_CONTRACT.md`.
- **Remaining Dependencies:** Backend C# JWT implementation.

### [DEF-04] OTP-First Onboarding & Live `send-otp` Blocked for Unregistered Customers (P0)
- **File Path:** `src/app/login.tsx` (`onGetOtp`, lines 113–138); `src/app/otp.tsx`; `src/app/complete-profile.tsx`
- **Root Cause:** Per `FINALIZED_P0_BACKEND_CONTRACT.md` and `customerAuth.ts` design, live `POST /api/values/customer/send-otp` rejects unregistered mobile numbers instead of sending an OTP first (`"Customer is not registered"`). Registration also requires an authenticated `MobileVerificationToken` from `verify-otp`.
- **Severity:** **P0**
- **Proposed Fix:** Backend: enable `send-otp` for unregistered mobiles and return `{ Status: "Success", IsRegistered: false, MobileVerificationToken }` from `verify-otp`, then accept `MobileVerificationToken` in `/register` without demanding a second OTP.
- **Test Evidence:** `login.tsx`, `customerAuth.ts`, `interpretCustomerResponse.ts` inspection + existing backend handoff docs.
- **Remaining Dependencies:** Backend C# OTP-first update + live QA with real test SIM.

### [DEF-05] Missing Cash-on-Delivery (COD) Order Creation API (`POST /api/values/orders`) (P0)
- **File Path:** `src/components/payment/PaymentScreen.tsx` (lines 73–99); `src/components/checkout/CheckoutScreen.tsx` (lines 118–137)
- **Root Cause:** No COD order creation endpoint exists on `https://api.supertrading.online`. In Phase 5, COD was disabled in live mode (`!UI_PREVIEW_MODE`) so customers cannot place fake/unpersisted COD orders. If COD is required for grocery launch, a backend endpoint is mandatory.
- **Severity:** **P0** (if COD is a launch payment option) / **P1** (if launching Online-Only Cashfree first).
- **Proposed Fix:** Backend: implement `POST /api/values/orders` supporting `PaymentMode: "COD"` with server cart price calculation, stock deduction, and idempotency key; wire `PaymentScreen` live COD submission.
- **Test Evidence:** `/Help` endpoint inventory + `PaymentScreen.tsx` code inspection.
- **Remaining Dependencies:** Backend C# `orders` endpoint.

### [DEF-06] Privacy Policy & Terms & Conditions Render Unpublished Placeholders (P0 — Play Store Blocker)
- **File Path:** `src/app/privacy.tsx` (lines 1–11); `src/app/terms.tsx` (lines 1–11)
- **Root Cause:** Both screens render `<PlaceholderScreen message="This document has not been published yet." />`. Google Play strictly rejects apps collecting phone numbers, email, location, and payments without an accessible, accurate Privacy Policy both in-app and in Play Console.
- **Severity:** **P0**
- **Proposed Fix:** Publish official MayapurBazaar Privacy Policy and Terms & Conditions pages (hosted URL + clean native render in `privacy.tsx` and `terms.tsx`).
- **Test Evidence:** Direct file read of `src/app/privacy.tsx` and `src/app/terms.tsx`.
- **Remaining Dependencies:** Legal/business text from store owner.

### [DEF-07] Missing Account Deletion Flow & Backend Endpoint (P0 — Google Play Data Safety Blocker)
- **File Path:** `src/app/settings.tsx` (`SettingsScreen`, line 212)
- **Root Cause:** Google Play requires apps that allow account creation to provide an in-app and web-based account/data deletion flow. `settings.tsx` explicitly prints `"Account deletion is not offered here — a secure deletion API is not published."`
- **Severity:** **P0**
- **Proposed Fix:** Backend: implement `DELETE /api/values/customer/account` (authenticated via JWT, anonymizes/deletes PII while preserving legally required tax/invoice records) and publish a companion web deletion request URL. Frontend: add Delete Account confirmation modal in `settings.tsx`.
- **Test Evidence:** Direct file read of `src/app/settings.tsx:211-214`.
- **Remaining Dependencies:** Backend deletion API + store owner data retention policy.

### [DEF-08] Android Release Signing Credentials, EAS `production` Maps Secret, Local SDK & Device QA (P0 — Narrowed)
- **File Path:** `eas.json`, `app.config.ts`, `plugins/withAndroidReleaseSigning.js`, `android/app/build.gradle`, local Android SDK (`C:\Users\USER\AppData\Local\Android\Sdk`)
- **What Was Resolved in Stabilization Pass 2:**
  - `npx expo prebuild --clean --platform android` regenerated `android/` cleanly: `AndroidManifest.xml` now embeds `com.google.android.geo.API_KEY` from `.env.local` and strips `RECORD_AUDIO`, `READ_SMS`, `RECEIVE_SMS`, `READ_PHONE_STATE` with `tools:node="remove"`; `proguard-rules.pro` includes `com.cashfree.**`, `com.google.android.gms.maps.**`, `com.rnmaps.**`; `expo-secure-store` AAR provides `@xml/secure_store_*` rules.
  - Added `plugins/withAndroidReleaseSigning.js` wired in `app.config.ts` so `buildTypes.release` binds `MAYAPUR_UPLOAD_STORE_FILE` when provided externally and **fails fast** on local `*Release` builds lacking EAS or release keystore (preventing accidental `debug.keystore` release builds while leaving EAS remote signing and `.apk-analysis/slim/mayapur-upload.jks` untouched).
- **Remaining Unresolved Release Blockers:**
  1. `npx eas-cli@latest env:list --environment production` returned **empty (`No variables found`)** — `GOOGLE_MAPS_ANDROID_API_KEY` must be configured in EAS `production` before running an EAS production build.
  2. Production upload keystore credentials for `com.groceryapp.mayapurbazaar` must be bound in EAS Credentials (or external Gradle properties) and its **release SHA-1** registered in Google Cloud Console (Maps SDK for Android billing active) + Cashfree merchant dashboard.
  3. Local Windows SDK lacks `platforms/` and `build-tools/` and `ANDROID_HOME` is unset (so local Gradle release builds cannot run here; use EAS Cloud Build or install Android SDK components).
  4. Physical Android device runtime QA (`docs/production-audit/ANDROID-PHYSICAL-DEVICE-QA-CHECKLIST.md`) has not yet been executed.
- **Severity:** **P0**
- **Test Evidence:** `npx expo prebuild --clean --platform android`, `npx eas-cli@latest env:list --environment production`, `scripts/production-audit-fixes.test.ts`.
- **Remaining Dependencies:** Release owner / DevOps EAS `production` env var + EAS Android keystore + SHA-1 registration + physical device QA.

### [DEF-09] Dirty Live Catalogue Data (`SellingPrice > MRP` & Missing `Image1` Base64 Bloat) (P0 / P1)
- **File Path:** Backend live payload (`GET /api/values/products?company=8787888888`, `GET /api/values/categories`); client normalization in `src/services/productsApi.ts`
- **Root Cause:** Live backend returns:
  - `ProductId=13`: `"test"` with `MRP: 200`, `SellingPrice: 400` (selling price double MRP!).
  - `ProductId=10`: `MRP: 100`, `SellingPrice: 199`.
  - 8 of 13 products have empty `Image1`, while 2 products & several categories embed up to `3.25 MB` raw Base64 data URIs (`products` payload ~6.08 MB, `categories` ~5.45 MB, `subcategories` up to ~4.28 MB).
- **Severity:** **P0** (for test/inverted-price items appearing to real buyers) / **P1** (performance & memory impact from multi-MB Base64 payloads).
- **Proposed Fix:** Clean test records (`ProductId=10, 13`) in backend DB, enforce `SellingPrice <= MRP` DB constraint, and migrate product/category images to HTTPS CDN URLs.
- **Test Evidence:** Read-only live HTTP `GET` probe against `https://api.supertrading.online/api/values/products?company=8787888888` and `categories`.
- **Remaining Dependencies:** Store owner / backend catalogue cleanup.

### [DEF-10] Google Maps Places Autocomplete & Reverse Geocode Backend Proxy Missing (404) (P1)
- **File Path:** `src/constants/mapsProxy.ts` (`MAPS_PROXY_AVAILABLE = false`); `src/services/location/googleMapsApi.ts`
- **Root Cause:** Backend routes `/api/values/PlacesAutocomplete`, `PlaceDetails`, `ReverseGeocode`, `Geocode` return `404 Not Found`. App relies on device `expo-location` Geocoder + offline `referenceLocations.ts`, which yields sparse results for arbitrary street/landmark queries compared to Google Places.
- **Severity:** **P1**
- **Proposed Fix:** Implement the 4 Google Maps proxy endpoints documented in `docs/maps-proxy-contract.md` using a server-side Google Maps REST key, then enable `MAPS_PROXY_AVAILABLE = true`.
- **Test Evidence:** Read-only HTTP 404 probe + `docs/maps-proxy-contract.md`.
- **Remaining Dependencies:** Backend proxy implementation + Google Cloud billing & server key.

### [DEF-11] Single-String Address Storage & Missing `GET /customer/profile` (P1)
- **File Path:** `src/services/customerAddressApi.ts`; `src/app/edit-profile.tsx`; `src/app/addresses.tsx`
- **Root Cause:** `AddressDetails` stores only 1 `HomeAddress` string and 1 `BillingAddress` string per customer (no multiple address records, labels, delete API, or `Latitude`/`Longitude`). Similarly, `customer/update` exists to save Name/Email/DOB, but no `GET /customer/profile` exists to reload Email/DOB after reinstall.
- **Severity:** **P1**
- **Proposed Fix:** Implement `/api/values/customer/addresses` CRUD and `/api/values/customer/profile` GET/PUT per `FINALIZED_P0_BACKEND_CONTRACT.md`.
- **Test Evidence:** `/Help` `AddressDetails` / `UpdateAddress` inspection + `scripts/customer-address-api.test.ts` (offline parser & validation tests).
- **Remaining Dependencies:** Backend C# customer profile/address endpoints.

### [DEF-12] Missing Push Notifications SDK & Crash Reporting (P1 — Narrowed)
- **File Path:** `package.json`, `src/app/settings.tsx`
- **What Was Resolved in Stabilization Pass 2:**
  1. `npx expo install --fix` updated all 5 SDK 58 packages; `npx expo-doctor` now passes **20/20 checks**.
  2. `.env`, `.env.example`, and `eas.json` updated to production-safe defaults (`EXPO_PUBLIC_UI_PREVIEW=off`, `EXPO_PUBLIC_DEV_OTP=off`, `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=off`), plus `LIVE_CASHFREE_CHECKOUT_BLOCKED` guard across Cashfree checkout/retry flows.
  3. Live-mode coupon/QR/intro fixes applied (`ReviewCartScreen.tsx`, `scan-qr.tsx`, `intro.tsx`).
- **Remaining Unresolved Items:**
  1. `expo-notifications` is absent; notification switches in Settings remain local-only.
  2. No crash reporter (`@sentry/react-native` or equivalent) is configured to capture production JS/native crashes.
- **Severity:** **P1**
- **Proposed Fix:** Install crash reporting & `expo-notifications` with Firebase `google-services.json` + FCM credentials before production rollout if launch-required.
- **Test Evidence:** `package.json`, `npx expo-doctor` (`20/20`), `settings.tsx` inspection.
- **Remaining Dependencies:** Sentry DSN, Firebase `google-services.json` + FCM v1 key.

---

## B. Defects Fixed During Phase 5 (Verified by Automated Tests)

| Fix ID | Defect Resolved | File(s) Fixed | Severity | Verification Evidence |
|---|---|---|---|---|
| **FIX-01** | `AddressDetails` nested `Customer` envelope not unwrapped (`HomeAddress`/`BillingAddress` dropped) | `src/services/customerAddressApi.ts` | P1 | `scripts/customer-address-api.test.ts` + live `AddressDetails` envelope verified (`ok`) |
| **FIX-02** | Home screen fell back to mock products (`recommendedProducts`, `mockProducts`, `topSelling`) in live mode | `src/app/(tabs)/home.tsx` | P0 | `scripts/production-audit-fixes.test.ts`, `home-catalogue-sections.test.ts` (`ok`) |
| **FIX-03** | Top Picks tab rendered static mock array even when live catalogue was enabled | `src/app/(tabs)/top-picks.tsx` | P1 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-04** | Live checkout & Cashfree `Amount` silently added fake ₹29 `DEMO_DELIVERY_FEE` | `src/utils/demoCheckoutBill.ts`, `CheckoutScreen.tsx`, `PaymentScreen.tsx` | P0 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-05** | Out-of-stock items included in checkout totals & payment payload; zero-in-stock cart allowed payment | `src/components/checkout/CheckoutScreen.tsx`, `PaymentScreen.tsx` | P0 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-06** | Double-tap payment race during native Cashfree SDK launch & unhandled `verifyCashfreePayment` rejections | `src/components/payment/PaymentScreen.tsx` | P0 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-07** | Client trusted `VerifyPayment` success without confirming verified `amount >= bill.grandTotal` | `src/utils/demoCheckoutBill.ts`, `PaymentScreen.tsx` | P0 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-08** | Live Cashfree orders recorded in session hidden on `OrderTrackingScreen`; `PaymentFailure` forced `?method=cod`; `PaymentPending` skipped native SDK retry | `OrderTrackingScreen.tsx`, `PaymentFailureScreen.tsx`, `PaymentPendingScreen.tsx`, `checkoutPaymentMethods.ts` | P1 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-09** | `my-payment.tsx`, `settings.tsx`, `help.tsx`, `support/chat.tsx`, `explore.tsx` exposed preview/demo/starter UI in live mode | Those 5 route files | P1 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-10** | `HomeSubcategoryStrip` fired 18 simultaneous multi-MB HTTP requests on Home mount | `src/components/home/HomeSubcategoryStrip.tsx` | P1 | Code inspection + `catalog-split-apis.test.ts` (`ok`) |
| **FIX-11** | `ChoosePlaceSheet` displayed `"Searching Google Places…"` while using device geocoder | `src/components/location/ChoosePlaceSheet.tsx` | P2 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-12** | iOS `LSApplicationQueriesSchemes` duplicated 30 -> 15; `eas.json` production profile missing `environment`/`PRODUCTS_COMPANY` | `app.json`, `eas.json` | P2 | `npx expo-doctor` & JSON config validation |
| **FIX-13** | `PaymentGatway` DTO expanded to full `/Help` `CashfreePaymentRequest` (`CartItems`, `Subtotal`, `DeliveryCharge`, `DiscountAmount`, `TotalAmount`, `DeliveryAddress`, `PaymentMode`, `Currency`) | `src/types/cashfreePayment.ts`, `src/services/paymentsApi.ts`, `CheckoutScreen.tsx`, `PaymentScreen.tsx` | P0 | `scripts/cashfree-payment.test.ts`, `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-14** | `CustomerOrderSummary` & `GetOrderDetails` wired into `OrdersScreen`, `OrderDetailScreen`, `BuyAgainScreen`, `ProfileScreenView`, and `OrderTrackingScreen` | `src/constants/api.ts`, `src/services/ordersApi.ts`, `orders.tsx`, `order/[id].tsx`, `buy-again.tsx`, `ProfileScreenView.tsx`, `OrderTrackingScreen.tsx`, `orderListing.ts` | P0 | `scripts/orders-api.test.ts`, `scripts/orders-listing.test.ts`, `scripts/buy-again-honesty.test.ts` (`ok`) |
| **FIX-15** | `AddressDetails` comma-separated string address & parent `Customer` field inheritance | `src/services/customerAddressApi.ts`, `scripts/customer-address-api.test.ts` | P1 | `scripts/customer-address-api.test.ts` (`ok`) |
| **FIX-16** | `customer/update` `Status: "Success"` confirmation & `VerifyPayment` contradictory-failure/amount-mismatch guards in `PaymentPendingScreen` | `src/services/customerAuth.ts`, `src/utils/paymentStatus.ts`, `src/services/paymentsApi.ts`, `PaymentPendingScreen.tsx` | P1 | `scripts/cashfree-payment.test.ts`, `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-17** | Live-mode navigation cleanup: hid unimplemented placeholder links (`Wallet`, `Coupons`, `Transactions`, `Invite`, `Returns`, `Payment Methods`, `Notification`, `Complain`) in `SideMenu`, `ProfileScreenView`, `DeliveryHeader`, and `settings.tsx`; fixed `settings.tsx` Help & Support link from `complaints` to `profileRoutes.help`; gated chat CTA in `faq/[id].tsx` & demo rating buttons in `order/[id].tsx` / `OrderTrackingScreen.tsx` | `sideMenuItems.ts`, `SideMenu.tsx`, `ProfileScreenView.tsx`, `DeliveryHeader.tsx`, `settings.tsx`, `faq/[id].tsx`, `order/[id].tsx`, `OrderTrackingScreen.tsx` | P1 | `scripts/production-audit-fixes.test.ts`, `scripts/side-menu-navigation.test.ts` (`ok`) |
| **FIX-18** | Buy Again production hardening: added auth guard, pull-to-refresh (`CustomerOrderSummary` + `CatalogContext`), explicit `errorMessage` + Retry banner, crossed-out `compareAt` MRP + live catalog price, row click to `/product/[id]`, and bottom `View Cart` dock | `src/app/buy-again.tsx` | P1 | `scripts/buy-again-honesty.test.ts`, `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-19** | Order Details & Profile retry/refresh UX: added `RefreshControl`, inline refresh error notice with Retry (preserving cached detail), navigable item rows to `/product/[id]`, and `OrderCard` `total` fallback | `src/app/order/[id].tsx`, `src/components/orders/OrderCard.tsx`, `src/components/profile/ProfileScreenView.tsx` | P1 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-20** | Customer profile/session name sync: `edit-profile.tsx` updates `AuthSessionContext` (`updateSessionName`) & `CustomerAccountContext` (`setAccount`) and displays remote `updateCustomer` error details; `ProfileScreenView` & `SideMenu` prefer updated profile name | `src/app/edit-profile.tsx`, `src/components/profile/ProfileScreenView.tsx`, `src/components/home/SideMenu.tsx` | P1 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-21** | `AddressDetails` / `UpdateAddress` sync visibility & retry: added `refreshAddresses`, `remoteError`, `syncNotice`, `RefreshControl`, Retry link, and `UpdateAddress` confirmation toasts (`Saved on this device` vs `Address saved.`) | `src/context/SavedAddressesContext.tsx`, `src/app/addresses.tsx`, `src/app/address-form.tsx` | P1 | `scripts/customer-address-api.test.ts`, `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-22** | Product trust badges & store policy honesty: gated `"72 hours Replacement"` and `"24/7 Support"` behind `UI_PREVIEW_MODE`, replacing live copy with factual store/API labels | `src/components/product/ProductTrustBadges.tsx`, `src/app/product/[id].tsx` | P2 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-23** | Expo SDK 58 package mismatches resolved via `npx expo install --fix` | `package.json`, `package-lock.json` | P1 | `npx expo-doctor` (`20/20 checks passed`) |
| **FIX-24** | Android CNG regeneration (`prebuild`), `versionCode: 1`, `RECORD_AUDIO` block, non-destructive release signing guard plugin (`MAYAPUR_RELEASE_SIGNING_CONFIG` + `MAYAPUR_RELEASE_SIGNING_GUARD`), `.gitignore` credential exclusions | `plugins/withAndroidReleaseSigning.js`, `app.config.ts`, `app.json`, `.gitignore`, `android/` | P0 | `npx expo prebuild --clean --platform android`, `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-25** | Production env defaults (`UI_PREVIEW=off`, `DEV_OTP=off`, `ENABLE_REAL_PAYMENTS=off`) & Cashfree real-payment kill-switch across API, native SDK, WebView, Checkout, Pending & Failure screens | `.env`, `.env.example`, `eas.json`, `src/constants/cashfree.ts`, `paymentsApi.ts`, `cashfreeCheckout.ts`, `PaymentScreen.tsx`, `CashfreeWebCheckoutScreen.tsx`, `PaymentPendingScreen.tsx`, `PaymentFailureScreen.tsx`, `CheckoutScreen.tsx` | P0 | `scripts/cashfree-payment.test.ts`, `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-26** | Live-mode cart coupon card & QR promo redirect gated behind `UI_PREVIEW_MODE` | `src/components/cart/ReviewCartScreen.tsx`, `src/app/scan-qr.tsx` | P2 | `scripts/qr-scan.test.ts`, `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-27** | Onboarding `ScrollView` wrapping preventing small-screen / large-font clipping | `src/app/intro.tsx` | P2 | `scripts/production-audit-fixes.test.ts` (`ok`) |
| **FIX-28** | Duplicate React import lint warning resolved in `CashfreeWebCheckoutScreen.tsx` | `src/components/payment/CashfreeWebCheckoutScreen.tsx` | P3 | `expo lint` (`0 errors, 0 warnings`) |
