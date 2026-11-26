/**
 * Web / default entry: the Cashfree native PG SDK does not exist in a browser.
 * Metro swaps this file for `cashfreeNativeSdk.native.ts` on Android + iOS.
 */
import type { CashfreeNativeSdk } from '@/services/cashfreeNativeSdk.types';

export function loadCashfreeNativeSdk(): CashfreeNativeSdk | null {
  return null;
}
