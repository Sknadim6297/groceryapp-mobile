import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { DiscountOff } from '@/components/ui/DiscountOff';
import { colors, fonts, iconSizes, radii, shadow } from '@/constants/theme';
import { useMockCart } from '@/context/MockCartContext';
import { useWishlist } from '@/context/WishlistContext';
import { isProductInStock } from '@/data/resolveWishlistProducts';
import { isDiscountedProduct } from '@/utils/productFilters';
import { computeUnitPrice } from '@/utils/unitPrice';
import type { DemoProduct } from '@/types/catalog';
import { formatRupee } from '@/utils/cartBill';
import { hapticLight, hapticSelection } from '@/utils/haptics';

type ProductCardProps = {
  product: DemoProduct;
  /** Slightly tighter typography & stacked action row on narrow widths. */
  compact?: boolean;
};

/** Fixed cart control width so ADD <-> stepper never reflows the grid. */
const ACTION_WIDTH = 82;
const ACTION_HEIGHT = 34;

function ProductCardComponent({ product, compact = false }: ProductCardProps) {
  const { add, quantities, setQuantity } = useMockCart();
  const { isSaved, toggle } = useWishlist();
  const quantity = quantities[product.id] ?? 0;
  const saved = isSaved(product.id);
  const inStock = isProductInStock(product);
  const showMrp = product.compareAt != null && product.compareAt > product.price;
  const unitPrice = !compact ? computeUnitPrice(product.price, product.unit) : null;

  function openProduct() {
    const id = product.id.trim();
    if (!id) {
      return;
    }
    router.push({ pathname: '/product/[id]', params: { id } });
  }

  function toggleWish() {
    void hapticSelection();
    toggle(product.id);
  }

  return (
    <View style={[styles.card, compact && styles.cardCompact, !inStock && styles.cardMuted]}>
      {/*
        Wishlist must be a sibling of the open-product Pressable — not a child.
        On web, nested Pressables become nested <button>s and break hydration.
      */}
      <View style={styles.details}>
        <View style={[styles.photoFrame, compact && styles.photoFrameCompact]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${product.name}`}
            onPress={openProduct}
            style={styles.photoHit}>
            {isDiscountedProduct(product) && product.discountLabel ? (
              <DiscountOff label={product.discountLabel} tone="deal" />
            ) : null}
            <CatalogImage
              source={product.image}
              style={styles.photo}
              label={product.name}
              contentFit="cover"
              identityKey={product.id}
            />
            {!inStock ? (
              <View style={styles.oosBadge}>
                <Text style={styles.oosBadgeLabel}>OUT OF STOCK</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
            accessibilityState={{ selected: saved }}
            hitSlop={6}
            onPress={toggleWish}
            style={({ pressed }) => [styles.wishBtn, pressed && styles.wishPressed]}
            testID={`product-wish-${product.id}`}>
            <AppIcon
              name={saved ? 'heartFill' : 'heart'}
              color={saved ? colors.danger : colors.textSecondary}
              size={iconSizes.indicator}
            />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${product.name}`}
          onPress={openProduct}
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

      <View style={[styles.footer, compact && styles.footerCompact]}>
        <View style={[styles.prices, compact && styles.pricesCompact]}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={[styles.price, compact && styles.priceCompact]}>
            {formatRupee(product.price)}
          </Text>
          {showMrp ? (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.mrp, compact && styles.mrpCompact]}>
              {formatRupee(product.compareAt ?? 0)}
            </Text>
          ) : (
            <Text style={[styles.mrp, styles.mrpHidden]}> </Text>
          )}
        </View>

        <View style={[styles.actionSlot, compact && styles.actionSlotCompact]}>
          {!inStock && quantity <= 0 ? (
            <View style={styles.oos}>
              <Text style={styles.oosLabel}>OUT</Text>
            </View>
          ) : quantity > 0 ? (
            <View style={styles.stepper} accessibilityRole="adjustable" accessibilityValue={{ min: 0, now: quantity }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Decrease ${product.name}`}
                hitSlop={6}
                onPress={() => {
                  void hapticLight();
                  setQuantity(product.id, quantity - 1);
                }}
                style={({ pressed }) => [styles.step, pressed && styles.pressed]}>
                <AppIcon name="minus" color={colors.text} size={14} />
              </Pressable>
              <View style={styles.countSlot}>
                <Text style={styles.count} numberOfLines={1}>
                  {quantity}
                </Text>
              </View>
              {inStock ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Increase ${product.name}`}
                  hitSlop={6}
                  onPress={() => {
                    void hapticLight();
                    setQuantity(product.id, quantity + 1);
                  }}
                  style={({ pressed }) => [styles.step, pressed && styles.pressed]}>
                  <AppIcon name="plus" color={colors.text} size={14} />
                </Pressable>
              ) : (
                <View style={styles.step} accessibilityElementsHidden>
                  <AppIcon name="plus" color={colors.border} size={14} />
                </View>
              )}
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Add ${product.name} to the basket`}
              onPress={() => {
                void hapticLight();
                add(product.id);
              }}
              style={({ pressed }) => [styles.add, pressed && styles.pressed]}
              testID={`product-add-${product.id}`}>
              <Text style={styles.addLabel}>ADD</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

export const ProductCard = memo(ProductCardComponent);

const styles = StyleSheet.create({
  card: {
    flex: 1,
    width: '100%',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.white,
    padding: 10,
    overflow: 'hidden',
    ...shadow.soft,
  },
  cardCompact: {
    padding: 8,
    borderRadius: 14,
  },
  cardMuted: {
    opacity: 0.92,
  },
  details: {
    minWidth: 0,
  },
  photoFrame: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoFrameCompact: {
    borderRadius: 10,
  },
  photoHit: {
    width: '100%',
    height: '100%',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  copyHit: {
    minWidth: 0,
  },
  wishBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    zIndex: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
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
    color: colors.textSecondary,
    letterSpacing: 0.3,
  },
  name: {
    marginTop: 8,
    minHeight: 38,
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
    includeFontPadding: false,
  },
  nameCompact: {
    minHeight: 34,
    fontSize: 13,
    lineHeight: 17,
  },
  unit: {
    marginTop: 2,
    minHeight: 16,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
    includeFontPadding: false,
  },
  unitPrice: {
    marginTop: 1,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    includeFontPadding: false,
  },
  footer: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minHeight: ACTION_HEIGHT,
  },
  /** Narrow cards: price sits neatly above full-width ADD control. */
  footerCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
    minHeight: 0,
  },
  prices: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    gap: 1,
  },
  pricesCompact: {
    flex: 0,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  price: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
  },
  priceCompact: {
    fontSize: 15,
    lineHeight: 18,
  },
  mrp: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
  mrpCompact: {
    fontSize: 11,
    lineHeight: 14,
  },
  mrpHidden: {
    opacity: 0,
    textDecorationLine: 'none',
  },
  actionSlot: {
    width: ACTION_WIDTH,
    height: ACTION_HEIGHT,
    flexShrink: 0,
  },
  actionSlotCompact: {
    width: '100%',
    alignSelf: 'stretch',
  },
  add: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.text,
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
  oos: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.softBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  oosLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.textSecondary,
    includeFontPadding: false,
  },
  stepper: {
    width: '100%',
    height: '100%',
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
    minWidth: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countSlot: {
    minWidth: 22,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: {
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.text,
    includeFontPadding: false,
  },
  pressed: {
    opacity: 0.82,
  },
});
