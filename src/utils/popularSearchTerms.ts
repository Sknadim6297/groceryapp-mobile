import type { DemoProduct } from '@/types/catalog';
import type { ShopShelf } from '@/data/shopCatalog';

const MIN_PRODUCTS = 2;

/** Catalogue-derived terms only — never invented popularity. */
export function popularSearchTerms(
  products: readonly DemoProduct[],
  shelves: readonly ShopShelf[],
  limit = 8,
): string[] {
  const brandCounts = new Map<string, { label: string; count: number }>();
  for (const product of products) {
    const brand = product.brand?.trim();
    if (!brand) {
      continue;
    }
    const key = brand.toLowerCase();
    const row = brandCounts.get(key);
    if (row) {
      row.count += 1;
    } else {
      brandCounts.set(key, { label: brand, count: 1 });
    }
  }

  const categoryCounts: { label: string; count: number }[] = [];
  for (const shelf of shelves) {
    if (shelf.products.length >= MIN_PRODUCTS && shelf.name.trim()) {
      categoryCounts.push({ label: shelf.name.trim(), count: shelf.products.length });
    }
  }

  const picks: string[] = [];
  const seen = new Set<string>();

  const add = (label: string) => {
    const key = label.toLowerCase();
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    picks.push(label);
  };

  for (const row of [...brandCounts.values()].sort((a, b) => b.count - a.count)) {
    if (row.count < MIN_PRODUCTS) {
      continue;
    }
    add(row.label);
    if (picks.length >= limit) {
      return picks;
    }
  }

  for (const row of categoryCounts.sort((a, b) => b.count - a.count)) {
    add(row.label);
    if (picks.length >= limit) {
      break;
    }
  }

  return picks.slice(0, limit);
}