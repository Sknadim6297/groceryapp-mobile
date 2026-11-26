# 09 — Production Build & Release Checklist

**Audit Date:** 2026-11-20  
**Package ID:** `com.groceryapp.mayapurbazaar`  
**Framework:** Expo SDK `58.0.26` / React Native `0.88.1`

---

## 1. Local Android Build vs EAS Cloud Build Capability Assessment

- **Local Android Build (`npm run android:apk` / Gradle):** **BLOCKED ON THIS WORKSTATION.**
  - Checked `C:\Users\USER\AppData\Local\Android\Sdk`: contains only `.temp`, `emulator`, `licenses`, `platform-tools`, `system-images`. **`platforms/` and `build-tools/` are missing**, `ANDROID_HOME` / `ANDROID_SDK_ROOT` are unset (`JAVA_HOME` is `C:\Program Files\Microsoft\jdk-17.0.21.21-hotspot\`), `C:` drive has only `~2.56 GB` free space (`D:` has `~60.12 GB` free), and `adb devices` shows `0` attached physical Android devices.
  - Local `android/` WAS regenerated cleanly via `npx expo prebuild --clean --platform android`: `AndroidManifest.xml` injects `com.google.android.geo.API_KEY` from `.env.local`, strips `RECORD_AUDIO`/`READ_SMS`/`RECEIVE_SMS`/`READ_PHONE_STATE`, `proguard-rules.pro` carries all native SDK keep-rules, and `plugins/withAndroidReleaseSigning.js` adds a fail-fast guard refusing local `*Release` tasks unless `MAYAPUR_UPLOAD_STORE_FILE` or `EAS_BUILD=true` is present.
- **EAS Cloud Internal Testing Build (`eas build --platform android --profile internal-qa --non-interactive --freeze-credentials`):** **CONFIGURED & PRE-VALIDATED; BLOCKED ONLY BY MONTHLY FREE-TIER QUOTA.**
  - Added dedicated **`internal-qa`** profile in `eas.json` (`distribution: "internal"`, `developmentClient: false`, `buildType: "apk"`, `environment: "preview"`, `EXPO_PUBLIC_UI_PREVIEW: "off"`, `EXPO_PUBLIC_DEV_OTP: "off"`, `EXPO_PUBLIC_CASHFREE_ENV: "sandbox"`, `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS: "off"`, `EXPO_PUBLIC_API_BASE_URL: "https://api.supertrading.online"`, `EXPO_PUBLIC_PRODUCTS_COMPANY: "8787888888"`).
  - Updated `.easignore` with root-anchored directory rules (`/android`, `/.apk-analysis`, `/docs`, `/scripts`, etc.), verified archive shrinks to `2.7 MB` with zero local keystores or `.env.local` uploaded.
  - Running `eas build --platform android --profile internal-qa --non-interactive --freeze-credentials --no-wait --json` loaded `GOOGLE_MAPS_ANDROID_API_KEY` from EAS `preview`, verified remote Android keystore **`otLk7vmlYp`** cleanly without overwriting credentials, uploaded `2.7 MB`, computed the project fingerprint, and failed at queue admission with:
    `This account has used its Android builds from the Free plan this month, which will reset in 10 days (on Tue Dec 01 2026).`
  - **Android Signing Fingerprints Observed (Public Certs Only):**
    - EAS Managed Build Credentials (`otLk7vmlYp`, verified via `.apk-analysis/baseline.apk`, `client.apk`, `client3.apk`): `SHA-1 30:0A:BE:DE:13:65:3E:AE:1B:2A:36:39:F9:D8:12:18:52:5B:07:68` | `SHA-256 57:F7:70:25:3E:3E:54:39:1C:9A:A2:3F:15:CF:62:72:E2:C8:CF:B4:14:DE:14:67:AA:E4:6B:9A:71:96:64:8C`
    - Local Debug (`android/app/debug.keystore`): `SHA-1 5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` | `SHA-256 FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`
    - Local Untouched Upload Artifact (`.apk-analysis/slim/app4.apk` / `mayapur-upload.jks`): `SHA-1 F0:85:85:3A:1C:DD:48:73:41:8D:61:40:E8:68:83:1D:11:CE:0B:79` | `SHA-256 65:52:72:0C:76:87:6E:35:4C:2A:C2:13:4D:0E:D8:D4:86:ED:E3:F1:58:41:F5:B7:09:77:81:8F:C1:B8:B8:E5`
- **EAS Production Build (`production`):**
  - Read-only `eas env:list --environment production` returned **`No variables found for this environment`** — `GOOGLE_MAPS_ANDROID_API_KEY` MUST be added to EAS `production` before running a production cloud build.

---

## 2. Production Release Readiness Checklist

| # | Check Item | Current State | Status | Action Needed |
|---|---|---|---|---|
| **1** | **Expo SDK Compatibility** | Expo `~58.0.26`; `npx expo install --fix` aligned all 5 SDK 58 packages (`npx expo-doctor`: **20/20 passed**) | **PASS** | Keep dependencies aligned on SDK 58. |
| **2** | **Android Package ID & iOS Bundle ID** | `com.groceryapp.mayapurbazaar` in `app.json` & `app.config.ts` | **PASS** | Keep immutable before Play Console upload. |
| **3** | **App Version & Build Number** | `version: "1.0.0"` and explicit `"versionCode": 1` in `app.json` (`eas.json` `appVersionSource: "local"`) | **PASS** | Increment `versionCode` for each Play upload. |
| **4** | **App Icon & Adaptive Icon** | `./assets/images/icon.png` + adaptive foreground/background/monochrome assets configured | **PASS** | Visually verify icon & splash on real device APK/AAB. |
| **5** | **Splash Screen** | `expo-splash-screen` plugin (`#FFD633`, `splash-icon.png`) | **PASS** | Verify cold-start transition on physical Android device. |
| **6** | **Android Permissions** | `app.json` blocks `READ_SMS`, `RECEIVE_SMS`, `READ_PHONE_STATE`, `RECORD_AUDIO`; verified `tools:node="remove"` in prebuilt `AndroidManifest.xml` | **PASS** | Confirm Play Console release manifest contains zero blocked permissions. *(Note: minor `prebuild` warning on deprecated `androidStatusBar` in `app.json` does not affect build.)* |
| **7** | **Android Release Signing & Keystore** | Non-destructive `plugins/withAndroidReleaseSigning.js` adds external `MAYAPUR_UPLOAD_STORE_FILE` `release` config + local release-signing guard, preserving EAS `eas-build.gradle` & leaving `.apk-analysis/slim/mayapur-upload.jks` untouched | **BLOCKED (Config)** | Bind production upload keystore in EAS Credentials (`com.groceryapp.mayapurbazaar`) or external `~/.gradle/gradle.properties` (never commit passwords); verify Play App Signing enrollment. |
| **8** | **EAS Configuration (`eas.json`)** | `production` profile sets `buildType: "app-bundle"`, `EXPO_PUBLIC_UI_PREVIEW: "off"`, `EXPO_PUBLIC_DEV_OTP: "off"`, `EXPO_PUBLIC_CASHFREE_ENV: "production"`, `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS: "off"`, `EXPO_PUBLIC_PRODUCTS_COMPANY: "8787888888"` | **BLOCKED (Secret)** | Add `GOOGLE_MAPS_ANDROID_API_KEY` (sensitive) to EAS `production` environment (`eas env:create --environment production`). |
| **9** | **Google Maps Android API Key & SHA-1** | `.env.local` has `GOOGLE_MAPS_ANDROID_API_KEY`; prebuilt `AndroidManifest.xml` now injects `com.google.android.geo.API_KEY` | **BLOCKED (Config / QA)** | Register **release upload & Play App Signing SHA-1** fingerprints with `com.groceryapp.mayapurbazaar` in Google Cloud Console; enable **Maps SDK for Android** billing; verify tiles on physical Android phone. |
| **10** | **Production `.env` Defaults** | `.env` and `.env.example` now default to `EXPO_PUBLIC_UI_PREVIEW=off`, `EXPO_PUBLIC_DEV_OTP=off`, `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=off`, `EXPO_PUBLIC_CASHFREE_ENV=sandbox` | **PASS** | Keep dev flags off on release branches. |
| **11** | **API Base URL & HTTPS** | `https://api.supertrading.online`; non-HTTPS blocked in `src/services/api/http.ts` | **PASS** | Verify TLS certificate & renewal monitoring on `api.supertrading.online`. |
| **12** | **Network Security / Backup Rules** | HTTPS enforced; `AndroidManifest.xml` has no `usesCleartextTraffic=true`; `expo-secure-store` bundles `secure_store_backup_rules.xml` & `secure_store_data_extraction_rules.xml` | **PASS** | Verify Play Console backup/encryption inspection. |
| **13** | **Cashfree Production Lock** | `LIVE_CASHFREE_CHECKOUT_BLOCKED` (`EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=off` when `CASHFREE_ENV=production`) blocks `PaymentGatway`, native SDK, WebView & retries until verified | **SAFE-LOCKED (P0 Backend)** | Do **NOT** flip `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=on` until backend ships server price authority, JWT auth, Cashfree webhook, and sandbox physical-device QA passes (`ANDROID-PHYSICAL-DEVICE-QA-CHECKLIST.md`). |
| **14** | **Push Notification Credentials** | `expo-notifications` not installed; no `google-services.json` or FCM v1 service account | **FAIL (P1)** | Add `expo-notifications` + Firebase Android config if order push alerts are required at launch. |
| **15** | **Crash Reporting** | None installed (`@sentry/react-native` absent) | **FAIL (P1)** | Add Sentry (or equivalent) with production source-map upload before launch. |
| **16** | **Privacy Policy & Terms & Conditions** | `src/app/privacy.tsx` and `src/app/terms.tsx` show `"not been published yet"` | **BLOCKED (Legal / Business P0)** | See Section 3 Legal & Account-Deletion Ownership Matrix below. |
| **17** | **Google Play Data Safety & Account Deletion** | Account deletion absent (`settings.tsx:212`) | **BLOCKED (Backend / Business P0)** | Implement JWT-protected `DELETE /api/values/customer/account` + web deletion page URL + complete Play Data Safety form. |
| **18** | **Debug Logs & Dev-Only Code** | `http.ts`, `customerAuth.ts`, `productsApi.ts`, `useAndroidSmsOtpAutofill.ts`, `googleMapsApi.ts` gate `console.*` behind `__DEV__` + PII redactor | **PASS** | Keep Metro-only web proxy separated from mobile bundle. |
| **19** | **Hide Unimplemented Screens in Live Navigation** | `SideMenu`, `ProfileScreenView`, `DeliveryHeader`, `settings.tsx`, `faq/[id].tsx`, `order/[id].tsx`, `OrderTrackingScreen`, `ReviewCartScreen` (Apply Coupons), `scan-qr.tsx` (coupon QR) gate placeholder/preview links behind `UI_PREVIEW_MODE` | **PASS** | Keep gated until corresponding backend APIs launch. |
| **20** | **Physical Android Device QA** | Detailed checklist created at `docs/production-audit/ANDROID-PHYSICAL-DEVICE-QA-CHECKLIST.md` (`QA-01`..`QA-30` + `QA-18A`) | **NOT TESTED (P0)** | Execute all 31 cases on physical Android phone using an `internal-qa` APK (`EXPO_PUBLIC_CASHFREE_ENV=sandbox`, `UI_PREVIEW=off`, `DEV_OTP=off`). |

---

## 3. Legal Pages & Account-Deletion Requirements (Business vs Backend Ownership)

| Surface / Requirement | Business / Legal Input Required | Backend Input Required | Frontend Implementation Status |
|---|---|---|---|
| **Privacy Policy** (`src/app/privacy.tsx`, linked from `login.tsx`, `SideMenu.tsx`, `settings.tsx`, Play Console) | 1. Legal entity name & registered address<br>2. Grievance / DPO email & phone<br>3. Data categories collected (phone, name, email, DOB, address, GPS pin, order/payment refs, camera/gallery for QR)<br>4. Third-party disclosures (Cashfree Payments, Google Maps SDK)<br>5. Retention rules & hosted public HTTPS URL | None (unless dynamically served) | Ready to render once approved text + HTTPS URL are provided (`src/app/privacy.tsx` intentionally refuses invented legal copy) |
| **Terms & Conditions** (`src/app/terms.tsx`, linked from `login.tsx`, `ReviewCartScreen.tsx`, `settings.tsx`) | 1. Serviceable delivery zone & slot/cutoff terms<br>2. Pricing & stock availability disclaimer<br>3. Cancellation policy (confirm `ReviewCartScreen` *"non-refundable once packed"* wording)<br>4. Refund SLA (e.g., 5–7 business days via Cashfree)<br>5. Governing law / jurisdiction (India / West Bengal) | None | Ready to render once legal copy is provided (`src/app/terms.tsx`) |
| **Account Deletion** (`src/app/settings.tsx`, mandatory Play Store Data Safety rule) | 1. Confirm statutory tax/GST invoice retention window<br>2. Confirm customer-facing SLA (immediate deactivation vs 7–30 day purge) | 1. `DELETE /api/values/customer/account` (Bearer JWT authenticated; deletes/anonymizes customer PII, addresses, OTP records, refresh tokens)<br>2. Public hosted **Web Account Deletion Request URL** for Play Console | Blocked strictly on backend API + web URL (`settings.tsx:212` clearly discloses deletion API is unpublished) |
| **Support Contact & Play Data Safety** (`src/app/help.tsx`) | 1. Official support phone, WhatsApp, email, hours<br>2. Approve Play Console Data Safety questionnaire entries | Optional `/api/values/support/config` | `help.tsx` ready once real contact details are provided |

---

## 4. Exact Separation: Frontend Blockers vs Backend & Business Blockers

### Frontend / Release-Config Blockers (No Backend Code Changes Needed)
1. **EAS `production` Maps Secret:** Configure `GOOGLE_MAPS_ANDROID_API_KEY` on EAS `production` environment (`npx eas-cli@latest env:create --name GOOGLE_MAPS_ANDROID_API_KEY ... --environment production --visibility sensitive`).
2. **Android Upload Keystore & Signing Fingerprints:** Bind production upload keystore for `com.groceryapp.mayapurbazaar` in EAS Credentials (or external Gradle properties) and register its **release SHA-1** in Google Cloud Console (Maps SDK for Android + billing) and Cashfree dashboard.
3. **Physical Android Device QA (`NOT TESTED`):** Run `docs/production-audit/ANDROID-PHYSICAL-DEVICE-QA-CHECKLIST.md` (`QA-01`..`QA-30`) on a real Android phone for GPS, Google Maps, SMS OTP, Cashfree sandbox SDK/WebView, Cart, Addresses, and Orders.
4. **Local Android SDK (only if local Gradle release builds are desired):** Install Android SDK `platforms/` + `build-tools/` and set `ANDROID_HOME` (unnecessary if building via EAS Cloud).
5. **Observability & Push SDKs (P1):** Install Sentry (or equivalent crash reporting) and `expo-notifications` + `google-services.json` if push alerts are launch-required.
6. **Legal & Support Text Wiring (waiting on Business inputs):** Render approved Privacy Policy, Terms & Conditions, and Support Contact in `privacy.tsx`, `terms.tsx`, `help.tsx`, plus Delete Account trigger in `settings.tsx` once backend ships the endpoint.

### Backend & Business Blockers (Cannot Be Solved on Frontend Alone)
1. **JWT Auth & IDOR Removal (`P0`):** Return `AccessToken` + `RefreshToken` from `verify-otp` / `register`; enforce Bearer auth on `customer/update`, `AddressDetails`, `UpdateAddress`, `CustomerOrderSummary`, `GetOrderDetails`, `PaymentGatway`, `VerifyPayment`; add `/customer/refresh-token` & `/customer/logout`.
2. **OTP-First Unregistered Flow (`P0`):** Allow `send-otp` for unregistered mobile numbers + issue `MobileVerificationToken` for `/register`.
3. **Authoritative Server Pricing, Stock Lock & Cashfree Webhook (`P0`):** Compute prices/totals/stock server-side from DB `CartItems[]` in `PaymentGatway` (ignore client `TotalAmount`/`Subtotal`), persist order before session creation, implement Cashfree HMAC webhook (`x-webhook-signature`), and verify sandbox round-trip + `CustomerOrderSummary` / `GetOrderDetails` populated schemas.
4. **COD Order Endpoint (`P0` if COD required):** `POST /api/values/orders`.
5. **Live Catalogue DB Cleanup (`P0`/`P1`):** Remove test SKUs (`ProductId=10, 13` with `SellingPrice > MRP`), populate missing `Image1` photos, and migrate multi-MB Base64 images to CDN URLs.
6. **Account Deletion API & Legal Documents (`P0`):** `DELETE /api/values/customer/account` + web deletion URL + official Privacy Policy, Terms & Conditions, Support Contact, and Play Data Safety declarations.
7. **Maps Proxy, Profile Read, Multi-Address CRUD, Tracking & Cancel/Return (`P1`):** `/PlacesAutocomplete`, `/PlaceDetails`, `/ReverseGeocode`, `/Geocode`, `GET /customer/profile`, multi-address CRUD, `POST /checkout/quote`, `GET /orders/{id}/tracking`, cancel/return APIs.
