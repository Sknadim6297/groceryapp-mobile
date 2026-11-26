/**
 * Public Cashfree client config only.
 * Never put the Cashfree Secret Key in Expo public env — create/verify stay on the backend.
 */

export type CashfreeClientEnvironment = 'sandbox' | 'production';

function resolveCashfreeEnvironment(): CashfreeClientEnvironment {
  const raw = (process.env.EXPO_PUBLIC_CASHFREE_ENV ?? 'sandbox').trim().toLowerCase();
  return raw === 'production' ? 'production' : 'sandbox';
}

function parseEnableFlag(rawValue: string | undefined): boolean {
  const raw = (rawValue ?? '').trim().toLowerCase();
  return raw === 'on' || raw === 'true' || raw === '1' || raw === 'yes';
}

/** Sandbox by default. Set EXPO_PUBLIC_CASHFREE_ENV=production for live Cashfree checkout. */
export const CASHFREE_ENV: CashfreeClientEnvironment = resolveCashfreeEnvironment();

export const CASHFREE_IS_SANDBOX = CASHFREE_ENV === 'sandbox';

/**
 * Safety lock keeping real-money production payments disabled until backend security
 * (JWT auth, server price authority, Cashfree webhook) and sandbox QA are verified.
 */
export const REAL_PAYMENTS_ENABLED = parseEnableFlag(process.env.EXPO_PUBLIC_ENABLE_REAL_PAYMENTS);

export function isLiveCashfreeCheckoutBlocked(
  env: CashfreeClientEnvironment = CASHFREE_ENV,
  realPaymentsEnabled: boolean = REAL_PAYMENTS_ENABLED,
): boolean {
  return env === 'production' && !realPaymentsEnabled;
}

export const LIVE_CASHFREE_CHECKOUT_BLOCKED = isLiveCashfreeCheckoutBlocked();

export const LIVE_PAYMENT_BLOCKED_MESSAGE =
  'Online real-money payments are paused until backend security verification completes (server pricing, JWT auth, and webhook reconciliation).';

/**
 * Official Cashfree session checkout form endpoint (POST payment_session_id).
 * Used as WebView fallback when the native PG SDK is not linked (e.g. Expo Go).
 * @see https://www.cashfree.com/docs/payments/online/web/custom-checkout-ios
 */
export function cashfreeSessionCheckoutUrl(env: CashfreeClientEnvironment = CASHFREE_ENV): string {
  return env === 'production'
    ? 'https://api.cashfree.com/pg/view/sessions/checkout'
    : 'https://sandbox.cashfree.com/pg/view/sessions/checkout';
}
