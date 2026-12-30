import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CartStepper } from '@/components/home/CartStepper';
import { AppIcon } from '@/components/ui/AppIcon';
import { useToast } from '@/components/ui/AppToast';
import { PressScale, RollingValue } from '@/components/ui/Motion';
import { colors, control, fonts, radii, shadow } from '@/constants/theme';
import { useMockCart } from '@/context/MockCartContext';
import type { DemoProduct } from '@/types/catalog';
import { formatRupee } from '@/utils/cartBill';
import { notifyStockLimit, requestCartAddOne, requestCartQuantityChange } from '@/utils/cartQuantityPolicy';
import { hapticLight } from '@/utils/haptics';
import type { ProductStock } from '@/utils/productDetailInfo';
import { isDiscountedProduct } from '@/utils/productFilters';

/**
 * Purchase controls docked under the scrolling content. It sits in normal layout flow,
 * so it stays fixed at the bottom without ever covering the page.
 */
export function ProductPurchaseBar({
  product,
  stock,
  packLabel,
  gutter,
}: {
  product: DemoProduct;
  stock: ProductStock;
  packLabel: string | null;
  gutter: number;
}) {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { hydrated, quantities, totalCount, setQuantity, startBuyNow } = useMockCart();
  const quantity = quantities[product.id] ?? 0;
  const inCart = quantity > 0;
  const total = product.price * Math.max(1, quantity);
  const atLimit = stock.inStock && quantity >= stock.max;
  const overLimit = stock.inStock && quantity > stock.max;
  const buyQty = Math.max(1, Math.min(stock.max, quantity));
  const limitCaption = stock.limitedByStock ? `Only ${stock.max} in stock` : `Limit of ${stock.max}`;

  function buyNow() {
    if (!stock.inStock) {
      return;
    }
    // Isolated Buy Now session — never merges into / clears the persistent cart.
    const session = startBuyNow(product.id, buyQty);
    if (!session) {
      return;
    }
    void hapticLight();
    router.push({
      pathname: '/checkout',
      params: {
        checkoutMode: 'BUY_NOW_CHECKOUT',
        productId: session.productId,
        quantity: String(session.quantity),
        sessionId: session.sessionId,
      },
    });
  }

  const caption = overLimit
    ? `Reduce to ${stock.max}`
    : atLimit
      ? limitCaption
      : inCart
        ? `${quantity} in cart`
        : packLabel;

  const viewCart =
    totalCount > 0 ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View cart, ${totalCount} ${totalCount === 1 ? 'item' : 'items'}`}
        hitSlop={10}
        onPress={() => router.push('/cart')}
        style={({ pressed }) => [styles.viewCart, pressed && styles.pressed]}
        testID="product-view-cart">
        <AppIcon name="cart" color={colors.primaryInk} size={14} strokeWidth={2.2} />
        <Text maxFontSizeMultiplier={1.2} style={styles.viewCartLabel}>
          View cart ({totalCount})
        </Text>
        <AppIcon name="chevron" color={colors.primaryInk} size={14} strokeWidth={2.4} />
      </Pressable>
    ) : null;

  return (
    <View
      style={[styles.bar, { paddingHorizontal: gutter, paddingBottom: Math.max(insets.bottom, 12) }]}
      testID="product-detail-footer">
      {stock.inStock || inCart ? (
        <>
          <View style={styles.summary}>
            <View style={styles.totalRow}>
              <View testID="product-line-total">
                <RollingValue value={total} label={formatRupee(total)} lineHeight={24} style={styles.total} />
              </View>
              {!inCart && isDiscountedProduct(product) ? (
                <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.mrp}>
                  {formatRupee(product.compareAt ?? 0)}
                </Text>
              ) : null}
              {caption || !stock.inStock ? (
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.2}
                  accessibilityLiveRegion="polite"
                  style={[styles.caption, (atLimit || !stock.inStock) && styles.captionLimit]}
                  testID="product-footer-caption">
                  {stock.inStock ? caption : 'Out of stock'}
                </Text>
              ) : null}
            </View>
            {viewCart}
          </View>
          <View style={styles.actions}>
            {stock.inStock ? (
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={`Buy ${buyQty} ${product.name} now`}
                accessibilityState={{ disabled: !hydrated }}
                disabled={!hydrated}
                onPress={buyNow}
                style={styles.buy}
                testID="product-buy-now">
                <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.buyLabel}>
                  Buy now
                </Text>
              </PressScale>
            ) : null}
            <View style={styles.stepper}>
              <CartStepper
                key={product.id}
                large
                productId={product.id}
                productName={product.name}
                quantity={quantity}
                inStock={stock.inStock}
                max={stock.max}
                disabled={!hydrated}
                onAdd={() =>
                  requestCartAddOne({
                    productId: product.id,
                    stock,
                    currentQuantity: quantity,
                    setQuantity,
                    showToast,
                  })
                }
                onChange={(next) =>
                  requestCartQuantityChange({
                    productId: product.id,
                    stock,
                    requested: next,
                    setQuantity,
                    showToast,
                  })
                }
                onLimit={() => notifyStockLimit(showToast, product.id, stock)}
              />
            </View>
          </View>
        </>
      ) : (
        <>
          {viewCart ? <View style={styles.summaryEnd}>{viewCart}</View> : null}
          <View
            style={styles.oos}
            accessible
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
            accessibilityLabel={`${product.name} is out of stock`}
            testID="product-out-of-stock">
            <Text style={styles.oosLabel}>Out of stock</Text>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    zIndex: 20,
    gap: 8,
    paddingTop: 10,
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
    borderColor: colors.borderWarm,
    ...shadow.fab,
    shadowOffset: { width: 0, height: -4 },
  },
  summary: {
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  summaryEnd: {
    alignItems: 'flex-end',
  },
  totalRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  total: {
    fontFamily: fonts.extrabold,
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: -0.3,
    color: colors.text,
  },
  mrp: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
  caption: {
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  captionLimit: {
    fontFamily: fonts.semibold,
    color: colors.primaryInk,
  },
  viewCart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 6,
    minHeight: 26,
    borderRadius: radii.pill,
    backgroundColor: colors.softYellow,
  },
  viewCartLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  pressed: {
    opacity: 0.7,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  buy: {
    flex: 1,
    height: control.button,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.primaryDark,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.primaryInk,
  },
  stepper: {
    flex: 1.4,
    height: control.button,
  },
  oos: {
    height: control.button,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.softBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  oosLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.textSecondary,
  },
});
