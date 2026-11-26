import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { SoftIcon } from '@/components/ui/SoftIcon';
import { useToast } from '@/components/ui/AppToast';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, radii, shadow, space } from '@/constants/theme';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useMockCart } from '@/context/MockCartContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { useWishlist } from '@/context/WishlistContext';
import {
  computeDemoCouponDiscount,
  DEMO_COUPONS,
  demoCouponById,
  isCouponExpired,
} from '@/data/demoCoupons';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { isProductInStock } from '@/data/resolveWishlistProducts';
import { useResolvedCartLines } from '@/hooks/useResolvedCartLines';
import { locationRoutes } from '@/navigation/locationRoutes';
import { profileRoutes } from '@/navigation/profileRoutes';
import { buildCartBill, formatRupee, type CartLine } from '@/utils/cartBill';
import { isCompleteDeliveryLocation } from '@/utils/deliveryAddress';
import { hapticLight, hapticSelection } from '@/utils/haptics';

type SlotMode = 'now' | 'later';

export function ReviewCartScreen() {
  const insets = useSafeAreaInsets();
  const [slot, setSlot] = useState<SlotMode>('now');
  const { showToast } = useToast();
  const { hydrated: cartHydrated, leaveAtDoor, setQuantity, setLeaveAtDoor, clearBuyNow, clearCart } =
    useMockCart();
  const { lines, known, missing, catalogReady } = useResolvedCartLines();
  const { couponId, setCouponId } = usePreviewSession();
  const { confirmed, beginLocationEdit } = useDeliveryLocation();
  const { isSaved, toggle: toggleWish } = useWishlist();

  const inStockKnown = known.filter((line) => isProductInStock(line.product));
  const outOfStockKnown = known.filter((line) => !isProductInStock(line.product));
  const bill = buildCartBill(
    inStockKnown.map((line) => ({ product: line.product, quantity: line.quantity }) satisfies CartLine),
  );

  const foundCoupon = UI_PREVIEW_MODE ? demoCouponById(couponId) : undefined;
  const coupon = foundCoupon && !isCouponExpired(foundCoupon) ? foundCoupon : undefined;
  const couponOff = coupon ? computeDemoCouponDiscount(coupon, bill.itemTotal) : 0;
  const payable = Math.max(0, bill.subtotal - couponOff);
  const hasComplete = isCompleteDeliveryLocation(confirmed);
  const fullAddress = hasComplete && confirmed ? formatDeliveryAddress(confirmed) : 'Select delivery location';
  const addressShort =
    hasComplete && confirmed
      ? [confirmed.locality, confirmed.city].filter(Boolean).join(', ') || fullAddress
      : 'Add delivery address';

  const offerSuggestions = useMemo(
    () =>
      UI_PREVIEW_MODE
        ? DEMO_COUPONS.filter((row) => !isCouponExpired(row) && row.id !== coupon?.id).slice(0, 1)
        : [],
    [coupon?.id],
  );

  function confirmClearCart() {
    Alert.alert('Clear cart?', 'Remove all items from your cart on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear cart',
        style: 'destructive',
        onPress: () => {
          clearCart();
          clearBuyNow();
        },
      },
    ]);
  }

  function openLocation() {
    beginLocationEdit('change', { returnTo: '/cart' });
    router.push(locationRoutes.search);
  }

  function applyOffer(id: string) {
    if (!UI_PREVIEW_MODE) {
      router.push('/coupons');
      return;
    }
    setCouponId(id);
    showToast('success', 'Offer applied on this device (preview).');
  }

  function removeOffer() {
    setCouponId(null);
    showToast('success', 'Offer removed.');
  }

  function continueCheckout() {
    if (inStockKnown.length === 0) {
      return;
    }
    if (confirmed) {
      clearBuyNow();
      router.push({
        pathname: '/checkout',
        params: { checkoutMode: 'CART_CHECKOUT' },
      });
      return;
    }
    openLocation();
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          style={({ pressed }) => [styles.headerIcon, pressed && styles.pressed]}>
          <AppIcon name="back" color={colors.text} size={22} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Basket. ${addressShort}`}
          onPress={openLocation}
          style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Basket</Text>
          <View style={styles.addressChip}>
            <AppIcon name="mapPin" color={colors.primaryInk} size={12} />
            <Text numberOfLines={1} style={styles.headerSubtitle}>
              {addressShort}
            </Text>
            <AppIcon name="chevronDown" color={colors.textSecondary} size={14} />
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search shop"
          hitSlop={8}
          onPress={() => router.push('/shop')}
          style={({ pressed }) => [styles.headerIcon, pressed && styles.pressed]}>
          <AppIcon name="search" color={colors.text} size={20} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Wishlist"
          hitSlop={8}
          onPress={() => router.push(profileRoutes.wishlist)}
          style={({ pressed }) => [styles.headerIcon, pressed && styles.pressed]}>
          <AppIcon name="heart" color={colors.text} size={20} />
        </Pressable>
      </View>

      {!cartHydrated ? (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.primaryInk} />
          <Text style={styles.emptyTitle}>Loading cart</Text>
          <Text style={styles.emptyCopy}>Restoring items saved on this device…</Text>
        </View>
      ) : lines.length === 0 ? (
        <View style={styles.empty}>
          <SoftIcon name="basket" size={56} />
          <Text style={styles.emptyTitle}>Your basket is empty</Text>
          <Text style={styles.emptyCopy}>Add items from Home or Shop. Your cart stays on this device.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Browse the shop"
            onPress={() => router.push('/shop')}
            style={({ pressed }) => [styles.emptyButton, pressed && styles.pressed]}>
            <Text style={styles.emptyButtonLabel}>Browse shop</Text>
          </Pressable>
        </View>
      ) : !catalogReady && known.length === 0 ? (
        <View style={styles.empty}>
          <SoftIcon name="basket" size={56} />
          <Text style={styles.emptyTitle}>Loading cart</Text>
          <Text style={styles.emptyCopy}>Fetching products from the catalogue…</Text>
        </View>
      ) : (
        <>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            {bill.savings > 0 ? (
              <View style={styles.savings} accessibilityRole="summary">
                <AppIcon name="tag" color={colors.primaryInk} size={16} />
                <Text style={styles.savingsText}>
                  You’re saving {formatRupee(bill.savings)} on this basket
                </Text>
              </View>
            ) : null}

            <View style={styles.slotWrap}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: slot === 'now' }}
                onPress={() => setSlot('now')}
                style={[styles.slot, slot === 'now' && styles.slotOn]}>
                <AppIcon name="bolt" color={slot === 'now' ? colors.ink : colors.textSecondary} size={15} />
                <Text style={[styles.slotLabel, slot === 'now' && styles.slotLabelOn]}>Now · 15 mins</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: slot === 'later' }}
                onPress={() => setSlot('later')}
                style={[styles.slot, slot === 'later' && styles.slotOn]}>
                <AppIcon name="clock" color={slot === 'later' ? colors.ink : colors.textSecondary} size={15} />
                <Text style={[styles.slotLabel, slot === 'later' && styles.slotLabelOn]}>Later · 2 hrs</Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Coupons</Text>
              {coupon ? (
                <View style={styles.offerRow}>
                  <View style={styles.offerIconApplied}>
                    <AppIcon name="check" color={colors.ink} size={14} />
                  </View>
                  <View style={styles.offerCopy}>
                    <Text style={styles.offerTitle}>{coupon.code} applied</Text>
                    <Text style={styles.offerSub}>
                      {couponOff > 0 ? `${formatRupee(couponOff)} saved` : coupon.title}
                    </Text>
                  </View>
                  <Pressable accessibilityRole="button" onPress={removeOffer} hitSlop={8}>
                    <Text style={styles.offerRemove}>Remove</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/coupons')}
                  style={({ pressed }) => [styles.offerRow, pressed && styles.pressed]}>
                  <View style={styles.offerIconTicket}>
                    <AppIcon name="ticket" color={colors.primaryInk} size={16} />
                  </View>
                  <View style={styles.offerCopy}>
                    <Text style={styles.offerTitle}>Apply coupon</Text>
                    <Text style={styles.offerSub}>
                      {UI_PREVIEW_MODE ? 'Preview offers on this device' : 'View available promocodes'}
                    </Text>
                  </View>
                  <AppIcon name="chevron" color={colors.textSecondary} size={16} />
                </Pressable>
              )}
              {offerSuggestions.map((row) => (
                <View key={row.id} style={styles.offerRow}>
                  <View style={styles.offerIconTicket}>
                    <AppIcon name="tag" color={colors.primaryInk} size={16} />
                  </View>
                  <View style={styles.offerCopy}>
                    <Text style={styles.offerExpiry}>{row.expiresAtLabel}</Text>
                    <Text style={styles.offerTitle}>{row.title}</Text>
                    <Text style={styles.offerSub}>{row.detail}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => applyOffer(row.id)}
                    style={({ pressed }) => [styles.applyPill, pressed && styles.pressed]}>
                    <Text style={styles.applyPillLabel}>Apply</Text>
                  </Pressable>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <View style={styles.itemsHead}>
                <Text style={styles.cardTitle}>
                  {slot === 'now' ? 'Delivery in 15 mins' : 'Scheduled · 2 hrs'}
                </Text>
                <Text style={styles.itemsMeta}>
                  {bill.itemCount} {bill.itemCount === 1 ? 'item' : 'items'}
                </Text>
              </View>

              {inStockKnown.map((line) => {
                const saved = isSaved(line.id);
                const showMrp = line.product.compareAt != null && line.product.compareAt > line.product.price;
                return (
                  <View key={line.id} style={styles.item}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${line.product.name}`}
                      onPress={() =>
                        router.push({ pathname: '/product/[id]', params: { id: line.product.id } })
                      }>
                      <CatalogImage
                        source={line.product.image}
                        style={styles.itemImage}
                        label={line.product.name}
                        identityKey={line.product.id}
                      />
                    </Pressable>

                    <View style={styles.itemBody}>
                      <View style={styles.itemTop}>
                        <Text numberOfLines={2} style={styles.itemName}>
                          {line.product.name}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${line.product.name}`}
                          hitSlop={8}
                          onPress={() => setQuantity(line.id, 0)}
                          style={styles.iconBtn}>
                          <AppIcon name="trash" color={colors.textSecondary} size={17} />
                        </Pressable>
                      </View>

                      <Text style={styles.itemUnit}>{line.product.unit || ' '}</Text>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          saved
                            ? `Remove ${line.product.name} from wishlist`
                            : `Move ${line.product.name} to wishlist`
                        }
                        onPress={() => {
                          void hapticSelection();
                          toggleWish(line.id);
                        }}
                        style={styles.wishLink}>
                        <AppIcon
                          name={saved ? 'heartFill' : 'heart'}
                          color={saved ? colors.danger : colors.textSecondary}
                          size={14}
                        />
                        <Text style={styles.wishLinkLabel}>{saved ? 'Saved' : 'Move to wishlist'}</Text>
                      </Pressable>

                      <View style={styles.itemBottom}>
                        <View style={styles.itemPrices}>
                          <Text style={styles.itemPrice}>
                            {formatRupee(line.product.price * line.quantity)}
                          </Text>
                          {showMrp ? (
                            <Text style={styles.itemMrp}>
                              {formatRupee((line.product.compareAt ?? 0) * line.quantity)}
                            </Text>
                          ) : null}
                        </View>

                        <View style={styles.stepper}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Decrease ${line.product.name}`}
                            hitSlop={6}
                            onPress={() => {
                              void hapticLight();
                              setQuantity(line.id, line.quantity - 1);
                            }}
                            style={({ pressed }) => [styles.step, pressed && styles.pressed]}>
                            <AppIcon name="minus" color={colors.text} size={14} />
                          </Pressable>
                          <Text style={styles.stepCount}>{line.quantity}</Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Increase ${line.product.name}`}
                            hitSlop={6}
                            onPress={() => {
                              void hapticLight();
                              setQuantity(line.id, line.quantity + 1);
                            }}
                            style={({ pressed }) => [styles.step, pressed && styles.pressed]}>
                            <AppIcon name="plus" color={colors.text} size={14} />
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}

              {outOfStockKnown.map((line) => (
                <View key={line.id} style={[styles.item, styles.itemMuted]}>
                  <CatalogImage
                    source={line.product.image}
                    style={styles.itemImage}
                    label={line.product.name}
                    identityKey={line.product.id}
                  />
                  <View style={styles.itemBody}>
                    <Text numberOfLines={2} style={styles.itemName}>
                      {line.product.name}
                    </Text>
                    <Text style={styles.offerSub}>Out of stock — not in the subtotal.</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setQuantity(line.id, 0)}
                      style={styles.wishLink}>
                      <Text style={[styles.wishLinkLabel, { color: colors.danger }]}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              ))}

              {missing.map((line) => (
                <View key={line.id} style={styles.item}>
                  <View style={styles.missingImage} />
                  <View style={styles.itemBody}>
                    <Text style={styles.itemName}>Item unavailable</Text>
                    <Text style={styles.offerSub}>Not in the catalogue — not in the total.</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setQuantity(line.id, 0)}
                      style={styles.wishLink}>
                      <Text style={[styles.wishLinkLabel, { color: colors.danger }]}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              ))}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear cart"
                onPress={confirmClearCart}
                style={styles.clearLink}>
                <Text style={styles.clearLinkLabel}>Clear cart</Text>
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: leaveAtDoor }}
              onPress={() => setLeaveAtDoor(!leaveAtDoor)}
              style={styles.doorRow}>
              <View style={styles.offerCopy}>
                <Text style={styles.offerTitle}>Leave at door / gate</Text>
                <Text style={styles.offerSub}>No-contact delivery preference for this order.</Text>
              </View>
              <View style={[styles.checkbox, leaveAtDoor && styles.checkboxOn]}>
                {leaveAtDoor ? <AppIcon name="check" color={colors.ink} size={14} /> : null}
              </View>
            </Pressable>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Bill details</Text>
              <BillRow label="MRP total" value={formatRupee(bill.mrpTotal)} />
              {bill.savings > 0 ? (
                <BillRow label="Product discount" value={`− ${formatRupee(bill.savings)}`} highlight />
              ) : null}
              {couponOff > 0 ? (
                <BillRow
                  label={`Coupon (${coupon?.code ?? 'Offer'})`}
                  value={`− ${formatRupee(couponOff)}`}
                  highlight
                />
              ) : null}
              <BillRow label="Delivery fee" value="₹0" hint="Not a confirmed delivery charge" />
              <View style={styles.subtotal}>
                <Text style={styles.subtotalLabel}>To pay</Text>
                <Text style={styles.subtotalValue}>{formatRupee(payable)}</Text>
              </View>
              <Text style={styles.localNote}>
                Local subtotal uses catalogue prices on this device — not a server-confirmed payable.
              </Text>
            </View>
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${addressShort}. Change address`}
              onPress={openLocation}
              style={styles.footerAddress}>
              <View style={styles.footerAddressIcon}>
                <AppIcon name="homeFocused" color={colors.ink} size={16} />
              </View>
              <View style={styles.footerAddressCopy}>
                <Text style={styles.footerAddressTitle}>
                  {hasComplete && confirmed?.label ? `Deliver to ${confirmed.label}` : 'Delivery address'}
                </Text>
                <Text numberOfLines={1} style={styles.footerAddressLine}>
                  {fullAddress}
                </Text>
              </View>
              <Text style={styles.footerAddressChange}>Change</Text>
            </Pressable>

            {inStockKnown.length === 0 ? (
              <View style={styles.unavailableBlock}>
                <Text style={styles.emptyTitle}>No available items</Text>
                <Text style={styles.emptyCopy}>Remove unavailable products or add in-stock items.</Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={confirmed ? 'Continue to checkout' : 'Add address'}
                onPress={continueCheckout}
                style={({ pressed }) => [styles.cta, pressed && styles.pressed]}>
                <View>
                  <Text style={styles.ctaPay}>{formatRupee(payable)}</Text>
                  <Text style={styles.ctaHint}>TOTAL</Text>
                </View>
                <Text style={styles.ctaLabel}>{confirmed ? 'Continue' : 'Add address'}</Text>
                <AppIcon name="chevron" color={colors.ink} size={18} />
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );
}

function BillRow({
  label,
  value,
  highlight,
  hint,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  hint?: string;
}) {
  return (
    <View
      style={styles.billRow}
      accessibilityLabel={hint ? `${label} ${value}. ${hint}` : `${label} ${value}`}>
      <Text style={styles.billLabel}>{label}</Text>
      <Text style={[styles.billValue, highlight && styles.billHighlight]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingBottom: 10,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
    gap: 2,
  },
  headerIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 4,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.text,
  },
  addressChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  headerSubtitle: {
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 20,
    gap: 12,
  },
  savings: {
    minHeight: 40,
    borderRadius: 12,
    backgroundColor: colors.softYellow,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderWarm,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  savingsText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  slotWrap: {
    flexDirection: 'row',
    gap: 8,
    padding: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  slot: {
    flex: 1,
    minHeight: 40,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  slotOn: {
    backgroundColor: colors.primary,
  },
  slotLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  slotLabelOn: {
    color: colors.ink,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 14,
    gap: 10,
    ...shadow.soft,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  itemsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemsMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  offerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  offerIconApplied: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offerIconTicket: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  offerExpiry: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    lineHeight: 13,
    color: colors.warning,
  },
  offerTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  offerSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  offerRemove: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  applyPill: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyPillLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 15,
    color: colors.primaryInk,
  },
  item: {
    flexDirection: 'row',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  itemMuted: {
    opacity: 0.88,
  },
  itemImage: {
    width: 72,
    height: 72,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
  },
  missingImage: {
    width: 72,
    height: 72,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  itemName: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  iconBtn: {
    width: 30,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemUnit: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  wishLink: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  wishLinkLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  itemBottom: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemPrices: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flexShrink: 1,
  },
  itemPrice: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 18,
    color: colors.text,
  },
  itemMrp: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 15,
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
  /** Matches ProductCard ADD stepper (yellow fill). */
  stepper: {
    minWidth: 92,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'stretch',
    overflow: 'hidden',
  },
  step: {
    flex: 1,
    minWidth: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCount: {
    minWidth: 22,
    textAlign: 'center',
    alignSelf: 'center',
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.text,
    includeFontPadding: false,
  },
  clearLink: {
    alignSelf: 'flex-start',
    paddingTop: 4,
  },
  clearLinkLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 16,
    color: colors.danger,
  },
  doorRow: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...shadow.soft,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  checkboxOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryDark,
  },
  billRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 26,
  },
  billLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  billValue: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  billHighlight: {
    color: colors.primaryInk,
    fontFamily: fonts.semibold,
  },
  subtotal: {
    marginTop: 4,
    borderRadius: 12,
    backgroundColor: colors.cream,
    minHeight: 44,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subtotalLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  subtotalValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
  },
  localNote: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSecondary,
  },
  footer: {
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: space.sm,
    ...shadow.soft,
  },
  footerAddress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 2,
  },
  footerAddressIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerAddressCopy: {
    flex: 1,
    minWidth: 0,
  },
  footerAddressTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.text,
  },
  footerAddressLine: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  footerAddressChange: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  cta: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ctaPay: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.ink,
  },
  ctaHint: {
    fontFamily: fonts.medium,
    fontSize: 10,
    lineHeight: 12,
    color: colors.textOnPrimaryMuted,
    letterSpacing: 0.4,
  },
  ctaLabel: {
    marginLeft: 'auto',
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 18,
    color: colors.ink,
  },
  unavailableBlock: {
    gap: 6,
    paddingVertical: 4,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyTitle: {
    marginTop: 8,
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.text,
    textAlign: 'center',
  },
  emptyCopy: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.ink,
  },
  pressed: {
    opacity: 0.78,
  },
});
