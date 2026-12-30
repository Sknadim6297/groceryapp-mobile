import { PRODUCTS_COMPANY } from '@/constants/liveData';
import { getJson, postJson } from '@/services/api/http';
import { safeServerMessage } from '@/services/api/interpretCustomerResponse';

export type LiveCoupon = {
  couponId: number;
  code: string;
  title: string;
  description: string;
  discountType: 'Percent' | 'Fixed' | string;
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount?: number | null;
  startsAtUtc?: string | null;
  expiresAtUtc?: string | null;
  totalUsageLimit?: number | null;
  perCustomerLimit?: number | null;
  appliesToEntireBill?: boolean;
  categoryFilter?: string | null;
  productFilter?: string | null;
};

export type CouponPreviewResult = {
  couponId: number;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  maxDiscountAmount?: number | null;
  minOrderAmount: number;
  discountAmount: number;
  eligibleSubtotal: number;
  expiresAtUtc?: string | null;
};

export type CouponCartLineInput = {
  productId: string;
  category?: string;
  lineTotal: number;
};

export function buildCouponCartLines(
  lines: readonly {
    product: { id: string; price: number; category?: string };
    quantity: number;
  }[],
): CouponCartLineInput[] {
  return lines
    .filter((line) => line.product.id.trim() && line.quantity > 0)
    .map((line) => ({
      productId: line.product.id.trim(),
      category: line.product.category?.trim() || undefined,
      lineTotal: Math.round(line.product.price * line.quantity * 100) / 100,
    }));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function num(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function mapCoupon(raw: unknown): LiveCoupon | null {
  const row = asRecord(raw);
  if (!row) return null;
  const code = text(row.Code, row.code);
  const couponId = num(row.CouponId, row.couponId);
  if (!code || couponId == null) return null;
  return {
    couponId,
    code,
    title: text(row.Title, row.title) || code,
    description: text(row.Description, row.description),
    discountType: text(row.DiscountType, row.discountType) || 'Percent',
    discountValue: num(row.DiscountValue, row.discountValue) ?? 0,
    minOrderAmount: num(row.MinOrderAmount, row.minOrderAmount) ?? 0,
    maxDiscountAmount: num(row.MaxDiscountAmount, row.maxDiscountAmount),
    startsAtUtc: text(row.StartsAtUtc, row.startsAtUtc) || null,
    expiresAtUtc: text(row.ExpiresAtUtc, row.expiresAtUtc) || null,
    totalUsageLimit: num(row.TotalUsageLimit, row.totalUsageLimit),
    perCustomerLimit: num(row.PerCustomerLimit, row.perCustomerLimit),
    appliesToEntireBill: Boolean(row.AppliesToEntireBill ?? row.appliesToEntireBill ?? true),
    categoryFilter: text(row.CategoryFilter, row.categoryFilter) || null,
    productFilter: text(row.ProductFilter, row.productFilter) || null,
  };
}

function unwrapData(body: unknown): unknown {
  const top = asRecord(body);
  if (!top) return body;
  return top.Data ?? top.data ?? body;
}

export async function listLiveCoupons(): Promise<LiveCoupon[]> {
  const response = await getJson('/api/values/coupons', {
    companyMobile: PRODUCTS_COMPANY,
  });
  if (response.status < 200 || response.status >= 300) {
    throw new Error(safeServerMessage(response.body) || 'Could not load coupons.');
  }
  const data = unwrapData(response.body);
  const rows = Array.isArray(data) ? data : [];
  return rows.map(mapCoupon).filter((row): row is LiveCoupon => row != null);
}

export async function previewCoupon(input: {
  code: string;
  subtotal: number;
  cartItems: CouponCartLineInput[];
}): Promise<{ ok: true; quote: CouponPreviewResult } | { ok: false; message: string }> {
  try {
    const response = await postJson('/api/values/coupons/preview', {
      CompanyMobile: PRODUCTS_COMPANY,
      Code: input.code.trim().toUpperCase(),
      Subtotal: input.subtotal,
      CartItems: input.cartItems.map((line) => ({
        ProductId: line.productId,
        Category: line.category ?? '',
        LineTotal: line.lineTotal,
      })),
    });
    const body = response.body;
    if (response.status < 200 || response.status >= 300) {
      return { ok: false, message: safeServerMessage(body) || 'Coupon could not be applied.' };
    }
    const top = asRecord(body);
    const status = text(top?.Status, top?.status).toLowerCase();
    if (status && status !== 'success') {
      return { ok: false, message: safeServerMessage(body) || 'Coupon could not be applied.' };
    }
    const data = asRecord(unwrapData(body));
    if (!data) {
      return { ok: false, message: 'Coupon response was incomplete.' };
    }
    const discountAmount = num(data.DiscountAmount, data.discountAmount);
    const code = text(data.Code, data.code);
    const couponId = num(data.CouponId, data.couponId);
    if (discountAmount == null || !code || couponId == null) {
      return { ok: false, message: 'Coupon response was incomplete.' };
    }
    return {
      ok: true,
      quote: {
        couponId,
        code,
        title: text(data.Title, data.title) || code,
        description: text(data.Description, data.description),
        discountType: text(data.DiscountType, data.discountType) || 'Percent',
        discountValue: num(data.DiscountValue, data.discountValue) ?? 0,
        maxDiscountAmount: num(data.MaxDiscountAmount, data.maxDiscountAmount),
        minOrderAmount: num(data.MinOrderAmount, data.minOrderAmount) ?? 0,
        discountAmount,
        eligibleSubtotal: num(data.EligibleSubtotal, data.eligibleSubtotal) ?? input.subtotal,
        expiresAtUtc: text(data.ExpiresAtUtc, data.expiresAtUtc) || null,
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Coupon could not be applied.',
    };
  }
}
