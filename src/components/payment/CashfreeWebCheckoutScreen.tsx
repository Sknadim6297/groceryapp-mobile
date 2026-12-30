import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type RefObject } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WebView, { type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';

import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import {
  CASHFREE_ENV,
  CASHFREE_IS_SANDBOX,
  LIVE_CASHFREE_CHECKOUT_BLOCKED,
  LIVE_PAYMENT_BLOCKED_MESSAGE,
} from '@/constants/cashfree';
import { colors, fonts, homeLayout, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { canUseDevelopmentHome } from '@/services/devOtp';
import {
  buildCashfreeSessionCheckoutHtml,
  CASHFREE_SUCCESS_WATCH_JS,
  isCashfreeFailureNavigation,
  isCashfreeSuccessNavigation,
  shouldVerifyAfterCashfreeNavigation,
} from '@/utils/cashfreeCheckoutHtml';

/** Let the user briefly see Cashfree’s success UI, then hand off to the app. */
const SUCCESS_HANDOFF_MS = 3000;
const CHECKOUT_LOAD_TIMEOUT_MS = 30000;
const CHECKOUT_MAX_DURATION_MS = 120000;
const CompatibleWebView = WebView as unknown as ComponentType<{
  ref?: RefObject<any>;
  originWhitelist?: string[];
  source: { html: string; baseUrl: string };
  onLoadStart?: () => void;
  onLoadEnd?: () => void;
  onNavigationStateChange?: (nav: WebViewNavigation) => void;
  onMessage?: (event: WebViewMessageEvent) => void;
  injectedJavaScript?: string;
  onError?: () => void;
  onHttpError?: () => void;
  style?: object;
  [key: string]: unknown;
}>;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function CashfreeWebCheckoutScreen() {
  const insets = useSafeAreaInsets();
  const { hydrated, session, devSession } = useAuthSession();
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    paymentSessionId?: string | string[];
    amount?: string | string[];
    currency?: string | string[];
  }>();

  const orderId = firstParam(params.orderId)?.trim() ?? '';
  const paymentSessionId = firstParam(params.paymentSessionId)?.trim() ?? '';
  const amount = firstParam(params.amount)?.trim() ?? '0';
  const currency = firstParam(params.currency)?.trim() || 'INR';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [handoffLabel, setHandoffLabel] = useState<string | null>(null);
  const finished = useRef(false);
  const handoffTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const webRef = useRef<WebView>(null);

  const html = useMemo(() => {
    if (!paymentSessionId) {
      return '';
    }
    return buildCashfreeSessionCheckoutHtml(paymentSessionId, CASHFREE_ENV);
  }, [paymentSessionId]);

  useEffect(() => {
    return () => {
      if (handoffTimer.current) {
        clearTimeout(handoffTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!loading || handoffLabel || loadError) {
      return;
    }
    const timer = setTimeout(() => {
      setLoading(false);
      setLoadError('Secure checkout is taking too long to open. Confirm payment status before retrying.');
    }, CHECKOUT_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [handoffLabel, loadError, loading]);

  const goConfirm = useCallback(
    (options?: { delayMs?: number; label?: string }) => {
      if (finished.current || !orderId) {
        return;
      }
      finished.current = true;
      const delay = options?.delayMs ?? 0;
      const label = options?.label ?? 'Taking you to Mayapur Bazaar…';
      if (delay <= 0) {
        setHandoffLabel(label);
        router.replace({
          pathname: '/payment-pending',
          params: {
            orderId,
            amount,
            currency,
            auto: '1',
          },
        });
        return;
      }
      setHandoffLabel(label);
      handoffTimer.current = setTimeout(() => {
        router.replace({
          pathname: '/payment-pending',
          params: {
            orderId,
            amount,
            currency,
            auto: '1',
          },
        });
      }, delay);
    },
    [amount, currency, orderId],
  );

  useEffect(() => {
    if (!orderId) return;
    const timer = setTimeout(() => {
      goConfirm({ delayMs: 0, label: 'Checkout timed out · checking payment status…' });
    }, CHECKOUT_MAX_DURATION_MS);
    return () => clearTimeout(timer);
  }, [goConfirm, orderId]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goConfirm({ delayMs: 0, label: 'Confirming payment…' });
      return true;
    });
    return () => sub.remove();
  }, [goConfirm]);

  const handleReturnUrl = useCallback(
    (url: string) => {
      if (finished.current) {
        return;
      }
      if (isCashfreeSuccessNavigation(url)) {
        goConfirm({
          delayMs: SUCCESS_HANDOFF_MS,
          label: 'Payment received · opening Mayapur Bazaar…',
        });
        return;
      }
      if (isCashfreeFailureNavigation(url) || shouldVerifyAfterCashfreeNavigation(url)) {
        goConfirm({ delayMs: 0, label: 'Confirming payment…' });
      }
    },
    [goConfirm],
  );

  const onNav = useCallback(
    (nav: WebViewNavigation) => {
      handleReturnUrl(nav.url);
    },
    [handleReturnUrl],
  );

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (finished.current) {
        return;
      }
      try {
        const raw = event.nativeEvent.data;
        const parsed = JSON.parse(raw) as { type?: string };
        if (parsed?.type === 'cashfree-success') {
          goConfirm({
            delayMs: SUCCESS_HANDOFF_MS,
            label: 'Payment received · opening Mayapur Bazaar…',
          });
        }
      } catch {
        // Ignore non-JSON bridge messages.
      }
    },
    [goConfirm],
  );

  if (hydrated && !session && !canUseDevelopmentHome(devSession)) {
    return <Redirect href="/login" />;
  }

  if (LIVE_CASHFREE_CHECKOUT_BLOCKED) {
    return (
      <View style={styles.screen}>
        <AppScreenHeader title="Secure Payment" fallbackHref="/checkout" preferFallback />
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Online payments paused</Text>
          <Text style={styles.emptyBody}>{LIVE_PAYMENT_BLOCKED_MESSAGE}</Text>
          <PrimaryButton label="Back to Checkout" showArrow={false} onPress={() => router.replace('/checkout')} />
        </View>
      </View>
    );
  }

  if (!orderId || !paymentSessionId || !html) {
    return (
      <View style={styles.screen}>
        <AppScreenHeader title="Secure Payment" fallbackHref="/checkout" preferFallback />
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Checkout unavailable</Text>
          <Text style={styles.emptyBody}>Missing payment session. Return to payment and try again.</Text>
          <PrimaryButton label="Back to Checkout" showArrow={false} onPress={() => router.replace('/checkout')} />
        </View>
      </View>
    );
  }

  const confirming = Boolean(handoffLabel);

  return (
    <View style={styles.screen}>
      <AppScreenHeader title="Secure Payment" fallbackHref="/checkout" preferFallback />
      <View style={styles.webWrap}>
        {loading && !confirming ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primaryInk} />
            <Text style={styles.loadingText}>Opening secure checkout…</Text>
          </View>
        ) : null}
        {confirming ? (
          <View style={[styles.loading, styles.confirmOverlay]} pointerEvents="none">
            <ActivityIndicator color={colors.primaryInk} size="large" />
            <Text style={styles.confirmTitle}>{handoffLabel}</Text>
            <Text style={styles.loadingText}>App confirmation opens next</Text>
          </View>
        ) : null}
        {loadError && !confirming ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Could not open checkout</Text>
            <Text style={styles.errorBody}>{loadError}</Text>
            <PrimaryButton
              label="Confirm payment status"
              showArrow={false}
              onPress={() => goConfirm({ delayMs: 0, label: 'Confirming payment…' })}
            />
          </View>
        ) : (
          <CompatibleWebView
            ref={webRef}
            originWhitelist={['*']}
            source={{
              html,
              baseUrl: CASHFREE_IS_SANDBOX ? 'https://sandbox.cashfree.com' : 'https://api.cashfree.com',
            }}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => {
              setLoading(false);
              webRef.current?.injectJavaScript(CASHFREE_SUCCESS_WATCH_JS);
            }}
            onNavigationStateChange={onNav}
            onMessage={onMessage}
            injectedJavaScript={CASHFREE_SUCCESS_WATCH_JS}
            onError={() => {
              setLoading(false);
              setLoadError('Cashfree checkout failed to load.');
            }}
            onHttpError={() => {
              setLoading(false);
              setLoadError('Cashfree checkout returned an error.');
            }}
            startInLoadingState
            javaScriptEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            style={styles.web}
          />
        )}
      </View>
      {!confirming && !loadError ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Text style={styles.footerHint}>
            After Cashfree shows success, we’ll open Mayapur Bazaar confirmation in a few seconds.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  webWrap: {
    flex: 1,
    position: 'relative',
  },
  web: {
    flex: 1,
    backgroundColor: colors.white,
  },
  loading: {
    ...StyleSheet.absoluteFill,
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.warmBackground,
    paddingHorizontal: homeLayout.gutter,
  },
  confirmOverlay: {
    backgroundColor: 'rgba(255,249,236,0.92)',
  },
  confirmTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text,
    textAlign: 'center',
  },
  loadingText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 12,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  footerHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
    textAlign: 'center',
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
  errorBox: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    gap: 12,
  },
  errorTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.danger,
  },
  errorBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text,
    marginBottom: 8,
  },
});
