# 02 — Static, Mock, Hardcoded & Placeholder Data Audit

**Audit Date:** 2026-11-20  
**Scope:** Full search across `src/` for `mock`, `dummy`, `static`, `placeholder`, `fake`, `sample`, `demo`, `TODO`, `FIXME`, `hardcoded`, `Math.random`, `setTimeout`, `Alert.alert`, and `console.*`.

---

## 1. Summary of Static / Mock Modules & Production Isolation

Every demo dataset in `src/data/` and `src/content/` was inspected for live-mode leakage. After Phase 5, Stabilization Pass 2, and the **Full Frontend Feature Restoration Pass**, **live mode (`EXPO_PUBLIC_UI_PREVIEW=off` + `EXPO_PUBLIC_PRODUCTS_COMPANY=8787888888`) blocks mock products, simulated COD, demo coupons, demo notifications, demo transactions, demo stores, demo payment cards, demo complaints, and demo live chat**, and `.env` / `.env.example` / `eas.json` (`production`) all default `EXPO_PUBLIC_UI_PREVIEW=off`, `EXPO_PUBLIC_DEV_OTP=off`, and `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=off`.

**Important Architectural Update (Restored Feature Visibility):** Rather than hiding navigation links or collapsing screens to bare `PlaceholderScreen` stubs, all 19 sidebar entries, all 15 Profile menu rows, Settings entries, Home promo carousel (`LIVE_HOME_PROMO_BANNERS`), header notification bell, Help chat/complaint entry points, and full frontend UIs (`Payment Methods`, `Wallet`, `Coupons`, `Returns`, `Invite Friends`, `Transactions`, `Notifications`, `Complaints`, `Support Chat`, `Stores`, `Delivery/Product Review`, `Order Confirmation`, `Privacy Policy`, `Terms & Conditions`) remain **visible and navigable** in normal app mode with honest `BackendStatusBanner` ("Coming Soon / Backend Integration Pending") disclosures, empty states, and disabled unsupported mutations. See [`12-ALL-FEATURES-FRONTEND-STATUS.md`](./12-ALL-FEATURES-FRONTEND-STATUS.md).

However, several **static UI datasets remain active in live mode** due to missing backend CMS/support/review endpoints.

---

## 2. Complete Inventory of Static, Mock & Placeholder Sources

| File Path | Identifier / Symbol | Contents / Behavior | Live-Mode Exposure (`UI_PREVIEW_MODE=false`) | Defect? | Required Action |
|---|---|---|---|---|---|
| `.env` & `.env.example` | `EXPO_PUBLIC_UI_PREVIEW`, `EXPO_PUBLIC_DEV_OTP`, `EXPO_PUBLIC_CASHFREE_ENV`, `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS` | Local env defaults aligned to production-safe settings (`UI_PREVIEW=off`, `DEV_OTP=off`, `CASHFREE_ENV=sandbox`, `ENABLE_REAL_PAYMENTS=off`). | **Fixed** (EAS `production` sets `CASHFREE_ENV=production` + `ENABLE_REAL_PAYMENTS=off`). | **Fixed** | Keep `ENABLE_REAL_PAYMENTS=off` until backend security & sandbox QA pass. |
| `src/data/homePromoBanners.ts` | `HOME_PROMO_BANNERS` / `LIVE_HOME_PROMO_BANNERS` | Curated carousel slides; live mode uses `LIVE_HOME_PROMO_BANNERS` without unverified `"10 MINS"` / `"50% OFF"` / `"Free Delivery"` promises. | **Restored & sanitized in live Home screen** | **Low (P2)** | Connect CMS `/api/values/catalog/home` banners API when dynamic promotions launch. |
| `src/content/presentationHomeBanners.ts` | `PRESENTATION_HOME_BANNERS` | Static hero & editorial banners. | **Active in live Home screen** | **YES (P2)** | Replace with backend banners API post-MVP or approve static launch creative. |
| `src/data/shoppingCollections.ts` | `SHOPPING_COLLECTIONS` | Hardcoded seasonal/curated collection headers & taxonomy rules. | **Active in `/collection/[id]`** (products come from live catalog) | **Low (P3)** | OK if curated by frontend, or move to backend CMS later. |
| `src/data/supportFaq.ts` | `SUPPORT_FAQS`, `SUPPORT_CATEGORIES` | Static FAQ questions & answers (`Support Center`). | **Active in `/help` & `/support/faq/[id]`** | **YES (P1)** | Update answers with real MayapurBazaar helpline phone/email/hours; remove demo references. |
| `src/data/referenceLocations.ts` | `MAYAPUR_REFERENCE_LOCATIONS` | Curated local Mayapur/Nadia reference places for offline search fallback. | **Active only as search fallback** when device geocoder returns sparse results; never substitutes GPS! | **No (Intentional)** | Safe fallback while `MAPS_PROXY_AVAILABLE=false`. |
| `src/data/demoCatalog.ts`, `src/data/homeFeed.ts`, `src/data/mockCategories.ts`, `src/data/shopCatalog.ts` | `mockProducts`, `recommendedProducts`, `spotlightProducts`, `topSelling`, `mockCategories` | Hardcoded grocery catalogue fixtures. | **Isolated in Phase 5** (Home & Top Picks no longer fall back to mock items when `liveEnabled=true`; only `uilab.tsx` in dev/preview uses sample card). | **Fixed** | Keep fixtures isolated to preview/tests. |
| `src/data/demoOrders.ts`, `src/data/pastOrders.ts` | `DEMO_ORDERS` / local order storage | Simulated COD & demo orders (`ORDER-DEMO-*`). | Gated behind `UI_PREVIEW_MODE` (`orders.tsx` shows empty state; `OrderTrackingScreen` only reads Cashfree-verified session orders). | **Partial (P0)** | Integrate `GET /api/values/CustomerOrderSummary` & `GetOrderDetails`. |
| `src/data/demoCoupons.ts` | `DEMO_COUPONS` | Hardcoded promo codes (`FRESH50`, etc.). | **Isolated in `UI_PREVIEW_MODE`:** `coupons.tsx` renders full UI with empty coupon list & disabled live validation ("Backend Integration Pending"). | **Safe / Missing API** | Connect `/api/values/coupons` & `/checkout/validate-coupon` APIs. |
| `src/data/demoTransactions.ts` | `DEMO_TRANSACTIONS` | Hardcoded payment/refund ledger rows. | **Isolated in `UI_PREVIEW_MODE`:** `transactions.tsx` renders full filterable ledger UI with honest empty state ("Backend Integration Pending"). | **Safe / Missing API** | Connect `/api/values/transactions` ledger API. |
| `src/data/demoNotificationSeed.ts`, `demoNotifications.ts` | `DEMO_NOTIFICATIONS` | Static sample notifications. | **Isolated in `UI_PREVIEW_MODE`:** `notifications.tsx` renders full notification inbox UI with honest empty state ("Backend Integration Pending"). | **Safe / Missing API** | Implement FCM (`expo-notifications`) + `/api/values/notifications`. |
| `src/data/demoStores.ts` | `DEMO_STORES` | Hardcoded fictional store branches & distances. | **Isolated in `UI_PREVIEW_MODE`:** `stores.tsx` & `store/[id].tsx` render honest primary store overview + "Multi-Store Locator Pending" banner. | **Safe / Missing API** | Implement `/api/values/stores` if multi-store launches. |
| `src/data/demoPaymentCard.ts` | `DEMO_PAYMENT_CARD` | Fictional masked card details. | **Fixed & Restored:** `my-payment.tsx` shows full Payment Methods directory (UPI, Credit Card, Debit Card, Net Banking, COD), Saved Payment Methods empty state (`saved-payments-empty`), and Payment History without collecting/showing raw or fake card data. | **Fixed / Safe** | Connect authorized Cashfree/provider saved-instrument tokenization API. |
| `src/data/demoOrderTracking.ts` | `TRACKING_STEPS`, `demoRider` | Static tracking copy & simulated rider assignment. | Rider/OTP stay `null` in live mode; no fake driver shown. | **Blocked by backend** | Connect live order tracking & delivery OTP API. |
| `src/data/productReviews.ts` | `previewReviewsForProduct` | Seeded product reviews in preview + local AsyncStorage writes. | Local device reviews only; preview seeds disabled when `!UI_PREVIEW_MODE` (`shop.tsx:83` already checks `UI_PREVIEW_MODE`). | **Fixed / Verified** | Safe in live mode. |
| `src/components/product/ProductTrustBadges.tsx`, `src/app/product/[id].tsx` | Trust strip & store-policy rows | Preview-era `"72 hours Replacement"` and `"24/7 Support"` labels. | **Fixed in Next-Phase Stabilization:** Gated behind `UI_PREVIEW_MODE`; live mode shows factual `"Quality Checked"`, `"Secure Checkout"`, `"In-App Help Center & Chat"`, and `"Store API (live prices)"`. | **Fixed** | None. |
| `src/navigation/sideMenuItems.ts`, `ProfileScreenView.tsx`, `settings.tsx`, `DeliveryHeader.tsx`, `help.tsx`, `faq/[id].tsx`, `order/[id].tsx`, `OrderTrackingScreen.tsx`, `ReviewCartScreen.tsx`, `CheckoutScreen.tsx`, `scan-qr.tsx` | Navigation & feature entry links (`Wallet`, `Coupons`, `Transactions`, `Invite`, `Returns`, `Payment Methods`, `Notification`, `Complain`, `Support Chat`, demo delivery/product reviews, cart Apply Coupons, promo QR open) | All 19 sidebar entries & all Profile/Settings/Home/Help entries restored in production UI; destination screens render complete UIs with honest `BackendStatusBanner` & disabled unsupported actions. | **Restored & Verified:** Full navigation works in normal mode without fabricating financial/order data or enabling insecure payments. | **Fixed / Restored** | Connect corresponding backend APIs per `12-ALL-FEATURES-FRONTEND-STATUS.md`. |
| `src/utils/referralCode.ts` | `buildDemoReferralCode` | Deterministic hash code from mobile/customerId (`MAYAPUR-...`). | **Isolated in `UI_PREVIEW_MODE`:** `invite.tsx` renders full Invite Friends UI with `"No live referral code is active yet"` in normal mode. | **Safe / Missing API** | Implement `/api/values/referrals` backend API. |
| `src/utils/demoCheckoutBill.ts` | `DEMO_DELIVERY_FEE = 29` | Hardcoded ₹29 delivery fee. | **Fixed in Phase 5:** Live mode uses `buildLiveCheckoutBill()` (`deliveryFee: 0`, no fake ₹29 fee). | **Fixed** | Replace with `/api/values/checkout/quote` when backend supports delivery fee rules. |
| `src/app/privacy.tsx`, `src/app/terms.tsx` | Structured Policy & Terms Screens | Upgraded from bare `PlaceholderScreen`s into structured MayapurBazaar policy summaries (`AccountScreenShell`) with `"Published Legal URL Pending"` banner. | **Restored UI; Legal URL Pending (P0)** | **P0 (Business/Legal)** | Legal counsel must approve & publish public Privacy Policy & Terms URLs before Google Play submission. |
| `src/app/menu.tsx` | `PlaceholderScreen` | `"Coming Soon. This menu action is not available yet."` | Active fallback if navigated directly. | **Low (P3)** | Ensure no live button routes here. |
| `src/app/explore.tsx` | Expo template file | Template boilerplate screen. | **Fixed in Phase 5:** Redirects to `/home` when `!__DEV__ && !UI_PREVIEW_MODE`. | **Fixed** | Safe to delete later. |

---

## 3. Audit of `setTimeout`, `Math.random`, `Alert.alert`, `TODO/FIXME`, and `console.*`

### `TODO` / `FIXME` Search
- **Result:** **0 active `TODO` or `FIXME` defects** blocking production logic in `src/` (matches in code were only comments/explanatory strings).

### `Math.random` Search
- Checked across `src/`: only used for non-cryptographic local IDs/jitter (e.g., local complaint/cart/list client IDs or animation/retry backoff) — **never** used for OTPs, tokens, or order/payment amounts (`crypto`/CSPRNG is server-side).

### `setTimeout` Audit
| File | Usage | Assessment |
|---|---|---|
| `src/app/index.tsx:76` | `SPLASH_MS = 1100` splash animation hold | **Intentional UX** — routes cleanly on timer cleanup. |
| `src/app/login.tsx:101` | `60ms` yield in `isDevOtpEnabled()` before `/otp` push | **Dev-only branch** (`isDevOtpEnabled()` false in prod). |
| `src/app/location.tsx:62,74` | `380ms` search input debounce | **Intentional UX** — prevents excessive geocoder calls. |
| `src/components/checkout/CheckoutScreen.tsx:160` | `800ms` double-tap guard reset (`submitLock`) | **Intentional anti-double-tap guard.** |
| `src/services/productsApi.ts` / `locationService.ts` | Retry backoff & GPS fix timeout guards | **Intentional resilience** — not fake API simulation. |

### `Alert.alert` Audit
- Used legitimately for **destructive/confirmation dialogs** (`shopping-lists/index.tsx` delete confirmation, `saved-carts/index.tsx` replace cart confirmation, `CheckoutScreen` / `PaymentScreen` stock alerts) — **zero fake success alerts** found.

### `console.*` Audit (`src/`)
Verified all 13 `console.*` occurrences in `src/`:
- `src/services/api/http.ts:95` — Guarded by `__DEV__` and runs `sanitizeForLog` (redacts `otp|token|password|secret|customerid|paymentsession`, masks phone digits, truncates Base64 images).
- `src/services/customerAuth.ts:54` — Guarded by `__DEV__`; logs only field names (`sessionFieldNames`), never values.
- `src/services/productsApi.ts:360` — Guarded by `__DEV__`; logs catalogue summary metadata only.
- `src/app/_layout.tsx:68` — Guarded by `__DEV__` (logs Dev OTP runtime booleans).
- `src/hooks/useAndroidSmsOtpAutofill.ts:56-86` — All `console.info` calls (app hash, received mode, listener events) are already guarded by `typeof __DEV__ !== 'undefined' && __DEV__`, and never log the OTP code itself.
- `src/services/location/googleMapsApi.ts:123-286` — All `console.warn` calls are already guarded by `if (__DEV__)` (`MAPS_PROXY_AVAILABLE=false`).

---

## 4. Follow-Up Verification on `src/app/(tabs)/shop.tsx`

Inspected `src/app/(tabs)/shop.tsx:83-85`: `buildListingPool()` already guards `previewReviewsForProduct(product)` behind `UI_PREVIEW_MODE ? buildReviewSummary(previewReviewsForProduct(product)).average : undefined`, ensuring zero preview ratings leak into live mode.
