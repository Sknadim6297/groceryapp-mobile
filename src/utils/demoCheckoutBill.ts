import { buildCartBill, type CartBill, type CartLine } from '@/utils/cartBill';
import { isCashfreeVerifiedAmountAcceptable } from '@/services/paymentVerification';

/** Demo delivery fee shown only in preview checkout math — not a live fee quote. */
export const DEMO_DELIVERY_FEE = 29;

export type DemoCheckoutBill = CartBill & {
  deliveryFee: number;
  discount: number;
  grandTotal: number;
};

let demoOrderSeq = 1000;

/** Session-local demo order id. Not a server order number. */
export function createDemoOrderId(): string {
  demoOrderSeq += 1;
  return `DEMO-${demoOrderSeq}`;
}

/** Preview-only bill math. Delivery fee and discounts are simulated, not live quotes. */
export function buildDemoCheckoutBill(lines: readonly CartLine[], discount = 0): DemoCheckoutBill {
  const base = buildCartBill(lines);
  const deliveryFee = lines.length > 0 ? DEMO_DELIVERY_FEE : 0;
  const safeDiscount = Math.max(0, Math.min(discount, base.itemTotal));
  const grandTotal = Math.max(0, base.itemTotal + deliveryFee - safeDiscount);
  return {
    ...base,
    deliveryPartnerFee: deliveryFee,
    deliveryFee,
    discount: safeDiscount,
    subtotal: base.itemTotal + deliveryFee,
    grandTotal,
  };
}

/**
 * Live checkout bill math (preview mode OFF).
 * Never invents delivery fees. Coupon discount must come from server preview/quote only.
 */
export function buildLiveCheckoutBill(lines: readonly CartLine[], discount = 0): DemoCheckoutBill {
  const base = buildCartBill(lines);
  const safeDiscount = Math.max(0, Math.min(discount, base.itemTotal));
  return {
    ...base,
    deliveryFee: base.deliveryPartnerFee,
    discount: safeDiscount,
    grandTotal: Math.max(0, base.subtotal - safeDiscount),
  };
}

export function buildCheckoutBillForMode(
  lines: readonly CartLine[],
  options: { previewMode: boolean; discount?: number },
): DemoCheckoutBill {
  if (options.previewMode) {
    return buildDemoCheckoutBill(lines, options.discount ?? 0);
  }
  return buildLiveCheckoutBill(lines, options.discount ?? 0);
}

/** Server-verified paid amount must be positive and match payable grandTotal within ₹1 rounding tolerance. */
export function isVerifiedPaymentAmountAcceptable(
  expectedTotal: number,
  verifiedAmount: number | null | undefined,
): boolean {
  return isCashfreeVerifiedAmountAcceptable(expectedTotal, verifiedAmount);
}
