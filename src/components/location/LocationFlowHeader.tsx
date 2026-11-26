import { router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { colors, fonts } from '@/constants/theme';

type LocationFlowHeaderProps = {
  title: string;
  fallbackHref?: Href;
  onBack?: () => void;
  /**
   * `brand` = ink header + white title (Select Delivery Location structure).
   * `plain` = white header + logo (map / manual steps).
   */
  variant?: 'plain' | 'brand';
};

/** Header for the delivery-location flow. */
export function LocationFlowHeader({
  title,
  fallbackHref = '/home',
  onBack,
  variant = 'plain',
}: LocationFlowHeaderProps) {
  const insets = useSafeAreaInsets();
  const brand = variant === 'brand';

  function handleBack() {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(fallbackHref);
  }

  if (brand) {
    return (
      <View style={[styles.brandWrap, { paddingTop: insets.top }]}>
        <StatusBar style="light" />
        <View style={styles.brandBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={10}
            onPress={handleBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <AppIcon name="back" color={colors.white} size={22} />
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.brandTitle}>
            {title}
          </Text>
          <View style={styles.side} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          onPress={handleBack}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <AppIcon name="back" color={colors.text} size={22} />
        </Pressable>
        <BrandLogo height={36} />
        <View style={styles.side} />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingBottom: 10,
  },
  brandWrap: {
    backgroundColor: colors.ink,
    paddingBottom: 14,
  },
  brandBar: {
    minHeight: 48,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.6,
    color: colors.white,
    textTransform: 'uppercase',
  },
  topRow: {
    minHeight: 48,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  side: {
    width: 44,
  },
  title: {
    marginTop: 2,
    paddingHorizontal: 20,
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    color: colors.text,
  },
  pressed: {
    opacity: 0.75,
  },
});
