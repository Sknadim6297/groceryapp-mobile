import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import {
  previewCoupon,
  type CouponCartLineInput,
  type CouponPreviewResult,
  type LiveCoupon,
} from '@/services/couponsApi';
import type { DemoCoupon } from '@/types/coupons';

type CouponContextValue = {
  applied: CouponPreviewResult | null;
  applyQuote: (quote: CouponPreviewResult) => void;
  clearCoupon: () => void;
  revalidate: (subtotal: number, lines: CouponCartLineInput[]) => Promise<string | null>;
  previewCode: (
    code: string,
    subtotal: number,
    lines: CouponCartLineInput[],
  ) => Promise<{ ok: true; quote: CouponPreviewResult } | { ok: false; message: string }>;
  toTicket: (coupon: LiveCoupon) => DemoCoupon;
};

const CouponContext = createContext<CouponContextValue | null>(null);

export function CouponProvider({ children }: { children: ReactNode }) {
  const [applied, setApplied] = useState<CouponPreviewResult | null>(null);

  const applyQuote = useCallback((quote: CouponPreviewResult) => {
    setApplied(quote);
  }, []);

  const clearCoupon = useCallback(() => {
    setApplied(null);
  }, []);

  const previewCode = useCallback(
    async (code: string, subtotal: number, lines: CouponCartLineInput[]) =>
      previewCoupon({ code, subtotal, cartItems: lines }),
    [],
  );

  const revalidate = useCallback(
    async (subtotal: number, lines: CouponCartLineInput[]) => {
      if (!applied) return null;
      const result = await previewCoupon({
        code: applied.code,
        subtotal,
        cartItems: lines,
      });
      if (!result.ok) {
        setApplied(null);
        return result.message;
      }
      setApplied(result.quote);
      return null;
    },
    [applied],
  );

  const toTicket = useCallback((coupon: LiveCoupon): DemoCoupon => {
    const percent = String(coupon.discountType).toLowerCase().startsWith('percent');
    const expiresOn = (coupon.expiresAtUtc ?? '').slice(0, 10);
    const detail = coupon.description || (percent
      ? `${coupon.discountValue}% off orders above ₹${coupon.minOrderAmount}`
      : `₹${coupon.discountValue} off orders above ₹${coupon.minOrderAmount}`);
    return {
      id: String(coupon.couponId),
      code: coupon.code,
      title: coupon.title,
      detail,
      discountType: percent ? 'percent' : 'flat',
      discountValue: coupon.discountValue,
      minimum: coupon.minOrderAmount,
      maxDiscount: coupon.maxDiscountAmount ?? undefined,
      expiresAtLabel: expiresOn ? `Valid till ${expiresOn}` : 'No expiry date',
      expiresOn: expiresOn || '2099-12-31',
      tone: 'mint',
      illustration: 'produce',
      terms: coupon.description || 'Subject to store coupon rules and eligibility.',
    };
  }, []);

  const value = useMemo(
    () => ({ applied, applyQuote, clearCoupon, revalidate, previewCode, toTicket }),
    [applied, applyQuote, clearCoupon, revalidate, previewCode, toTicket],
  );

  return <CouponContext.Provider value={value}>{children}</CouponContext.Provider>;
}

export function useCoupon() {
  const value = useContext(CouponContext);
  if (!value) {
    throw new Error('useCoupon must be used within CouponProvider.');
  }
  return value;
}
