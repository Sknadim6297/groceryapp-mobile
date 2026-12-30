import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckoutPayFooter } from '@/components/checkout/CheckoutPayFooter';
import { CatalogImage } from '@/components/home/CatalogImage';
import {
  CHECKOUT_PAYMENT_METHODS,
  resolveCheckoutPaymentMethodId,
  type CheckoutPaymentMethodId,
} from '@/components/payment/checkoutPaymentMethods';
import { PaymentMethodSelectCard } from '@/components/payment/PaymentMethodSelectCard';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { SoftIcon } from '@/components/ui/SoftIcon';
import { useToast } from '@/components/ui/AppToast';
import {
  CASHFREE_IS_SANDBOX,
  LIVE_CASHFREE_CHECKOUT_BLOCKED,
  LIVE_PAYMENT_BLOCKED_MESSAGE,
} from '@/constants/cashfree';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useEnsureCatalog } from '@/context/CatalogContext';
import { useCoupon } from '@/context/CouponContext';
import { useCustomerProfile } from '@/context/CustomerProfileContext';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useMockCart } from '@/context/MockCartContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { computeDemoCouponDiscount, demoCouponById, isCouponExpired } from '@/data/demoCoupons';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { useCheckoutPlacement } from '@/hooks/useCheckoutPlacement';
import { useCheckoutLines } from '@/hooks/useResolvedCartLines';
import { locationRoutes } from '@/navigation/locationRoutes';
import { clearApiNetworkCooldown } from '@/services/api/http';
import { buildCouponCartLines, listLiveCoupons, type LiveCoupon } from '@/services/couponsApi';
import { canUseDevelopmentHome } from '@/services/devOtp';

import { formatRupee } from '@/utils/cartBill';
import { reviewCartLines, formatAmount } from '@/utils/cartReview';
import { isCompleteDeliveryLocation } from '@/utils/deliveryAddress';
import { buildCheckoutBillForMode } from '@/utils/demoCheckoutBill';
import { clampCartQuantity, notifyStockLimit, requestCartQuantityChange } from '@/utils/cartQuantityPolicy';
import { buildOrderBillRows, orderBillTotalSavings } from '@/utils/orderBillPresentation';
import { resolveProductStock } from '@/utils/productDetailInfo';
import type { DemoCoupon } from '@/types/coupons';

export function CheckoutScreen() {
  const { session, devSession } = useAuthSession();
  return <AccountCheckout key={JSON.stringify([session?.mobile, session?.customerId, devSession?.mobile])} />;
}

function AccountCheckout() {
  useEnsureCatalog();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, homeLayout.maxWidth);
  const { setQuantity, setBuyNowQuantity, isBuyNow, clearBuyNow } = useMockCart();
  const { lines, known, missing, catalogReady } = useCheckoutLines();

  const { confirmed, beginLocationEdit } = useDeliveryLocation();
  const { couponId, setCouponId } = usePreviewSession();
  const { applied, clearCoupon, revalidate, previewCode, applyQuote, toTicket } = useCoupon();
  const { showToast } = useToast();
  const { profile } = useCustomerProfile();
  const { hydrated: authHydrated, session, devSession } = useAuthSession();

  const routeParams = useLocalSearchParams<{
    method?: string | string[];
    instructions?: string | string[];
  }>();
  const initialMethod = resolveCheckoutPaymentMethodId(routeParams.method, 'online');
  const initialInstructions =
    (Array.isArray(routeParams.instructions)
      ? routeParams.instructions[0]
      : routeParams.instructions)?.trim() ?? '';
  const [instructions, setInstructions] = useState(initialInstructions);
  const [methodId, setMethodId] = useState<CheckoutPaymentMethodId>(initialMethod);
  const [liveCoupons, setLiveCoupons] = useState<LiveCoupon[]>([]);
  const [applyingCode, setApplyingCode] = useState<string | null>(null);

  const cartReview = useMemo(() => reviewCartLines(known), [known]);
  const inStockKnown = cartReview.available;
  const outOfStockKnown = cartReview.outOfStock;
  const inStockCount = inStockKnown.length;

  const previewCoupon =
    UI_PREVIEW_MODE && couponId
      ? (() => {
          const found = demoCouponById(couponId);
          return found && !isCouponExpired(found) ? found : undefined;
        })()
      : undefined;

  const billLines = cartReview.billLines;
  const provisional = buildCheckoutBillForMode(billLines, { previewMode: UI_PREVIEW_MODE, discount: 0 });
  const couponOff = UI_PREVIEW_MODE
    ? previewCoupon
      ? computeDemoCouponDiscount(previewCoupon, provisional.itemTotal)
      : 0
    : applied?.discountAmount ?? 0;
  const bill = buildCheckoutBillForMode(billLines, {
    previewMode: UI_PREVIEW_MODE,
    discount: couponOff,
  });
  const couponTitle = UI_PREVIEW_MODE ? previewCoupon?.title : applied?.title;
  const couponCode = UI_PREVIEW_MODE ? previewCoupon?.code : applied?.code;
  const hasCoupon = Boolean(couponCode);

  const cartFingerprint = useMemo(
    () => billLines.map((line) => `${line.product.id}:${line.quantity}:${line.product.price}`).join('|'),
    [billLines],
  );

  useEffect(() => {
    if (UI_PREVIEW_MODE || !applied) return;
    let cancelled = false;
    void (async () => {
      const message = await revalidate(provisional.itemTotal, buildCouponCartLines(billLines));
      if (!cancelled && message) showToast('warning', message);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartFingerprint]);

  const complete = isCompleteDeliveryLocation(confirmed);
  const addressLine = complete && confirmed ? formatDeliveryAddress(confirmed) : null;
  const addressLabel = confirmed?.label?.trim() || 'Address';
  const customerName = profile?.name?.trim() || session?.name?.trim() || 'Guest';
  const customerPhone = profile?.mobile?.trim() || session?.mobile?.trim() || devSession?.mobile?.trim() || null;

  const openAddressFlow = useCallback(() => {
    beginLocationEdit('change', { returnTo: '/checkout' });
    router.push(locationRoutes.search);
  }, [beginLocationEdit]);

  const extraInstructions = instructions.trim().slice(0, 160);
  const { submitting, processingOnline, actionError, setActionError, submitCheckout, method } =
    useCheckoutPlacement({
      methodId,
      bill,
      lines: billLines,
      missingCount: missing.length,
      outOfStockCount: outOfStockKnown.length,
      extraInstructions,
      openAddressFlow,
    });

  const canSubmit =
    inStockCount > 0 &&
    !submitting &&
    !processingOnline &&
    !(complete && method.usesCashfree && LIVE_CASHFREE_CHECKOUT_BLOCKED);

  const ctaLabel = !complete
    ? 'Add address to continue'
    : method.usesCashfree
      ? LIVE_CASHFREE_CHECKOUT_BLOCKED
        ? 'Payments Temporarily Disabled'
        : processingOnline
          ? 'Processing payment…'
          : `Pay ${formatRupee(bill.grandTotal)}`
      : 'Place Order';

  const availableCoupons = useMemo(() => {
    if (UI_PREVIEW_MODE) {
      return [] as DemoCoupon[];
    }
    return liveCoupons
      .filter((row) => row.code.toUpperCase() !== (couponCode ?? '').toUpperCase())
      .slice(0, 3)
      .map(toTicket);
  }, [couponCode, liveCoupons, toTicket]);

  useEffect(() => {
    clearApiNetworkCooldown();
    if (UI_PREVIEW_MODE) return;
    let cancelled = false;
    void (async () => {
      try {
        const rows = await listLiveCoupons();
        if (!cancelled) setLiveCoupons(rows);
      } catch {
        if (!cancelled) setLiveCoupons([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function adjustCheckoutQty(
    lineId: string,
    nextQty: number,
    stock: ReturnType<typeof resolveProductStock>,
  ) {
    if (isBuyNow) {
      if (nextQty <= 0) {
        clearBuyNow();
        return;
      }
      const clamped = clampCartQuantity(nextQty, stock.max);
      if (nextQty > stock.max) {
        notifyStockLimit(showToast, lineId, stock);
      }
      setBuyNowQuantity(clamped);
      return;
    }
    requestCartQuantityChange({
      productId: lineId,
      stock,
      requested: nextQty,
      setQuantity,
      showToast,
    });
  }

  async function applyLiveCoupon(code: string) {
    if (UI_PREVIEW_MODE || applyingCode) return;
    setApplyingCode(code);
    try {
      const result = await previewCode(code, provisional.itemTotal, buildCouponCartLines(billLines));
      if (!result.ok) {
        showToast('warning', result.message);
        return;
      }
      applyQuote(result.quote);
      showToast('success', `${result.quote.code} applied`);
    } finally {
      setApplyingCode(null);
    }
  }

  function onPrimaryPress() {
    if (!complete) {
      openAddressFlow();
      return;
    }
    if (inStockCount === 0 || submitting || processingOnline) return;
    setActionError(null);
    submitCheckout();
  }

  if (authHydrated && focused && !session && !canUseDevelopmentHome(devSession)) {
    return <Redirect href="/login" />;
  }

  return (
    <View style={styles.screen}>
      <AppScreenHeader
        title={isBuyNow ? 'Buy Now' : 'Checkout'}
        fallbackHref={isBuyNow ? '/home' : '/cart'}
        onBack={() => {
          if (isBuyNow) {
            clearBuyNow();
          }
          // Prefer replace — avoids unhandled GO_BACK after payment→checkout redirects.
          router.replace(isBuyNow ? '/home' : '/cart');
        }}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        {lines.length === 0 ? (
          <View style={styles.empty}>
            <SoftIcon name="basket" size={56} />
            <Text style={styles.emptyTitle}>Nothing to checkout</Text>
            <Text style={styles.emptyCopy}>Add items from the shop, then return here to review delivery and payment.</Text>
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
            <Text style={styles.emptyTitle}>Loading checkout</Text>
            <Text style={styles.emptyCopy}>Fetching products from the catalogue…</Text>
          </View>
        ) : (
          <>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[
                styles.content,
                {
                  width: contentWidth,
                  paddingBottom: 24,
                },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {UI_PREVIEW_MODE ? (
                <DemoBanner message="Preview checkout. Online payment uses the configured Cashfree integration." />
              ) : LIVE_CASHFREE_CHECKOUT_BLOCKED ? (
                <View style={styles.secureBanner} accessibilityRole="alert">
                  <AppIcon name="lock" color={colors.danger} size={18} />
                  <Text style={styles.secureBannerText}>{LIVE_PAYMENT_BLOCKED_MESSAGE}</Text>
                </View>
              ) : (
                <View style={styles.secureBanner}>
                  <AppIcon name="lock" color={colors.primaryInk} size={18} />
                  <Text style={styles.secureBannerText}>
                    Secured checkout · Cashfree {CASHFREE_IS_SANDBOX ? 'sandbox' : 'live'}. Online orders confirm only
                    after server verification.
                  </Text>
                </View>
              )}

              <View style={styles.card}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionIcon}>
                    <AppIcon name="stores" color={colors.primaryInk} size={28} />
                  </View>
                  <View style={styles.sectionCopy}>
                    <Text style={styles.cardTitle}>Delivery address</Text>
                    <Text style={styles.cardSub}>
                      {complete ? 'Orders ship to this address' : 'A complete address is required'}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={complete ? 'Change address' : 'Add delivery address'}
                    hitSlop={8}
                    onPress={openAddressFlow}
                    style={({ pressed }) => [styles.changeChip, pressed && styles.pressed]}>
                    <Text style={styles.changeChipLabel}>{complete ? 'Change' : 'Add'}</Text>
                  </Pressable>
                </View>

                {complete && addressLine ? (
                  <View style={styles.addressBody}>
                    <View style={styles.labelRow}>
                      <View style={styles.labelBadge}>
                        <AppIcon
                          name={addressLabel.toLowerCase() === 'work' ? 'briefcase' : 'homeFocused'}
                          color={colors.text}
                          size={14}
                        />
                        <Text style={styles.labelBadgeText}>{addressLabel}</Text>
                      </View>
                    </View>
                    <Text style={styles.customerName}>{customerName}</Text>
                    <Text style={styles.addressText}>{addressLine}</Text>
                    {customerPhone ? (
                      <View style={styles.phoneRow}>
                        <AppIcon name="phone" color={colors.textSecondary} size={14} />
                        <Text style={styles.phoneText}>{customerPhone}</Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.missingAddress}>
                    <Text style={styles.hint}>
                      Add a house-level address with city and PIN before placing your order.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Add delivery address"
                      onPress={openAddressFlow}
                      style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
                      <Text style={styles.secondaryButtonLabel}>Select delivery address</Text>
                    </Pressable>
                  </View>
                )}
              </View>

              <View style={styles.card}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionIcon}>
                    <AppIcon name="truck" color={colors.primaryInk} size={28} />
                  </View>
                  <View style={styles.sectionCopy}>
                    <Text style={styles.cardTitle}>Delivery notes</Text>
                    <Text style={styles.cardSub}>Optional instructions for the delivery partner</Text>
                  </View>
                </View>
                <TextInput
                  value={instructions}
                  onChangeText={setInstructions}
                  placeholder="Landmark, gate code, or other notes (optional)"
                  placeholderTextColor={colors.textSecondary}
                  multiline
                  style={styles.input}
                  accessibilityLabel="Delivery instructions"
                />
              </View>

              <View style={styles.card}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionIcon}>
                    <SoftIcon name="basket" size={28} />
                  </View>
                  <View style={styles.sectionCopy}>
                    <Text style={styles.cardTitle}>Order items</Text>
                    <Text style={styles.cardSub}>
                      {bill.itemCount} {bill.itemCount === 1 ? 'item' : 'items'}
                      {outOfStockKnown.length + missing.length > 0
                        ? ` · ${outOfStockKnown.length + missing.length} excluded`
                        : ''}
                    </Text>
                  </View>
                </View>

                {inStockKnown.map((line) => {
                  const atLimit = line.quantity >= line.stock.max;
                  return (
                  <View key={line.id} style={styles.item}>
                    <CatalogImage
                      source={line.product.image}
                      style={styles.itemImage}
                      label={line.product.name}
                      contentFit="contain"
                      framed
                      inset={4}
                      identityKey={line.product.id}
                    />
                    <View style={styles.itemBody}>
                      <View style={styles.itemTop}>
                        <Text numberOfLines={2} style={styles.itemName}>
                          {line.product.name}
                        </Text>
                        <Text style={styles.itemPrice}>{formatRupee(line.product.price * line.quantity)}</Text>
                      </View>
                      <Text style={styles.itemUnit}>{line.product.unit}</Text>
                      <View style={styles.stepper}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Decrease ${line.product.name}`}
                          hitSlop={10}
                          onPress={() => adjustCheckoutQty(line.id, line.quantity - 1, line.stock)}
                          style={styles.stepButton}>
                          <AppIcon name="minus" color={colors.text} size={18} />
                        </Pressable>
                        <Text style={styles.stepCount}>{line.quantity}</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={
                            atLimit ? `Increase ${line.product.name}, limit reached` : `Increase ${line.product.name}`
                          }
                          accessibilityState={atLimit ? { disabled: true } : undefined}
                          aria-disabled={atLimit || undefined}
                          hitSlop={10}
                          onPress={() => {
                            if (atLimit) {
                              notifyStockLimit(showToast, line.id, line.stock);
                              return;
                            }
                            adjustCheckoutQty(line.id, line.quantity + 1, line.stock);
                          }}
                          style={styles.stepButton}>
                          <AppIcon name="plus" color={atLimit ? colors.textSecondary : colors.text} size={18} />
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
                })}

                {outOfStockKnown.map((line) => (
                  <View key={line.id} style={styles.item}>
                    <CatalogImage
                      source={line.product.image}
                      style={styles.itemImage}
                      label={line.product.name}
                      contentFit="contain"
                      framed
                      inset={4}
                      identityKey={line.product.id}
                    />
                    <View style={styles.itemBody}>
                      <Text numberOfLines={2} style={styles.itemName}>
                        {line.product.name}
                      </Text>
                      <Text style={styles.cardSub}>Out of stock — excluded from checkout total.</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove out of stock ${line.product.name}`}
                        onPress={() => adjustCheckoutQty(line.id, 0, line.stock)}
                        style={styles.remove}>
                        <Text style={styles.removeLabel}>Remove</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}

                {missing.map((line) => (
                  <View key={line.id} style={styles.item}>
                    <View style={styles.missingImage} />
                    <View style={styles.itemBody}>
                      <Text style={styles.itemName}>Item unavailable</Text>
                      <Text style={styles.cardSub}>Not in the catalogue — excluded from the total.</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Remove unavailable item"
                        onPress={() => {
                          if (isBuyNow) {
                            clearBuyNow();
                          } else {
                            setQuantity(line.id, 0);
                          }
                        }}
                        style={styles.remove}>
                        <Text style={styles.removeLabel}>Remove</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>

              <View style={styles.card}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionIcon}>
                    <AppIcon name="card" color={colors.primaryInk} size={28} />
                  </View>
                  <View style={styles.sectionCopy}>
                    <Text style={styles.cardTitle}>Payment method</Text>
                    <Text style={styles.cardSub}>
                      {method.id === 'cod'
                        ? 'Order is placed immediately · pay when delivered'
                        : 'Opens Cashfree gateway · no extra payment screen'}
                    </Text>
                  </View>
                </View>
                <View style={styles.methodList}>
                  {CHECKOUT_PAYMENT_METHODS.map((option) => (
                    <PaymentMethodSelectCard
                      key={option.id}
                      method={option}
                      selected={option.id === methodId}
                      onSelect={() => {
                        setMethodId(option.id);
                        setActionError(null);
                      }}
                    />
                  ))}
                </View>
              </View>

              <View style={styles.card}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionIcon}>
                    <SoftIcon name="coupon" size={28} />
                  </View>
                  <View style={styles.sectionCopy}>
                    <Text style={styles.cardTitle}>Coupons & offers</Text>
                    <Text style={styles.cardSub}>
                      {hasCoupon
                        ? `Applied ${couponCode} · saving ${formatRupee(bill.discount)}`
                        : 'Apply an eligible coupon to this order'}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Browse all coupons"
                    hitSlop={8}
                    onPress={() => router.push('/coupons')}
                    style={({ pressed }) => [styles.changeChip, pressed && styles.pressed]}>
                    <Text style={styles.changeChipLabel}>{hasCoupon ? 'Change' : 'View all'}</Text>
                  </Pressable>
                </View>
                {hasCoupon ? (
                  <View style={styles.appliedCoupon}>
                    <View style={styles.couponCopy}>
                      <Text style={styles.cardTitle}>{couponTitle ?? couponCode}</Text>
                      <Text style={styles.cardSub}>−{formatRupee(bill.discount)} off this order</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Remove coupon"
                      hitSlop={8}
                      onPress={() => {
                        if (UI_PREVIEW_MODE) setCouponId(null);
                        else clearCoupon();
                      }}>
                      <Text style={styles.removeLabel}>Remove</Text>
                    </Pressable>
                  </View>
                ) : null}
                {availableCoupons.map((offer) => (
                  <View key={offer.id} style={styles.offerRow}>
                    <View style={styles.couponCopy}>
                      <Text style={styles.offerCode}>{offer.code}</Text>
                      <Text style={styles.cardSub} numberOfLines={2}>
                        {offer.detail}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Apply ${offer.code}`}
                      disabled={Boolean(applyingCode)}
                      onPress={() => void applyLiveCoupon(offer.code)}
                      style={({ pressed }) => [styles.applyPill, pressed && styles.pressed]}>
                      <Text style={styles.applyPillLabel}>
                        {applyingCode === offer.code ? '…' : 'Apply'}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </View>

              <View style={styles.card}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionIcon}>
                    <AppIcon name="history" color={colors.primaryInk} size={28} />
                  </View>
                  <View style={styles.sectionCopy}>
                    <Text style={styles.cardTitle}>Bill details</Text>
                    <Text style={styles.cardSub}>Review payable amount before confirming</Text>
                  </View>
                </View>
                {buildOrderBillRows(bill, { couponCode, previewMode: UI_PREVIEW_MODE }).map((row) => (
                  <BillRow
                    key={row.id}
                    label={row.label}
                    value={row.value}
                    hint={row.hint}
                    emphasize={row.saving}
                  />
                ))}
                {orderBillTotalSavings(bill) > 0 ? (
                  <View style={styles.savingsRibbon}>
                    <AppIcon name="tag" color={colors.success} size={14} strokeWidth={2.2} />
                    <Text style={styles.savingsRibbonText}>
                      Total savings {formatAmount(orderBillTotalSavings(bill))}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.grandTotal}>
                  <Text style={styles.grandLabel}>Payable total</Text>
                  <Text style={styles.grandValue}>{formatAmount(bill.grandTotal)}</Text>
                </View>
              </View>

              {actionError ? (
                <View style={styles.errorCard} accessibilityRole="alert">
                  <Text style={styles.errorTitle}>{actionError.title}</Text>
                  <Text style={styles.errorBody}>{actionError.body}</Text>
                  {actionError.actionLabel && actionError.onAction ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={actionError.onAction}
                      style={({ pressed }) => [styles.errorAction, pressed && styles.pressed]}>
                      <Text style={styles.errorActionLabel}>{actionError.actionLabel}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>

            <CheckoutPayFooter
              amountLabel={formatAmount(bill.grandTotal)}
              buttonLabel={ctaLabel}
              accessibilityLabel={`${ctaLabel} · ${formatAmount(bill.grandTotal)}`}
              disabled={!canSubmit && complete}
              loading={submitting}
              showArrow={complete && !processingOnline && !method.usesCashfree}
              bottomInset={insets.bottom}
              onPress={onPrimaryPress}
            />
          </>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

function BillRow({
  label,
  value,
  hint,
  emphasize = false,
}: {
  label: string;
  value: string;
  hint?: string;
  emphasize?: boolean;
}) {
  return (
    <View
      style={styles.billRow}
      accessibilityLabel={hint ? `${label} ${value}. ${hint}` : `${label} ${value}`}>
      <View style={styles.billLabelCol}>
        <Text style={styles.billLabel}>{label}</Text>
        {hint ? <Text style={styles.billHint}>{hint}</Text> : null}
      </View>
      <Text style={[styles.billValue, emphasize && styles.billEmphasize]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    paddingHorizontal: homeLayout.gutter,
    paddingTop: space.sm,
    gap: 10,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 14,
    gap: 10,
    ...shadow.soft,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.iconBadge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secureBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow.soft,
  },
  secureBannerText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  appliedCoupon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.softYellow,
  },
  offerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  offerCode: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  applyPill: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyPillLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  errorCard: {
    borderRadius: radii.md,
    padding: 14,
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FECACA',
  },
  errorTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.danger,
  },
  errorBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  errorAction: {
    alignSelf: 'flex-start',
    marginTop: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorActionLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.danger,
  },
  sectionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  cardSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  changeChip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changeChipLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.primaryInk,
  },
  addressBody: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
  },
  labelBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  labelBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  customerName: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  addressText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  phoneText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  missingAddress: {
    gap: 10,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
  secondaryButton: {
    minHeight: 44,
    borderRadius: radii.sm,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  secondaryButtonLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  input: {
    minHeight: 72,
    borderRadius: radii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.softBackground,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
  },
  item: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  itemImage: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
  },
  missingImage: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: colors.softBackground,
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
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
  itemPrice: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  itemUnit: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  stepper: {
    alignSelf: 'flex-start',
    marginTop: 6,
    minWidth: 92,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  stepButton: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCount: {
    minWidth: 16,
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.text,
  },
  remove: {
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  removeLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.danger,
  },
  methodList: {
    gap: 10,
  },
  couponCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  billRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 28,
  },
  billLabel: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  billValue: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  billEmphasize: {
    color: colors.success,
  },
  billLabelCol: {
    flex: 1,
    paddingRight: 8,
  },
  billHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  savingsRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  savingsRibbonText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.success,
  },
  grandTotal: {
    marginTop: 4,
    borderRadius: radii.sm,
    backgroundColor: colors.cream,
    minHeight: 48,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  grandLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
  },
  grandValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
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
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  pressed: {
    opacity: 0.75,
  },
});
