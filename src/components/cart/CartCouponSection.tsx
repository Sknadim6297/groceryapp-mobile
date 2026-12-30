import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { cartStyles, SAVINGS_INK } from '@/components/cart/cartStyles';
import { AppIcon } from '@/components/ui/AppIcon';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PressScale, Reveal } from '@/components/ui/Motion';
import { colors, fonts, radii } from '@/constants/theme';
import { formatDiscountSummary } from '@/data/demoCoupons';
import type { CartCoupon } from '@/hooks/useCartCoupon';
import { formatAmount } from '@/utils/cartReview';

const VISIBLE_OFFERS = 3;

export function CartCouponSection({
  coupon,
  discount,
  subtotal,
  padding,
  onViewAll,
}: {
  coupon: CartCoupon;
  /** Discount actually taken off the bill. */
  discount: number;
  subtotal: number;
  padding: number;
  onViewAll: () => void;
}) {
  const [input, setInput] = useState('');
  const [triedOffer, setTriedOffer] = useState<string | null>(null);
  const busy = coupon.applying !== null;
  const offers = coupon.offers.slice(0, VISIBLE_OFFERS);
  const offerError = coupon.error && offers.some((offer) => offer.code === triedOffer) ? triedOffer : null;
  const errorRow = coupon.error ? (
    <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <AppIcon name="info" color={colors.danger} size={14} />
      <Text style={styles.errorText} testID="cart-coupon-error">
        {coupon.error}
      </Text>
    </View>
  ) : null;

  async function applyOffer(code: string) {
    if (busy) return;
    setTriedOffer(code);
    if (await coupon.apply(code)) {
      setTriedOffer(null);
      setInput('');
    }
  }

  async function submit() {
    if (busy) return;
    setTriedOffer(null);
    if (await coupon.apply(input)) {
      setInput('');
    }
  }

  const subtitle =
    coupon.listState === 'loading'
      ? 'Checking for offers…'
      : coupon.offers.length > 0
        ? `${coupon.offers.length} ${coupon.offers.length === 1 ? 'coupon' : 'coupons'} available`
        : coupon.listState === 'ready' && !coupon.code
          ? 'No coupons available right now'
          : 'One coupon per order';

  return (
    <View style={[cartStyles.card, styles.card, { padding }]} testID="cart-coupons">
      <View style={cartStyles.sectionHead}>
        <View style={cartStyles.sectionIcon}>
          <AppIcon name="ticket" color={colors.primaryInk} size={18} />
        </View>
        <View style={cartStyles.fill}>
          <Text accessibilityRole="header" style={cartStyles.sectionTitle}>
            Apply coupon
          </Text>
          <Text style={cartStyles.meta} testID="cart-coupons-status">
            {subtitle}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View all coupons"
          hitSlop={10}
          onPress={onViewAll}
          style={({ pressed }) => [styles.link, pressed && cartStyles.pressed]}
          testID="cart-coupons-all">
          <Text style={styles.linkLabel}>View all</Text>
          <AppIcon name="chevron" color={colors.primaryInk} size={15} strokeWidth={2.4} />
        </Pressable>
      </View>

      {coupon.code ? (
        <Reveal key={coupon.code} offset={6} style={styles.applied}>
          <View style={[styles.appliedIcon, coupon.checking && styles.appliedChecking]}>
            {coupon.checking ? (
              <ActivityIndicator size="small" color={SAVINGS_INK} />
            ) : (
              <AppIcon name="check" color={colors.white} size={14} strokeWidth={3} />
            )}
          </View>
          <View style={cartStyles.fill} accessibilityLiveRegion="polite" testID="cart-coupon-applied">
            <Text numberOfLines={1} style={styles.appliedCode}>
              {coupon.code} applied
            </Text>
            <Text numberOfLines={2} style={styles.appliedMeta}>
              {coupon.checking
                ? 'Updating discount…'
                : discount > 0
                  ? `You save ${formatAmount(discount)}`
                  : (coupon.title ?? 'No discount on this cart')}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove coupon ${coupon.code}`}
            hitSlop={6}
            onPress={coupon.remove}
            style={({ pressed }) => [styles.remove, pressed && cartStyles.pressed]}
            testID="cart-coupon-remove">
            <Text style={styles.removeLabel}>Remove</Text>
          </Pressable>
        </Reveal>
      ) : (
        <View style={[styles.inputRow, coupon.error && !offerError ? styles.inputError : null]}>
          <TextInput
            value={input}
            onChangeText={(value) => {
              setInput(value.toUpperCase());
              if (coupon.error) coupon.clearError();
            }}
            onSubmitEditing={() => void submit()}
            placeholder="Enter coupon code"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Coupon code"
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            maxLength={40}
            editable={!busy}
            style={styles.input}
            testID="cart-coupon-input"
          />
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Apply coupon code"
            accessibilityState={{ disabled: busy || !input.trim(), busy }}
            aria-disabled={busy || !input.trim()}
            disabled={busy || !input.trim()}
            onPress={() => void submit()}
            style={[styles.submit, !input.trim() && styles.submitIdle]}
            testID="cart-coupon-submit">
            <Text style={[styles.submitLabel, !input.trim() && styles.submitIdleLabel]}>
              {busy && coupon.applying === input.trim() ? 'Applying…' : 'Apply'}
            </Text>
          </PressScale>
        </View>
      )}

      {offerError ? null : errorRow}

      {coupon.listState === 'loading' ? <LoadingSkeleton height={58} /> : null}

      {coupon.listState === 'error' ? (
        <View style={styles.listError} testID="cart-coupons-error">
          <Text style={[cartStyles.meta, cartStyles.fill]}>Couldn&apos;t load available coupons.</Text>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Retry loading coupons"
            hitSlop={5}
            onPress={coupon.retryList}
            style={cartStyles.chip}
            testID="cart-coupons-retry">
            <Text style={cartStyles.chipLabel}>Retry</Text>
          </PressScale>
        </View>
      ) : null}

      {offers.map((offer) => {
        const short = offer.minimum > subtotal ? offer.minimum - subtotal : 0;
        const summary = formatDiscountSummary(offer);
        const detail = offer.detail || offer.title;
        const applying = coupon.applying === offer.code.toUpperCase();
        return (
          <View key={offer.id} style={styles.offerGroup}>
            <View style={styles.offer} testID={`cart-offer-${offer.code}`}>
              <View style={cartStyles.fill}>
                <View style={styles.offerTop}>
                  <Text numberOfLines={1} style={styles.offerCode}>
                    {offer.code}
                  </Text>
                  {offer.discountValue > 0 ? <Text style={styles.offerValue}>{summary}</Text> : null}
                </View>
                {detail ? (
                  <Text numberOfLines={2} style={cartStyles.meta}>
                    {detail}
                  </Text>
                ) : null}
                {short > 0 ? (
                  <Text style={styles.short}>Add {formatAmount(Math.ceil(short))} more to use this</Text>
                ) : null}
              </View>
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={`Apply coupon ${offer.code}`}
                accessibilityState={{ disabled: busy, busy: applying }}
                disabled={busy}
                hitSlop={5}
                onPress={() => void applyOffer(offer.code)}
                style={[cartStyles.chip, styles.offerAction]}
                testID={`cart-offer-apply-${offer.code}`}>
                <Text style={cartStyles.chipLabel}>{applying ? '…' : coupon.code ? 'Switch' : 'Apply'}</Text>
              </PressScale>
            </View>
            {offerError === offer.code ? errorRow : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
  },
  link: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
  },
  linkLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 4,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.surfaceMuted,
  },
  inputError: {
    borderColor: '#FCA5A5',
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 38,
    paddingHorizontal: 8,
    paddingVertical: 0,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  submit: {
    minWidth: 72,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: radii.xs,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitIdle: {
    backgroundColor: colors.borderSubtle,
  },
  submitLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primary,
  },
  submitIdleLabel: {
    color: colors.textSecondary,
  },
  applied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    backgroundColor: colors.successSoft,
  },
  appliedIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: SAVINGS_INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appliedChecking: {
    backgroundColor: 'transparent',
  },
  appliedCode: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  appliedMeta: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 17,
    color: SAVINGS_INK,
  },
  remove: {
    minHeight: 36,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  removeLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  errorText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.danger,
  },
  listError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  offerGroup: {
    gap: 6,
  },
  offer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primaryDark,
    backgroundColor: colors.cream,
  },
  offerTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
  },
  offerCode: {
    flexShrink: 1,
    fontFamily: fonts.extrabold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.4,
    color: colors.text,
  },
  offerValue: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 17,
    color: SAVINGS_INK,
  },
  short: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 17,
    color: colors.primaryInk,
  },
  offerAction: {
    minWidth: 68,
    backgroundColor: colors.white,
  },
});
