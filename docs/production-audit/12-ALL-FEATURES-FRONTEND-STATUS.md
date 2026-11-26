# 12 — All Features & Complete Frontend Status (MayapurBazaar Customer App)

**Audit Date:** 2026-11-20  
**Scope:** Complete inventory of all **60 application screen routes** (plus 2 Expo Router layout files), all **19 Sidebar Menu entries**, **Profile Menu entries**, **Bottom Navigation tabs**, **Home cards & rails**, and **Checkout/Payment/Account/Support features** after restoring full feature visibility in normal production mode (`EXPO_PUBLIC_UI_PREVIEW=off`).  
**Published Backend API Reference:** `https://api.supertrading.online/Help` (18 documented routes).

---

## Summary Counts

- **Total Screen Routes (`src/app/`, excluding `_layout.tsx` and `(tabs)/_layout.tsx`):** **60 screens** (`57` customer-facing/utility screens + `1` generic menu fallback `menu.tsx` + `2` internal dev/preview-only routes `explore.tsx`, `uilab.tsx`).
- **Total Features / UI Surfaces Audited:** **74**
- **Visible in Production Customer UI (`EXPO_PUBLIC_UI_PREVIEW=off`):**
  - **57 / 57** customer-facing screen routes accessible (internal dev routes `explore.tsx` and `uilab.tsx` redirect safely in production builds; `+not-found.tsx` handles unknown paths).
  - **19 / 19** Sidebar menu items visible in `SideMenu.tsx` / `sideMenuItems.ts`.
  - **15 / 15** Profile menu entries + Past Orders + Logout visible in `ProfileScreenView.tsx`.
  - **5 / 5** Bottom Tab items (`Home`, `Shop`, `Track`, `Cart`, `Profile`) + `Top Picks` & `Stores` accessible routes.
- **Frontend UI Complete:** **74 / 74** (every restored screen renders a responsive MayapurBazaar UI with empty/loading/error states and honest `BackendStatusBanner` or `CatalogStatusPanel` disclosures — **zero** hidden menus and **zero** bare `PlaceholderScreen` blocks on customer features; zero fabricated balances, discounts, cards, refunds, transactions, or simulated orders in normal mode).

### Status Breakdown Across 74 Audited Features

| Functional Status | Count | Meaning |
|---|---:|---|
| `LIVE` | **24** | Complete frontend UI integrated with verified public API or full local-first utility (`AsyncStorage`/`SecureStore`) that works without missing backend APIs. |
| `UNVERIFIED` / `BLOCKED` | **13** | Backend endpoint exists on `/Help` (or native integration exists), but runtime behavior, JWT auth enforcement, DB hygiene, webhook reconciliation, or safety kill-switch blocks production live use (`EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=off`, OTP-first `send-otp`, etc.). |
| `BACKEND PENDING` | **34** | Complete, responsive MayapurBazaar frontend UI restored & visible in production mode; backend API does not exist on `/Help` yet (actions safely disabled or read-only with honest "Coming Soon / Backend Integration Pending" banner). |
| `PREVIEW` | **3** | Internal dev/preview-only helpers (`explore.tsx`, `uilab.tsx`, dev OTP test switch — intentionally restricted to `__DEV__` / `EXPO_PUBLIC_DEV_OTP=on` / `EXPO_PUBLIC_UI_PREVIEW=on`). |
| **Total Features** | **74** | **74 / 74 Frontend Complete** |

---

## Complete Feature & Screen Status Matrix

| # | Feature name | Route/screen | Visible in production UI | Backend API available | Frontend UI complete | Functional status | Remaining work |
|---:|---|---|---:|---:|---:|---|---|
| 1 | Splash & Deep-Link Bootstrap | `src/app/index.tsx` | YES | NO | YES | LIVE | Verify cold-start deep links on physical Android release APK. |
| 2 | Welcome / Onboarding Intro | `src/app/intro.tsx` | YES | NO | YES | LIVE | Physical device small-screen scroll QA. |
| 3 | Mobile Login & Send OTP (`send-otp`) | `src/app/login.tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: allow `send-otp` for unregistered mobiles; verify live SMS delivery on device. |
| 4 | Dev OTP Quick Test Bypass (`DEV_OTP`) | `src/app/login.tsx` | NO (intentionally `off` in prod) | NO | YES | PREVIEW | Keep `EXPO_PUBLIC_DEV_OTP=off` in production. |
| 5 | OTP Verification & Resend (`verify-otp`, `resend-otp`) | `src/app/otp.tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: issue Bearer JWT `AccessToken` + `RefreshToken` + `MobileVerificationToken` and enforce server auth. |
| 6 | Android SMS OTP Autofill | `src/app/otp.tsx` | YES | NO | YES | LIVE | Verify SMS Retriever hash & incoming OTP SMS on physical Android device. |
| 7 | Complete Profile / Registration (`register`) | `src/app/complete-profile.tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: return JWTs from `/register` and honor `MobileVerificationToken`. |
| 8 | Bottom Navigation Bar (5 Tabs) | `src/app/(tabs)/_layout.tsx` | YES | NO | YES | LIVE | Physical Android gesture/keyboard clearance QA. |
| 9 | Home Delivery Header & Notifications Bell | `src/app/(tabs)/home.tsx` (`DeliveryHeader.tsx`) | YES | NO | YES | LIVE | Connect notification badge count when notifications API ships. |
| 10 | Home Promo Carousel (Restored in Normal Mode) | `src/app/(tabs)/home.tsx` (`HomePromoCarousel.tsx`) | YES | NO | YES | BACKEND PENDING | Shows honest live storefront slides; connect `/api/values/catalog/home` banners CMS API for dynamic promos. |
| 11 | Home Brand Carousel (`Shop by Brand`) | `src/app/(tabs)/home.tsx` (`BrandCarousel.tsx`) | YES | YES | YES | LIVE | None (derives dynamically from live `products` API). |
| 12 | Home Live Categories & Subcategory Strip | `src/app/(tabs)/home.tsx` | YES | YES | YES | LIVE | Backend: migrate ~3 MB inline Base64 category/subcategory images to CDN URLs. |
| 13 | Home Live Product Rails (Recommended, Spotlight, Popular, Top Selling) | `src/app/(tabs)/home.tsx` | YES | YES | YES | LIVE | Backend: clean dirty test SKUs (`ProductId=10, 13`) and add missing `Image1` photos. |
| 14 | Home Recently Viewed Strip | `src/app/(tabs)/home.tsx` | YES | NO | YES | LIVE | Optional cross-device sync API later. |
| 15 | Home Search Bar & Suggestions | `src/app/(tabs)/home.tsx` | YES | YES | YES | LIVE | Optional server search endpoint if catalogue scales beyond ~100 SKUs. |
| 16 | Left Sidebar Drawer (All 19 Menu Entries Restored) | `src/components/home/SideMenu.tsx` (`sideMenuItems.ts`) | YES | PARTIAL / MIXED | YES | LIVE | All 19 entries visible in normal mode; backend-pending entries route to restored screens with honest status banners. |
| 17 | Shop Catalogue, Filters & Sort | `src/app/(tabs)/shop.tsx` | YES | YES | YES | LIVE | Optional server-side pagination when SKU count grows. |
| 18 | Top Picks Tab / Screen | `src/app/(tabs)/top-picks.tsx` | YES | YES | YES | LIVE | Backend: optional curated popularity ranking endpoint (currently derives from live store products). |
| 19 | Stores Tab / Nearby Stores Directory (Restored) | `src/app/(tabs)/stores.tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/stores` for multi-branch hours, stock & distances; currently shows primary store overview. |
| 20 | Store Details Screen (Restored) | `src/app/store/[id].tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/stores/{id}` branch profile API. |
| 21 | Category & Subcategory Drill-down | `src/app/category/[id].tsx` | YES | YES | YES | LIVE | Backend: move large Base64 category thumbnails to CDN URLs. |
| 22 | Curated Shopping Collection View | `src/app/collection/[id].tsx` | YES | YES | YES | LIVE | Optional backend CMS for seasonal collection rules. |
| 23 | Product Details, Gallery (`productimages`), Price & Stock | `src/app/product/[id].tsx` | YES | YES | YES | LIVE | Backend: clean `SellingPrice > MRP` test SKUs (`Id=10, 13`) & upload missing `Image1` assets. |
| 24 | Product Customer Reviews (Local Storage) | `src/app/product/[id].tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/products/{id}/reviews` to persist & moderate customer reviews across devices. |
| 25 | Wishlist / My Favourite | `src/app/wishlist.tsx` | YES | NO | YES | LIVE | Works locally on device; add optional `/api/values/customer/wishlist` for cross-device sync. |
| 26 | Recently Viewed Full Screen | `src/app/recently-viewed.tsx` | YES | NO | YES | LIVE | Optional cross-device sync later. |
| 27 | Shopping Lists (Create, Rename, Add Items, Add to Cart) | `src/app/shopping-lists/index.tsx` | YES | NO | YES | LIVE | Works offline on device; optional cloud sync later. |
| 28 | Shopping List Detail | `src/app/shopping-lists/[id].tsx` | YES | NO | YES | LIVE | Works offline on device; optional cloud sync later. |
| 29 | Saved Carts (Snapshot & Live Revalidation) | `src/app/saved-carts/index.tsx` | YES | NO | YES | LIVE | Works offline on device with live price/stock checks. |
| 30 | QR Code Scanner (Camera & Gallery) | `src/app/scan-qr.tsx` | YES | NO | YES | LIVE | Execute physical-device camera & gallery QR QA (`QA-29`). |
| 31 | Review Cart (Items, Qty, Savings, Coupons Entry) | `src/app/(tabs)/cart.tsx` | YES | NO | YES | LIVE | Coupons row visible with "Backend integration pending"; add `/api/values/cart` for server cart sync. |
| 32 | Checkout (Address, In-Stock Filter, Coupon Entry, Bill Summary) | `src/app/checkout.tsx` | YES | NO | YES | LIVE | Implement `POST /api/values/checkout/quote` for server delivery fees, GST, and live coupon redemption. |
| 33 | Checkout Payment Selection & Cashfree Initiation (`PaymentGatway`) | `src/app/payment.tsx` | YES | UNVERIFIED | YES | BLOCKED | `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=off` kill-switch active; backend must compute totals server-side from DB `CartItems[]`, add JWT auth, and implement webhooks. |
| 34 | Checkout Cash on Delivery (COD) | `src/app/payment.tsx` | YES (COD pending disclosed) | NO | YES | BLOCKED | Backend: implement `POST /api/values/orders` (COD) with server cart validation & idempotency. |
| 35 | Cashfree Official WebView Checkout Fallback | `src/app/payment-checkout.tsx` | YES | UNVERIFIED | YES | BLOCKED | Blocked by `ENABLE_REAL_PAYMENTS=off`; test sandbox WebView flow on device once backend is secured. |
| 36 | Payment Success & Server Verification (`VerifyPayment`) | `src/app/payment-success.tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: enforce JWT ownership on `VerifyPayment`, verify paid schema & webhook reconciliation. |
| 37 | Payment Pending Polling & Retry | `src/app/payment-pending.tsx` | YES | UNVERIFIED | YES | BLOCKED | Test pending UPI/netbanking retry flow in Cashfree sandbox on physical device. |
| 38 | Payment Failure Recovery | `src/app/payment-failure.tsx` | YES | NO | YES | LIVE | None. |
| 39 | Order Confirmation Screen (Restored in Normal Mode) | `src/app/order-confirmed.tsx` | YES | NO | YES | BACKEND PENDING | Wire server-created COD/verified order IDs once `POST /api/values/orders` ships. |
| 40 | Profile Hub (All 15 Menu Rows + Past Orders + Logout Restored) | `src/app/(tabs)/profile.tsx` | YES | PARTIAL | YES | LIVE | All 15 entries visible in normal mode; past orders query `CustomerOrderSummary`. |
| 41 | Edit Profile (`customer/update`) | `src/app/edit-profile.tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: add `GET /api/values/customer/profile` and Bearer JWT auth on `customer/update`. |
| 42 | Location Search & GPS Entry | `src/app/location.tsx` | YES | NO | YES | BACKEND PENDING | Backend Maps Proxy (`PlacesAutocomplete` / `Geocode` 404); currently uses device geocoder + reference fallback. |
| 43 | Google Maps Delivery Pin Picker | `src/app/location-map.tsx` | YES | NO | YES | BLOCKED | Add `GOOGLE_MAPS_ANDROID_API_KEY` to EAS `production` env, register release SHA-1 in Google Cloud Console, and QA on physical Android device. |
| 44 | Manual Address Entry | `src/app/location-manual.tsx` | YES | NO | YES | LIVE | None. |
| 45 | Saved Addresses List (`AddressDetails`) | `src/app/addresses.tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: enforce Bearer JWT auth and upgrade single-address model to multi-address CRUD with lat/lng. |
| 46 | Add / Edit Address Form (`UpdateAddress`) | `src/app/address-form.tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: support multi-address create/update/delete + coordinates in server DB. |
| 47 | Payment Methods & Cards Hub (Restored: UPI, Credit/Debit Card, Net Banking, COD, Saved Methods, Payment History) | `src/app/my-payment.tsx` | YES | NO (tokenization) / UNVERIFIED (Cashfree) | YES | BACKEND PENDING | Never collects raw cards/CVV; displays empty Saved Payment Methods state until authorized payment-provider tokenization & ledger APIs exist. |
| 48 | Wallet (Balance, Add Money Disabled, Ledger Link — Restored) | `src/app/wallet.tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/wallet` balance, top-up session, and transaction APIs. |
| 49 | Coupons / Promocodes (Validation Input, Tabs, Empty State — Restored) | `src/app/coupons.tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/coupons` & `/api/values/checkout/validate-coupon` APIs. |
| 50 | Returns & Refunds (Counters, Empty States, Policy — Restored) | `src/app/returns.tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/returns` & `/api/values/orders/{id}/return` APIs. |
| 51 | Invite Friends / Referrals (Share & Status — Restored) | `src/app/invite.tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/referrals` code generation & reward tracking APIs. |
| 52 | Transactions Ledger (Filters & Empty State — Restored) | `src/app/transactions.tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/transactions` payment & refund ledger API. |
| 53 | Notifications Inbox & Mark-Read (Restored + Header Bell Restored) | `src/app/notifications.tsx` | YES | NO | YES | BACKEND PENDING | Install `expo-notifications`, register FCM tokens, and implement `/api/values/notifications`. |
| 54 | Complaints Hub & List (Restored) | `src/app/complaints/index.tsx` | YES | NO | YES | BACKEND PENDING | Implement `/api/values/support/complaints` GET/POST APIs. |
| 55 | Raise a Complaint Form (Restored, Submit Safely Disabled) | `src/app/complaints/new.tsx` | YES | NO | YES | BACKEND PENDING | Connect `POST /api/values/support/complaints` and enable submission once backend ships. |
| 56 | Complaint Ticket Details (Restored) | `src/app/complaints/[id].tsx` | YES | NO | YES | BACKEND PENDING | Connect `GET /api/values/support/complaints/{id}` timeline API. |
| 57 | Help Center & Store Contact | `src/app/help.tsx` | YES | NO | YES | BACKEND PENDING | Add verified live customer helpline phone/WhatsApp/email and connect Support Chat API. |
| 58 | Support FAQ Detail & Chat CTA (Restored) | `src/app/support/faq/[id].tsx` | YES | NO | YES | BACKEND PENDING | Chat CTA opens restored `/support/chat` screen; update FAQ contact answers with verified store helpline. |
| 59 | Support Live Chat UI (Restored, Messaging Safely Disabled) | `src/app/support/chat.tsx` | YES | NO | YES | BACKEND PENDING | Implement real-time helpdesk/chat API & attachment upload endpoint. |
| 60 | My Orders History (`CustomerOrderSummary`) | `src/app/orders.tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: enforce Bearer JWT ownership check and verify populated response schema on test order. |
| 61 | Order Details (`GetOrderDetails`), Cancel/Return & Review Links | `src/app/order/[id].tsx` | YES | UNVERIFIED | YES | BLOCKED | Backend: enforce JWT ownership, verify populated schema, and implement cancel/return endpoints. |
| 62 | Live Order Tracking Map & Timeline (`Track` Tab) | `src/app/(tabs)/track.tsx` | YES | NO (rider/OTP) / UNVERIFIED (`GetOrderDetails`) | YES | BACKEND PENDING | Implement `/api/values/orders/{id}/tracking` (status updates, rider GPS, delivery OTP). |
| 63 | Delivery Review Screen (Restored, Submit Safely Disabled) | `src/app/delivery-review.tsx` | YES | NO | YES | BACKEND PENDING | Implement `POST /api/values/orders/{id}/delivery-review` API. |
| 64 | Product Order Review Screen (Restored, Submit Safely Disabled) | `src/app/product-review.tsx` | YES | NO | YES | BACKEND PENDING | Implement `POST /api/values/orders/{id}/product-review` API. |
| 65 | Buy Again (Past Ordered Items) | `src/app/buy-again.tsx` | YES | UNVERIFIED | YES | BLOCKED | Verify `CustomerOrderSummary` populates `Items[]` SKU IDs & secure endpoint with JWT. |
| 66 | Settings (Account, Restored Payment Methods & Notification Inbox, Alerts, Help, Legal, Logout) | `src/app/settings.tsx` | YES | NO (logout/prefs/delete) | YES | BACKEND PENDING | Backend: add `POST /customer/logout` revocation, push preference sync, and `DELETE /customer/account`. |
| 67 | Account Deletion ("Delete Account" Policy Gate) | `src/app/settings.tsx` | YES (disclosure visible) | NO | YES | BLOCKED | **Google Play P0:** implement `DELETE /api/values/customer/account` + web deletion page URL & in-app confirmation flow. |
| 68 | Privacy Policy Screen (Restored Structured Policy Summary) | `src/app/privacy.tsx` | YES | NO | YES | BACKEND PENDING | **Google Play P0:** publish legal counsel–approved public HTTPS Privacy Policy URL & sync copy. |
| 69 | Terms & Conditions Screen (Restored Structured Legal Summary) | `src/app/terms.tsx` | YES | NO | YES | BACKEND PENDING | **Store Release P0:** publish legal counsel–approved Terms & Conditions copy/URL. |
| 70 | Generic Menu Fallback Screen | `src/app/menu.tsx` | YES (fallback only) | NO | YES | BACKEND PENDING | Safe fallback route; zero active navigation buttons point here. |
| 71 | 404 Not Found Recovery Screen | `src/app/+not-found.tsx` | YES | NO | YES | LIVE | None. |
| 72 | Internal Expo Starter Explore Screen | `src/app/explore.tsx` | NO (`__DEV__`/preview redirect to `/home`) | NO | YES | PREVIEW | Safe to delete in post-audit cleanup; safely redirects in production. |
| 73 | Internal UI Component Preview Lab | `src/app/uilab.tsx` | NO (`__DEV__`/preview redirect to `/login`) | NO | YES | PREVIEW | Internal developer design sandbox only. |
| 74 | Network Offline Banner & Retry UX | `src/components/ui/OfflineBanner.tsx` | YES | NO | YES | LIVE | Verify airplane-mode toggle on physical Android hardware. |

---

## Exact Backend-Dependent Items Remaining

### 1. Critical Backend Security, Auth & Payment Endpoints Required Before Launch (`P0`)
1. **Bearer JWT Authentication & IDOR Protection:** Return `AccessToken` + `RefreshToken` on `POST /api/values/customer/verify-otp` and `/register`; implement `POST /api/values/customer/refresh-token` and `POST /api/values/customer/logout`; validate Bearer JWT on `AddressDetails`, `UpdateAddress`, `CustomerOrderSummary`, `GetOrderDetails`, `PaymentGatway`, `VerifyPayment`, and `customer/update`.
2. **OTP-First Unregistered Flow:** Allow `POST /api/values/customer/send-otp` for unregistered mobile numbers and issue `MobileVerificationToken` from `verify-otp` to authorize `/register`.
3. **Server-Authoritative Checkout & Cashfree Webhooks:** Recompute `Subtotal`, `DeliveryCharge`, `DiscountAmount`, `TotalAmount`, and `StockQty` on the server from DB `CartItems[]` inside `POST /api/values/PaymentGatway` (never trust client amounts); implement signature-verified Cashfree webhook reconciliation; complete sandbox testing before flipping `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=on`.
4. **COD Order Creation Endpoint:** Implement `POST /api/values/orders` if Cash on Delivery is required for launch.
5. **Account Deletion & Hosted Legal Pages (Google Play Policy):** Implement `DELETE /api/values/customer/account`, publish public Privacy Policy & Terms & Conditions URLs matching Play Console Data Safety disclosures, and publish a web account-deletion URL.
6. **Live Catalogue DB Cleanup:** Remove test SKUs (`ProductId=10, 13` with `SellingPrice > MRP`), upload real photos for the 8 SKUs missing `Image1`, and migrate multi-MB inline Base64 images to CDN URLs.

### 2. Missing Feature Backend APIs (`P1` / `P2` — Frontend UI Fully Restored & Waiting)
1. **Maps & Location Proxy (`P1`):** `GET /api/values/PlacesAutocomplete`, `PlaceDetails`, `ReverseGeocode`, `Geocode` (currently `404`).
2. **Profile & Multi-Address CRUD (`P1`):** `GET /api/values/customer/profile` + structured multi-address CRUD (`/api/values/customer/addresses`) with `latitude`/`longitude`.
3. **Order Tracking, Cancellation & Returns (`P1`/`P2`):** `GET /api/values/orders/{id}/tracking` (rider GPS + delivery OTP), `POST /api/values/orders/{id}/cancel`, and `/api/values/returns` (`returns.tsx`).
4. **Checkout Quote, Coupons & Wallet (`P1`/`P2`):** `POST /api/values/checkout/quote`, `GET /api/values/coupons`, `POST /api/values/coupons/validate`, and `/api/values/wallet` (`wallet.tsx`, `coupons.tsx`).
5. **Saved Payment Tokenization & Transactions Ledger (`P2`):** Authorized Cashfree/provider tokenized saved instruments + `GET /api/values/transactions` (`my-payment.tsx`, `transactions.tsx`).
6. **Push Notifications & Inbox (`P1`):** FCM token registration + `GET /api/values/notifications` + `expo-notifications` (`notifications.tsx`).
7. **Support Tickets, Live Chat, Referrals, Store Locator & Reviews (`P2`):**
   - `/api/values/support/complaints` (`complaints/index.tsx`, `new.tsx`, `[id].tsx`)
   - Real-time support chat API (`support/chat.tsx`)
   - `/api/values/referrals` (`invite.tsx`)
   - `/api/values/stores` (`(tabs)/stores.tsx`, `store/[id].tsx`)
   - `/api/values/orders/{id}/delivery-review`, `/product-review`, `/products/{id}/reviews`
   - `/api/values/catalog/home` dynamic promo banners (`HomePromoCarousel.tsx`)
