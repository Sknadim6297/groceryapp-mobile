import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { LIVE_CASHFREE_CHECKOUT_BLOCKED, LIVE_PAYMENT_BLOCKED_MESSAGE } from '@/constants/cashfree';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useMockCart } from '@/context/MockCartContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { canUseDevelopmentHome } from '@/services/devOtp';
import {
  isCashfreeNativeCheckoutAvailable,
  startCashfreeNativeCheckout,
  unbindCashfreeCheckoutCallbacks,
} from '@/services/cashfreeCheckout';
import { clearPendingPayment, loadPendingPayment } from '@/services/pendingPaymentStore';
import { verifyCashfreePayment } from '@/services/paymentsApi';
import { formatRupee } from '@/utils/cartBill';
import { isVerifiedPaymentAmountAcceptable } from '@/utils/demoCheckoutBill';
import {
  buildVerifiedCashfreeOrder,
  finalizeVerifiedCashfreeOrderOnce,
} from '@/utils/finalizeVerifiedCashfreeOrder';
import {
  nextPaymentPollDelayMs,
  paymentOutcomeBody,
} from '@/utils/paymentStatus';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function PaymentPendingScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, homeLayout.maxWidth);
  const { hydrated, session, devSession } = useAuthSession();
  const { isBuyNow, clearBuyNow, clearPurchasedItems, completeServerOrder } = useMockCart();
  const { recordVerifiedPaidOrder, findOrder } = usePreviewSession();
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    amount?: string | string[];
    currency?: string | string[];
    auto?: string | string[];
  }>();

  const orderId = firstParam(params.orderId)?.trim() ?? '';
  const amountParam = Number(firstParam(params.amount));
  const currency = firstParam(params.currency)?.trim() || 'INR';
  const autoStart = firstParam(params.auto) !== '0';

  const [checking, setChecking] = useState(autoStart);
  const [retrying, setRetrying] = useState(false);
  const [pollExhausted, setPollExhausted] = useState(false);
  const [message, setMessage] = useState('Confirming your payment with Mayapur Bazaar…');
  const [amount, setAmount] = useState(Number.isFinite(amountParam) ? amountParam : 0);
  const pollAttemptRef = useRef(0);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const verifying = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (pollTimer.current) {
        clearTimeout(pollTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace('/orders');
      return true;
    });
    return () => sub.remove();
  }, []);

  const finalizePaid = useCallback(
    async (verifiedOrderId: string, paidAmount: number | null, paidCurrency: string | null) => {
      await finalizeVerifiedCashfreeOrderOnce(verifiedOrderId, async () => {
        const pending = await loadPendingPayment();
        const existing = findOrder(verifiedOrderId);
        if (!existing) {
          recordVerifiedPaidOrder(
            buildVerifiedCashfreeOrder({
              orderId: verifiedOrderId,
              amount: paidAmount ?? pending?.amount ?? amount,
              addressTitle: pending?.addressTitle || 'Delivery address',
              addressLine: pending?.addressLine || 'Address on file',
              deliveryCoordinates: pending?.deliveryCoordinates,
              deliveryHandoff: pending?.deliveryHandoff,
              items: pending?.itemSummary?.length
                ? pending.itemSummary
                : [{ id: 'paid', name: 'Paid order', quantity: 1 }],
            }),
          );
        }
        if (isBuyNow || pending?.isBuyNow) {
          clearBuyNow();
        } else {
          await completeServerOrder(verifiedOrderId);
          clearPurchasedItems(
            (pending?.itemSummary ?? []).map(({ id, quantity }) => ({ id, quantity })),
          );
        }
        await clearPendingPayment(verifiedOrderId);
        router.replace({
          pathname: '/payment-success',
          params: {
            orderId: verifiedOrderId,
            amount: String(paidAmount ?? amount),
            currency: paidCurrency ?? currency,
            method: 'Cashfree',
          },
        });
      });
    },
    [amount, clearBuyNow, clearPurchasedItems, completeServerOrder, currency, findOrder, isBuyNow, recordVerifiedPaidOrder],
  );

  const routeForOutcome = useCallback(
    (outcome: string, verifiedOrderId: string, paidAmount: number | null, paidCurrency: string | null) => {
      if (outcome === 'paid') {
        void finalizePaid(verifiedOrderId, paidAmount, paidCurrency);
        return;
      }
      if (outcome === 'failed' || outcome === 'expired' || outcome === 'cancelled') {
        router.replace({
          pathname: '/payment-failure',
          params: {
            orderId: verifiedOrderId,
            amount: String(paidAmount ?? amount),
            currency: paidCurrency ?? currency,
            reason: outcome,
          },
        });
      }
    },
    [amount, currency, finalizePaid],
  );

  const checkStatus = useCallback(
    async (options?: { fromPoll?: boolean }) => {
      if (!orderId || verifying.current) {
        return;
      }
      verifying.current = true;
      if (!options?.fromPoll) {
        setChecking(true);
        setPollExhausted(false);
      }
      try {
        const result = await verifyCashfreePayment(orderId);
        if (!mounted.current) {
          return;
        }
        setMessage(paymentOutcomeBody(result.outcome, result.message));
        if (result.amount != null) {
          setAmount(result.amount);
        }
        if (result.isPaid) {
          const pending = await loadPendingPayment();
          const expectedAmount =
            pending?.orderId === (result.orderId || orderId) ? pending.amount : amount;
          if (expectedAmount > 0 && !isVerifiedPaymentAmountAcceptable(expectedAmount, result.amount)) {
            setPollExhausted(true);
            setMessage(
              `Verified payment amount (${result.amount ?? '—'}) does not match the expected order total (${formatRupee(expectedAmount)}). Contact support before retrying.`,
            );
            return;
          }
          setMessage('Payment verified — opening confirmation…');
          routeForOutcome('paid', result.orderId || orderId, result.amount, result.currency);
          return;
        }
        if (result.outcome === 'failed' || result.outcome === 'expired' || result.outcome === 'cancelled') {
          routeForOutcome(result.outcome, result.orderId || orderId, result.amount, result.currency);
          return;
        }
        if (autoStart || options?.fromPoll) {
          const delay = nextPaymentPollDelayMs(pollAttemptRef.current);
          if (delay != null) {
            pollAttemptRef.current += 1;
            setMessage('Still confirming with the bank… almost there.');
            pollTimer.current = setTimeout(() => {
              void checkStatus({ fromPoll: true });
            }, delay);
            return;
          }
          setPollExhausted(true);
          setMessage(
            paymentOutcomeBody(
              'pending',
              'Payment is not confirmed yet. You can try again in a moment.',
            ),
          );
        } else {
          setPollExhausted(true);
        }
      } finally {
        verifying.current = false;
        if (mounted.current) {
          setChecking(false);
        }
      }
    },
    [amount, autoStart, orderId, routeForOutcome],
  );

  useEffect(() => {
    if (!orderId || !autoStart) {
      return;
    }
    void checkStatus({ fromPoll: true });
    // Intentionally once on mount for this orderId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, autoStart]);

  const retryPayment = useCallback(async () => {
    if (retrying || !orderId) {
      return;
    }
    if (LIVE_CASHFREE_CHECKOUT_BLOCKED) {
      setMessage(LIVE_PAYMENT_BLOCKED_MESSAGE);
      return;
    }
    setRetrying(true);
    try {
      const pending = await loadPendingPayment();
      if (!pending || pending.orderId !== orderId || !pending.paymentSessionId) {
        setMessage('This payment session is no longer available. Return to checkout to start a new payment.');
        return;
      }
      if (isCashfreeNativeCheckoutAvailable()) {
        const reopenPendingVerify = (verifiedOrderId: string) => {
          unbindCashfreeCheckoutCallbacks();
          pollAttemptRef.current = 0;
          setPollExhausted(false);
          void checkStatus();
          if (verifiedOrderId && verifiedOrderId !== orderId) {
            router.replace({
              pathname: '/payment-pending',
              params: {
                orderId: verifiedOrderId,
                amount: String(pending.amount),
                currency: pending.currency,
                auto: '1',
              },
            });
          }
        };
        const started = startCashfreeNativeCheckout(
          { paymentSessionId: pending.paymentSessionId, orderId: pending.orderId },
          {
            onVerify: reopenPendingVerify,
            onError: (_errMessage, failedOrderId) => reopenPendingVerify(failedOrderId),
          },
        );
        if (started.ok) {
          return;
        }
      }
      router.push({
        pathname: '/payment-checkout',
        params: {
          orderId: pending.orderId,
          paymentSessionId: pending.paymentSessionId,
          amount: String(pending.amount),
          currency: pending.currency,
        },
      });
    } finally {
      if (mounted.current) {
        setRetrying(false);
      }
    }
  }, [checkStatus, orderId, retrying]);

  if (hydrated && !session && !canUseDevelopmentHome(devSession)) {
    return <Redirect href="/login" />;
  }

  if (!orderId) {
    return (
      <View style={styles.screen}>
        <View style={[styles.empty, { paddingTop: Math.max(insets.top, 24) }]}>
          <Text style={styles.emptyTitle}>No payment to confirm</Text>
          <Text style={styles.emptyBody}>Return to checkout to start a secure payment.</Text>
          <PrimaryButton label="Back to Checkout" showArrow={false} onPress={() => router.replace('/checkout')} />
        </View>
      </View>
    );
  }

  const confirming = checking || (autoStart && !pollExhausted);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            width: contentWidth,
            paddingTop: Math.max(insets.top, 24) + 20,
            paddingBottom: Math.max(insets.bottom, 28),
          },
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            {confirming ? (
              <ActivityIndicator color={colors.primaryInk} size="large" />
            ) : (
              <AppIcon name="clock" color={colors.primaryInk} size={28} />
            )}
          </View>
          <Text style={styles.kicker}>Mayapur Bazaar</Text>
          <Text style={styles.heroTitle}>{confirming ? 'Confirming payment' : 'Almost there'}</Text>
          {amount > 0 ? <Text style={styles.amount}>{formatRupee(amount)}</Text> : null}
          <Text style={styles.heroBody}>{message}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.rowLabel}>Order ID</Text>
          <Text style={styles.rowValue} selectable>
            {orderId}
          </Text>
        </View>

        {pollExhausted ? (
          <View style={styles.actions}>
            <PrimaryButton
              label="Try confirming again"
              loading={checking}
              showArrow={false}
              onPress={() => {
                pollAttemptRef.current = 0;
                setPollExhausted(false);
                void checkStatus();
              }}
            />
            <Pressable
              accessibilityRole="button"
              disabled={retrying || LIVE_CASHFREE_CHECKOUT_BLOCKED}
              onPress={() => void retryPayment()}
              style={({ pressed }) => [
                styles.secondary,
                pressed && styles.pressed,
                (retrying || LIVE_CASHFREE_CHECKOUT_BLOCKED) && styles.inactive,
              ]}>
              <Text style={styles.secondaryLabel}>
                {LIVE_CASHFREE_CHECKOUT_BLOCKED
                  ? 'Payments temporarily disabled'
                  : retrying
                    ? 'Opening Cashfree…'
                    : 'Open Cashfree again'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/orders')}
              style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}>
              <Text style={styles.linkLabel}>View my orders</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.waitHint}>Please wait — you’ll be taken to confirmation automatically.</Text>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  content: {
    alignSelf: 'center',
    paddingHorizontal: homeLayout.gutter,
    gap: 16,
    flexGrow: 1,
    justifyContent: 'center',
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  heroIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  kicker: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 30,
    color: colors.text,
    textAlign: 'center',
  },
  amount: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.primaryInk,
  },
  heroBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 16,
    gap: 6,
    ...shadow.soft,
  },
  rowLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
  },
  rowValue: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  waitHint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: space.sm,
  },
  actions: {
    gap: 10,
  },
  secondary: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  linkBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  linkLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 12,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 8,
  },
  pressed: {
    opacity: 0.8,
  },
  inactive: {
    opacity: 0.55,
  },
});
