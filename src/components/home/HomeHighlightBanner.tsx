import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${subtitle}`}
        onPress={() => router.push('/coupons')}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <View style={styles.iconBox}>
          <AppIcon name="coupons" color={colors.primaryInk} size={iconSizes.action} />
        </View>
        <View style={styles.copy}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.title}>
            {title}
          </Text>
          <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={styles.subtitle}>
            {subtitle}
          </Text>
        </View>
        <View style={styles.cta}>
          <Text style={styles.ctaLabel}>View</Text>
          <AppIcon name="chevron" color={colors.primaryInk} size={iconSizes.indicator} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: homeLayout.gutter,
    marginTop: 14,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.softYellow,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...shadow.soft,
  },
  pressed: {
    opacity: 0.88,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderWarm,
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
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.white,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderWarm,
    flexShrink: 0,
  },
  ctaLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
});
