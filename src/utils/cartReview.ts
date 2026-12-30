import { isProductInStock } from '@/data/resolveWishlistProducts';
import type { DemoProduct } from '@/types/catalog';
import { formatRupee, type CartLine } from '@/utils/cartBill';
import type { DemoCheckoutBill } from '@/utils/demoCheckoutBill';
import { resolveProductStock, type ProductStock } from '@/utils/productDetailInfo';

export type CartReviewLine = {
  id: string;
  quantity: number;
  product: DemoProduct;
  stock: ProductStock;
  /** True when the saved quantity is above what can be ordered. */
  overLimit: boolean;
};

export type CartReview = {
  available: CartReviewLine[];
  outOfStock: CartReviewLine[];
  overLimit: CartReviewLine[];
  billLines: CartLine[];
};

/** Splits cart lines with the same availability rule Checkout uses for billing. */
export function reviewCartLines(
  lines: readonly { id: string; quantity: number; product: DemoProduct }[],
): CartReview {
  const available: CartReviewLine[] = [];
  const outOfStock: CartReviewLine[] = [];
  for (const line of lines) {
    const stock = resolveProductStock(line.product);
    if (isProductInStock(line.product)) {
      available.push({ ...line, stock, overLimit: line.quantity > stock.max });
    } else {
      outOfStock.push({ ...line, stock, overLimit: false });
    }
  }
  return {
    available,
    outOfStock,
    overLimit: available.filter((line) => line.overLimit),
    billLines: available.map(({ product, quantity, stock }) => ({
      product,
      quantity: Math.min(quantity, stock.max),
    })),
  };
}

/** Keeps paise when present, so a fractional coupon discount still adds up on screen. */
export function formatAmount(amount: number): string {
  const paise = Math.max(0, Math.round(amount * 100));
  const whole = formatRupee(Math.floor(paise / 100));
  const rest = paise % 100;
  return rest === 0 ? whole : `${whole}.${String(rest).padStart(2, '0')}`;
}

/** Item total before product discount, so the bill rows add up to the payable amount. */
export function billItemTotal(bill: DemoCheckoutBill): number {
  return bill.itemTotal + bill.savings;
}

export function billTotalSavings(bill: DemoCheckoutBill): number {
  return bill.savings + bill.discount;
}

export function cartFingerprint(lines: readonly CartLine[]): string {
  return lines.map((line) => `${line.product.id}:${line.quantity}:${line.product.price}`).join('|');
}

export function itemsLabel(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

export function quantityLimitMessage(stock: ProductStock): string {
  if (stock.max < 1) {
    return 'This item is out of stock';
  }
  return stock.limitedByStock ? `Only ${stock.max} available in stock` : `You can add up to ${stock.max} per order`;
}

/**
 * In-stock catalogue picks that are not in the cart yet. Items from the same
 * categories lead, followed by a spread across the rest of the catalogue.
 */
export function pickCartRecommendations(
  catalogue: readonly DemoProduct[],
  cartProducts: readonly DemoProduct[],
  excludeIds: ReadonlySet<string>,
  limit = 10,
): DemoProduct[] {
  const categories = new Set(cartProducts.map((product) => product.category?.trim()).filter(Boolean));
  const seen = new Set(excludeIds);
  const related: DemoProduct[] = [];
  const buckets = new Map<string, DemoProduct[]>();

  for (const product of catalogue) {
    if (!product.id.trim() || seen.has(product.id) || !resolveProductStock(product).inStock) {
      continue;
    }
    seen.add(product.id);
    const category = product.category?.trim() ?? '';
    if (category && categories.has(category) && related.length < Math.ceil(limit / 2)) {
      related.push(product);
      continue;
    }
    const bucket = buckets.get(category);
    if (bucket) {
      bucket.push(product);
    } else {
      buckets.set(category, [product]);
    }
  }

  const picks = [...related];
  let queues = [...buckets.values()];
  while (picks.length < limit && queues.length > 0) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next && picks.length < limit) {
        picks.push(next);
      }
    }
    queues = queues.filter((queue) => queue.length > 0);
  }
  return picks;
}
