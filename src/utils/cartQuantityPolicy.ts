import { quantityLimitMessage } from '@/utils/cartReview';
import type { ProductStock } from '@/utils/productDetailInfo';

const TOAST_DEDUPE_MS = 2000;
let lastStockToast: { key: string; at: number } | null = null;

export function clampCartQuantity(quantity: number, max: number): number {
  if (!Number.isFinite(quantity)) {
    return 0;
  }
  const cap = Math.max(0, Math.floor(max));
  return Math.max(0, Math.min(cap, Math.floor(quantity)));
}

type ToastFn = (tone: 'warning', message: string) => void;

/** One stock-limit toast per product/message within a short window. */
export function notifyStockLimit(showToast: ToastFn, productId: string, stock: ProductStock): void {
  const message = quantityLimitMessage(stock);
  const key = `${productId.trim()}:${message}`;
  const now = Date.now();
  if (lastStockToast?.key === key && now - lastStockToast.at < TOAST_DEDUPE_MS) {
    return;
  }
  lastStockToast = { key, at: now };
  showToast('warning', message);
}

export function requestCartQuantityChange({
  productId,
  stock,
  requested,
  setQuantity,
  showToast,
}: {
  productId: string;
  stock: ProductStock;
  requested: number;
  setQuantity: (productId: string, quantity: number) => void;
  showToast: ToastFn;
}): void {
  const id = productId.trim();
  if (!id) {
    return;
  }
  if (requested <= 0) {
    setQuantity(id, 0);
    return;
  }
  const clamped = clampCartQuantity(requested, stock.max);
  if (requested > stock.max) {
    notifyStockLimit(showToast, id, stock);
  }
  setQuantity(id, clamped);
}

export function requestCartAddOne({
  productId,
  stock,
  currentQuantity,
  setQuantity,
  showToast,
}: {
  productId: string;
  stock: ProductStock;
  currentQuantity: number;
  setQuantity: (productId: string, quantity: number) => void;
  showToast: ToastFn;
}): void {
  const id = productId.trim();
  if (!id || !stock.inStock) {
    return;
  }
  const current = Math.max(0, Math.floor(currentQuantity));
  if (current >= stock.max) {
    notifyStockLimit(showToast, id, stock);
    return;
  }
  setQuantity(id, current + 1);
}