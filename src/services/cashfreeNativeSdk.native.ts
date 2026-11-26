import { NativeModules } from 'react-native';

import type { CashfreeNativeSdk } from '@/services/cashfreeNativeSdk.types';

let cached: CashfreeNativeSdk | null | undefined;

type CashfreeSdkModule = {
  CFPaymentGatewayService: {
    doWebPayment: (session: unknown) => void;
    setCallback: (callback: {
      onVerify: (orderId: string) => void;
      onError: (error: { getMessage?: () => string; message?: string }, orderId: string) => void;
    }) => void;
    removeCallback: () => void;
  };
};

type CashfreeContractModule = {
  CFSession: new (paymentSessionId: string, orderId: string, environment: unknown) => unknown;
  CFEnvironment: { SANDBOX: unknown; PRODUCTION: unknown };
};

/**
 * Loads the Cashfree native PG SDK only when its native module is actually linked.
 *
 * Expo Go (and builds without the module) must never `require` the package: on iOS its
 * constructor creates a NativeEventEmitter for a missing module and crashes at import time.
 */
export function loadCashfreeNativeSdk(): CashfreeNativeSdk | null {
  if (cached !== undefined) {
    return cached;
  }
  if (!NativeModules.CashfreePgApi) {
    cached = null;
    return cached;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sdk = require('react-native-cashfree-pg-sdk') as CashfreeSdkModule;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const contract = require('cashfree-pg-api-contract') as CashfreeContractModule;
    const service = sdk.CFPaymentGatewayService;

    cached = {
      startSessionCheckout({ paymentSessionId, orderId, environment }) {
        const session = new contract.CFSession(
          paymentSessionId,
          orderId,
          environment === 'production' ? contract.CFEnvironment.PRODUCTION : contract.CFEnvironment.SANDBOX,
        );
        service.doWebPayment(session);
      },
      setCallbacks({ onVerify, onError }) {
        service.removeCallback();
        service.setCallback({
          onVerify,
          onError(error, orderId) {
            const message =
              (typeof error?.getMessage === 'function' ? error.getMessage() : undefined) ??
              error?.message ??
              'Payment was not completed.';
            onError(message, orderId);
          },
        });
        return () => service.removeCallback();
      },
    };
  } catch {
    cached = null;
  }
  return cached;
}
