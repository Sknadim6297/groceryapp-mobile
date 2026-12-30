import type { ImageSource } from 'expo-image';

import { HOME_ALL_CATEGORY } from '@/constants/homeCatalogBrowse';
import type { ShopShelf } from '@/data/shopCatalog';
import {
  mergeRemoteCategoriesIntoTree,
  type LiveCategoryRecord,
  type LiveSubcategoryRecord,
} from '@/services/catalogMetaApi';
import type { DemoProduct } from '@/types/catalog';
import {
  enrichLiveCategoryTreePresentation,
  localCategoryImage,
  resolvePresentationImage,
} from '@/utils/catalogPresentationAssets';
import { deriveLiveCategoryTree, liveShelfIdForCategory, liveShelfIdForSubcategory } from '@/utils/liveCatalogMeta';
import { categoryLabelsEqual, subcategoryLabelsMatch } from '@/utils/resolveShopShelf';

export const SHOP_ALL_ID = HOME_ALL_CATEGORY.id;

export type ShopBrowseItem = {
  id: string;
  name: string;
  image?: ImageSource;
  /** Products from the loaded catalogue that belong here. */
  count: number;
  isAll?: boolean;
};

export type ShopBrowseCategory = ShopBrowseItem & {
  children: ShopBrowseItem[];
};

function hasImage(image: ImageSource | undefined): image is ImageSource {
  if (typeof image === 'number') {
    return true;
  }
  return typeof image === 'object' && image != null && 'uri' in image && Boolean(image.uri?.trim());
}

function pickImage(...candidates: (ImageSource | undefined)[]): ImageSource | undefined {
  return candidates.find(hasImage);
}

/** The single shelf a live product belongs to, matching the ids built by the catalogue. */
export function leafShelfId(product: DemoProduct): string | undefined {
  const category = product.category?.trim();
  if (!category) {
    return undefined;
  }
  const subcategory = product.subcategory?.trim();
  return subcategory ? liveShelfIdForSubcategory(category, subcategory) : liveShelfIdForCategory(category);
}

export function parentShelfId(product: DemoProduct): string | undefined {
  const category = product.category?.trim();
  return category ? liveShelfIdForCategory(category) : undefined;
}

/**
 * Category tree for Shop navigation, built from the same sources as Home.
 * Categories with products lead; published categories without stock follow.
 */
export function buildShopBrowseTree(input: {
  liveEnabled: boolean;
  products: readonly DemoProduct[];
  shelves: readonly ShopShelf[];
  remoteCategories: readonly LiveCategoryRecord[];
}): ShopBrowseCategory[] {
  const { liveEnabled, products, shelves, remoteCategories } = input;
  if (!liveEnabled) {
    return shelves
      .filter((shelf) => shelf.products.length > 0)
      .map((shelf) => ({
        id: shelf.id,
        name: shelf.name,
        image: shelf.image,
        count: shelf.products.length,
        children: [],
      }));
  }

  const counts = new Map(shelves.map((shelf) => [shelf.id, shelf.products.length]));
  const tree = enrichLiveCategoryTreePresentation(
    mergeRemoteCategoriesIntoTree(enrichLiveCategoryTreePresentation(deriveLiveCategoryTree(products)), remoteCategories),
  );
  const categories = tree.map<ShopBrowseCategory>((parent) => ({
    id: parent.id,
    name: parent.name,
    image: pickImage(parent.image),
    count: counts.get(parent.id) ?? 0,
    children: parent.children
      .filter((child) => child.id !== parent.id && (counts.get(child.id) ?? 0) > 0)
      .map((child) => ({
        id: child.id,
        name: child.name,
        image: pickImage(child.image),
        count: counts.get(child.id) ?? 0,
      })),
  }));
  return [...categories.filter((c) => c.count > 0), ...categories.filter((c) => c.count === 0)];
}

/**
 * Subcategories shown under a category. Stocked ones come first with artwork from the
 * subcategories API. Published ones without stock appear only when selected or when the
 * whole category is empty, so browsing does not lead to dead ends.
 */
export function buildShopSubcategories(
  parent: ShopBrowseCategory,
  remote: readonly LiveSubcategoryRecord[],
  selected?: { id: string; name: string },
): ShopBrowseItem[] {
  const published = remote.filter(
    (row) => row.parentId === parent.id || categoryLabelsEqual(row.parentName, parent.name),
  );
  const artFor = (row: LiveSubcategoryRecord) =>
    pickImage(resolvePresentationImage(row.image, localCategoryImage(row.name, parent.name)));

  const items = parent.children.map((child) => {
    const row = published.find((entry) => entry.id === child.id);
    return row ? { ...child, image: pickImage(row.image, child.image) } : child;
  });

  if (parent.count === 0) {
    for (const row of published) {
      items.push({ id: row.id, name: row.name, image: artFor(row), count: 0 });
    }
  }

  if (selected && selected.id !== parent.id && !items.some((item) => item.id === selected.id)) {
    const row =
      published.find((entry) => entry.id === selected.id) ??
      published.find((entry) => subcategoryLabelsMatch(entry.name, selected.name));
    items.unshift({
      id: selected.id,
      name: selected.name,
      image: row ? artFor(row) : undefined,
      count: 0,
    });
  }
  return items;
}

/** Finds the parent category that owns a resolved shelf. */
export function findShopCategory(
  tree: readonly ShopBrowseCategory[],
  input: { shelfId?: string; parentName?: string; product?: DemoProduct },
): ShopBrowseCategory | undefined {
  const { shelfId, parentName, product } = input;
  const direct = shelfId
    ? tree.find((c) => c.id === shelfId || c.children.some((child) => child.id === shelfId))
    : undefined;
  if (direct) {
    return direct;
  }
  const fromProduct = product ? parentShelfId(product) : undefined;
  if (fromProduct) {
    const owner = tree.find((c) => c.id === fromProduct);
    if (owner) {
      return owner;
    }
  }
  if (parentName) {
    return tree.find((c) => categoryLabelsEqual(c.name, parentName));
  }
  return undefined;
}
