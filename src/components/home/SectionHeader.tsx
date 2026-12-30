import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale } from '@/components/ui/Motion';
import { SoftIcon, type SoftIconName } from '@/components/ui/SoftIcon';
import { colors, fonts, iconSizes, radii } from '@/constants/theme';

type SectionHeaderProps = {
  title: string;
  subtitle?: string;
  showHeart?: boolean;
  icon?: SoftIconName;
  /** Custom label for trailing link (defaults to "View all"). */
  actionLabel?: string;
  /** Longer spoken label when the visible one is shortened. */
  actionAccessibilityLabel?: string;
  /** When set, action uses this instead of /shop. */
  onViewAll?: () => void;
  /** Quieter heading for groups nested under another section. */
  nested?: boolean;
};

export function SectionHeader({
  title,
  subtitle,
  showHeart,
  icon,
  actionLabel = 'See All',
  actionAccessibilityLabel,
  onViewAll,
  nested = false,
}: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          {icon ? (
            <View style={styles.iconBadge}>
              <SoftIcon name={icon} size={iconSizes.indicator} color={colors.primaryInk} />
            </View>
          ) : nested ? (
            <View style={styles.nestedMark} />
          ) : null}
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.25}
            style={[styles.title, nested && styles.titleNested]}>
            {title}
          </Text>
          {showHeart ? (
            <AppIcon name="heart" color={colors.primaryInk} size={iconSizes.indicator} />
          ) : null}
        </View>
        {subtitle ? (
          <Text maxFontSizeMultiplier={1.25} style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={actionAccessibilityLabel ?? `${actionLabel} ${title}`}
        hitSlop={8}
        pressedScale={0.94}
        onPress={() => {
          if (onViewAll) {
            onViewAll();
            return;
          }
          router.push('/shop');
        }}
        style={[styles.action, nested && styles.actionNested]}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.actionLabel}>
          {actionLabel}
        </Text>
        <AppIcon name="chevron" color={colors.primaryInk} size={14} strokeWidth={2.2} />
      </PressScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: colors.brightYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nestedMark: {
    width: 4,
    height: 16,
    borderRadius: 2,
    backgroundColor: colors.primaryDark,
  },
  title: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
    color: colors.text,
  },
  titleNested: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textOnPrimaryMuted,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 32,
    maxWidth: '58%',
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.softYellow,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    flexShrink: 0,
  },
  actionNested: {
    minHeight: 28,
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    paddingRight: 0,
  },
  actionLabel: {
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
});
