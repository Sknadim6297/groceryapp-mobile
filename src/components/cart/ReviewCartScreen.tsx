import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { CartBillDetails } from '@/components/cart/CartBillDetails';
import { CartCheckoutBar, type CheckoutNotice } from '@/components/cart/CartCheckoutBar';
import { CartCouponSection } from '@/components/cart/CartCouponSection';
import { CartDeliveryCard } from '@/components/cart/CartDeliveryCard';
import { CartItemCard, CartItemSkeleton, MissingCartItem } from '@/components/cart/CartItemCard';
import { cartStyles } from '@/components/cart/cartStyles';
import { ShopEmptyState } from '@/components/catalog/ShopCategoryNav';
import { ShopHeader } from '@/components/catalog/ShopHeader';
import { ProductSection } from '@/components/home/ProductSection';
import { AppIcon } from '@/components/ui/AppIcon';
import { useToast } from '@/components/ui/AppToast';
import { CatalogSoftErrorBanner } from '@/components/ui/CatalogSoftErrorBanner';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { Reveal } from '@/components/ui/Motion';
import { BRAND_NAME } from '@/constants/brand';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, space } from '@/constants/theme';
import { useCatalog, useEnsureCatalog } from '@/context/CatalogContext';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useMockCart } from '@/context/MockCartContext';
import { useWishlist } from '@/context/WishlistContext';
import { useCartCoupon } from '@/hooks/useCartCoupon';
import { useResolvedCartLines } from '@/hooks/useResolvedCartLines';
import { locationRoutes } from '@/navigation/locationRoutes';
import { profileRoutes } from '@/navigation/profileRoutes';
import type { DemoProduct } from '@/types/catalog';
import {
  billTotalSavings,
  itemsLabel,
  pickCartRecommendations,
  reviewCartLines,
  type CartReviewLine,
} from '@/utils/cartReview';
import { contentColumnWidth } from '@/utils/contentWidth';
import { buildCheckoutBillForMode } from '@/utils/demoCheckoutBill';
import { hapticLight, hapticSelection } from '@/utils/haptics';
import { CATALOGUE_NETWORK_ERROR_HINT } from '@/utils/networkConnectivity';
import { notifyStockLimit, requestCartQuantityChange } from '@/utils/cartQuantityPolicy';
import { findProductVariants, resolveProductPack, resolveProductStock } from '@/utils/productDetailInfo';

/** Device storage normally restores the cart at once; past this it has likely failed. */
const RESTORE_TIMEOUT_MS = 8000;
const CLEARED_SCOPE = { category: undefined, parent: undefined, sub: undefined, brand: undefined };

function openShop() {
  router.navigate({ pathname: '/shop', params: CLEARED_SCOPE });
}

export function ReviewCartScreen() {
  useEnsureCatalog();
  const { width } = useWindowDimensions();
  const contentWidth = contentColumnWidth(width);
  const compact = contentWidth < 360;
  const gutter = compact ? 12 : homeLayout.gutter;
  const padding = compact ? 10 : 14;

  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const { showToast } = useToast();
  const { hydrated: cartHydrated, totalCount, setQuantity, clearBuyNow, isBuyNow } = useMockCart();
  const { lines, known, catalogReady } = useResolvedCartLines();
  const { liveEnabled, state, message, refresh, refreshing, loadingMore, products, findProduct } = useCatalog();
  const { confirmed, beginLocationEdit } = useDeliveryLocation();
  const { hydrated: wishReady, isSaved, add: saveToWishlist, count: wishCount } = useWishlist();

  const [retrying, setRetrying] = useState(false);
  const [restoreSlow, setRestoreSlow] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const scroller = useRef<{ scrollTo: (options: { y: number; animated?: boolean }) => void } | null>(null);
  const anchors = useRef<Record<string, number>>({});

  useEffect(() => {
    if (cartHydrated) return;
    const timer = setTimeout(() => setRestoreSlow(true), RESTORE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [cartHydrated]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setKeyboardOpen(true),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setKeyboardOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const review = useMemo(() => reviewCartLines(known), [known]);
  const { available, outOfStock, overLimit, billLines } = review;
  const unresolved = useMemo(() => lines.filter((line) => line.product === null), [lines]);
  const catalogFailed = liveEnabled && state.status === 'error';
  const stillLoading = !catalogReady || (liveEnabled && (loadingMore || refreshing));
  const pending = stillLoading ? unresolved : [];
  const missing = stillLoading ? [] : unresolved;
  const unavailableCount = outOfStock.length + missing.length;

  const provisional = buildCheckoutBillForMode(billLines, { previewMode: UI_PREVIEW_MODE });
  const coupon = useCartCoupon({
    lines: billLines,
    subtotal: provisional.itemTotal,
    focused,
    settled: cartHydrated && pending.length === 0,
    cartEmpty: cartHydrated && lines.length === 0,
  });
  const bill = buildCheckoutBillForMode(billLines, { previewMode: UI_PREVIEW_MODE, discount: coupon.discount });
  const savings = billTotalSavings(bill);

  const packs = useMemo(() => {
    const map = new Map<string, { pack: ReturnType<typeof resolveProductPack>; isVariant: boolean }>();
    for (const { product } of known) {
      const pack = resolveProductPack(product, liveEnabled);
      map.set(product.id, {
        pack,
        isVariant: pack !== null && findProductVariants(product, products, liveEnabled).length > 1,
      });
    }
    return map;
  }, [known, liveEnabled, products]);

  // Picks are chosen once per visit, so a card added from the rail stays in place.
  const [picks, setPicks] = useState<{ ids: string[]; empty: boolean } | null>(null);
  const empty = lines.length === 0;
  if (!focused && picks) {
    setPicks(null);
  } else if (focused && cartHydrated && !stillLoading && products.length > 0 && (!picks || (empty && !picks.empty))) {
    const chosen = pickCartRecommendations(
      products,
      known.map((line) => line.product),
      new Set(lines.map((line) => line.id)),
    );
    setPicks({ ids: chosen.map((product) => product.id), empty });
  }
  const recommended = useMemo(
    () =>
      (picks?.ids ?? []).flatMap((id) => {
        const product: DemoProduct | undefined = findProduct(id);
        return product && resolveProductStock(product).inStock ? [product] : [];
      }),
    [findProduct, picks],
  );

  async function handleRetry() {
    if (retrying) return;
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  }

  function openLocation() {
    beginLocationEdit('change', { returnTo: '/cart' });
    router.push(locationRoutes.search);
  }

  function openCoupons() {
    // The coupons page prices the active checkout session, so drop a stale Buy Now.
    if (isBuyNow) clearBuyNow();
    router.push('/coupons');
  }

  function removeLine(id: string) {
    void hapticLight();
    setQuantity(id, 0);
    showToast('info', 'Removed from cart');
  }

  function moveToWishlist(line: CartReviewLine) {
    if (!wishReady) return;
    void hapticSelection();
    saveToWishlist(line.id);
    setQuantity(line.id, 0);
    showToast('success', 'Moved to wishlist');
  }

  function removeUnavailable() {
    void hapticLight();
    for (const line of [...outOfStock, ...missing]) {
      setQuantity(line.id, 0);
    }
    showToast('info', 'Unavailable items removed');
  }

  function scrollTo(anchor: string) {
    scroller.current?.scrollTo({ y: Math.max(0, (anchors.current[anchor] ?? 0) - 8), animated: !reduced });
  }

  const issue: { text: string; anchor: string } | null =
    pending.length > 0
      ? { text: 'Checking item availability…', anchor: 'items' }
      : unavailableCount > 0
        ? {
            text:
              catalogFailed && missing.length > 0
                ? 'Some items could not be loaded'
                : `Remove ${unavailableCount} unavailable ${unavailableCount === 1 ? 'item' : 'items'} to continue`,
            anchor: 'unavailable',
          }
        : overLimit.length > 0
          ? { text: 'Reduce quantities above available stock', anchor: `item-${overLimit[0]!.id}` }
          : null;

  const notice: CheckoutNotice | null = issue
    ? { text: issue.text, tone: pending.length > 0 ? 'info' : 'error' }
    : confirmed
      ? null
      : { text: 'Add a delivery address to continue', tone: 'info' };

  function continueCheckout() {
    if (issue) {
      scrollTo(issue.anchor);
      if (pending.length === 0) showToast('warning', issue.text);
      return;
    }
    if (available.length === 0) return;
    if (coupon.checking || coupon.applying) {
      showToast('info', 'Updating your coupon. Try again in a moment.');
      return;
    }
    void hapticLight();
    if (confirmed) {
      clearBuyNow();
      router.push({ pathname: '/checkout', params: { checkoutMode: 'CART_CHECKOUT' } });
      return;
    }
    openLocation();
  }

  function shell(body: ReactNode) {
    return (
      <View style={styles.screen}>
        <View style={[styles.column, { width: contentWidth }]}>
          <ShopHeader
            title="Cart"
            eyebrow={BRAND_NAME}
            badge={cartHydrated ? itemsLabel(totalCount) : undefined}
            compact={compact}
            idPrefix="cart"
          />
          {body}
        </View>
      </View>
    );
  }

  const rail =
    recommended.length > 0 ? (
      <View testID="cart-recommended">
        <ProductSection title="You may also like" icon="basket" products={recommended} columns={4} onViewAll={openShop} />
      </View>
    ) : null;

  const retryAction = {
    label: retrying || refreshing ? 'Retrying…' : 'Retry',
    accessibilityLabel: 'Retry',
    onPress: () => void handleRetry(),
    testID: 'cart-retry',
  };

  if (!cartHydrated && restoreSlow) {
    return shell(
      <ScrollView contentContainerStyle={styles.stateWrap}>
        <ShopEmptyState
          icon="info"
          title="Couldn't open your cart"
          body="Your saved cart could not be read on this device. Restart the app and try again."
          actions={[{ label: 'Go to Home', onPress: () => router.navigate('/home'), testID: 'cart-go-home' }]}
          testID="cart-restore-error"
        />
      </ScrollView>,
    );
  }

  if (!cartHydrated || (known.length === 0 && pending.length > 0)) {
    return shell(
      <View
        style={styles.fill}
        accessible
        accessibilityLabel="Loading cart"
        accessibilityState={{ busy: true }}
        testID="cart-skeleton">
        <View style={[styles.stack, styles.skeleton, { paddingHorizontal: gutter }]}>
          <LoadingSkeleton height={64} borderRadius={radii.lg} />
          <CartItemSkeleton compact={compact} />
          <CartItemSkeleton compact={compact} />
          <LoadingSkeleton height={120} borderRadius={radii.lg} />
        </View>
        <View style={[styles.skeletonFooter, { paddingHorizontal: gutter }]}>
          <LoadingSkeleton height={54} borderRadius={radii.md} />
        </View>
      </View>,
    );
  }

  if (empty) {
    return shell(
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.content, !rail && styles.stateWrap]}
        showsVerticalScrollIndicator={false}
        testID="cart-scroll">
        <ShopEmptyState
          icon="cart"
          title="Your cart is empty"
          body="Add products you love and they'll show up here."
          actions={[
            { label: 'Continue Shopping', onPress: openShop, testID: 'cart-continue' },
            ...(wishCount > 0
              ? [{ label: 'View wishlist', onPress: () => router.push(profileRoutes.wishlist), testID: 'cart-view-wishlist' }]
              : []),
          ]}
          testID="cart-empty"
        />
        {rail}
      </ScrollView>,
    );
  }

  if (catalogFailed && products.length === 0) {
    return shell(
      <ScrollView contentContainerStyle={styles.stateWrap}>
        <ShopEmptyState
          icon="refresh"
          title="Couldn't load your cart"
          body={`${message?.trim() || CATALOGUE_NETWORK_ERROR_HINT} Your ${itemsLabel(totalCount)} ${totalCount === 1 ? 'is' : 'are'} still saved.`}
          actions={[retryAction]}
          testID="cart-error"
        />
      </ScrollView>,
    );
  }

  function anchor(key: string, event: { nativeEvent: { layout: { y: number } } }) {
    anchors.current[key] = event.nativeEvent.layout.y;
  }

  function renderLine(line: CartReviewLine) {
    const info = packs.get(line.product.id);
    return (
      <CartItemCard
        line={line}
        pack={info?.pack ?? null}
        isVariant={info?.isVariant ?? false}
        compact={compact}
        saved={isSaved(line.id)}
        onChange={(next) =>
          next <= 0
            ? removeLine(line.id)
            : requestCartQuantityChange({
                productId: line.id,
                stock: line.stock,
                requested: next,
                setQuantity,
                showToast,
              })
        }
        onLimit={() => notifyStockLimit(showToast, line.id, line.stock)}
        onRemove={() => removeLine(line.id)}
        onMoveToWishlist={wishReady ? () => moveToWishlist(line) : undefined}
      />
    );
  }

  return shell(
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={(node) => {
          scroller.current = node;
        }}
        style={styles.fill}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          liveEnabled ? (
            <RefreshControl
              refreshing={refreshing || retrying}
              onRefresh={() => void handleRetry()}
              tintColor={colors.primaryInk}
              colors={[colors.primaryInk]}
            />
          ) : undefined
        }
        testID="cart-scroll">
        {catalogFailed ? (
          <CatalogSoftErrorBanner
            message={message?.trim() || CATALOGUE_NETWORK_ERROR_HINT}
            onRetry={() => void handleRetry()}
            retrying={retrying || refreshing}
          />
        ) : null}

        <View style={[styles.block, styles.first, { paddingHorizontal: gutter }]}>
          <Reveal>
            <CartDeliveryCard location={confirmed} padding={padding} onChange={openLocation} />
          </Reveal>
        </View>

        {unavailableCount > 0 ? (
          <View style={[styles.block, { paddingHorizontal: gutter }]} onLayout={(event) => anchor('unavailable', event)} testID="cart-unavailable">
            <View style={styles.groupHead}>
              <AppIcon name="info" color={colors.danger} size={16} />
              <Text accessibilityRole="header" style={[styles.groupTitle, cartStyles.fill]}>
                {catalogFailed && missing.length > 0 ? 'Needs attention' : 'Unavailable'} ({unavailableCount})
              </Text>
              {unavailableCount > 1 && !(catalogFailed && missing.length > 0) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove all unavailable items"
                  hitSlop={8}
                  onPress={removeUnavailable}
                  style={({ pressed }) => pressed && cartStyles.pressed}
                  testID="cart-remove-unavailable">
                  <Text style={styles.removeAll}>Remove all</Text>
                </Pressable>
              ) : null}
            </View>
            {outOfStock.map((line) => (
              <View key={line.id}>{renderLine(line)}</View>
            ))}
            {missing.map((line) => (
              <MissingCartItem
                key={line.id}
                id={line.id}
                quantity={line.quantity}
                compact={compact}
                unconfirmed={catalogFailed}
                onRemove={() => removeLine(line.id)}
              />
            ))}
          </View>
        ) : null}

        {available.length + pending.length > 0 ? (
          <View style={[styles.block, { paddingHorizontal: gutter }]} onLayout={(event) => anchor('items', event)}>
            <View style={styles.groupHead}>
              <Text accessibilityRole="header" style={[styles.groupTitle, cartStyles.fill]} testID="cart-items-title">
                {bill.itemCount > 0 ? `${itemsLabel(bill.itemCount)} in your cart` : 'Loading items…'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add more items"
                hitSlop={8}
                onPress={openShop}
                style={({ pressed }) => [styles.more, pressed && cartStyles.pressed]}
                testID="cart-add-more">
                <AppIcon name="plus" color={colors.primaryInk} size={14} strokeWidth={2.6} />
                <Text style={cartStyles.chipLabel}>Add more</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {available.map((line, index) => (
          <View
            key={line.id}
            style={[styles.itemSlot, { paddingHorizontal: gutter }]}
            onLayout={(event) => anchor(`item-${line.id}`, event)}>
            <Reveal index={index + 1} offset={8}>
              {renderLine(line)}
            </Reveal>
          </View>
        ))}
        {pending.map((line) => (
          <View key={line.id} style={[styles.itemSlot, { paddingHorizontal: gutter }]}>
            <CartItemSkeleton compact={compact} />
          </View>
        ))}

        {available.length > 0 ? (
          <>
            <View style={[styles.block, { paddingHorizontal: gutter }]}>
              <CartCouponSection
                coupon={coupon}
                discount={bill.discount}
                subtotal={bill.itemTotal}
                padding={padding}
                onViewAll={openCoupons}
              />
            </View>
            {rail}
            <View style={[styles.block, styles.billSlot, { paddingHorizontal: gutter }]}>
              <CartBillDetails bill={bill} couponCode={coupon.code} previewMode={UI_PREVIEW_MODE} padding={padding} />
            </View>
          </>
        ) : (
          rail
        )}
      </ScrollView>

      {keyboardOpen ? null : (
        <CartCheckoutBar
          total={bill.grandTotal}
          savings={savings}
          notice={notice}
          blocked={issue !== null}
          compact={compact}
          gutter={gutter}
          onPress={continueCheckout}
        />
      )}
    </KeyboardAvoidingView>,
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.warmBackground,
  },
  column: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  fill: {
    flex: 1,
  },
  content: {
    paddingBottom: space.xl,
  },
  stateWrap: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  stack: {
    paddingTop: 14,
    gap: 12,
  },
  skeleton: {
    flex: 1,
    overflow: 'hidden',
  },
  skeletonFooter: {
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
  },
  block: {
    paddingTop: 14,
    gap: 10,
  },
  first: {
    paddingTop: 12,
  },
  itemSlot: {
    paddingTop: 10,
  },
  billSlot: {
    paddingTop: 18,
  },
  groupHead: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  groupTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
    color: colors.text,
  },
  removeAll: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
});
