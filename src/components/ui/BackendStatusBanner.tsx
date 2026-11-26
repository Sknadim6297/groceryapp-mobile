import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { colors, fonts, radii, space } from '@/constants/theme';

type BackendStatusBannerProps = {
  title?: string;
  message: string;
  icon?: AppIconName;
  badgeLabel?: string;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
};

/**
 * Honest status disclosure for screens or actions awaiting live backend APIs.
 * Keeps MayapurBazaar branding without simulating unsupported transactions.
 */
export function BackendStatusBanner({
  title = 'Backend Integration Pending',
  message,
  icon = 'info',
  badgeLabel = 'Coming Soon',
  actionLabel,
  onAction,
  testID,
}: BackendStatusBannerProps) {
  return (
    <View style={styles.banner} accessibilityRole="text" testID={testID}>
      <View style={styles.topRow}>
        <View style={styles.titleWrap}>
          <AppIcon name={icon} color={colors.primaryInk} size={16} />
          <Text style={styles.title}>{title}</Text>
        </View>
        {badgeLabel ? (
          <View style={styles.pill}>
            <Text style={styles.pillLabel}>{badgeLabel}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <Text style={styles.actionLabel}>{actionLabel}</Text>
          <AppIcon name="chevron" color={colors.primaryInk} size={14} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: radii.md,
    backgroundColor: colors.softYellow,
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    gap: 6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
    flexShrink: 1,
  },
  pill: {
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryDark,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillLabel: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    lineHeight: 13,
    color: colors.primaryInk,
  },
  message: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text,
  },
  action: {
    alignSelf: 'flex-start',
    marginTop: 2,
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.primaryInk,
  },
  pressed: {
    opacity: 0.78,
  },
});
