# Android Physical-Device QA Checklist — MayapurBazaar

**App Package:** `com.groceryapp.mayapurbazaar` (`versionCode: 1`)  
**Target SDK / Framework:** Expo SDK `58.0.26` / React Native `0.88.1`  
**EAS Internal Testing Profile:** `internal-qa` (`eas.json` — `distribution: "internal"`, `developmentClient: false`, `buildType: "apk"`, `environment: "preview"`)  
**Prerequisite Environment for Internal Testing APK:**
- `EXPO_PUBLIC_API_BASE_URL=https://api.supertrading.online`
- `EXPO_PUBLIC_PRODUCTS_COMPANY=8787888888`
- `EXPO_PUBLIC_UI_PREVIEW=off` *(disables simulated COD orders, preview coupons, demo catalog & fake payment success)*
- `EXPO_PUBLIC_DEV_OTP=off` *(disables all development OTP bypasses)*
- `EXPO_PUBLIC_CASHFREE_ENV=sandbox`
- `EXPO_PUBLIC_ENABLE_REAL_PAYMENTS=off` *(keeps real-money production payments locked off)*
- `GOOGLE_MAPS_ANDROID_API_KEY` set for `com.groceryapp.mayapurbazaar` and the APK's signing **SHA-1** (`30:0A:BE:DE:13:65:3E:AE:1B:2A:36:39:F9:D8:12:18:52:5B:07:68` for EAS Build Credentials `otLk7vmlYp`) in Google Cloud Console (**Maps SDK for Android** enabled + billing active)
- **Backend Sandbox Gate:** Before running `QA-21`–`QA-25`, confirm with backend/owner that `https://api.supertrading.online/api/values/PaymentGatway` & `/VerifyPayment` use **Cashfree Sandbox** test credentials and a safe test order flow.

> **Rule:** Every case below requires physical Android hardware (not Emulator / Expo Go) and real visual/log confirmation. **Do NOT mark any item PASS without actual device evidence.** Record **PASS**, **FAIL**, or **BLOCKED (reason)** plus device model, Android OS version, and APK build ID.

---

## 1. Build Integrity, Permissions & App Startup

| ID | Test Case | Steps | Expected Result | Status | Device / Notes |
|---|---|---|---|---|---|
| **QA-01** | Signed build & manifest permissions | Inspect APK/AAB manifest (`aapt2 dump permissions`) & install on physical Android 12–15 phone | `com.groceryapp.mayapurbazaar` installs cleanly; **NO** `RECORD_AUDIO`, `READ_SMS`, `RECEIVE_SMS`, or `READ_PHONE_STATE` permission requested | `[ ]` | |
| **QA-02** | Cold start & onboarding scroll (`intro.tsx`) | Launch cold; test on small-height screen (<= 660dp) and Android Display/Font Size `Large` | Splash animates smoothly to `/intro`; `Get Started` & highlight strip never clip/overflow vertically | `[ ]` | |
| **QA-03** | Edge-to-edge & safe area insets | Inspect headers & bottom CTA bars across `/intro`, `/login`, `/home`, `/cart`, `/checkout`, `/payment`, `/product/[id]` | No overlap with status bar, notch/camera cutout, or Android gesture/3-button navigation bar | `[ ]` | |

---

## 2. Live SMS OTP & Auth Onboarding

| ID | Test Case | Steps | Expected Result | Status | Device / Notes |
|---|---|---|---|---|---|
| **QA-04** | Send OTP (registered mobile) | Enter registered 10-digit Indian mobile on `/login` and tap `Get OTP` | Real SMS arrives within 30s; **no** dev test OTP banner/prefill appears (`EXPO_PUBLIC_DEV_OTP=off`) | `[ ]` | |
| **QA-05** | Android SMS auto-fill (SMS User Consent / Retriever) | Stay on `/otp` when SMS arrives | System SMS consent sheet / retriever parses 6-digit OTP cleanly and fills input without requesting `READ_SMS` permission | `[ ]` | |
| **QA-06** | Resend OTP cooldown & wrong OTP handling | Tap `Resend OTP`; then enter wrong 6-digit code | Resend timer prevents spam; invalid OTP shows clear inline server error without navigating home | `[ ]` | |
| **QA-07** | Verify OTP & Unregistered flow (`/complete-profile`) | Login with **unregistered** 10-digit mobile | `send-otp` succeeds, `verify-otp` issues `MobileVerificationToken` + routes to `/complete-profile`, `register` issues authenticated session | `[ ]` | |
| **QA-08** | Session persistence across app kill | Force-stop app from Android Recents and reopen | Signed-in customer lands directly on `/home` (`authSession` restored from `expo-secure-store`) | `[ ]` | |

---

## 3. GPS & Google Maps (`location.tsx`, `location-map.tsx`, `location-manual.tsx`)

| ID | Test Case | Steps | Expected Result | Status | Device / Notes |
|---|---|---|---|---|---|
| **QA-09** | GPS Precise location permission grant | Tap `Use current location` -> select **Precise** | GPS locks onto actual location; opens `/location-map` centered on coordinates (not `0,0`) | `[ ]` | |
| **QA-10** | Android 12+ Approximate-only rejection | Deny Precise (select **Approximate**) and tap `Use current location` | App rejects ~3km coarse pin, displays precise-location prompt without locking inaccurate pin | `[ ]` | |
| **QA-11** | Location Services off / Permission denied | Disable phone GPS/Location Services; tap `Use current location` | Clean error message shown (`Turn on location services...`); manual entry & search remain usable | `[ ]` | |
| **QA-12** | Google Maps `MapView` tiles & branding | On `/location-map` in signed build | Real Google Maps tiles load (no blank beige grid or `API key not found` error); Google logo visible | `[ ]` | |
| **QA-13** | Pin drag & manual coordinate preservation | Drag pin 100m down street -> confirm address details | Displayed `DeliveryDetailsSheet` saves dragged coordinates (`latitude`/`longitude`), never snapped back by reverse geocode | `[ ]` | |
| **QA-14** | Manual address fallback (`/location-manual`) | Open `/location-manual`, fill address + 6-digit PIN + tap `Continue` | Keyboard never covers inputs/CTA; validates 6-digit PIN; saves address & returns to caller | `[ ]` | |

---

## 4. Saved Addresses (`addresses.tsx`, `address-form.tsx`)

| ID | Test Case | Steps | Expected Result | Status | Device / Notes |
|---|---|---|---|---|---|
| **QA-15** | Hydrate from `AddressDetails` + pull-to-refresh | Open Saved Addresses -> pull down to refresh | Server `HomeAddress`/`BillingAddress` parse cleanly; error banner + Retry appears cleanly offline | `[ ]` | |
| **QA-16** | Add / Edit address & `UpdateAddress` sync | Add/edit address with house, landmark, city, state, 6-digit PIN -> Save | Toast distinguishes `"Address saved."` (synced) vs `"Saved on this device — server sync pending"` if server rejects | `[ ]` | |
| **QA-17** | Select address for Cart / Checkout | Tap address in checkout selection mode | Returns cleanly to Cart / Checkout with updated delivery summary and coordinates | `[ ]` | |

---

## 5. Home, Catalogue, Products, Cart & Checkout (`home.tsx`, `shop.tsx`, `product/[id].tsx`, `cart.tsx`, `checkout.tsx`)

| ID | Test Case | Steps | Expected Result | Status | Device / Notes |
|---|---|---|---|---|---|
| **QA-18A** | Home screen live hydration & banners (`home.tsx`) | Land on `/home` after login; verify delivery header, hero banners, category tiles, product rails, and pull-to-refresh / offline retry | Live catalogue loads from `https://api.supertrading.online` (`company=8787888888`); no preview/demo banner or hardcoded fallback products appear when API fails; SideMenu hides preview-only items | `[ ]` | |
| **QA-18** | Live product images, prices & OOS gating | Browse Shop, Categories, Subcategories, Search, and PDP (`/product/[id]`) | Zero broken/corrupt placeholder cards; gallery `Image1`–`Image4` render cleanly; test SKUs (`SellingPrice > MRP`) absent once backend cleans DB; OOS items cannot be added | `[ ]` | |
| **QA-19** | Cart persistence, quantity steppers & OOS exclusion | Add items, adjust qty (`+`/`-`), force-close & reopen app; test OOS item in cart | Local cart persists per customer; Review Cart hides preview `Apply Coupons` card in live mode (`UI_PREVIEW=off`); OOS items excluded from payable subtotal | `[ ]` | |
| **QA-20** | Checkout bill accuracy & double-tap protection | Tap `Continue to Payment` rapidly twice | Single navigation to `/payment`; zero hardcoded ₹29 demo fee; delivery instructions + `leaveAtDoor` preserved; simulated COD option is absent (`UI_PREVIEW=off`) | `[ ]` | |

---

## 6. Cashfree Sandbox Checkout & Verification (`payment.tsx`, `payment-checkout.tsx`, `payment-pending.tsx`, `payment-success.tsx`, `payment-failure.tsx`)

> **Test only in `EXPO_PUBLIC_CASHFREE_ENV=sandbox` with Cashfree Sandbox test credentials.**

| ID | Test Case | Steps | Expected Result | Status | Device / Notes |
|---|---|---|---|---|---|
| **QA-21** | Cashfree Native Drop SDK launch & UPI/App switch | On `/payment`, tap `Pay Securely` -> pick sandbox UPI/Card/Netbanking | Native Cashfree SDK sheet opens (no crash/ProGuard error); switching to UPI app & returning resumes safely | `[ ]` | |
| **QA-22** | Cashfree sandbox **PAID** outcome | Complete sandbox success test card/UPI | App calls `GET /api/values/VerifyPayment?order_id=...`, verifies `PAID` + matching amount, clears cart, opens `/payment-success` | `[ ]` | |
| **QA-23** | Cashfree sandbox **USER_DROPPED / CANCELLED** | Open Cashfree sheet and press Back / Cancel | Cart is **NOT cleared**; no fake order shown paid; navigates cleanly to `/payment-pending` -> `/payment-failure` | `[ ]` | |
| **QA-24** | Cashfree sandbox **FAILED / EXPIRED** | Trigger sandbox payment failure | Routes to `/payment-failure` with clear retry option; cart remains intact | `[ ]` | |
| **QA-25** | WebView fallback (`/payment-checkout`) | Test in environment without native Cashfree module (or forced fallback) | Cashfree session POST HTML loads inside WebView (`sandbox.cashfree.com`); back press verifies status before abandoning | `[ ]` | |
| **QA-26** | Production safety lock check (`ENABLE_REAL_PAYMENTS=off`) | Install `production` env build (`CASHFREE_ENV=production`, `ENABLE_REAL_PAYMENTS=off`) -> open `/payment` | Banner warns live payments paused; CTA disabled (`Payments Temporarily Disabled`); **zero** `PaymentGatway` network calls fired | `[ ]` | |

---

## 7. Orders, Buy Again & Tracking (`orders.tsx`, `order/[id].tsx`, `buy-again.tsx`, `track.tsx`)

| ID | Test Case | Steps | Expected Result | Status | Device / Notes |
|---|---|---|---|---|---|
| **QA-27** | Orders list (`CustomerOrderSummary`) & pull-to-refresh | Open My Orders after sandbox paid order -> pull down to refresh | Real order appears with server ID, date, status, total; pull-to-refresh updates cleanly | `[ ]` | |
| **QA-28** | Order detail (`GetOrderDetails`) & item navigation | Tap order card -> tap a product line | Line quantities, prices, address, bill total render; tapping item opens `/product/[id]` | `[ ]` | |
| **QA-29** | Buy Again (`buy-again.tsx`) | Open Buy Again from Profile or SideMenu -> tap `+ Add` | Uses live catalog price & stock (never stale historic price); OOS item clearly disabled | `[ ]` | |
| **QA-30** | QR Scanner (`scan-qr.tsx`) | Scan product QR + coupon QR in live mode (`UI_PREVIEW_MODE=off`) | Product QR opens `/product/[id]`; coupon QR does **not** open placeholder `/coupons` screen | `[ ]` | |
