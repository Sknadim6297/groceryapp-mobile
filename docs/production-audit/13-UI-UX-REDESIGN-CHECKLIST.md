# MayapurBazaar UI/UX Redesign — Route Audit & Phased Checklist

**Brand Theme:** Preserved MayapurBazaar Warm Yellow (`#F5D978`, `#F8E6A3`, `#FFF3C9`, `#FFF9E8`), Deep Charcoal (`#111827`), High-Contrast Amber Ink (`#78530A`), Crisp White Card Surfaces (`#FFFFFF`). **No green or violet reference themes.**  
**Global Font:** Google Fonts `DM Sans` (`400`, `500`, `600`, `700`, `800`) via `@expo-google-fonts/dm-sans` + `expo-font`.  
**Icon System:** Unified `lucide-react-native` (`AppIcon` + `iconSizes` presets, `1.85` rounded stroke).

---

## Phase 0 — Shared Design System Foundation (Completed)
- [x] Color tokens refined to low-saturation warm Mayapur yellows + neutral surfaces (`src/constants/theme.ts`)
- [x] DM Sans `400`–`800` loaded globally before app render (`src/app/_layout.tsx`), `Inter` removed (`WelcomeHeadline.tsx`)
- [x] Shared `<AppText>` typography primitive & `typography` tokens (`src/components/ui/AppText.tsx`, `src/constants/theme.ts`)
- [x] Unified Lucide icon mappings & size presets (`src/components/ui/AppIcon.tsx`, `src/components/ui/SoftIcon.tsx`)
- [x] Refined `DiscountOff`, `PrimaryButton`, `SecondaryButton`, `FloatingTabBar`, `HomeCatalogSkeleton`, `ProductCard`

---

## Screen-by-Screen Redesign Sequence (One Screen At A Time)

| Step | Scope | Routes / Files | Status |
| :--- | :--- | :--- | :--- |
| **1** | **Home Screen** | `src/app/(tabs)/home.tsx`, `DeliveryHeader`, `SearchBar`, `HomePromoCarousel`, `HomeCategoryTabs`, `HomeSubcategoryStrip`, `HomeHighlightBanner`, `BrandCarousel`, `ProductSection`, `PopularPicks`, `SectionHeader`, `ProductCard` | **Completed — Awaiting Approval** |
| **2** | **Categories** | `src/app/category/[id].tsx`, `src/components/home/CategoryGrid.tsx`, `src/components/home/CategoryCard.tsx` | Pending Home approval |
| **3** | **Product Listing** | `src/app/(tabs)/shop.tsx`, `src/app/collection/[id].tsx`, `src/components/collection/CategoryShoppingScreen.tsx`, `SortSheet`, `FilterSheet` | Pending |
| **4** | **Product Details** | `src/app/product/[id].tsx`, `src/components/product/*` | Pending |
| **5** | **Cart** | `src/app/(tabs)/cart.tsx`, `src/components/cart/ReviewCartScreen.tsx` | Pending |
| **6** | **Checkout** | `src/app/checkout.tsx`, `src/components/checkout/CheckoutScreen.tsx` | Pending |
| **7** | **Payment Methods & Flow** | `src/app/my-payment.tsx`, `src/app/payment.tsx`, `src/app/payment-checkout.tsx`, `src/app/payment-pending.tsx`, `src/app/payment-success.tsx`, `src/app/payment-failure.tsx` | Pending |
| **8** | **Orders** | `src/app/orders.tsx`, `src/app/order-confirmed.tsx`, `src/app/order/[id].tsx` (detail) | Pending |
| **9** | **Order Tracking** | `src/app/(tabs)/track.tsx`, `src/components/track/*`, `src/app/order/[id].tsx` (timeline) | Pending |
| **10** | **Profile** | `src/app/(tabs)/profile.tsx`, `src/components/profile/ProfileScreenView.tsx`, `src/app/edit-profile.tsx` | Pending |
| **11** | **Sidebar** | `src/components/home/SideMenu.tsx`, `src/app/menu.tsx` | Pending |
| **12** | **Wallet** | `src/app/wallet.tsx` | Pending |
| **13** | **Coupons** | `src/app/coupons.tsx`, `src/components/coupons/CouponTicketCard.tsx` | Pending |
| **14** | **Remaining App Screens** | `returns.tsx`, `transactions.tsx`, `invite.tsx`, `notifications.tsx`, `complaints/*`, `addresses.tsx`, `address-form.tsx`, `wishlist.tsx`, `recently-viewed.tsx`, `buy-again.tsx`, `shopping-lists/*`, `saved-carts/index.tsx`, `scan-qr.tsx`, `(tabs)/stores.tsx`, `store/[id].tsx`, `(tabs)/top-picks.tsx`, `delivery-review.tsx`, `product-review.tsx`, `settings.tsx`, `help.tsx`, `support/faq/[id].tsx`, `support/chat.tsx`, `terms.tsx`, `privacy.tsx`, `explore.tsx`, `uilab.tsx`, `+not-found.tsx` | Pending |
| **15** | **Splash, Onboarding, Auth & Location** | `index.tsx`, `intro.tsx`, `login.tsx`, `otp.tsx`, `complete-profile.tsx`, `location.tsx`, `location-map.tsx`, `location-manual.tsx` | Pending (Later Approved Phase) |

---

## Complete Route Inventory (All 60 Routes Audited)
1. `/` (`src/app/index.tsx`) — Splash / Boot router
2. `/intro` (`src/app/intro.tsx`) — Onboarding
3. `/login` (`src/app/login.tsx`) — Mobile login
4. `/otp` (`src/app/otp.tsx`) — OTP verification
5. `/complete-profile` (`src/app/complete-profile.tsx`) — Registration profile completion
6. `/location` (`src/app/location.tsx`) — Delivery location search
7. `/location-map` (`src/app/location-map.tsx`) — Map pin selector
8. `/location-manual` (`src/app/location-manual.tsx`) — Manual address entry
9. `/(tabs)/home` (`src/app/(tabs)/home.tsx`) — **Home Screen (Redesigned)**
10. `/(tabs)/shop` (`src/app/(tabs)/shop.tsx`) — Shop / Catalog browser
11. `/(tabs)/track` (`src/app/(tabs)/track.tsx`) — Active order tracking tab
12. `/(tabs)/cart` (`src/app/(tabs)/cart.tsx`) — Shopping cart tab
13. `/(tabs)/profile` (`src/app/(tabs)/profile.tsx`) — Customer profile tab
14. `/(tabs)/stores` (`src/app/(tabs)/stores.tsx`) — Stores directory (hidden tab)
15. `/(tabs)/top-picks` (`src/app/(tabs)/top-picks.tsx`) — Top picks (hidden tab)
16. `/category/[id]` (`src/app/category/[id].tsx`) — Category detail & subcategories
17. `/collection/[id]` (`src/app/collection/[id].tsx`) — Curated collection listing
18. `/product/[id]` (`src/app/product/[id].tsx`) — Product details
19. `/checkout` (`src/app/checkout.tsx`) — Checkout summary & place order
20. `/payment` (`src/app/payment.tsx`) — Checkout payment method selection
21. `/payment-checkout` (`src/app/payment-checkout.tsx`) — Gateway payment session
22. `/payment-pending` (`src/app/payment-pending.tsx`) — Payment verification wait
23. `/payment-success` (`src/app/payment-success.tsx`) — Payment confirmation
24. `/payment-failure` (`src/app/payment-failure.tsx`) — Payment retry/failure
25. `/my-payment` (`src/app/my-payment.tsx`) — Saved & supported payment methods
26. `/orders` (`src/app/orders.tsx`) — Order history
27. `/order/[id]` (`src/app/order/[id].tsx`) — Order detail & live tracking
28. `/order-confirmed` (`src/app/order-confirmed.tsx`) — Order placed confirmation
29. `/delivery-review` (`src/app/delivery-review.tsx`) — Rate delivery experience
30. `/product-review` (`src/app/product-review.tsx`) — Rate ordered products
31. `/wallet` (`src/app/wallet.tsx`) — Wallet (honest coming-soon/empty state)
32. `/coupons` (`src/app/coupons.tsx`) — Promocodes & coupons
33. `/returns` (`src/app/returns.tsx`) — Returns & refunds
34. `/transactions` (`src/app/transactions.tsx`) — Payment & refund transactions
35. `/invite` (`src/app/invite.tsx`) — Invite friends / referral
36. `/notifications` (`src/app/notifications.tsx`) — Notifications inbox
37. `/complaints` (`src/app/complaints/index.tsx`) — Complaints list
38. `/complaints/new` (`src/app/complaints/new.tsx`) — File complaint
39. `/complaints/[id]` (`src/app/complaints/[id].tsx`) — Complaint detail thread
40. `/edit-profile` (`src/app/edit-profile.tsx`) — Edit profile info
41. `/addresses` (`src/app/addresses.tsx`) — Saved addresses
42. `/address-form` (`src/app/address-form.tsx`) — Add/edit address
43. `/wishlist` (`src/app/wishlist.tsx`) — Saved wishlist items
44. `/recently-viewed` (`src/app/recently-viewed.tsx`) — Recently viewed products
45. `/buy-again` (`src/app/buy-again.tsx`) — Reorder past items
46. `/shopping-lists` (`src/app/shopping-lists/index.tsx`) — Custom shopping lists
47. `/shopping-lists/[id]` (`src/app/shopping-lists/[id].tsx`) — Shopping list detail
48. `/saved-carts` (`src/app/saved-carts/index.tsx`) — Saved carts
49. `/scan-qr` (`src/app/scan-qr.tsx`) — QR scanner
50. `/store/[id]` (`src/app/store/[id].tsx`) — Storefront details
51. `/menu` (`src/app/menu.tsx`) — Full-screen menu fallback
52. `/settings` (`src/app/settings.tsx`) — App preferences & settings
53. `/help` (`src/app/help.tsx`) — Help & Support hub
54. `/support/faq/[id]` (`src/app/support/faq/[id].tsx`) — FAQ answer detail
55. `/support/chat` (`src/app/support/chat.tsx`) — Live support chat / tickets
56. `/terms` (`src/app/terms.tsx`) — Terms of service
57. `/privacy` (`src/app/privacy.tsx`) — Privacy policy
58. `/explore` (`src/app/explore.tsx`) — Expo starter utility screen (cleanup/audit in Phase 14)
59. `/uilab` (`src/app/uilab.tsx`) — Design token showcase
60. `/+not-found` (`src/app/+not-found.tsx`) — 404 fallback
