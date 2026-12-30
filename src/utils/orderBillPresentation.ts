import { billItemTotal, billTotalSavings, formatAmount } from '@/utils/cartReview';
import type { DemoCheckoutBill } from '@/utils/demoCheckoutBill';

export type OrderBillRow = {
  id: string;
  label: string;
  value: string;
  hint?: string;
  saving?: boolean;
};

export function deliveryChargeHint(previewMode: boolean, bill: DemoCheckoutBill): string | undefined {
  if (previewMode) {
    return 'Demo fee for preview only';
  }
  if (bill.deliveryFee > 0) {
    return undefined;
  }
  return 'No delivery charge added';
}

/** Shared Cart / Checkout bill rows so payable lines always add up the same way. */
export function buildOrderBillRows(
  bill: DemoCheckoutBill,
  options: { couponCode?: string | null; previewMode: boolean },
): OrderBillRow[] {
  const rows: OrderBillRow[] = [
    {
      id: 'items',
      label: bill.savings > 0 ? 'Item total (MRP)' : 'Item total',
      value: formatAmount(billItemTotal(bill)),
    },
  ];
  if (bill.savings > 0) {
    rows.push({
      id: 'product-discount',
      label: 'Product discount',
      value: `−${formatAmount(bill.savings)}`,
      saving: true,
    });
  }
  if (bill.discount > 0) {
    rows.push({
      id: 'coupon',
      label: options.couponCode ? `Coupon ${options.couponCode}` : 'Coupon discount',
      value: `−${formatAmount(bill.discount)}`,
      saving: true,
    });
  }
  rows.push({
    id: 'delivery',
    label: 'Delivery charges',
    hint: deliveryChargeHint(options.previewMode, bill),
    value: formatAmount(bill.deliveryFee),
  });
  if (bill.handlingFee > 0) {
    rows.push({
      id: 'handling',
      label: 'Handling fee',
      value: formatAmount(bill.handlingFee),
    });
  }
  return rows;
}

export function orderBillTotalSavings(bill: DemoCheckoutBill): number {
  return billTotalSavings(bill);
}