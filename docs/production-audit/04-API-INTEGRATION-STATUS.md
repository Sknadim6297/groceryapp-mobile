# 04 — Real Backend API Integration Status (`https://api.supertrading.online`)

**Audit Date:** 2026-11-20  
**Base URL:** `https://api.supertrading.online`  
**Safety Compliance:** **Read-only GET probes only** were executed during live inspection (using nonexistent probe IDs only — never probing another customer's mobile, customer ID, or order ID). Zero `POST` writes (OTP sends, registrations, address updates, or payment orders) were sent to avoid mutating production records or creating financial orders.

> **Important Epistemic Rule:** A `/Help` endpoint listing or parameter sample **never** proves backend security, authentication enforcement, or runtime business functionality. Endpoints whose write paths or populated payloads were not executed remain unverified on the server side.

---

## 1. Live Endpoints Discovered on `GET /Help` (18 Published Routes)

All currently published endpoints on `https://api.supertrading.online`:

1. `POST /api/values/customer/register`
2. `POST /api/values/customer/update`
3. `POST /api/values/customer/send-otp` (+ `GET` overload listed on `/Help`)
4. `POST /api/values/customer/resend-otp` (+ `GET` overload listed on `/Help`)
5. `POST /api/values/customer/verify-otp`
6. `POST /api/values/customer/otp`
7. `GET /api/values/AddressDetails`
8. `POST /api/values/UpdateAddress`
9. `GET /api/values/products`
10. `GET /api/values/categories`
11. `GET /api/values/subcategories`
12. `GET /api/values/productimages`
13. `POST /api/values/PaymentGatway` *(sic — server spelling preserved in `PAYMENT_API.create`)*
14. `GET /api/values/VerifyPayment`
15. `GET /api/values/CustomerOrderSummary`
16. `GET /api/values/GetOrderDetails`

*(Plus the two GET OTP overloads on `/Help` = 18 entries).*

---

## 2. Endpoint-by-Endpoint Integration Matrix (All 10 Required Fields)

### A. Authentication & Customer Profile APIs

| # | Endpoint & Method | Request Payload | Auth Required | Actual Response Structure | Error Handling | Calling Screen(s) | Screen Uses Real Data? | Reachable? | Fully Working? | Backend Changes Required? |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `POST /api/values/customer/send-otp` | `{ "Mobile": "10-digit" }` | None | Object or 1-item array `{ Status, Message, CustomerId?, Name? }` | `withServerMessage()` maps non-Success & network timeouts | `src/app/login.tsx` | Yes (when `EXPO_PUBLIC_DEV_OTP=off`) | Yes (listed on `/Help`, live POST skipped) | **No** (OTP-first blocked) | **Yes**: allow sending OTP to unregistered mobiles + add rate limiting. |
| 2 | `POST /api/values/customer/resend-otp` | `{ "Mobile": "10-digit" }` | None | `{ Status, Message }` | `withServerMessage()` surfaces rate/network errors | `src/app/otp.tsx` | Yes (when Dev OTP off) | Yes (live POST skipped) | **Partial** | Add explicit resend cooldown/rate limit. |
| 3 | `POST /api/values/customer/verify-otp` | `{ "Mobile", "OTP" }` | None | `{ Status: "Success", Message, CustomerId?, Name?, Mobile? }` — **no JWT** | `interpretCustomerResponse` rejects non-Success & invalid OTP; `temporaryUiLogin` blocks misleading success phrases | `src/app/otp.tsx` | Yes (when Dev OTP off) | Yes (live POST skipped) | **No (Security P0)** | **Yes**: return signed `AccessToken`, `RefreshToken`, `IsRegistered`, `MobileVerificationToken`. |
| 4 | `POST /api/values/customer/register` | `{ Mobile, Name, Email, Address, DOB, Country, State, City, Pincode, MobileVerificationToken? }` | None currently (needs `MobileVerificationToken`) | `{ Status, Message, CustomerId? }` | Handles duplicate mobile (`ALREADY_REGISTERED`) & validation errors | `src/app/complete-profile.tsx` | Yes (when Dev OTP off) | Yes (live POST skipped) | **No** | **Yes**: accept `MobileVerificationToken`, return `AccessToken` + `RefreshToken`, skip redundant OTP. |
| 5 | `POST /api/values/customer/update` | `{ Mobile, Name, Email, Address, DOB, ... }` | **None currently (IDOR risk!)** | `{ Status: "Success", Message }` | Toast + inline form error; `updateCustomer()` confirms `Status: "Success"` & `edit-profile.tsx` syncs `AuthSessionContext` + `CustomerAccountContext` names | `src/app/edit-profile.tsx` | Yes | Yes (live POST skipped) | **Partial** | **Yes**: enforce Bearer JWT (`CustomerId` from token); add companion `GET /api/values/customer/profile`. |

### B. Product Catalogue APIs

| # | Endpoint & Method | Request Payload / Query | Auth Required | Actual Response Structure | Error Handling | Calling Screen(s) | Screen Uses Real Data? | Reachable? | Fully Working? | Backend Changes Required? |
|---|---|---|---|---|---|---|---|---|---|---|
| 6 | `GET /api/values/products?company={id}` | `company=8787888888` | None (Public) | Array / `{ Products: [...] }` (`ProductId`, `ProductName`, `MRP`, `SellingPrice`, `StockQty`, `Image1`, `Brand`, `Category`, `SubCategory`, etc.). Measured ~6.08 MB (13 items). | Timeout/retry + `CatalogStatusPanel` error UI | `home.tsx`, `shop.tsx`, `top-picks.tsx`, `product/[id].tsx`, `collection/[id].tsx`, `cart.tsx`, `checkout.tsx` | **Yes** | **Yes (HTTP 200)** | **Partial** (data hygiene) | **Yes**: delete test SKUs (`Id=10,13` with `SellingPrice > MRP`), replace multi-MB Base64 `Image1` with HTTPS CDN URLs, add pagination. |
| 7 | `GET /api/values/categories?company={id}` | `company=8787888888` | None (Public) | Array of 18 categories (~5.45 MB; `CategoryImage` up to ~3.25 MB Base64). | Defensive image size cap (`normalizeBoundedCategoryImageSource`), soft error banner | `home.tsx`, `shop.tsx`, `category/[id].tsx` | **Yes** | **Yes (HTTP 200)** | **Partial** | **Yes**: serve category images via CDN URLs instead of multi-MB Base64 strings. |
| 8 | `GET /api/values/subcategories?company={categoryName}` | `company={parentCategory}` | None (Public) | Array of subcategories (up to ~4.28 MB per call). | Phase 5 batched concurrency (3 per batch) + timeout guard | `home.tsx` (`HomeSubcategoryStrip`), `category/[id].tsx`, `shop.tsx` | **Yes** | **Yes (HTTP 200)** | **Partial** | **Yes**: move images to CDN URLs and avoid overloading `company` param with category name or formalize `categoryId`. |
| 9 | `GET /api/values/productimages?company={id}&ProductId={pid}` | `company=8787888888&ProductId=...` | None (Public) | `{ Image2, Image3, Image4 }` or array (~945 KB). | Graceful gallery fallback to `Image1` if call fails | `src/app/product/[id].tsx` | **Yes** | **Yes (HTTP 200)** | **Yes (read-only)** | Recommend migrating gallery images to CDN URLs. |

### C. Customer Address APIs

| # | Endpoint & Method | Request Payload / Query | Auth Required | Actual Response Structure | Error Handling | Calling Screen(s) | Screen Uses Real Data? | Reachable? | Fully Working? | Backend Changes Required? |
|---|---|---|---|---|---|---|---|---|---|---|
| 10 | `GET /api/values/AddressDetails?Mobile={mobile}` | `Mobile=10-digit` | **None currently (PII / IDOR risk!)** | Sample not on `/Help`; wraps `Customer` (`HomeAddress`, `BillingAddress`) | Fails safely without crashing; `addresses.tsx` provides pull-to-refresh + remote error Retry banner (`collectRemoteAddresses` parses nested objects, comma-separated strings & parent fields) | `SavedAddressesContext` -> `addresses.tsx`, `checkout.tsx` | **Yes** (parser verified & enhanced) | **Yes (HTTP 200)** | **Partial** | **Yes**: require Bearer JWT; expand from single `HomeAddress` string to multi-address records with IDs, PIN validation & lat/lng. |
| 11 | `POST /api/values/UpdateAddress` | `{ Mobile, HomeAddress, BillingAddress, ... }` | **None currently (IDOR risk!)** | Sample not on `/Help` (`Collection of Object`) | `SavedAddressesContext` awaits sync & exposes `syncNotice` + `address-form.tsx` shows honest local-only vs synced toast | `SavedAddressesContext` -> `address-form.tsx`, `addresses.tsx` | Partial (local address book syncs `HomeAddress` string) | Yes (live POST skipped) | **Partial** | **Yes**: require JWT + multi-address CRUD (`/addresses` POST/PUT/DELETE/default). |

### D. Payment & Order APIs

| # | Endpoint & Method | Request Payload / Query | Auth Required | Actual Response Structure | Error Handling | Calling Screen(s) | Screen Uses Real Data? | Reachable? | Fully Working? | Backend Changes Required? |
|---|---|---|---|---|---|---|---|---|---|---|
| 12 | `POST /api/values/PaymentGatway` | **Aligned `/Help` DTO (`CashfreePaymentRequest`):** `{ CustomerId, CustomerName, CustomerPhone, CustomerEmail, PaymentMode, Currency, Subtotal, DeliveryCharge, DiscountAmount, TotalAmount, DeliveryAddress, CartItems[] }` | **None currently!** | Sample not on `/Help` (expected `{ Status, Message, OrderId, PaymentSessionId, OrderAmount, Currency }`) | Validates `TotalAmount > 0`, `CustomerPhone`, `DeliveryAddress` & `CartItems[]` before POST; aborts if `orderId` or `paymentSessionId` missing; **`LIVE_CASHFREE_CHECKOUT_BLOCKED` blocks production calls while `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=off`** | `src/components/payment/PaymentScreen.tsx` | Yes (DTO aligned; live payments safely locked off) | Yes (live POST skipped) | **Unverified on Backend (P0)** | **Yes (P0)**: enforce JWT, compute `TotalAmount` strictly on server from DB `CartItems[]` prices/stock (ignore client amounts), persist order, verify live sandbox flow. |
| 13 | `GET /api/values/VerifyPayment?order_id={id}` | `order_id=...` | **None currently (probe confirmed HTTP 200 without token!)** | Sample not on `/Help`; nonexistent-ID probe returned `200 OK`: `{"Status":"Failed","Message":"Payment verification failed."}` | Rejects `ACTIVE`/`Failed` (`mapVerifyOutcome`) & amount mismatches (`isVerifiedPaymentAmountAcceptable`) across `PaymentScreen` & `PaymentPendingScreen` | `PaymentScreen.tsx`, `PaymentPendingScreen.tsx`, `CashfreeWebCheckoutScreen.tsx` | **Yes** | **Yes (HTTP 200)** | **Partial** | **Yes**: verify JWT owner matches order, add Cashfree server webhook handler + atomic paid-order confirmation, verify paid response fields. |
| 14 | `GET /api/values/CustomerOrderSummary?customer_id={id}&mobile={mobile}` | `customer_id`, `mobile` | **None currently (probe confirmed HTTP 200 without token!)** | Sample not on `/Help`; nonexistent-ID probe (`__AUDIT_NONEXISTENT__`) returned `200 OK`: `{"Status":"Failed","Message":"Unable to retrieve customer order history."}` | `src/services/ordersApi.ts` handles loading/error/empty UI + pull-to-refresh without inventing orders/items | `orders.tsx`, `ProfileScreenView.tsx`, `buy-again.tsx` | **Yes (integrated)** | **Yes (HTTP 200)** | **Unverified Populated Schema / Auth (P0)** | **Yes (P0)**: require JWT (`CustomerId` from token); verify populated order/item fields & confirm paid orders appear here. |
| 15 | `GET /api/values/GetOrderDetails?order_id={id}` | `order_id` | **None currently (probe confirmed HTTP 200 without token!)** | Sample not on `/Help`; nonexistent-ID probe (`__AUDIT_NONEXISTENT__`) returned `200 OK`: `{"Status":"Failed","Message":"Order not found."}` | `src/services/ordersApi.ts` maps loading/not-found/error states & line prices honestly | `order/[id].tsx`, `OrderTrackingScreen.tsx` | **Yes (integrated)** | **Yes (HTTP 200)** | **Unverified Populated Schema / Auth (P0)** | **Yes (P0)**: require JWT ownership check; verify populated line-item & address response shape. |

### E. Missing / Unreachable Backend Endpoints (Confirmed 404 or Absent from `/Help`)

| Category | Expected Endpoint(s) | Observed Probe / Status | Impact |
|---|---|---|---|
| Maps Proxy | `/api/values/PlacesAutocomplete`, `PlaceDetails`, `ReverseGeocode`, `Geocode` | **HTTP 404 Not Found** (`MAPS_PROXY_AVAILABLE=false`) | No Google Places autocomplete; relies on device geocoder + local reference places. |
| Session & Account Lifecycle | `/customer/refresh-token`, `/customer/logout`, `DELETE /customer/account`, `GET /customer/profile` | **Not on `/Help`** | No JWT expiration/refresh; **no Play-compliant Delete Account API**; profile email/DOB don't sync across devices. |
| Orders / Checkout / Tracking | `POST /orders` (COD), `POST /checkout/quote`, `orders/{id}/cancel`, `orders/{id}/return`, `orders/{id}/tracking` | **Not on `/Help`** | COD disabled; no server coupon/tax calculation; no order cancel/return/refund; no rider tracking or delivery OTP. |
| Secondary Customer APIs | Cart sync, Wishlist sync, Wallet, Coupons, Transactions ledger, Push token registration, Notifications, Referrals, Support Chat, Complaints, Stores, Reviews | **Not on `/Help`** | Gated behind `UI_PREVIEW_MODE` (live app renders honest `PlaceholderScreen`s; local Cart/Wishlist/Lists work offline on device). |
