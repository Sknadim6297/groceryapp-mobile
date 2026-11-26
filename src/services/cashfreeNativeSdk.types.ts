import type { CashfreeClientEnvironment } from '@/constants/cashfree';

/** Minimal surface of react-native-cashfree-pg-sdk that this app uses. */
export type CashfreeNativeSdk = {
  /** Opens the Cashfree drop checkout for a backend-created payment session. */
  startSessionCheckout: (input: {
    paymentSessionId: string;
    orderId: string;
    environment: CashfreeClientEnvironment;
  }) => void;
  /** Registers success/failure listeners. Returns an unsubscribe function. */
  setCallbacks: (callbacks: {
    onVerify: (orderId: string) => void;
    onError: (message: string, orderId: string) => void;
  }) => () => void;
};
