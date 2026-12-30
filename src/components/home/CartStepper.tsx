import { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale, RollingValue, springs, usePulse, type PressScaleHandle } from '@/components/ui/Motion';
import { colors, fonts, radii } from '@/constants/theme';
import { hapticLight } from '@/utils/haptics';

export const CART_STEPPER_HEIGHT = 34;

type CartStepperProps = {
  productId: string;
  productName: string;
  quantity: number;
  inStock: boolean;
  onAdd: () => void;
  onChange: (quantity: number) => void;
  /** Full-size control for the product page footer. */
  large?: boolean;
  /** Highest allowed quantity. The plus control is disabled once reached. */
  max?: number;
  /** Called when the shopper taps plus at the limit. */
  onLimit?: () => void;
  disabled?: boolean;
};

/** ADD button that morphs into a quantity stepper inside the same footprint. */
export function CartStepper({
  productId,
  productName,
  quantity,
  inStock,
  onAdd,
  onChange,
  large = false,
  max,
  onLimit,
  disabled = false,
}: CartStepperProps) {
  const reduced = useReducedMotion();
  const active = quantity > 0;
  const morph = useSharedValue(active ? 1 : 0);
  const pulse = usePulse(quantity, active);
  const addRef = useRef<PressScaleHandle | null>(null);
  const increaseRef = useRef<PressScaleHandle | null>(null);
  const decreaseRef = useRef<PressScaleHandle | null>(null);
  const moveFocus = useRef(false);
  const atLimit = max !== undefined && quantity >= max;
  const iconSize = large ? 20 : 16;

  useEffect(() => {
    const target = active ? 1 : 0;
    morph.set(reduced ? target : withSpring(target, springs.settle));
    if (moveFocus.current) {
      moveFocus.current = false;
      const next = active ? (increaseRef.current ?? decreaseRef.current) : addRef.current;
      (next as { focus?: () => void } | null)?.focus?.();
    }
  }, [active, morph, reduced]);

  const fill = useAnimatedStyle(() => {
    const p = morph.get();
    return { opacity: p, transform: [{ scaleX: interpolate(p, [0, 1], [0.4, 1]) }] };
  });
  const minusIn = useAnimatedStyle(() => {
    const p = morph.get();
    return { opacity: p, transform: [{ translateX: (1 - p) * 18 }] };
  });
  const plusIn = useAnimatedStyle(() => {
    const p = morph.get();
    return { opacity: p, transform: [{ translateX: (1 - p) * -18 }] };
  });
  const bump = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.get() * (large ? 0.025 : 0.05) }] }));

  function keepFocus(node: PressScaleHandle | null) {
    if (Platform.OS !== 'web' || !node) {
      return;
    }
    const doc = (globalThis as { document?: { activeElement?: unknown } }).document;
    moveFocus.current = doc?.activeElement === node;
  }

  return (
    <Animated.View style={[styles.shell, bump]}>
      <Animated.View pointerEvents="none" style={[styles.fill, large && styles.roundLarge, fill]} />
      {active ? (
        <View style={[styles.row, large && styles.roundLarge]}>
          <Animated.View style={[styles.stepSlot, minusIn]}>
            <Pressable
              ref={decreaseRef}
              accessibilityRole="button"
              accessibilityLabel={`Decrease ${productName}`}
              hitSlop={{ top: 6, bottom: 6, left: 4 }}
              onPress={() => {
                void hapticLight();
                if (quantity <= 1) {
                  keepFocus(decreaseRef.current);
                }
                onChange(quantity - 1);
              }}
              style={({ pressed }) => [styles.step, pressed && styles.stepPressed]}
              testID={large ? 'product-qty-minus' : undefined}>
              <AppIcon name="minus" color={colors.primary} size={iconSize} strokeWidth={2.4} />
            </Pressable>
          </Animated.View>
          <View
            style={[styles.countSlot, large && styles.countSlotLarge]}
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={`${quantity} in cart`}
            testID={large ? 'product-qty-value' : undefined}>
            <RollingValue
              value={quantity}
              lineHeight={large ? 24 : 18}
              style={[styles.count, large && styles.countLarge]}
              containerStyle={styles.countRoll}
            />
          </View>
          {inStock ? (
            <Animated.View style={[styles.stepSlot, plusIn]}>
              <Pressable
                ref={increaseRef}
                accessibilityRole="button"
                accessibilityLabel={atLimit ? `Increase ${productName}, limit reached` : `Increase ${productName}`}
                accessibilityState={atLimit ? { disabled: true } : undefined}
                aria-disabled={atLimit || undefined}
                hitSlop={{ top: 6, bottom: 6, right: 4 }}
                onPress={() => {
                  void hapticLight();
                  if (atLimit) {
                    onLimit?.();
                    return;
                  }
                  onChange(quantity + 1);
                }}
                style={({ pressed }) => [styles.step, pressed && !atLimit && styles.stepPressed]}
                testID={large ? 'product-qty-plus' : undefined}>
                <AppIcon
                  name="plus"
                  color={atLimit ? colors.textSecondary : colors.primary}
                  size={iconSize}
                  strokeWidth={2.4}
                />
              </Pressable>
            </Animated.View>
          ) : (
            <View style={[styles.stepSlot, styles.step]} aria-hidden accessibilityElementsHidden>
              <AppIcon name="plus" color={colors.textSecondary} size={iconSize} />
            </View>
          )}
        </View>
      ) : (
        <PressScale
          ref={addRef}
          accessibilityRole="button"
          accessibilityLabel={large ? `Add ${productName} to cart` : `Add ${productName} to the basket`}
          accessibilityState={disabled ? { disabled: true } : undefined}
          disabled={disabled || undefined}
          hitSlop={5}
          pressedScale={large ? 0.97 : 0.93}
          onPress={() => {
            void hapticLight();
            keepFocus(addRef.current);
            onAdd();
          }}
          style={[styles.add, large && styles.addLarge, disabled && styles.addDisabled]}
          testID={large ? 'product-add-to-cart' : `product-add-${productId}`}>
          {large ? <AppIcon name="cart" color={colors.ink} size={18} strokeWidth={2.2} /> : null}
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.addLabel, large && styles.addLabelLarge]}>
            {large ? 'Add to cart' : 'ADD'}
          </Text>
          {large ? null : <AppIcon name="plus" color={colors.text} size={14} strokeWidth={2.6} />}
        </PressScale>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shell: {
    width: '100%',
    height: '100%',
  },
  fill: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.sm,
    backgroundColor: colors.ink,
  },
  roundLarge: {
    borderRadius: radii.md,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  stepSlot: {
    flex: 1,
    minWidth: 26,
  },
  step: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPressed: {
    backgroundColor: 'rgba(245, 217, 120, 0.22)',
  },
  countSlot: {
    minWidth: 20,
    justifyContent: 'center',
  },
  countSlotLarge: {
    minWidth: 32,
  },
  countRoll: {
    alignItems: 'center',
  },
  count: {
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.white,
    includeFontPadding: false,
  },
  countLarge: {
    fontFamily: fonts.extrabold,
    fontSize: 18,
    lineHeight: 24,
  },
  add: {
    flex: 1,
    flexDirection: 'row',
    gap: 3,
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderColor: colors.primaryDark,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addLarge: {
    gap: 8,
    paddingHorizontal: 8,
    borderRadius: radii.md,
    borderWidth: 0,
    backgroundColor: colors.primary,
  },
  addDisabled: {
    backgroundColor: colors.softYellow,
  },
  addLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
    letterSpacing: 0.6,
    includeFontPadding: false,
  },
  addLabelLarge: {
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0,
  },
});
