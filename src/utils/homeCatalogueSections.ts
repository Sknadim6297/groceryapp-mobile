import type { DemoProduct } from '@/types/catalog';
import type { ProductFiltersState } from '@/types/productFilters';
import { createDefaultFilters, isDiscountedProduct } from '@/utils/productFilters';
import { encodeShopFilters } from '@/utils/shopListingParams';

const RAIL_LIMIT = 12;
const MIN_RAIL = 2;

export type HomeRailSeeAll = {
  pathname: '/shop' | '/collection/[id]' | '/recently-viewed';
  params?: Record<string, string>;
};

export type HomeCatalogueRail = {
  id: string;
  title: string;
  subtitle?: string;
  products: DemoProduct[];
  seeAll?: HomeRailSeeAll;
};

export type HomeCatalogueSections = {
  recommended: DemoProduct[];
  spotlight: DemoProduct[];
  popular: DemoProduct[];
  topSelling: DemoProduct[];
  dryFruits: DemoProduct[];
  rails: HomeCatalogueRail[];
};

function haystack(product: DemoProduct): string {
  return `${product.category ?? ''} ${product.subcategory ?? ''} ${product.name}`.toLowerCase();
}

function matchesAny(product: DemoProduct, patterns: RegExp[]): boolean {
  const text = haystack(product);
  return patterns.some((pattern) => pattern.test(text));
}

const FRESH_PATTERNS = [
  /\b(fruit|veg|vegetable|dairy|egg|milk|curd|paneer|fresh|salad|leafy)\b/i,
];
const SNACK_PATTERNS = [
  /\b(snack|beverage|drink|juice|biscuit|cookie|namkeen|chips|wafer|cola|soda|tea|coffee|soft\s*drink)\b/i,
];
const ESSENTIAL_PATTERNS = [
  /\b(rice|dal|atta|flour|oil|ghee|sugar|salt|spice|masala|grocery|staple|wheat|pulses?|lentil|soap|detergent)\b/i,
];

function takeUnique(
  source: readonly DemoProduct[],
  used: Set<string>,
  limit: number,
  predicate?: (product: DemoProduct) => boolean,
): DemoProduct[] {
  const out: DemoProduct[] = [];
  for (const product of source) {
    if (used.has(product.id)) {
      continue;
    }
    if (predicate && !predicate(product)) {
      continue;
    }
    used.add(product.id);
    out.push(product);
    if (out.length >= limit) {
      break;
    }
  }
  return out;
}

/** Spread picks across categories so Recommended is not a duplicate of the first shelf. */
function diversePick(
  source: readonly DemoProduct[],
  used: Set<string>,
  limit: number,
): DemoProduct[] {
  const byCategory = new Map<string, DemoProduct[]>();
  for (const product of source) {
    if (used.has(product.id)) {
      continue;
    }
    const key = (product.category ?? product.subcategory ?? 'other').trim().toLowerCase() || 'other';
    const bucket = byCategory.get(key);
    if (bucket) {
      bucket.push(product);
    } else {
      byCategory.set(key, [product]);
    }
  }

  const out: DemoProduct[] = [];
  const queues = [...byCategory.values()];
  let index = 0;
  while (out.length < limit && queues.length > 0) {
    const queue = queues[index % queues.length]!;
    const next = queue.shift();
    if (next) {
      used.add(next.id);
      out.push(next);
    }
    if (queue.length === 0) {
      queues.splice(index % queues.length, 1);
      if (queues.length === 0) {
        break;
      }
      continue;
    }
    index += 1;
  }
  return out;
}

function discountedFilters(): string | undefined {
  const filters: ProductFiltersState = {
    ...createDefaultFilters(),
    discountedOnly: true,
  };
  return encodeShopFilters(filters);
}

function findCategoryParam(products: readonly DemoProduct[], patterns: RegExp[]): string | undefined {
  const counts = new Map<string, number>();
  for (const product of products) {
    const category = product.category?.trim();
    if (!category || !matchesAny(product, patterns)) {
      continue;
    }
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  let best: string | undefined;
  let bestCount = 0;
  for (const [name, count] of counts) {
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Builds Home rails from one cached catalogue pass.
 * Empty rails are omitted by the caller. No invented discounts or popularity.
 */
export function buildHomeCatalogueSections(
  products: readonly DemoProduct[],
  options?: { recentlyViewedIds?: readonly string[] },
): HomeCatalogueSections {
  const list = products.filter((product) => product.id.trim().length > 0);
  const used = new Set<string>();
  const rails: HomeCatalogueRail[] = [];

  const deals = takeUnique(list, used, RAIL_LIMIT, isDiscountedProduct);
  if (deals.length >= MIN_RAIL) {
    const filters = discountedFilters();
    rails.push({
      id: 'hot-deals',
      title: 'Hot Deals',
      subtitle: 'Real MRP savings from this store',
      products: deals,
      seeAll: {
        pathname: '/shop',
        params: filters ? { filters } : undefined,
      },
    });
  }

  const recommended = diversePick(list, used, RAIL_LIMIT);
  if (recommended.length >= MIN_RAIL) {
    rails.push({
      id: 'recommended',
      title: 'Recommended for You',
      subtitle: 'Picks across this store’s catalogue',
      products: recommended,
      seeAll: { pathname: '/collection/[id]', params: { id: 'all' } },
    });
  }

  const withStock = list.filter(
    (product) =>
      !used.has(product.id) &&
      typeof product.stockQuantity === 'number' &&
      Number.isFinite(product.stockQuantity) &&
      product.stockQuantity > 0,
  );
  if (withStock.length >= MIN_RAIL) {
    const ranked = [...withStock].sort(
      (a, b) => (b.stockQuantity ?? 0) - (a.stockQuantity ?? 0),
    );
    const bestSellers = takeUnique(ranked, used, RAIL_LIMIT);
    if (bestSellers.length >= MIN_RAIL) {
      rails.push({
        id: 'best-sellers',
        title: 'Best Sellers',
        subtitle: 'Based on available stock depth',
        products: bestSellers,
        seeAll: { pathname: '/shop' },
      });
    }
  }

  const dailyFresh = takeUnique(list, used, RAIL_LIMIT, (product) =>
    matchesAny(product, FRESH_PATTERNS),
  );
  if (dailyFresh.length >= MIN_RAIL) {
    rails.push({
      id: 'daily-fresh',
      title: 'Daily Fresh Needs',
      subtitle: 'Fresh & dairy from this catalogue',
      products: dailyFresh,
      seeAll: { pathname: '/collection/[id]', params: { id: 'fresh' } },
    });
  }

  const recentIds = options?.recentlyViewedIds ?? [];
  if (recentIds.length > 0) {
    const byId = new Map(list.map((product) => [product.id, product]));
    const trending: DemoProduct[] = [];
    for (const id of recentIds) {
      const product = byId.get(id);
      if (!product || used.has(product.id)) {
        continue;
      }
      used.add(product.id);
      trending.push(product);
      if (trending.length >= RAIL_LIMIT) {
        break;
      }
    }
    if (trending.length >= MIN_RAIL) {
      rails.push({
        id: 'trending',
        title: 'Trending Products',
        subtitle: 'From what you opened recently',
        products: trending,
        seeAll: { pathname: '/recently-viewed' },
      });
    }
  }

  // Honest "latest listings" only when the catalogue is large enough that the tail differs.
  if (list.length >= 24) {
    const tail = [...list].slice(-RAIL_LIMIT * 2).reverse();
    const newArrivals = takeUnique(tail, used, RAIL_LIMIT);
    if (newArrivals.length >= MIN_RAIL) {
      rails.push({
        id: 'new-arrivals',
        title: 'New Arrivals',
        subtitle: 'Latest listings in this store',
        products: newArrivals,
        seeAll: { pathname: '/shop' },
      });
    }
  }

  const essentials = takeUnique(list, used, RAIL_LIMIT, (product) =>
    matchesAny(product, ESSENTIAL_PATTERNS),
  );
  if (essentials.length >= MIN_RAIL) {
    const category = findCategoryParam(list, ESSENTIAL_PATTERNS);
    rails.push({
      id: 'essentials',
      title: 'Grocery Essentials',
      subtitle: 'Staples from this store',
      products: essentials,
      seeAll: {
        pathname: '/shop',
        params: category ? { parent: category } : undefined,
      },
    });
  }

  const snacks = takeUnique(list, used, RAIL_LIMIT, (product) =>
    matchesAny(product, SNACK_PATTERNS),
  );
  if (snacks.length >= MIN_RAIL) {
    const category = findCategoryParam(list, SNACK_PATTERNS);
    rails.push({
      id: 'snacks',
      title: 'Snacks & Beverages',
      products: snacks,
      seeAll: {
        pathname: '/shop',
        params: category ? { parent: category } : undefined,
      },
    });
  }

  // Legacy shape for older call sites / demo mode fallbacks.
  const recommendedLegacy = rails.find((rail) => rail.id === 'recommended')?.products ?? list.slice(0, 4);
  const spotlight = rails.find((rail) => rail.id === 'hot-deals')?.products ?? [];
  const popular = rails.find((rail) => rail.id === 'recommended')?.products ?? list.slice(0, 6);
  const topSelling = rails.find((rail) => rail.id === 'best-sellers')?.products ?? list.slice(0, 8);
  const dryFruits = list.filter((product) =>
    /dry|cereal|nut|peanut|fruit/i.test(`${product.category ?? ''} ${product.name}`),
  );

  return {
    recommended: recommendedLegacy,
    spotlight,
    popular,
    topSelling,
    dryFruits,
    rails,
  };
}
