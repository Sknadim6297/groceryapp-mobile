import { StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, radii } from '@/constants/theme';

const PREVIEW_BADGES: { icon: AppIconName; label: string }[] = [
  { icon: 'clock', label: '72 hours\nReplacement' },
  { icon: 'truck', label: 'Fast\nDelivery' },
  { icon: 'headset', label: '24/7\nSupport' },
];

const LIVE_BADGES: { icon: AppIconName; label: string }[] = [
  { icon: 'check', label: 'Quality\nChecked' },
  { icon: 'lock', label: 'Secure\nCheckout' },
  { icon: 'help', label: 'In-App\nHelp' },
];

export function ProductTrustBadges() {
  const badges = UI_PREVIEW_MODE ? PREVIEW_BADGES : LIVE_BADGES;
  return (
    <View style={styles.row}>
      {badges.map((badge, index) => (
        <View
          key={badge.label}
          style={[styles.badge, index > 0 && styles.divided]}
          accessible
          accessibilityLabel={badge.label.replace('\n', ' ')}>
          <View style={styles.icon}>
            <AppIcon name={badge.icon} color={colors.primaryInk} size={15} />
          </View>
          <Text maxFontSizeMultiplier={1.2} style={styles.label}>
            {badge.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  badge: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    gap: 5,
  },
  divided: {
    borderLeftWidth: 1,
    borderLeftColor: colors.borderWarm,
  },
  icon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brightYellow,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text,
    textAlign: 'center',
  },
});
