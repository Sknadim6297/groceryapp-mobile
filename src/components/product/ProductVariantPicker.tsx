import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale, usePulse } from '@/components/ui/Motion';
import { colors, fonts, radii } from '@/constants/theme';
import { useMockCart } from '@/context/MockCartContext';
import { formatRupee } from '@/utils/cartBill';
import { hapticSelection } from '@/utils/haptics';
import { resolveProductStock, type ProductVariant } from '@/utils/productDetailInfo';
import { isDiscountedProduct } from '@/utils/productFilters';

const GAP = 8;

/** Pack size choices for one product. */
export function ProductVariantPicker({
  variants,
  selectedId,
  width,
  onSelect,
}: {
  variants: readonly ProductVariant[];
  selectedId: string;
  /** Available row width. */
  width: number;
  onSelect: (id: string) => void;
}) {
  const { quantities } = useMockCart();
  const fit = Math.max(2, Math.min(variants.length, Math.floor((width + GAP) / (96 + GAP)), 4));
  // Four options sit more evenly as two rows of two.
  const columns = variants.length === 4 && fit === 3 ? 2 : fit;
  const tileWidth = Math.floor((width - GAP * (columns - 1)) / columns);
  return (
    <View style={styles.wrap} testID="product-variants">
      <Text accessibilityRole="header" style={styles.title}>
        Select pack size
      </Text>
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Pack size">
          {variants.map((variant) => (
            <VariantTile
              key={variant.product.id}
              variant={variant}
              width={tileWidth}
              selected={variant.product.id === selectedId}
              inCart={quantities[variant.product.id] ?? 0}
              onSelect={onSelect}
            />
          ))}
        </View>
    </View>
  );
}

function VariantTile({
  variant: { product, pack },
  width,
  selected,
  inCart,
  onSelect,
}: {
  variant: ProductVariant;
  width: number;
  selected: boolean;
  inCart: number;
  onSelect: (id: string) => void;
}) {
  const stock = resolveProductStock(product);
  const discounted = isDiscountedProduct(product);
  const pulse = usePulse(selected, selected);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.get() * 0.04 }] }));
  const note = !stock.inStock ? 'Out of stock' : inCart > 0 ? `${inCart} in cart` : pack.unitPrice;

  return (
    <Animated.View style={[{ width }, motion]}>
      <PressScale
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        aria-checked={selected}
        accessibilityLabel={[pack.label, formatRupee(product.price), stock.inStock ? product.discountLabel : null, note]
          .filter(Boolean)
          .join(', ')}
        onPress={() => {
          if (!selected) {
            void hapticSelection();
            onSelect(product.id);
          }
        }}
        style={[styles.tile, selected && styles.tileOn]}
        testID={`product-variant-${product.id}`}>
        <View style={[styles.top, selected && styles.topOn]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.topLabel}>
            {stock.inStock && discounted && product.discountLabel ? product.discountLabel : ' '}
          </Text>
          {selected ? (
            <View style={styles.check}>
              <AppIcon name="check" color={colors.primary} size={10} strokeWidth={3} />
            </View>
          ) : null}
        </View>
        <View style={[styles.body, !stock.inStock && styles.bodyOut]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.size}>
            {pack.label}
          </Text>
          <View style={styles.prices}>
            <Text maxFontSizeMultiplier={1.2} style={styles.price}>
              {formatRupee(product.price)}
            </Text>
            {discounted ? (
              <Text maxFontSizeMultiplier={1.2} style={styles.mrp}>
                {formatRupee(product.compareAt ?? 0)}
              </Text>
            ) : null}
          </View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[styles.note, !stock.inStock && styles.noteOut, stock.inStock && inCart > 0 && styles.noteCart]}>
            {note ?? ' '}
          </Text>
        </View>
      </PressScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  group: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  tile: {
    flexGrow: 1,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  tileOn: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.cream,
  },
  top: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 8,
    backgroundColor: colors.surfaceMuted,
  },
  topOn: {
    backgroundColor: colors.brightYellow,
  },
  topLabel: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 13,
    color: colors.primaryInk,
  },
  check: {
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  body: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 2,
  },
  bodyOut: {
    opacity: 0.7,
  },
  size: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  prices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: 4,
  },
  price: {
    fontFamily: fonts.extrabold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  mrp: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
  note: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
  },
  noteOut: {
    fontFamily: fonts.semibold,
    color: colors.danger,
  },
  noteCart: {
    fontFamily: fonts.semibold,
    color: colors.primaryInk,
  },
});
