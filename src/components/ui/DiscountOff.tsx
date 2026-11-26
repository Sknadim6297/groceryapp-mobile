import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/constants/theme';

type DiscountOffProps = {
  label: string;
  /** Sit in the text column instead of over the photo. */
  inline?: boolean;
  /** `deal` = warm muted Mayapur gold ribbon (listing cards). `success` = crisp dark/gold badge. */
  tone?: 'success' | 'deal';
};

/** Discount badge — refined Mayapur muted gold or crisp charcoal highlight. */
export function DiscountOff({ label, inline = false, tone = 'deal' }: DiscountOffProps) {
  const isDeal = tone === 'deal';
  return (
    <View
      pointerEvents="none"
      style={[
        styles.badge,
        isDeal ? styles.deal : styles.success,
        inline ? styles.inline : styles.overlay,
      ]}>
      <Text numberOfLines={1} style={[styles.label, isDeal ? styles.dealLabel : styles.successLabel]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  success: {
    backgroundColor: colors.ink,
  },
  deal: {
    backgroundColor: colors.softYellow,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderWarm,
  },
  overlay: {
    position: 'absolute',
    top: 6,
    left: 6,
    zIndex: 2,
  },
  inline: {
    marginBottom: 2,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 0.2,
  },
  dealLabel: {
    color: colors.primaryInk,
  },
  successLabel: {
    color: colors.brightYellow,
  },
});
