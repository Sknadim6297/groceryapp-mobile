import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale } from '@/components/ui/Motion';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, iconSizes, radii, shadow } from '@/constants/theme';

/**
 * Editorial secondary value strip below Category Discovery.
 * Preserves honest live messaging (no unverified % discounts in live mode).
 */
export function HomeHighlightBanner() {
  const title = UI_PREVIEW_MODE ? 'Big Savings on Daily Essentials' : 'Offers & Store Highlights';
  const subtitle = UI_PREVIEW_MODE
    ? 'Explore bundle prices and seasonal offers'
    : 'Browse available coupons & top picks from our store';

  return (
    <View style={styles.wrap}>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${subtitle}`}
        pressedScale={0.98}
        onPress={() => router.push('/coupons')}
        style={styles.card}>
        <View pointerEvents="none" style={[styles.notch, styles.notchTop]} />
        <View pointerEvents="none" style={[styles.notch, styles.notchBottom]} />
        <View style={styles.iconBox}>
          <AppIcon name="coupons" color={colors.ink} size={iconSizes.action} />
        </View>
        <View style={styles.perforation}>
          {[0, 1, 2, 3, 4].map((dot) => (
            <View key={dot} style={styles.perforationDot} />
          ))}
        </View>
        <View style={styles.copy}>
          <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={styles.title}>
            {title}
          </Text>
          <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={styles.subtitle}>
            {subtitle}
          </Text>
        </View>
        <View style={styles.cta}>
          <Text maxFontSizeMultiplier={1.2} style={styles.ctaLabel}>
            View
          </Text>
          <AppIcon name="chevron" color={colors.ink} size={14} strokeWidth={2.4} />
        </View>
      </PressScale>
    </View>
  );
}

const NOTCH_LEFT = 14 + 42 + 12 - 8;

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: homeLayout.gutter,
    marginTop: 16,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.ink,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 14,
    overflow: 'hidden',
    ...shadow.card,
  },
  notch: {
    position: 'absolute',
    left: NOTCH_LEFT,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.warmBackground,
  },
  notchTop: {
    top: -8,
  },
  notchBottom: {
    bottom: -8,
  },
  perforation: {
    gap: 4,
    marginHorizontal: -1,
  },
  perforationDot: {
    width: 2,
    height: 4,
    borderRadius: 1,
    backgroundColor: 'rgba(245, 217, 120, 0.45)',
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.white,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255, 255, 255, 0.78)',
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.primary,
    paddingLeft: 12,
    paddingRight: 8,
    minHeight: 32,
    borderRadius: radii.pill,
    flexShrink: 0,
  },
  ctaLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
  },
});
