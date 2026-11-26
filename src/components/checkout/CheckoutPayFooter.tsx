import { StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { colors, fonts, homeLayout, shadow } from '@/constants/theme';

type CheckoutPayFooterProps = {
  amountLabel: string;
  caption?: string;
  buttonLabel: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  showArrow?: boolean;
  bottomInset: number;
  onPress: () => void;
};

/** Sticky “To pay” bar shared by Checkout and Payment. */
export function CheckoutPayFooter({
  amountLabel,
  caption = 'To pay',
  buttonLabel,
  accessibilityLabel,
  disabled = false,
  loading = false,
  showArrow = true,
  bottomInset,
  onPress,
}: CheckoutPayFooterProps) {
  return (
    <View style={[styles.footer, { paddingBottom: Math.max(bottomInset, 10) }]}>
      <View style={styles.total}>
        <Text style={styles.caption}>{caption}</Text>
        <Text style={styles.amount}>{amountLabel}</Text>
      </View>
      <View style={styles.action}>
        <PrimaryButton
          label={buttonLabel}
          accessibilityLabel={accessibilityLabel ?? `${buttonLabel} · ${amountLabel}`}
          disabled={disabled}
          loading={loading}
          showArrow={showArrow}
          onPress={onPress}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 12,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...shadow.soft,
  },
  total: {
    gap: 2,
    minWidth: 76,
  },
  caption: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  amount: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.text,
  },
  action: {
    flex: 1,
    minWidth: 0,
  },
});
