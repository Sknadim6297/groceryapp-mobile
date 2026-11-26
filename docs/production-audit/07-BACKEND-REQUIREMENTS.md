# 07 — Backend Requirements (`https://api.supertrading.online`)

**Audit Date:** 2026-11-20  
**Reference Contract:** Aligns with `/Help`, `docs/api-requirements/FINALIZED_P0_BACKEND_CONTRACT.md`, and `docs/maps-proxy-contract.md` under ASP.NET `/api/values/...`.  
**Epistemic Rule:** Documenting an endpoint on `/Help` does **not** verify its runtime business logic, response schema, or security.

---

## 1. Classification of All Backend Requirements

### Category A — API Already Exists, Frontend Was Not Integrated *(Resolved in Frontend Today)*
- `GET /api/values/CustomerOrderSummary?customer_id=&mobile=` -> Now integrated in `src/services/ordersApi.ts`, `src/app/orders.tsx`, `src/components/profile/ProfileScreenView.tsx`, and `src/app/buy-again.tsx`.
- `GET /api/values/GetOrderDetails?order_id=` -> Now integrated in `src/services/ordersApi.ts`, `src/app/order/[id].tsx`, and `src/components/track/OrderTrackingScreen.tsx`.
*(Remaining items for these two endpoints fall under Category B and Category D below.)*

---

### Category B — API Exists on `/Help`, Backend Behavior Needs Runtime Verification
1. **`POST /api/values/PaymentGatway`:**
   - `/Help` documents `CashfreePaymentRequest` (`CustomerId`, `CustomerName`, `CustomerPhone`, `CustomerEmail`, `PaymentMode`, `Currency`, `Subtotal`, `DeliveryCharge`, `DiscountAmount`, `TotalAmount`, `DeliveryAddress`, `CartItems[]`) with *"Sample not available"* for the response.
   - Needs verification in staging/sandbox: does the controller accept the full `CashfreePaymentRequest` DTO, validate DB product prices/stock from `CartItems[]`, persist an order + line items in the DB, and return `{ Status: "Success", OrderId, PaymentSessionId, OrderAmount, Currency }`?
2. **`GET /api/values/VerifyPayment?order_id=`:**
   - Invalid probe returned `HTTP 200` `{"Status":"Failed","Message":"Payment verification failed."}`; response sample absent on `/Help`.
   - Needs verification on a real sandbox transaction: exact paid response keys (`PaymentStatus`, `OrderAmount`, `Currency`), whether it queries Cashfree Orders API live, and whether it updates the order DB status idempotently.
3. **`GET /api/values/CustomerOrderSummary` & `GET /api/values/GetOrderDetails`:**
   - Nonexistent-ID probes returned `HTTP 200` `{"Status":"Failed","Message":"Unable to retrieve customer order history."}` and `{"Status":"Failed","Message":"Order not found."}`; response samples absent on `/Help`.
   - Needs verification against a real test account with orders: exact JSON property names (`Orders[]` vs `Data[]`, `Items[]`/`CartItems[]`, `DeliveryAddress`, line `UnitPrice`/`TotalPrice`, `OrderStatus` strings) and confirmation that `PaymentGatway` orders populate here.
4. **`GET /api/values/AddressDetails` & `POST /api/values/UpdateAddress`:**
   - `UpdateAddress` body documented only as `Collection of Object` on `/Help`; `AddressDetails` wraps `Customer.HomeAddress` / `BillingAddress` (without IDs or coordinates).
   - Needs write verification with a dedicated test user to confirm exact `UpdateAddress` request/response keys and round-trip persistence.
5. **`POST /api/values/customer/send-otp`, `resend-otp`, `verify-otp`, `register`, `update`:**
   - Must verify OTP-first support for **unregistered** mobile numbers on `send-otp` (currently blocks with `"Customer is not registered"`), verify `MobileVerificationToken` handoff into `/register`, and verify real SMS delivery & `customer/update` DB persistence. *(Note: `/api/values/customer/otp` is also listed on `/Help` — confirm whether deprecated or alias for `send-otp`.)*
6. **`GET /api/values/products`, `categories`, `subcategories`, `productimages`:**
   - Live HTTP `200 OK` verified, **but** live catalogue DB contains test SKUs (`ProductId=10, 13` with `SellingPrice > MRP`), 8/13 items lack `Image1`, and multi-MB Base64 images bloat responses (~6.08 MB / ~5.45 MB / ~4.28 MB). Store ops/backend must clean test data and migrate images to CDN URLs.

---

### Category C — API Is Genuinely Missing (Not on `/Help` / Confirmed 404)
1. **Session Lifecycle (P0):** `POST /api/values/customer/refresh-token`, `POST /api/values/customer/logout`
2. **Account Deletion (P0 — Google Play Policy Blocker):** `DELETE /api/values/customer/account` (plus companion web deletion URL)
3. **Server Payment Webhook (P0):** `POST /api/values/CashfreeWebhook` (signature-verified asynchronous payment reconciliation)
4. **COD Order Placement (P0 if COD launches):** `POST /api/values/orders` (`PaymentMethod: "COD"`, idempotency key, DB stock reservation)
5. **Customer Profile Read (P1):** `GET /api/values/customer/profile` (restore Name, Email, DOB after reinstall/device change)
6. **Multi-Address CRUD (P1):** `GET/POST/PUT/DELETE /api/values/customer/addresses` with address IDs, labels, coordinates (`Latitude`/`Longitude`), and default selection
7. **Google Maps Proxy (P1 — Confirmed HTTP 404):** `GET /api/values/PlacesAutocomplete`, `PlaceDetails`, `ReverseGeocode`, `Geocode` (per `docs/maps-proxy-contract.md`)
8. **Checkout Quote, Order Cancel/Return & Live Tracking (P1):** `POST /api/values/checkout/quote`, `GET /api/values/orders/{id}/tracking` (status + delivery OTP + rider info), `POST .../cancel`, `POST .../return`
9. **Push Notifications Device Registration (P1):** `POST /api/values/customer/push-token`
10. **Secondary Post-MVP Modules (P2):** Cart sync, Wishlist sync, Wallet, Coupons, Transactions ledger, Notification inbox, Referrals, Stores locator, Support Chat, Complaints, Product/Delivery Reviews *(hide unimplemented UI links in live builds until shipped)*.

---

### Category D — Backend Security Implementation Requires Changes (P0 Critical)
1. **Unauthenticated Customer / Order / Payment Routes (IDOR Risk):**
   - Safe probes confirmed `VerifyPayment`, `GetOrderDetails`, `CustomerOrderSummary`, and `AddressDetails` return `HTTP 200` without any `Authorization` / JWT token, and `/Help` defines no token/auth headers on `PaymentGatway`, `UpdateAddress`, or `customer/update`.
   - **Required Change:** `verify-otp` and `register` must issue signed short-lived `AccessToken` (JWT) + `RefreshToken`. Every customer, address, order, and payment endpoint must enforce `[Authorize]` Bearer JWT validation and derive `CustomerId` / ownership exclusively from token claims — never trusting `customer_id`, `Mobile`, or `order_id` blindly.
2. **Server-Authoritative Pricing & Stock Authority on `PaymentGatway`:**
   - **Required Change:** Never trust client-supplied `TotalAmount`, `Subtotal`, `DeliveryCharge`, `DiscountAmount`, or `UnitPrice`. Recompute all prices and validate `StockQty` from the DB using `CartItems[]` + authenticated `CustomerId`, generate an idempotent server order before calling Cashfree, and verify `cf_order.order_amount == db_order.TotalAmount` & `order_currency == "INR"` inside both `VerifyPayment` and the Cashfree webhook (`x-webhook-signature`).
3. **OTP Rate-Limiting & Verification Token Binding:**
   - **Required Change:** Enforce per-mobile and per-IP rate limits + short OTP expiry + brute-force attempt lockouts on `send-otp`, `resend-otp`, and `verify-otp`, and issue an unforgeable `MobileVerificationToken` from `verify-otp` before `/register`.
4. **HTTPS, Secrets & Error Redaction:**
   - Ensure Cashfree `X-Client-Secret`, webhook secrets, DB connection strings, and Maps server keys never appear in client payloads or `/Help` error messages (`ExceptionMessage` / stack traces suppressed in production).

---

## 2. Legal, Privacy & Account-Deletion Ownership Breakdown (Business vs Backend vs Frontend)

| Requirement | Business / Legal Input Required | Backend Input Required | Frontend Action (Pending Above Inputs) |
|---|---|---|---|
| **Privacy Policy (`src/app/privacy.tsx` + Play Console URL)** | Legal entity name, registered address, grievance/DPO contact email & phone, retention period, third-party processor disclosures (Cashfree, Google Maps SDK), hosted HTTPS policy URL | Optional CMS endpoint or confirm static legal text matches web URL | Render approved Privacy Policy copy & external link in `src/app/privacy.tsx` |
| **Terms & Conditions (`src/app/terms.tsx`, linked on `login.tsx` & `ReviewCartScreen.tsx`)** | Delivery radius/slots, pricing & stock change terms, order cancellation cutoff (align with *"non-refundable once packed"* copy in `ReviewCartScreen`), refund SLA (Cashfree 5–7 business days), governing jurisdiction | None (unless dynamically served) | Render approved Terms & Conditions in `src/app/terms.tsx` |
| **Account Deletion (`src/app/settings.tsx` + Play Data Safety)** | Confirm statutory invoice/tax retention policy (e.g., GST records kept anonymized) & deletion turnaround SLA | Implement JWT-protected `DELETE /api/values/customer/account` (deletes/anonymizes customer PII, addresses, OTP logs, refresh tokens) + public web deletion request page URL | Add authenticated Delete Account flow + local SecureStore/AsyncStorage wipe in `src/app/settings.tsx` |
| **Support Contact & Play Data Safety (`src/app/help.tsx`)** | Official support phone, WhatsApp, email, business hours; approve Google Play Data Safety answers (Location, Name, Email, Phone, Address, Purchase History, Crash/Device logs) | Optional `/api/values/support/config` or complaints endpoint | Surface real support contact in `src/app/help.tsx` |
