import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { headerActionStyle } from '@/components/catalog/ShopHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { Burst, PressScale, usePulse } from '@/components/ui/Motion';
import { colors, iconSizes } from '@/constants/theme';
import { useWishlist } from '@/context/WishlistContext';
import { hapticSelection } from '@/utils/haptics';

const WISH_BURST = [colors.danger, colors.primaryInk] as const;

/** Wishlist and share controls for the product page header. */
export function ProductHeaderActions({
  productId,
  productName,
  onShare,
}: {
  productId: string;
  productName: string;
  onShare: () => void;
}) {
  const { isSaved, toggle } = useWishlist();
  const saved = isSaved(productId);
  const [burst, setBurst] = useState(0);
  const wishPulse = usePulse(saved, saved);
  const heartMotion = useAnimatedStyle(() => ({ transform: [{ scale: 1 + wishPulse.get() * 0.4 }] }));

  return (
    <View style={styles.row}>
      <View>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={saved ? `Remove ${productName} from wishlist` : `Save ${productName} to wishlist`}
          accessibilityState={{ selected: saved }}
          aria-pressed={saved}
          hitSlop={3}
          pressedScale={0.9}
          onPress={() => {
            void hapticSelection();
            if (!saved) {
              setBurst((count) => count + 1);
            }
            toggle(productId);
          }}
          style={[headerActionStyle, saved && styles.saved]}
          testID="product-wishlist">
          <Animated.View style={heartMotion}>
            <AppIcon name={saved ? 'heartFill' : 'heart'} color={saved ? colors.danger : colors.text} size={iconSizes.action} />
          </Animated.View>
        </PressScale>
        <Burst fire={burst} radius={26} palette={WISH_BURST} />
      </View>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`Share ${productName}`}
        hitSlop={3}
        pressedScale={0.9}
        onPress={onShare}
        style={headerActionStyle}
        testID="product-share">
        <AppIcon name="share" color={colors.text} size={iconSizes.input} />
      </PressScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saved: {
    backgroundColor: colors.dangerSoft,
  },
});
