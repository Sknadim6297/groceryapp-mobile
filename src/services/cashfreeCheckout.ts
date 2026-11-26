import Constants from 'expo-constants';
import { Platform } from 'react-native';

import {
  CASHFREE_ENV,
  isLiveCashfreeCheckoutBlocked,
  LIVE_PAYMENT_BLOCKED_MESSAGE,
} from '@/constants/cashfree';
import { loadCashfreeNativeSdk } from '@/services/cashfreeNativeSdk';

/**
 * Cashfree checkout launcher.
 *
 * - Android / iOS development or release builds: native Cashfree PG SDK (drop checkout).
 * - Expo Go, web, or any build where the native module is not linked: the caller opens the
 *   official WebView session checkout at `/payment-checkout`.
 *
 * Payment success always depends on backend VerifyPayment — never on a client callback alone.
 */

export type CashfreeCheckoutCallbacks = {
  onVerify: (orderId: string) => void;
  onError: (message: string, orderId: string) => void;
};

export type CashfreeCheckoutStartResult =
  | { ok: true }
  | { ok: false; message: string; code: 'unsupported' | 'unavailable' | 'invalid' | 'start_failed' };

export function isCashfreeNativeCheckoutAvailable(): boolean {
  if (Platform.OS === 'web') {
    return false;
  }
  return loadCashfreeNativeSdk() !== null;
}

export function getCashfreeUnavailableReason(): string {
  if (Platform.OS === 'web') {
    return 'Cashfree checkout runs in the Mayapur Bazaar Android/iOS app.';
  }
  if (Constants.appOwnership === 'expo') {
    return 'Expo Go does not include the Cashfree native SDK — opening secure WebView checkout instead.';
  }
  return 'Cashfree native SDK is not linked in this build — opening secure WebView checkout instead.';
}

let removeActiveCallbacks: (() => void) | null = null;

/** Removes native SDK listeners. Safe to call repeatedly. */
export function unbindCashfreeCheckoutCallbacks(): void {
  removeActiveCallbacks?.();
  removeActiveCallbacks = null;
}

/**
 * Starts the native Cashfree drop checkout. On `ok: false` the caller must fall back to the
 * WebView checkout — never mark the order paid.
 */
export function startCashfreeNativeCheckout(
  input: { paymentSessionId: string; orderId: string },
  callbacks: CashfreeCheckoutCallbacks,
): CashfreeCheckoutStartResult {
  if (isLiveCashfreeCheckoutBlocked()) {
    return { ok: false, code: 'unsupported', message: LIVE_PAYMENT_BLOCKED_MESSAGE };
  }
  const paymentSessionId = input.paymentSessionId.trim();
  const orderId = input.orderId.trim();
  if (!paymentSessionId || !orderId) {
    return { ok: false, code: 'invalid', message: 'Payment session is incomplete.' };
  }
  if (Platform.OS === 'web') {
    return { ok: false, code: 'unsupported', message: getCashfreeUnavailableReason() };
  }

  const sdk = loadCashfreeNativeSdk();
  if (!sdk) {
    return { ok: false, code: 'unavailable', message: getCashfreeUnavailableReason() };
  }

  try {
    unbindCashfreeCheckoutCallbacks();
    removeActiveCallbacks = sdk.setCallbacks({
      onVerify: (verifiedOrderId) => callbacks.onVerify(verifiedOrderId || orderId),
      onError: (message, failedOrderId) => callbacks.onError(message, failedOrderId || orderId),
    });
    sdk.startSessionCheckout({ paymentSessionId, orderId, environment: CASHFREE_ENV });
    return { ok: true };
  } catch (error) {
    unbindCashfreeCheckoutCallbacks();
    return {
      ok: false,
      code: 'start_failed',
      message: error instanceof Error ? error.message : 'Could not start Cashfree checkout.',
    };
  }
}

export function resetCashfreeCheckoutCacheForTests(): void {
  unbindCashfreeCheckoutCallbacks();
}
