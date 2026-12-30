import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { Burst, PressScale, RollingValue, springs, usePulse } from '@/components/ui/Motion';
import { colors, fonts, homeLayout, radii, shadow } from '@/constants/theme';
import { useMockCart } from '@/context/MockCartContext';
import { isProductInStock } from '@/data/resolveWishlistProducts';
import { useResolvedCartLines } from '@/hooks/useResolvedCartLines';
import type { DemoProduct } from '@/types/catalog';
import { buildCartBill, formatRupee } from '@/utils/cartBill';
import { hapticLight } from '@/utils/haptics';

/** Space the page reserves so the bar never covers the last row. */
export const FLOATING_CART_CLEARANCE = 84;
const THUMB = 38;
const MAX_THUMBS = 3;
const BURST_COLORS = [colors.primary, colors.primaryDark, colors.brightYellow] as const;

/** Live cart summary floating above the tab bar. */
export function FloatingCartBar({ testID = 'home-floating-cart' }: { testID?: string } = {}) {
  const { totalCount, hydrated } = useMockCart();
  const { known } = useResolvedCartLines();
  const { width } = useWindowDimensions();
  const [burst, setBurst] = useState(0);
  const previous = useRef<number | null>(null);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    const before = previous.current;
    previous.current = totalCount;
    if (before !== null && totalCount > before) {
      setBurst((value) => value + 1);
    }
  }, [hydrated, totalCount]);

  if (totalCount <= 0) {
    return null;
  }

  // Same rule as the cart screen: only in-stock lines count toward the total.
  const bill = buildCartBill(known.filter((line) => isProductInStock(line.product)));
  const showTotal = known.length > 0 && bill.itemCount === totalCount;
  const thumbs = known.slice(width < 360 ? -2 : -MAX_THUMBS).map((line) => line.product);

  return (
    <CartPill
      count={totalCount}
      total={showTotal ? bill.itemTotal : null}
      thumbs={thumbs}
      burst={burst}
      testID={testID}
    />
  );
}

function CartPill({
  count,
  total,
  thumbs,
  burst,
  testID,
}: {
  testID: string;
  count: number;
  total: number | null;
  thumbs: DemoProduct[];
  burst: number;
}) {
  const reduced = useReducedMotion();
  const enter = useSharedValue(reduced ? 1 : 0);
  const pulse = usePulse(count);

  useEffect(() => {
    enter.set(reduced ? 1 : withSpring(1, springs.glide));
  }, [enter, reduced]);

  const motionStyle = useAnimatedStyle(() => {
    const e = enter.get();
    return {
      opacity: Math.min(1, e * 1.5),
      transform: [{ translateY: (1 - e) * 70 }, { scale: 1 + pulse.get() * 0.025 }],
    };
  });

  const countLabel = `${count} ${count === 1 ? 'item' : 'items'}`;
  const totalLabel = total !== null ? formatRupee(total) : null;

  return (
    <Animated.View style={[styles.wrap, motionStyle]}>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`View cart, ${countLabel}${totalLabel ? `, ${totalLabel}` : ''}`}
        pressedScale={0.97}
        onPress={() => {
          void hapticLight();
          router.navigate('/cart');
        }}
        style={styles.pill}
        testID={testID}>
        <View style={styles.thumbs} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {thumbs.length > 0 ? (
            thumbs.map((product, index) => <Thumb key={product.id} product={product} stacked={index > 0} />)
          ) : (
            <View style={[styles.thumb, styles.thumbFallback]}>
              <AppIcon name="basket" color={colors.ink} size={18} />
            </View>
          )}
          <Burst fire={burst} radius={34} palette={BURST_COLORS} />
        </View>
        <View style={styles.copy}>
          <RollingValue value={count} label={countLabel} lineHeight={20} style={styles.count} />
          {total !== null && totalLabel ? (
            <RollingValue value={total} label={totalLabel} lineHeight={16} style={styles.total} />
          ) : (
            <Text style={styles.total}>In your cart</Text>
          )}
        </View>
        <View style={styles.cta}>
          <Text maxFontSizeMultiplier={1.2} style={styles.ctaLabel}>
            View cart
          </Text>
          <AppIcon name="chevron" color={colors.ink} size={16} strokeWidth={2.4} />
        </View>
      </PressScale>
    </Animated.View>
  );
}

function Thumb({ product, stacked }: { product: DemoProduct; stacked: boolean }) {
  const reduced = useReducedMotion();
  const grow = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    grow.set(reduced ? 1 : withSpring(1, springs.pop));
  }, [grow, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: grow.get() }] }));

  return (
    <Animated.View style={[styles.thumb, stacked && styles.thumbStacked, style]}>
      <CatalogImage source={product.image} style={styles.thumbImage} framed inset={3} identityKey={product.id} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    minWidth: 0,
    maxWidth: homeLayout.maxWidth,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 60,
    padding: 8,
    paddingLeft: 10,
    borderRadius: radii.sheet,
    backgroundColor: colors.ink,
    ...shadow.fab,
  },
  thumbs: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  thumbStacked: {
    marginLeft: -16,
  },
  thumbFallback: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  count: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.white,
  },
  total: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.brightYellow,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 44,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
  },
  ctaLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
  },
});
