import { router } from 'expo-router';
import { memo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { CART_STEPPER_HEIGHT, CartStepper } from '@/components/home/CartStepper';
import { CatalogImage, CATALOG_IMAGE_INSET_COMPACT } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { DiscountOff } from '@/components/ui/DiscountOff';
import { Burst, easeOut, springs, usePulse } from '@/components/ui/Motion';
import { colors, fonts, iconSizes, motion, radii, shadow } from '@/constants/theme';
import { useCartProductQuantity } from '@/hooks/useCartProductQuantity';
import { useWishlist } from '@/context/WishlistContext';
import { isProductInStock } from '@/data/resolveWishlistProducts';
import { isDiscountedProduct } from '@/utils/productFilters';
import { computeUnitPrice } from '@/utils/unitPrice';
import type { DemoProduct } from '@/types/catalog';
import { formatRupee } from '@/utils/cartBill';
import { hapticSelection } from '@/utils/haptics';

type ProductCardProps = {
  product: DemoProduct;
  /** Slightly tighter typography & stacked action row on narrow widths. */
  compact?: boolean;
  /** Always place the price above a full-width cart control, so a grid stays uniform. */
  stacked?: boolean;
};

/** Fixed cart control width so ADD <-> stepper never reflows the grid. */
const ACTION_WIDTH = 76;
/** Below this card width a four-digit price no longer fits beside the cart control. */
const STACK_BELOW = 180;
const WISH_BURST = [colors.danger, colors.primaryDark] as const;

function ProductCardComponent({ product, compact = false, stacked: forceStacked = false }: ProductCardProps) {
  const { quantity, stock, max, changeQuantity, addOne, onLimit } = useCartProductQuantity(product);
  const { isSaved, toggle } = useWishlist();
  const reduced = useReducedMotion();
  const saved = isSaved(product.id);
  const inStock = isProductInStock(product);
  const showMrp = product.compareAt != null && product.compareAt > product.price;
  const unitPrice = !compact ? computeUnitPrice(product.price, product.unit) : null;
  const [wishBurst, setWishBurst] = useState(0);
  const [narrow, setNarrow] = useState(false);
  const stacked = compact || narrow || forceStacked;

  const press = useSharedValue(0);
  const wishPulse = usePulse(saved, saved);
  const cardMotion = useAnimatedStyle(() => ({ transform: [{ scale: 1 - press.get() * 0.03 }] }));
  const photoMotion = useAnimatedStyle(() => ({ transform: [{ scale: 1 + press.get() * 0.06 }] }));
  const liftPhoto = !compact && !reduced;
  const heartMotion = useAnimatedStyle(() => ({ transform: [{ scale: 1 + wishPulse.get() * 0.45 }] }));

  function pressIn() {
    if (!reduced) {
      press.set(withTiming(1, { duration: motion.press, easing: easeOut }));
    }
  }

  function pressOut() {
    if (!reduced) {
      press.set(withSpring(0, springs.settle));
    }
  }

  function openProduct() {
    const id = product.id.trim();
    if (!id) {
      return;
    }
    router.push({ pathname: '/product/[id]', params: { id } });
  }

  function toggleWish() {
    void hapticSelection();
    if (!saved) {
      setWishBurst((count) => count + 1);
    }
    toggle(product.id);
  }

  return (
    <Animated.View
      style={[
        styles.card,
        compact && styles.cardCompact,
        quantity > 0 && styles.cardInCart,
        !inStock && styles.cardMuted,
        cardMotion,
      ]}
      onLayout={compact || forceStacked ? undefined : (event) => setNarrow(event.nativeEvent.layout.width < STACK_BELOW)}>
      {/*
        Wishlist must be a sibling of the open-product Pressable — not a child.
        On web, nested Pressables become nested <button>s and break hydration.
      */}
      <View style={styles.details}>
        <View style={styles.photoWrap}>
          <View style={[styles.photoFrame, compact && styles.photoFrameCompact]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${product.name}`}
              // The text block below is the keyboard and screen reader stop for the same action.
              tabIndex={Platform.OS === 'web' ? -1 : undefined}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              aria-hidden
              onPress={openProduct}
              onPressIn={pressIn}
              onPressOut={pressOut}
              style={styles.photoHit}>
              {isDiscountedProduct(product) && product.discountLabel ? (
                <DiscountOff label={product.discountLabel} tone="deal" />
              ) : null}
              {liftPhoto ? (
                <Animated.View style={[styles.photoHit, photoMotion]}>
                  <CatalogImage
                    source={product.image}
                    style={styles.photo}
                    label={product.name}
                    contentFit="contain"
                    framed
                    inset={8}
                    identityKey={product.id}
                    transitionMs={120}
                  />
                </Animated.View>
              ) : (
                <View style={styles.photoHit}>
                  <CatalogImage
                    source={product.image}
                    style={styles.photo}
                    label={product.name}
                    contentFit="contain"
                    framed
                    inset={compact ? CATALOG_IMAGE_INSET_COMPACT : 8}
                    identityKey={product.id}
                    transitionMs={0}
                  />
                </View>
              )}
              {!inStock ? (
                <View style={styles.oosBadge}>
                  <Text style={styles.oosBadgeLabel}>OUT OF STOCK</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          <View style={styles.wishAnchor}>
            <Burst fire={wishBurst} radius={20} palette={WISH_BURST} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
              accessibilityState={{ selected: saved }}
              hitSlop={8}
              onPress={toggleWish}
              style={({ pressed }) => [styles.wishBtn, saved && styles.wishBtnSaved, pressed && styles.wishPressed]}
              testID={`product-wish-${product.id}`}>
              <Animated.View style={heartMotion}>
                <AppIcon
                  name={saved ? 'heartFill' : 'heart'}
                  color={saved ? colors.danger : colors.textSecondary}
                  size={iconSizes.indicator}
                />
              </Animated.View>
            </Pressable>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[
            `Open ${product.name}`,
            product.unit?.trim(),
            formatRupee(product.price),
            inStock ? null : 'Out of stock',
          ]
            .filter(Boolean)
            .join(', ')}
          onPress={openProduct}
          onPressIn={pressIn}
          onPressOut={pressOut}
          style={styles.copyHit}>
          <Text
            numberOfLines={2}
            ellipsizeMode="tail"
            maxFontSizeMultiplier={1.2}
            style={[styles.name, compact && styles.nameCompact]}>
            {product.name}
          </Text>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            maxFontSizeMultiplier={1.2}
            style={styles.unit}>
            {product.unit?.trim() ? product.unit : ' '}
          </Text>
          {unitPrice ? (
            <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.unitPrice}>
              {unitPrice.label}
            </Text>
          ) : null}
        </Pressable>
      </View>

      <View style={[styles.footer, stacked && styles.footerCompact]}>
        <View style={[styles.prices, stacked && styles.pricesCompact]}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            maxFontSizeMultiplier={1.2}
            style={[styles.price, compact && styles.priceCompact]}>
            {formatRupee(product.price)}
          </Text>
          {showMrp ? (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              maxFontSizeMultiplier={1.2}
              style={[styles.mrp, compact && styles.mrpCompact, stacked && styles.mrpStacked]}>
              {formatRupee(product.compareAt ?? 0)}
            </Text>
          ) : (
            <Text aria-hidden style={[styles.mrp, styles.mrpHidden]}> </Text>
          )}
        </View>

        <View style={[styles.actionSlot, stacked && styles.actionSlotCompact]}>
          {!inStock && quantity <= 0 ? (
            <View style={styles.oos} accessible accessibilityLabel={`${product.name} is out of stock`}>
              <Text style={styles.oosLabel}>OUT</Text>
            </View>
          ) : (
            <CartStepper
              productId={product.id}
              productName={product.name}
              quantity={quantity}
              inStock={inStock}
              max={stock.inStock ? max : undefined}
              onAdd={addOne}
              onChange={changeQuantity}
              onLimit={onLimit}
            />
          )}
        </View>
      </View>
    </Animated.View>
  );
}

function productVisualEqual(a: DemoProduct, b: DemoProduct): boolean {
  if (a.id !== b.id || a.name !== b.name || a.price !== b.price) {
    return false;
  }
  if (a.compareAt !== b.compareAt || a.available !== b.available || a.stockQuantity !== b.stockQuantity) {
    return false;
  }
  if (a.discountLabel !== b.discountLabel) {
    return false;
  }
  const aUri =
    typeof a.image === 'object' && a.image != null && 'uri' in a.image && typeof a.image.uri === 'string'
      ? a.image.uri
      : '';
  const bUri =
    typeof b.image === 'object' && b.image != null && 'uri' in b.image && typeof b.image.uri === 'string'
      ? b.image.uri
      : '';
  const aKey =
    typeof a.image === 'object' && a.image != null && 'cacheKey' in a.image && typeof a.image.cacheKey === 'string'
      ? a.image.cacheKey
      : '';
  const bKey =
    typeof b.image === 'object' && b.image != null && 'cacheKey' in b.image && typeof b.image.cacheKey === 'string'
      ? b.image.cacheKey
      : '';
  return aUri === bUri && aKey === bKey;
}

export const ProductCard = memo(
  ProductCardComponent,
  (prev, next) =>
    prev.compact === next.compact &&
    prev.stacked === next.stacked &&
    productVisualEqual(prev.product, next.product),
);

const styles = StyleSheet.create({
  card: {
    flex: 1,
    width: '100%',
    minHeight: 190,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.white,
    padding: 7,
    overflow: 'hidden',
    justifyContent: 'space-between',
    ...shadow.soft,
  },
  cardCompact: {
    padding: 6,
    borderRadius: radii.md,
    minHeight: 178,
  },
  cardInCart: {
    borderColor: colors.primaryDark,
  },
  cardMuted: {
    opacity: 0.92,
  },
  details: {
    minWidth: 0,
  },
  photoWrap: {
    width: '100%',
  },
  photoFrame: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radii.sm,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoFrameCompact: {
    borderRadius: 10,
    aspectRatio: 1,
  },
  photoHit: {
    width: '100%',
    height: '100%',
  },
  photo: {
    width: '100%',
    height: '100%',
    borderRadius: radii.sm,
  },
  copyHit: {
    minWidth: 0,
    paddingHorizontal: 2,
  },
  wishAnchor: {
    position: 'absolute',
    top: 5,
    right: 5,
    zIndex: 2,
    width: 30,
    height: 30,
  },
  wishBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  wishBtnSaved: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerSoft,
  },
  wishPressed: {
    opacity: 0.85,
  },
  oosBadge: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.74)',
  },
  oosBadgeLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.text,
    letterSpacing: 0.4,
    backgroundColor: colors.white,
    borderRadius: 6,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  name: {
    marginTop: 8,
    minHeight: 34,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 17,
    color: colors.text,
    includeFontPadding: false,
  },
  nameCompact: {
    marginTop: 6,
    minHeight: 30,
    fontSize: 12,
    lineHeight: 15,
  },
  unit: {
    marginTop: 2,
    minHeight: 14,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    includeFontPadding: false,
  },
  unitPrice: {
    marginTop: 0,
    fontFamily: fonts.regular,
    fontSize: 10,
    lineHeight: 13,
    color: colors.textSecondary,
    includeFontPadding: false,
  },
  footer: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    minHeight: CART_STEPPER_HEIGHT,
  },
  /** Narrow cards: price sits neatly above full-width ADD control. */
  footerCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 6,
    minHeight: 0,
  },
  prices: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  pricesCompact: {
    flex: 0,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-start',
    gap: 5,
  },
  price: {
    fontFamily: fonts.extrabold,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: -0.3,
    color: colors.text,
  },
  priceCompact: {
    fontSize: 14,
    lineHeight: 18,
  },
  mrp: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 13,
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
  mrpCompact: {
    fontSize: 11,
    lineHeight: 13,
  },
  mrpStacked: {
    flexShrink: 1,
  },
  mrpHidden: {
    opacity: 0,
    textDecorationLine: 'none',
  },
  actionSlot: {
    width: ACTION_WIDTH,
    height: CART_STEPPER_HEIGHT,
    flexShrink: 0,
  },
  actionSlotCompact: {
    width: '100%',
    alignSelf: 'stretch',
  },
  oos: {
    width: '100%',
    height: '100%',
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.softBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  oosLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    includeFontPadding: false,
  },
});
