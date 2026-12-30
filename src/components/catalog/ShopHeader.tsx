import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { PressScale, Reveal, usePulse } from '@/components/ui/Motion';
import { colors, fonts, homeLayout, iconSizes, radii } from '@/constants/theme';
import { useWishlist } from '@/context/WishlistContext';
import { profileRoutes } from '@/navigation/profileRoutes';
import { navigateBackOrReplace } from '@/navigation/safeBack';

type ShopHeaderProps = {
  title: string;
  eyebrow?: string;
  /** Short count shown beside the title. */
  badge?: string;
  compact?: boolean;
  showBack?: boolean;
  /** Where Back goes when there is no history. */
  fallbackHref?: Href;
  /** Replaces the default wishlist shortcut. */
  actions?: ReactNode;
  /** Prefix for test ids. */
  idPrefix?: string;
  /** Search field and anything anchored beneath it. */
  children?: ReactNode;
};

/** Compact branded header for the Shop listing. */
export function ShopHeader({
  title,
  eyebrow = 'MayapurBazaar',
  badge,
  compact = false,
  showBack = true,
  fallbackHref = '/home',
  actions,
  idPrefix = 'shop',
  children,
}: ShopHeaderProps) {
  const insets = useSafeAreaInsets();
  const { count } = useWishlist();
  const pulse = usePulse(count, count > 0);
  const heartMotion = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.get() * 0.3 }] }));

  return (
    <View style={[styles.header, compact && styles.headerCompact, { paddingTop: insets.top + 8 }]} testID={`${idPrefix}-header`}>
      <StatusBar style="dark" />
      <View pointerEvents="none" aria-hidden style={styles.backdrop}>
        <LinearGradient
          colors={[colors.primary, colors.brightYellow, colors.softYellow]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.6, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.halo} />
      </View>

      <View style={styles.row}>
        {showBack ? (
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={4}
            pressedScale={0.9}
            onPress={() => navigateBackOrReplace(fallbackHref)}
            style={styles.action}
            testID={`${idPrefix}-back`}>
            <AppIcon name="back" color={colors.text} size={iconSizes.action} strokeWidth={2.2} />
          </PressScale>
        ) : null}
        <View style={styles.logo} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <BrandLogo height={compact ? 28 : 32} radius={8} />
        </View>
        <Reveal replayKey={title} offset={5} style={styles.copy}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.eyebrow}>
            {eyebrow}
          </Text>
          {badge ? (
            <View style={styles.titleRow}>
              <Text
                accessibilityRole="header"
                accessibilityLabel={`${title}, ${badge}`}
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
                style={[styles.title, styles.titleShrink, compact && styles.titleCompact]}
                testID={`${idPrefix}-title`}>
                {title}
              </Text>
              <View style={styles.countPill} aria-hidden accessibilityElementsHidden importantForAccessibility="no">
                <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.countLabel} testID={`${idPrefix}-count`}>
                  {badge}
                </Text>
              </View>
            </View>
          ) : (
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
              style={[styles.title, compact && styles.titleCompact]}
              testID={`${idPrefix}-title`}>
              {title}
            </Text>
          )}
        </Reveal>
        {actions ?? (
          <PressScale
            accessibilityRole="button"
            accessibilityLabel={count > 0 ? `Wishlist, ${count} saved` : 'Wishlist'}
            hitSlop={4}
            pressedScale={0.9}
            onPress={() => router.push(profileRoutes.wishlist)}
            style={styles.action}
            testID="shop-wishlist">
            <Animated.View style={heartMotion}>
              <AppIcon
                name={count > 0 ? 'heartFill' : 'heart'}
                color={count > 0 ? colors.danger : colors.text}
                size={iconSizes.action}
              />
            </Animated.View>
            {count > 0 ? (
              <View style={styles.badge} aria-hidden accessibilityElementsHidden>
                <Text style={styles.badgeText}>{count > 99 ? '99+' : String(count)}</Text>
              </View>
            ) : null}
          </PressScale>
        )}
      </View>
      {children}
    </View>
  );
}

/** Round header control shared with screens that pass their own actions. */
export const headerActionStyle = {
  width: 40,
  height: 40,
  borderRadius: 20,
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: 'rgba(255, 255, 255, 0.85)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.9)',
} as const;

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.brightYellow,
    borderBottomLeftRadius: radii.sheet,
    borderBottomRightRadius: radii.sheet,
    paddingHorizontal: homeLayout.gutter,
    paddingBottom: 12,
    gap: 10,
    zIndex: 30,
  },
  headerCompact: {
    paddingHorizontal: 12,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    borderBottomLeftRadius: radii.sheet,
    borderBottomRightRadius: radii.sheet,
    overflow: 'hidden',
  },
  halo: {
    position: 'absolute',
    top: -90,
    right: -50,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  action: headerActionStyle,
  logo: {
    padding: 2,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.2,
    color: colors.primaryInk,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 18,
    lineHeight: 23,
    letterSpacing: -0.3,
    color: colors.text,
  },
  titleCompact: {
    fontSize: 16,
    lineHeight: 21,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleShrink: {
    flexShrink: 1,
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radii.pill,
    backgroundColor: colors.ink,
  },
  countLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 16,
    color: colors.primary,
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 3,
    borderRadius: 9,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.primary,
  },
});
