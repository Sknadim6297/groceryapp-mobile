import { useEffect, useRef, useState } from 'react';

import { useToast } from '@/components/ui/AppToast';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { useCoupon } from '@/context/CouponContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { computeDemoCouponDiscount, DEMO_COUPONS, demoCouponById, isCouponExpired } from '@/data/demoCoupons';
import { clearApiNetworkCooldown } from '@/services/api/http';
import { buildCouponCartLines, listLiveCoupons, type CouponPreviewResult, type LiveCoupon } from '@/services/couponsApi';
import type { DemoCoupon } from '@/types/coupons';
import type { CartLine } from '@/utils/cartBill';
import { cartFingerprint } from '@/utils/cartReview';

const REVALIDATE_DELAY_MS = 350;

export type CouponListState = 'loading' | 'ready' | 'error';

type Checked = { quote: CouponPreviewResult; fingerprint: string };

/**
 * Coupon state for the Cart tab. Live discounts only ever come from the server quote,
 * and each quote is tied to the exact cart it was priced for.
 */
export function useCartCoupon({
  lines,
  subtotal,
  focused,
  settled,
  cartEmpty,
}: {
  lines: readonly CartLine[];
  subtotal: number;
  focused: boolean;
  /** False while cart products are still loading. */
  settled: boolean;
  cartEmpty: boolean;
}) {
  const { showToast } = useToast();
  const { couponId, setCouponId } = usePreviewSession();
  const { applied, applyQuote, clearCoupon, previewCode, toTicket } = useCoupon();

  const [live, setLive] = useState<LiveCoupon[]>([]);
  const [listState, setListState] = useState<CouponListState>(UI_PREVIEW_MODE ? 'ready' : 'loading');
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [applying, setApplying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fingerprint = cartFingerprint(lines);
  const hasLines = lines.length > 0;
  const latest = useRef({ fingerprint, applied });
  const applyLock = useRef(false);

  useEffect(() => {
    latest.current = { fingerprint, applied };
  }, [applied, fingerprint]);

  const shouldList = !UI_PREVIEW_MODE && hasLines && (focused || listState !== 'loading');
  const listed = useRef(-1);
  useEffect(() => {
    if (!shouldList || listed.current === attempt) {
      return;
    }
    let cancelled = false;
    listLiveCoupons()
      .then((rows) => {
        if (cancelled) return;
        listed.current = attempt;
        setLive(rows);
        setListState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        listed.current = attempt;
        setLive([]);
        setListState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, shouldList]);

  const stale = !UI_PREVIEW_MODE && applied !== null && (checked?.quote !== applied || checked.fingerprint !== fingerprint);

  // The Cart tab stays mounted behind Checkout, so it only re-prices while visible.
  useEffect(() => {
    if (!stale || !applied || !focused || !settled) {
      return;
    }
    if (!hasLines) {
      if (cartEmpty) {
        clearCoupon();
      }
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void previewCode(applied.code, subtotal, buildCouponCartLines(lines)).then((result) => {
        if (cancelled || latest.current.applied !== applied) {
          return;
        }
        if (!result.ok) {
          latest.current.applied = null;
          clearCoupon();
          setChecked(null);
          setError(result.message);
          showToast('warning', result.message);
          return;
        }
        latest.current.applied = result.quote;
        setChecked({ quote: result.quote, fingerprint });
        applyQuote(result.quote);
      });
    }, REVALIDATE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [applied, applyQuote, cartEmpty, clearCoupon, fingerprint, focused, hasLines, lines, previewCode, settled, showToast, stale, subtotal]);

  const found = UI_PREVIEW_MODE ? demoCouponById(couponId) : undefined;
  const demo = found && !isCouponExpired(found) ? found : undefined;

  const code = UI_PREVIEW_MODE ? (demo?.code ?? null) : (applied?.code ?? null);
  const title = UI_PREVIEW_MODE ? (demo?.title ?? null) : (applied?.title ?? null);
  const discount = UI_PREVIEW_MODE
    ? demo
      ? computeDemoCouponDiscount(demo, subtotal)
      : 0
    : (applied?.discountAmount ?? 0);

  const offers: DemoCoupon[] = (UI_PREVIEW_MODE ? DEMO_COUPONS.filter((row) => !isCouponExpired(row)) : live.map(toTicket))
    .filter((row) => row.code.toUpperCase() !== (code ?? '').toUpperCase())
    .sort((a, b) => Number(a.minimum > subtotal) - Number(b.minimum > subtotal));

  async function apply(raw: string): Promise<boolean> {
    const next = raw.trim().toUpperCase();
    if (applyLock.current) {
      return false;
    }
    if (!next) {
      setError('Enter a coupon code.');
      return false;
    }
    if (!hasLines) {
      setError('Add items to your cart before applying a coupon.');
      return false;
    }
    if (UI_PREVIEW_MODE) {
      const match = DEMO_COUPONS.find((row) => row.code.toUpperCase() === next && !isCouponExpired(row));
      if (!match) {
        setError(`No preview coupon matches "${next}".`);
        return false;
      }
      if (computeDemoCouponDiscount(match, subtotal) <= 0) {
        setError(`Add items worth ₹${match.minimum} to use ${match.code}.`);
        return false;
      }
      setError(null);
      setCouponId(match.id);
      showToast('success', 'Offer applied on this device (preview).');
      return true;
    }

    applyLock.current = true;
    setApplying(next);
    setError(null);
    try {
      const result = await previewCode(next, subtotal, buildCouponCartLines(lines));
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      // A quote for an older cart stays unchecked and is re-priced by the effect above.
      latest.current.applied = result.quote;
      setChecked({ quote: result.quote, fingerprint });
      applyQuote(result.quote);
      showToast('success', `${result.quote.code} applied`);
      return true;
    } finally {
      applyLock.current = false;
      setApplying(null);
    }
  }

  function remove() {
    if (UI_PREVIEW_MODE) {
      setCouponId(null);
    } else {
      latest.current.applied = null;
      setChecked(null);
      clearCoupon();
    }
    setError(null);
    showToast('success', 'Coupon removed.');
  }

  function retryList() {
    clearApiNetworkCooldown();
    setListState('loading');
    setAttempt((value) => value + 1);
  }

  return {
    code,
    title,
    discount,
    offers,
    listState,
    applying,
    error,
    checking: stale && hasLines,
    apply,
    remove,
    retryList,
    clearError: () => setError(null),
  };
}

export type CartCoupon = ReturnType<typeof useCartCoupon>;
