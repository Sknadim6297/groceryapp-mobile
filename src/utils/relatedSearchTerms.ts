import { searchSuggestions } from '@/data/searchSuggestions';
import type { DemoProduct } from '@/types/catalog';
import type { ShopShelf } from '@/data/shopCatalog';

/** Related queries from the live catalogue when the exact query has no product hits. */
export function relatedSearchTerms(
  rawQuery: string,
  catalog: { products: readonly DemoProduct[]; shelves: readonly ShopShelf[] },
  limit = 6,
): string[] {
  const needle = rawQuery.trim().toLowerCase();
  if (!needle) {
    return [];
  }
  const tokens = needle.split(/\s+/).filter((part) => part.length > 1);
  if (tokens.length === 0) {
    return [];
  }

  const suggestions = searchSuggestions(needle, catalog);
  const fromSuggestions = suggestions
    .map((row) => (row.kind === 'brand' || row.kind === 'category' ? row.title : row.title))
    .filter((title) => title.trim().toLowerCase() !== needle);

  const seen = new Set<string>([needle]);
  const related: string[] = [];
  for (const title of fromSuggestions) {
    const key = title.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    related.push(title);
    if (related.length >= limit) {
      return related;
    }
  }

  for (const token of tokens) {
    const partial = searchSuggestions(token, catalog);
    for (const row of partial) {
      const title = row.title.trim();
      const key = title.toLowerCase();
      if (!key || seen.has(key)) {
        continue;
      }
      seen.add(key);
      related.push(title);
      if (related.length >= limit) {
        return related;
      }
    }
  }

  return related;
}