import { StyleSheet, Text, View } from 'react-native';

import { SAVINGS_INK } from '@/components/cart/cartStyles';
import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale, RollingValue } from '@/components/ui/Motion';
import { colors, control, fonts, radii, shadow } from '@/constants/theme';
import { formatAmount } from '@/utils/cartReview';

export type CheckoutNotice = { text: string; tone: 'info' | 'error' };

/**
 * Docked checkout action. It sits in normal layout flow between the scrolling
 * content and the tab bar, so it never covers either.
 */
export function CartCheckoutBar({
  total,
  savings,
  notice,
  blocked,
  compact,
  gutter,
  onPress,
}: {
  total: number;
  savings: number;
  notice: CheckoutNotice | null;
  /** Keeps the control tappable so it can point to what needs fixing. */
  blocked: boolean;
  compact: boolean;
  gutter: number;
  onPress: () => void;
}) {
  const amount = formatAmount(total);
  const ink = blocked ? colors.textSecondary : colors.ink;
  return (
    <View style={[styles.bar, { paddingHorizontal: gutter }]} testID="cart-footer">
      {notice ? (
        <View style={styles.notice} accessibilityLiveRegion="polite" testID="cart-footer-notice">
          <AppIcon
            name={notice.tone === 'error' ? 'info' : 'mapPin'}
            color={notice.tone === 'error' ? colors.danger : colors.primaryInk}
            size={14}
            strokeWidth={2.2}
          />
          <Text
            numberOfLines={2}
            maxFontSizeMultiplier={1.2}
            style={[styles.noticeText, notice.tone === 'error' && styles.noticeError]}>
            {notice.text}
          </Text>
        </View>
      ) : savings > 0 ? (
        <View style={styles.notice} testID="cart-footer-savings">
          <AppIcon name="tag" color={SAVINGS_INK} size={14} strokeWidth={2.2} />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.savings}>
            You&apos;re saving {formatAmount(savings)} on this order
          </Text>
        </View>
      ) : null}

      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`Proceed to Checkout, ${amount} payable${notice ? `. ${notice.text}` : ''}`}
        aria-disabled={blocked || undefined}
        pressedScale={0.98}
        onPress={onPress}
        style={[styles.button, compact && styles.buttonCompact, blocked && styles.buttonBlocked]}
        testID="cart-checkout">
        <View style={styles.amount} testID="cart-footer-total">
          <RollingValue
            value={total}
            label={amount}
            lineHeight={22}
            style={[styles.total, compact && styles.totalCompact, { color: ink }]}
          />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={[styles.caption, blocked && { color: ink }]}>
            Total
          </Text>
        </View>
        <View style={[styles.cta, { backgroundColor: blocked ? colors.border : colors.ink }, compact && styles.ctaCompact]}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            maxFontSizeMultiplier={1.15}
            style={[styles.ctaLabel, compact && styles.ctaLabelCompact, blocked && { color: ink }]}>
            Proceed to Checkout
          </Text>
          {compact ? null : <AppIcon name="arrow" color={blocked ? ink : colors.primary} size={16} strokeWidth={2.4} />}
        </View>
      </PressScale>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    zIndex: 20,
    gap: 6,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
    borderColor: colors.borderWarm,
    ...shadow.fab,
    shadowOffset: { width: 0, height: -4 },
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  noticeText: {
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  noticeError: {
    color: colors.danger,
  },
  savings: {
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: SAVINGS_INK,
  },
  button: {
    minHeight: control.button + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 5,
    paddingVertical: 5,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
  },
  buttonCompact: {
    paddingLeft: 10,
    gap: 6,
  },
  buttonBlocked: {
    backgroundColor: colors.softBackground,
  },
  amount: {
    flexShrink: 0,
  },
  total: {
    fontFamily: fonts.extrabold,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  totalCompact: {
    fontSize: 16,
  },
  caption: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textOnPrimaryMuted,
  },
  cta: {
    flexShrink: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: radii.sm,
  },
  ctaCompact: {
    paddingHorizontal: 10,
  },
  ctaLabel: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.primary,
  },
  ctaLabelCompact: {
    fontSize: 13,
  },
});
