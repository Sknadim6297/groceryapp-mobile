import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { SoftIcon, type SoftIconName } from '@/components/ui/SoftIcon';
import { colors, fonts, iconSizes } from '@/constants/theme';

type SectionHeaderProps = {
  title: string;
  subtitle?: string;
  showHeart?: boolean;
  icon?: SoftIconName;
  /** Custom label for trailing link (defaults to "View all"). */
  actionLabel?: string;
  /** When set, action uses this instead of /shop. */
  onViewAll?: () => void;
};

export function SectionHeader({
  title,
  subtitle,
  showHeart,
  icon,
  actionLabel = 'View all',
  onViewAll,
}: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          {icon ? <SoftIcon name={icon} size={iconSizes.action} color={colors.primaryInk} /> : null}
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.25} style={styles.title}>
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${actionLabel} ${title}`}
        hitSlop={8}
        onPress={() => {
          if (onViewAll) {
            onViewAll();
            return;
          }
          router.push('/shop');
        }}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
        <Text maxFontSizeMultiplier={1.2} style={styles.actionLabel}>
          {actionLabel}
        </Text>
        <AppIcon name="chevron" color={colors.primaryInk} size={iconSizes.indicator} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
    color: colors.text,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 36,
    paddingLeft: 8,
    flexShrink: 0,
  },
  actionLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  pressed: {
    opacity: 0.7,
  },
});
