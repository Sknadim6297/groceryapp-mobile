import { API_BASE_URL, PRODUCTS_API } from '@/constants/api';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import { getJson, isCancelledApiResult } from '@/services/api/http';
import type { DemoProduct } from '@/types/catalog';
import { hasSuccessStatus } from '@/services/api/interpretCustomerResponse';
import { sanitizeProductBrand } from '@/utils/brandIdentity';
import {
  collectProductImageSources,
  normalizeBoundedCategoryImageSource,
  recyclingKeyForImageUri,
} from '@/utils/productImageSource';

export type ProductsApiResult =
  | {
      ok: true;
      products: DemoProduct[];
      rawCount: number;
      /** True when another page may exist (last page returned a full pageSize). */
      hasMore?: boolean;
      page?: number;
    }
  | { ok: false; message: string; cancelled?: boolean };

/** Catalogue metadata is paginated; product thumbnails load independently. */
export const PRODUCTS_REQUEST_TIMEOUT_MS = 45_000;
/** Matches API default; keep pages small so Home can paint before later pages arrive. */
export const PRODUCTS_PAGE_SIZE = 50;
/** Safety cap — 100 × 50 = 5,000 products max per company load. */
export const PRODUCTS_MAX_PAGES = 100;

const MAX_TRANSIENT_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 700;

type FetchProductsOptions = {
  signal?: AbortSignal;
  /** When true, do not join an in-flight request (used after aborting a superseded refresh). */
  force?: boolean;
  pageSize?: number;
  /**
   * Called after each successful page so the UI can paint page 1 immediately
   * while later pages merge in. Not invoked for empty first pages.
   */
  onPage?: (
    products: DemoProduct[],
    meta: { page: number; hasMore: boolean; accumulated: number },
  ) => void;
};

type InFlightEntry = {
  company: string;
  promise: Promise<ProductsApiResult>;
};

let inFlight: InFlightEntry | null = null;

const FAILURE_STATUS = /^(false|fail|failed|error|invalid)$/i;
const BRAND_IMAGE_PATH = '/api/values/brand-image';
const PRODUCT_IMAGE_PATH = '/api/values/product-image';
const BRAND_IMAGE_VERSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function firstRecord(body: unknown): Record<string, unknown> | null {
  if (Array.isArray(body)) {
    return asRecord(body[0]);
  }
  return asRecord(body);
}

function textField(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return null;
}

function resolveBrandImageUrl(value: unknown): string | null {
  const imagePath = textField(value);
  if (!imagePath) {
    return null;
  }

  try {
    const url = new URL(imagePath, `${API_BASE_URL}/`);
    const company = url.searchParams.get('company');
    const version = url.searchParams.get('v');
    const apiOrigin = new URL(API_BASE_URL).origin;
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.origin !== apiOrigin ||
      url.pathname !== BRAND_IMAGE_PATH ||
      !company || company !== PRODUCTS_COMPANY ||
      !version ||
      !BRAND_IMAGE_VERSION.test(version)
    ) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

function resolveProductImageUrl(value: unknown, productId: string): string | null {
  const imagePath = textField(value);
  if (!imagePath || !/^\d+$/.test(productId)) {
    return null;
  }

  try {
    const url = new URL(imagePath, `${API_BASE_URL}/`);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.origin !== new URL(API_BASE_URL).origin ||
      url.pathname !== PRODUCT_IMAGE_PATH ||
      url.searchParams.get('company') !== PRODUCTS_COMPANY ||
      url.searchParams.get('productId') !== productId
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function numberField(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value.replace(/,/g, '').trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function boolField(...values: unknown[]): boolean | undefined {
  for (const value of values) {
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
        return true;
      }
      if (normalized === 'false' || normalized === '0' || normalized === 'no') {
        return false;
      }
    }
    if (typeof value === 'number') {
      if (value === 1) {
        return true;
      }
      if (value === 0) {
        return false;
      }
    }
  }
  return undefined;
}

function isStatusEnvelope(record: Record<string, unknown>): boolean {
  const status = textField(record.Status, record.status);
  if (!status) {
    return false;
  }
  const hasProductShape =
    textField(record.Id, record.id, record.ProductId, record.productId, record.Name, record.name, record.ProductName) !=
    null;
  return !hasProductShape;
}

export type MapProductOptions = {
  /**
   * List mode: keep Image1 only; gallery Image2–4 load via productimages.
   * Also skips product-row CategoryImage / SubcategoryImage (use categories APIs).
   */
  primaryImageOnly?: boolean;
};

/**
 * Maps one API object onto DemoProduct only when id, name, and price are present.
 * Does not invent prices, stock, or images.
 */
export function mapProductRecord(value: unknown, options?: MapProductOptions): DemoProduct | null {
  const record = asRecord(value);
  if (!record || isStatusEnvelope(record)) {
    return null;
  }

  const id = textField(record.Id, record.id, record.ProductId, record.productId, record.SKU, record.Sku, record.Code);
  const name = textField(record.Name, record.name, record.ProductName, record.productName, record.Title, record.title);
  const price = numberField(
    record.Price,
    record.price,
    record.SellingPrice,
    record.sellingPrice,
    record.Rate,
    record.rate,
    record.Amount,
  );

  if (!id || !name || price === null || price < 0) {
    return null;
  }

  const brand = textField(record.Brand, record.brand);
  const category = textField(record.Category, record.category);
  const subcategory = textField(
    record.SubCategory,
    record.Subcategory,
    record.subCategory,
    record.SubCategoryName,
    record.subcategory,
  );
  const primaryOnly = options?.primaryImageOnly === true;
  const categoryImage = primaryOnly
    ? null
    : normalizeBoundedCategoryImageSource(
        record.CategoryImage ?? record.categoryImage ?? record.CategoryImg,
      );
  const subcategoryImage = primaryOnly
    ? null
    : normalizeBoundedCategoryImageSource(
        record.SubcategoryImage ??
          record.SubCategoryImage ??
          record.subcategoryImage ??
          record.SubcategoryImg,
      );
  const unit =
    textField(record.Unit, record.unit, record.PackSize, record.packSize, record.Size, record.size) ?? brand ?? '';
  const compareAt = numberField(record.MRP, record.Mrp, record.mrp, record.CompareAt, record.compareAt);
  const discountPercent = numberField(record.DiscountPercent, record.discountPercent);
  const discountLabel =
    textField(record.DiscountLabel, record.discountLabel, record.OfferLabel, record.offerLabel) ??
    (discountPercent != null && discountPercent > 0 ? `${Math.round(discountPercent)}% OFF` : null);
  let available = boolField(
    record.Available,
    record.available,
    record.InStock,
    record.inStock,
    record.StockAvailable,
    record.stockAvailable,
  );
  const stock = numberField(record.AvailableStock, record.availableStock, record.Stock, record.stock);
  if (available === undefined && stock !== null) {
    available = stock > 0;
  }

  const productImageUrl = resolveProductImageUrl(
    record.ProductImageUrl ?? record.productImageUrl,
    id,
  );
  const sources = productImageUrl
    ? [{ uri: productImageUrl, cacheKey: recyclingKeyForImageUri(productImageUrl) }]
    : collectProductImageSources(record, { primaryOnly });
  if (sources.length === 0) {
    // Placeholder — CatalogImage shows the grey fallback for empty / failed uris.
    sources.push({ uri: '' });
  }

  const product: DemoProduct = {
    id,
    name,
    unit,
    price,
    image: sources[0]!,
    // List mode keeps a single primary; product page merges productimages later.
    images: primaryOnly || sources.length === 1 ? [sources[0]!] : sources,
  };

  if (compareAt != null && compareAt > price) {
    product.compareAt = compareAt;
    // Only show a discount badge when MRP is strictly above selling price.
    const fromMrp = Math.round(((compareAt - price) / compareAt) * 100);
    product.discountLabel =
      discountLabel ?? (fromMrp > 0 ? `${fromMrp}% OFF` : undefined);
  }
  if (available !== undefined) {
    product.available = available;
  }
  if (stock !== null && stock >= 0) {
    product.stockQuantity = stock;
  }
  if (category) {
    product.category = category;
  }
  if (subcategory) {
    product.subcategory = subcategory;
  }
  if (categoryImage) {
    product.categoryImage = categoryImage;
  }
  if (subcategoryImage) {
    product.subcategoryImage = subcategoryImage;
  }
  // Drop placeholder/junk ERP Brand values so Home/PDP/Shop stay consistent.
  const cleanBrand = sanitizeProductBrand(brand);
  if (cleanBrand) {
    product.brand = cleanBrand;
    const imageUrl = resolveBrandImageUrl(record.BrandImageUrl ?? record.brandImageUrl);
    if (imageUrl) {
      product.brandImageUrl = imageUrl;
    }
  }

  return product;
}

function serverMessage(body: unknown): string | null {
  const record = firstRecord(body);
  if (!record) {
    return typeof body === 'string' && body.trim() ? body.trim().slice(0, 180) : null;
  }
  return textField(record.Message, record.message, record.ExceptionMessage, record.title);
}

function looksLikeFailure(body: unknown): boolean {
  const record = firstRecord(body);
  if (!record) {
    return false;
  }
  if (isStatusEnvelope(record)) {
    const status = textField(record.Status, record.status);
    if (status && FAILURE_STATUS.test(status)) {
      return true;
    }
    if (status && status.toLowerCase() === 'success') {
      return false;
    }
    // Status present without product fields and not Success → treat as failure envelope.
    if (status && !hasSuccessStatus(body)) {
      return true;
    }
  }
  return false;
}

function extractCandidateRecords(body: unknown): unknown[] {
  if (Array.isArray(body)) {
    return body;
  }
  const record = asRecord(body);
  if (!record) {
    return [];
  }
  for (const key of ['data', 'Data', 'products', 'Products', 'items', 'Items', 'result', 'Result']) {
    const nested = record[key];
    if (Array.isArray(nested)) {
      return nested;
    }
  }
  return [record];
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('aborted'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isTransientHttpStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

async function fetchProductsPageOnce(
  company: string,
  page: number,
  pageSize: number,
  signal?: AbortSignal,
): Promise<ProductsApiResult> {
  let lastFailure: ProductsApiResult = {
    ok: false,
    message: 'Unable to connect. Please try again.',
  };

  for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
    if (signal?.aborted) {
      return { ok: false, message: 'Request cancelled.', cancelled: true };
    }

    const started = Date.now();
    const response = await getJson(
      PRODUCTS_API.catalogue,
      {
        company,
        page: String(page),
        pageSize: String(pageSize),
      },
      { signal, timeoutMs: PRODUCTS_REQUEST_TIMEOUT_MS },
    );

    if (isCancelledApiResult(response) || signal?.aborted) {
      return { ok: false, message: 'Request cancelled.', cancelled: true };
    }

    if (response.status >= 200 && response.status < 300) {
      if (looksLikeFailure(response.body)) {
        return {
          ok: false,
          message:
            serverMessage(response.body) ??
            'The server did not return products for this company.',
        };
      }

      const candidates = extractCandidateRecords(response.body);
      const products: DemoProduct[] = [];
      const seen = new Set<string>();
      for (const candidate of candidates) {
        const mapped = mapProductRecord(candidate, { primaryImageOnly: true });
        if (!mapped || seen.has(mapped.id)) {
          continue;
        }
        seen.add(mapped.id);
        products.push(mapped);
      }

      if (typeof globalThis !== 'undefined' && (globalThis as { __DEV__?: boolean }).__DEV__) {
        console.info('[products-api]', {
          company: `${company.slice(0, 2)}…${company.slice(-2)}`,
          page,
          pageSize,
          ms: Date.now() - started,
          rawCount: candidates.length,
          mapped: products.length,
          attempt: attempt + 1,
        });
      }

      // Empty page is a valid end-of-catalogue (or empty store), not a transport failure.
      return {
        ok: true,
        products,
        rawCount: candidates.length,
        page,
        hasMore: products.length >= pageSize,
      };
    }

    lastFailure = {
      ok: false,
      message:
        serverMessage(response.body) ??
        (response.status === 0
          ? 'Unable to connect. Please try again.'
          : `Products request failed (${response.status}).`),
    };

    const shouldRetry = isTransientHttpStatus(response.status) && attempt < MAX_TRANSIENT_RETRIES;
    if (!shouldRetry) {
      return lastFailure;
    }

    const delay = RETRY_BASE_DELAY_MS * 2 ** attempt;
    try {
      await sleep(delay, signal);
    } catch {
      return { ok: false, message: 'Request cancelled.', cancelled: true };
    }
  }

  return lastFailure;
}

/**
 * GET /api/values/products — incremental pages (default 50).
 * Page 1 paints first; later pages merge without one giant catalogue request.
 */
export async function fetchProducts(
  company: string = PRODUCTS_COMPANY,
  options?: FetchProductsOptions,
): Promise<ProductsApiResult> {
  const trimmed = company.trim();
  if (!trimmed) {
    return {
      ok: false,
      message: 'Set EXPO_PUBLIC_PRODUCTS_COMPANY to load live products.',
    };
  }

  if (!options?.force && inFlight && inFlight.company === trimmed) {
    return inFlight.promise;
  }

  const pageSize = Math.min(
    200,
    Math.max(1, options?.pageSize ?? PRODUCTS_PAGE_SIZE),
  );
  const signal = options?.signal;
  const onPage = options?.onPage;

  const promise = (async (): Promise<ProductsApiResult> => {
    const accumulated: DemoProduct[] = [];
    const seen = new Set<string>();
    let rawCount = 0;
    let page = 1;
    let hasMore = true;

    while (hasMore && page <= PRODUCTS_MAX_PAGES) {
      if (signal?.aborted) {
        return { ok: false, message: 'Request cancelled.', cancelled: true };
      }

      const pageResult = await fetchProductsPageOnce(trimmed, page, pageSize, signal);
      if (!pageResult.ok) {
        // Keep any pages already painted; surface the failure only if nothing loaded.
        if (accumulated.length > 0) {
          return {
            ok: true,
            products: accumulated,
            rawCount,
            page: page - 1,
            hasMore: false,
          };
        }
        return pageResult;
      }

      rawCount += pageResult.rawCount;
      for (const product of pageResult.products) {
        if (seen.has(product.id)) {
          continue;
        }
        seen.add(product.id);
        accumulated.push(product);
      }

      hasMore = pageResult.hasMore === true;
      onPage?.(accumulated, {
        page,
        hasMore,
        accumulated: accumulated.length,
      });

      if (!hasMore) {
        break;
      }
      page += 1;
    }

    return {
      ok: true,
      products: accumulated,
      rawCount,
      page: Math.max(1, page),
      hasMore: false,
    };
  })().finally(() => {
    if (inFlight?.promise === promise) {
      inFlight = null;
    }
  });

  inFlight = { company: trimmed, promise };
  return promise;
}

/** @internal test helper — clears in-flight join state. */
export function __resetProductsFetchStateForTests() {
  inFlight = null;
}
