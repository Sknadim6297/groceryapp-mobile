import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { CategoryChipStrip } from '@/components/catalog/CategoryChipStrip';
import { ProductFilterSortBar, type QuickFilter } from '@/components/catalog/ProductFilterSortBar';
import { ProductFiltersSheet } from '@/components/catalog/ProductFiltersSheet';
import { ProductSortSheet } from '@/components/catalog/ProductSortSheet';
import { RecentSearchChips } from '@/components/catalog/RecentSearchChips';
import {
  ShopCategoryStrip,
  ShopEmptyState,
  ShopStickyNav,
  type ShopEmptyAction,
} from '@/components/catalog/ShopCategoryNav';
import { ShopHeader } from '@/components/catalog/ShopHeader';
import { FLOATING_CART_CLEARANCE, FloatingCartBar } from '@/components/home/FloatingCartBar';
import { ProductCard } from '@/components/home/ProductCard';
import { productCardWidth, productColumns } from '@/components/home/productLayout';
import { SearchBar, type SearchBarHandle } from '@/components/home/SearchBar';
import { SearchSuggestions } from '@/components/home/SearchSuggestions';
import { AppIcon } from '@/components/ui/AppIcon';
import { CatalogSoftErrorBanner } from '@/components/ui/CatalogSoftErrorBanner';
import { CatalogStatusPanel } from '@/components/ui/CatalogStatusPanel';
import { ShopCatalogSkeleton, ShopGridSkeleton } from '@/components/ui/LoadingSkeleton';
import { PressScale, Reveal } from '@/components/ui/Motion';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, control, fonts, homeLayout, radii, shadow } from '@/constants/theme';
import { useCatalog, useEnsureCatalog } from '@/context/CatalogContext';
import { useMockCart } from '@/context/MockCartContext';
import { useRecentSearches } from '@/context/RecentSearchesContext';
import { buildReviewSummary, previewReviewsForProduct } from '@/data/productReviews';
import type { SearchSuggestion } from '@/data/searchSuggestions';
import type { ShopShelf } from '@/data/shopCatalog';
import { useKeyboardVisible } from '@/hooks/useKeyboardOverlap';
import { useProductListingControls } from '@/hooks/useProductListingControls';
import type { LiveSubcategoryRecord } from '@/services/catalogMetaApi';
import type { DemoProduct } from '@/types/catalog';
import type { CategoryFilterOption, ProductFiltersState, ProductSortId } from '@/types/productFilters';
import {
  findCatalogueBrand,
  isValidBrandName,
  normalizeBrandKey,
  productMatchesBrand,
} from '@/utils/brandIdentity';
import { formatRupee } from '@/utils/cartBill';
import { contentColumnWidth } from '@/utils/contentWidth';
import { titleCaseCategory } from '@/utils/liveCatalogMeta';
import { isDiscountedProduct, matchesSearch, type ListedProduct } from '@/utils/productFilters';
import { resolveShopListing } from '@/utils/resolveShopShelf';
import {
  buildShopBrowseTree,
  buildShopSubcategories,
  findShopCategory,
  leafShelfId,
  parentShelfId,
  SHOP_ALL_ID,
  type ShopBrowseItem,
} from '@/utils/shopBrowse';
import {
  decodeShopFilters,
  decodeShopSort,
  encodeShopFilters,
  encodeShopSort,
} from '@/utils/shopListingParams';

/** Products revealed per scroll page. */
const PAGE_SIZE = 12;
const NO_SUBCATEGORIES: LiveSubcategoryRecord[] = [];
const CLEARED_SCOPE = { category: undefined, parent: undefined, sub: undefined, brand: undefined };

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function itemLabel(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

function toListed(product: DemoProduct, shelfId: string | undefined): ListedProduct {
  const ratingAverage = UI_PREVIEW_MODE
    ? buildReviewSummary(previewReviewsForProduct(product)).average
    : undefined;
  return { ...product, shelfId, ratingAverage };
}

function uniqueProducts(shelves: readonly ShopShelf[]): { product: DemoProduct; shelfId: string }[] {
  const seen = new Set<string>();
  const rows: { product: DemoProduct; shelfId: string }[] = [];
  for (const shelf of shelves) {
    for (const product of shelf.products) {
      if (!seen.has(product.id)) {
        seen.add(product.id);
        rows.push({ product, shelfId: shelf.id });
      }
    }
  }
  return rows;
}

function priceLabel(min: number | null, max: number | null): string {
  if (min != null && max != null) {
    return `${formatRupee(min)}–${formatRupee(max)}`;
  }
  return min != null ? `${formatRupee(min)}+` : `Up to ${formatRupee(max ?? 0)}`;
}

export default function ShopScreen() {
  useEnsureCatalog();
  const params = useLocalSearchParams<{
    category?: string | string[];
    parent?: string | string[];
    sub?: string | string[];
    q?: string | string[];
    brand?: string | string[];
    sort?: string | string[];
    filters?: string | string[];
  }>();
  const requested = firstParam(params.category) || undefined;
  const routeParentName = (firstParam(params.parent) ?? '').trim();
  const routeSubName = (firstParam(params.sub) ?? '').trim();
  const routeBrandRaw = (firstParam(params.brand) ?? '').trim();
  const brandFilterActive = isValidBrandName(routeBrandRaw);
  const brandFilterKey = brandFilterActive ? normalizeBrandKey(routeBrandRaw) : '';
  const routeQuery = firstParam(params.q) ?? '';
  const routeSort = decodeShopSort(firstParam(params.sort));
  const rawFilters = firstParam(params.filters);
  const routeFilters = useMemo(() => decodeShopFilters(rawFilters), [rawFilters]);
  const listingSeedKey = [
    requested ?? '',
    routeParentName,
    routeSubName,
    brandFilterKey,
    firstParam(params.sort) ?? '',
    rawFilters ?? '',
  ].join('|');

  const keyboardVisible = useKeyboardVisible();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const contentWidth = contentColumnWidth(width);
  const compact = contentWidth < 360;
  const gutter = compact ? 12 : homeLayout.gutter;
  const gap = compact ? 10 : 12;
  const columns = productColumns(contentWidth, 2, gutter * 2, gap);
  const cardWidth = productCardWidth(contentWidth, columns, gutter * 2, gap);

  const {
    listShelves,
    initialLoading,
    loadingMore,
    liveEnabled,
    state,
    products: catalogProducts,
    remoteCategories,
    loadSubcategories,
    message,
    refresh,
    refreshing,
  } = useCatalog();
  const { totalCount } = useMockCart();
  const { queries: recentQueries, remember, removeQuery, clearHistory } = useRecentSearches();
  const shelves = useMemo(() => listShelves(liveEnabled ? undefined : requested), [listShelves, liveEnabled, requested]);

  const [draftQuery, setDraftQuery] = useState<string | null>(null);
  const [seenQuery, setSeenQuery] = useState(routeQuery);
  const [searchActive, setSearchActive] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [depth, setDepth] = useState(0);
  const [remoteSubs, setRemoteSubs] = useState<{ id: string; rows: LiveSubcategoryRecord[] } | null>(null);
  const listRef = useRef<{ scrollToOffset: (options: { offset: number; animated?: boolean }) => void } | null>(null);
  const searchRef = useRef<SearchBarHandle | null>(null);
  const scrollY = useRef(0);
  const stickyAt = useRef(120);
  const viewport = useRef(500);
  const lastNeedle = useRef('');

  async function handleRetry() {
    if (retrying) {
      return;
    }
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  }

  if (routeQuery !== seenQuery) {
    setSeenQuery(routeQuery);
    setDraftQuery(null);
  }

  const query = draftQuery ?? routeQuery;
  const needle = query.trim().toLowerCase();

  const catalogueBrand = useMemo(
    () => (brandFilterActive ? findCatalogueBrand(catalogProducts, routeBrandRaw) : undefined),
    [brandFilterActive, catalogProducts, routeBrandRaw],
  );
  const brandDisplayName = catalogueBrand?.name ?? (brandFilterActive ? routeBrandRaw : '');
  const hasExplicitBrowse = !brandFilterActive && Boolean(requested || routeParentName || routeSubName);
  const resolution = useMemo(
    () =>
      brandFilterActive
        ? { status: 'none' as const, products: [] as const }
        : resolveShopListing({
            shelfId: requested,
            parentName: routeParentName || undefined,
            subcategoryName: routeSubName || undefined,
            shelves,
            products: catalogProducts,
          }),
    [brandFilterActive, catalogProducts, requested, routeParentName, routeSubName, shelves],
  );

  const tree = useMemo(
    () => buildShopBrowseTree({ liveEnabled, products: catalogProducts, shelves, remoteCategories }),
    [catalogProducts, liveEnabled, remoteCategories, shelves],
  );
  const categories = useMemo<ShopBrowseItem[]>(
    () => (tree.length > 0 ? [{ id: SHOP_ALL_ID, name: 'All', count: 0, isAll: true }, ...tree] : []),
    [tree],
  );

  const resolvedId = resolution.status === 'matched' || resolution.status === 'empty' ? resolution.shelfId : undefined;
  const resolvedName =
    resolution.status === 'matched' || resolution.status === 'empty' ? resolution.shelfName : '';
  const category = hasExplicitBrowse
    ? findShopCategory(tree, {
        shelfId: resolvedId ?? requested,
        parentName: routeParentName,
        product: resolution.products[0],
      })
    : undefined;
  const categoryId = category?.id;
  const categoryName = category?.name;
  const subcategoryId = category && resolvedId && resolvedId !== category.id ? resolvedId : undefined;
  const subcategoryName = subcategoryId
    ? (category?.children.find((child) => child.id === subcategoryId)?.name ??
      (liveEnabled ? titleCaseCategory(resolvedName) : resolvedName))
    : '';

  // Align route category id after a successful remap.
  useEffect(() => {
    if (resolution.status === 'matched' && requested && resolution.shelfId !== requested) {
      router.setParams({ category: resolution.shelfId });
    }
  }, [requested, resolution]);

  useEffect(() => {
    if (!liveEnabled || !categoryId || !categoryName) {
      return;
    }
    let cancelled = false;
    loadSubcategories(categoryName)
      .then((rows) => {
        if (!cancelled) {
          setRemoteSubs({ id: categoryId, rows });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [categoryId, categoryName, liveEnabled, loadSubcategories]);

  const subcategories = useMemo<ShopBrowseItem[]>(() => {
    if (!category) {
      return [];
    }
    const remote = remoteSubs?.id === category.id ? remoteSubs.rows : NO_SUBCATEGORIES;
    const items = buildShopSubcategories(
      category,
      remote,
      subcategoryId ? { id: subcategoryId, name: subcategoryName } : undefined,
    );
    return items.length > 0
      ? [{ id: category.id, name: 'View all', count: category.count, isAll: true }, ...items]
      : [];
  }, [category, remoteSubs, subcategoryId, subcategoryName]);

  const catalogue = useMemo(() => uniqueProducts(shelves), [shelves]);

  /** Products in the current category, subcategory or brand, before search and filters. */
  const scoped = useMemo<readonly DemoProduct[]>(() => {
    if (brandFilterActive) {
      const seen = new Set<string>();
      return catalogProducts.filter((product) => {
        if (!productMatchesBrand(product, routeBrandRaw) || seen.has(product.id)) {
          return false;
        }
        seen.add(product.id);
        return true;
      });
    }
    return hasExplicitBrowse ? resolution.products : catalogue.map((row) => row.product);
  }, [brandFilterActive, catalogProducts, catalogue, hasExplicitBrowse, resolution, routeBrandRaw]);

  const { pool, scopeProductIds, categoryOptions, categoryTitle } = useMemo(() => {
    if (brandFilterActive) {
      return {
        pool: scoped.map((product) => toListed(product, `brand:${brandFilterKey}`)),
        scopeProductIds: undefined,
        categoryOptions: [] as CategoryFilterOption[],
        categoryTitle: 'Categories',
      };
    }
    const leafOf = (row: { product: DemoProduct; shelfId: string }) =>
      (liveEnabled ? leafShelfId(row.product) : undefined) ?? row.shelfId;
    const toOption = (item: ShopBrowseItem): CategoryFilterOption => ({ id: item.id, name: item.name, count: item.count });

    let options: CategoryFilterOption[] = [];
    let byParent = false;
    if (!hasExplicitBrowse) {
      byParent = liveEnabled;
      options = tree.filter((item) => item.count > 0).map(toOption);
    } else if (category && !subcategoryId) {
      options = category.children.map(toOption);
    }
    if (options.length < 2 && routeFilters.categoryIds.length === 0) {
      options = [];
    }

    // Older links may filter by shelves outside this grouping; honour them across the catalogue.
    const offered = new Set(options.map((option) => option.id));
    if (routeFilters.categoryIds.some((id) => !offered.has(id))) {
      const leafCounts = new Map<string, number>();
      const legacy = catalogue.map((row) => {
        const id = leafOf(row);
        leafCounts.set(id, (leafCounts.get(id) ?? 0) + 1);
        return toListed(row.product, id);
      });
      return {
        pool: legacy,
        scopeProductIds: undefined,
        categoryOptions: shelves
          .filter((shelf) => leafCounts.has(shelf.id))
          .map((shelf) => ({ id: shelf.id, name: shelf.name, count: leafCounts.get(shelf.id) ?? 0 })),
        categoryTitle: 'Categories',
      };
    }

    const ids = new Set(scoped.map((product) => product.id));
    const tagged = catalogue.map((row) =>
      toListed(row.product, byParent ? (parentShelfId(row.product) ?? row.shelfId) : leafOf(row)),
    );
    const known = new Set(tagged.map((product) => product.id));
    for (const product of scoped) {
      if (!known.has(product.id)) {
        tagged.push(toListed(product, leafShelfId(product)));
      }
    }
    return {
      pool: tagged,
      scopeProductIds: hasExplicitBrowse ? (ids as ReadonlySet<string>) : undefined,
      categoryOptions: options,
      categoryTitle: hasExplicitBrowse ? 'Subcategories' : 'Categories',
    };
  }, [
    brandFilterActive,
    brandFilterKey,
    catalogue,
    category,
    hasExplicitBrowse,
    liveEnabled,
    routeFilters,
    scoped,
    shelves,
    subcategoryId,
    tree,
  ]);

  const pricePool = useMemo(
    () => (scopeProductIds ? pool.filter((product) => scopeProductIds.has(product.id)) : pool),
    [pool, scopeProductIds],
  );

  const syncListingParams = useCallback((next: { filters: ProductFiltersState; sort: ProductSortId }) => {
    router.setParams({ filters: encodeShopFilters(next.filters), sort: encodeShopSort(next.sort) });
  }, []);

  const scopeKey = brandFilterActive
    ? `brand:${brandFilterKey}`
    : hasExplicitBrowse
      ? (resolvedId ?? requested ?? `${routeParentName}/${routeSubName}`)
      : SHOP_ALL_ID;

  const listing = useProductListingControls({
    pool,
    query,
    scopeProductIds,
    scopeKey,
    seedFilters: routeFilters,
    seedSort: routeSort,
    seedKey: listingSeedKey,
    onListingChange: syncListingParams,
  });
  const { products, filters, applyFilters } = listing;
  const count = products.length;

  const viewKey = `${scopeKey}|${needle}|${listing.sort}|${encodeShopFilters(filters) ?? ''}`;
  const [paging, setPaging] = useState({ key: viewKey, limit: PAGE_SIZE });
  if (paging.key !== viewKey) {
    setPaging({ key: viewKey, limit: PAGE_SIZE });
  }
  const limit = paging.key === viewKey ? paging.limit : PAGE_SIZE;
  const visible = useMemo(() => products.slice(0, limit), [limit, products]);
  const hasMore = count > limit;

  const loadNextPage = useCallback(() => {
    if (hasMore) {
      setPaging({ key: viewKey, limit: limit + PAGE_SIZE });
    }
  }, [hasMore, limit, viewKey]);

  useEffect(() => {
    // Changes made from the sticky bar keep it in place; typing returns to the top.
    const typed = lastNeedle.current !== needle;
    lastNeedle.current = needle;
    const target = !typed && scrollY.current >= stickyAt.current ? stickyAt.current + 4 : 0;
    if (scrollY.current > 0) {
      listRef.current?.scrollToOffset({ offset: target, animated: false });
      if (target === 0) {
        scrollY.current = 0;
        setDepth(0);
      }
    }
  }, [needle, viewKey]);

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const y = event.nativeEvent.contentOffset.y;
    scrollY.current = y;
    const next = y > stickyAt.current + 900 ? 2 : y >= stickyAt.current ? 1 : 0;
    if (next !== depth) {
      setDepth(next);
    }
  }

  function scrollToTop() {
    listRef.current?.scrollToOffset({ offset: 0, animated: !reduced });
  }

  function closeSearch() {
    setSearchActive(false);
    searchRef.current?.blur();
    Keyboard.dismiss();
  }

  function commitSearch(next: string) {
    const trimmed = next.trim();
    setDraftQuery(trimmed === routeQuery ? null : trimmed);
    router.setParams({ q: trimmed.length > 0 ? trimmed : undefined });
    if (trimmed) {
      remember(trimmed);
    }
  }

  function submitSearch(next: string) {
    commitSearch(next);
    if (next.trim()) {
      closeSearch();
    }
  }

  function browseAll(keepQuery = false) {
    if (!keepQuery) {
      setDraftQuery(routeQuery ? '' : null);
    }
    router.setParams({
      ...CLEARED_SCOPE,
      filters: undefined,
      ...(keepQuery ? { q: query.trim() || undefined } : { q: undefined, sort: undefined }),
    });
  }

  function openShelf(id: string, parent?: string, sub?: string, nextQuery = query.trim()) {
    router.setParams({
      category: id,
      parent,
      sub,
      brand: undefined,
      filters: undefined,
      q: nextQuery || undefined,
    });
  }

  function selectCategory(item: ShopBrowseItem) {
    if (item.isAll) {
      if (hasExplicitBrowse) {
        browseAll(true);
      }
      return;
    }
    if (item.id === resolvedId) {
      return;
    }
    openShelf(item.id, liveEnabled ? item.name : undefined);
  }

  function selectSubcategory(item: ShopBrowseItem) {
    if (!category || item.id === resolvedId) {
      return;
    }
    openShelf(item.id, category.name, item.isAll ? undefined : item.name);
  }

  function pickSuggestion(item: SearchSuggestion) {
    closeSearch();
    if (item.kind === 'product' && item.productId) {
      router.push({ pathname: '/product/[id]', params: { id: item.productId } });
      return;
    }
    if (item.kind === 'brand' && item.title) {
      setDraftQuery(routeQuery ? '' : null);
      router.setParams({ ...CLEARED_SCOPE, brand: item.title, q: undefined, filters: undefined });
      return;
    }
    if (item.kind === 'category' && item.categoryId) {
      setDraftQuery(routeQuery ? '' : null);
      const owner = findShopCategory(tree, { shelfId: item.categoryId });
      const child = owner?.children.find((entry) => entry.id === item.categoryId);
      openShelf(item.categoryId, liveEnabled ? owner?.name : undefined, child?.name, '');
      return;
    }
    commitSearch(item.title);
  }

  const shell = (body: ReactNode) => (
    <View style={styles.screen}>
      <View style={[styles.column, { width: contentWidth }]}>
        <ShopHeader title="Shop" compact={compact} />
        {body}
      </View>
    </View>
  );

  if (liveEnabled && initialLoading) {
    return shell(<ShopCatalogSkeleton cardWidth={cardWidth} gap={gap} gutter={gutter} />);
  }

  if (liveEnabled && state.status === 'error' && catalogProducts.length === 0) {
    return shell(
      <CatalogStatusPanel
        kind="error"
        message={message}
        onRetry={() => void handleRetry()}
        retrying={retrying || refreshing}
      />,
    );
  }

  if (shelves.every((shelf) => shelf.products.length === 0)) {
    return shell(
      <CatalogStatusPanel
        kind="empty"
        title="No products yet"
        message="No products are available for this store yet."
        onRetry={liveEnabled ? () => void handleRetry() : undefined}
        retrying={retrying || refreshing}
      />,
    );
  }

  const brandEmpty = brandFilterActive && scoped.length === 0;
  const categoryInvalid = hasExplicitBrowse && resolution.status === 'invalid' && !category;
  const categoryEmpty = hasExplicitBrowse && !categoryInvalid && scoped.length === 0;
  const scopeMissing = brandEmpty || categoryInvalid || categoryEmpty;
  const awaitingPages = loadingMore && count === 0;

  const scopeName = brandFilterActive
    ? brandDisplayName
    : subcategoryName || categoryName || (resolvedName && liveEnabled ? titleCaseCategory(resolvedName) : resolvedName);
  const title = categoryInvalid
    ? 'Category unavailable'
    : scopeName || (needle ? 'Search results' : 'All products');
  const eyebrow = brandFilterActive ? 'Brand' : subcategoryId && categoryName ? categoryName : 'MayapurBazaar';
  const selectedCategoryId = hasExplicitBrowse ? (categoryId ?? null) : SHOP_ALL_ID;
  const selectedSubId = subcategoryId ?? categoryId;

  const quickFilters: QuickFilter[] = [];
  if (filters.priceMin != null || filters.priceMax != null) {
    quickFilters.push({
      id: 'price',
      label: priceLabel(filters.priceMin, filters.priceMax),
      active: true,
      removable: true,
      onPress: () => applyFilters({ ...filters, priceMin: null, priceMax: null }),
    });
  }
  if (filters.categoryIds.length > 0) {
    const only = categoryOptions.find((option) => option.id === filters.categoryIds[0]);
    quickFilters.push({
      id: 'categories',
      label:
        filters.categoryIds.length === 1 && only ? only.name : `${filters.categoryIds.length} categories`,
      active: true,
      removable: true,
      onPress: () => applyFilters({ ...filters, categoryIds: [] }),
    });
  }
  if (filters.ratingStars.length > 0) {
    quickFilters.push({
      id: 'rating',
      label: `${filters.ratingStars.join(', ')} star`,
      active: true,
      removable: true,
      onPress: () => applyFilters({ ...filters, ratingStars: [] }),
    });
  }
  if (filters.discountedOnly || scoped.some(isDiscountedProduct)) {
    quickFilters.push({
      id: 'sale',
      label: 'On sale',
      icon: 'percent',
      active: filters.discountedOnly,
      onPress: () => applyFilters({ ...filters, discountedOnly: !filters.discountedOnly }),
    });
  }
  if (listing.stockFilterSupported) {
    quickFilters.push({
      id: 'stock',
      label: 'In stock',
      icon: 'box',
      active: filters.inStockOnly,
      onPress: () => applyFilters({ ...filters, inStockOnly: !filters.inStockOnly }),
    });
  }

  const toolbar = scopeMissing ? null : (
    <ProductFilterSortBar
      variant="toolbar"
      sort={listing.sort}
      activeFilterCount={listing.activeFilterCount}
      quickFilters={quickFilters}
      onClearAll={listing.clearFilters}
      onOpenFilters={listing.openFilters}
      onOpenSort={listing.openSort}
    />
  );

  const allAction = (testID: string): ShopEmptyAction => ({
    label: 'Browse all products',
    accessibilityLabel: 'Browse all of Shop',
    onPress: () => browseAll(),
    testID,
  });

  const emptyState = count > 0 ? undefined : (() => {
    if (awaitingPages) {
      return <ShopGridSkeleton cardWidth={cardWidth} gap={gap} gutter={gutter} count={4} />;
    }
    if (brandEmpty) {
      return (
        <ShopEmptyState
          icon="tag"
          title="No products available"
          body={`We couldn't find any ${brandDisplayName} products right now.`}
          actions={[allAction('shop-browse-all-brand')]}
          testID="shop-brand-empty"
        />
      );
    }
    if (categoryInvalid) {
      return (
        <ShopEmptyState
          icon="categories"
          title="Category unavailable"
          body="This category may have moved or is no longer offered."
          actions={[allAction('shop-browse-all')]}
          testID="shop-category-unavailable"
        />
      );
    }
    if (categoryEmpty) {
      const actions = [allAction('shop-browse-all-empty')];
      if (subcategoryId && category && category.count > 0) {
        actions.unshift({
          label: `See all ${category.name}`,
          onPress: () => openShelf(category.id, category.name, undefined, ''),
          testID: 'shop-browse-parent',
        });
      }
      return (
        <ShopEmptyState
          icon="basket"
          title="No products here yet"
          body={`${scopeName || 'This category'} has nothing in stock right now. Try another category.`}
          actions={actions}
          testID="shop-category-empty"
        />
      );
    }
    const actions: ShopEmptyAction[] = [];
    if (listing.hasActiveFilters) {
      actions.push({ label: 'Clear filters', onPress: listing.clearFilters, testID: 'shop-clear-filters' });
    }
    if (needle) {
      const elsewhere =
        hasExplicitBrowse && catalogue.some((row) => matchesSearch(row.product, needle));
      if (elsewhere) {
        actions.push({
          label: 'Search all products',
          onPress: () => browseAll(true),
          testID: 'shop-search-everywhere',
        });
      }
      actions.push({
        label: 'Clear search',
        onPress: () => {
          setSearchActive(false);
          Keyboard.dismiss();
          commitSearch('');
        },
        testID: 'shop-clear-search',
      });
    }
    return (
      <ShopEmptyState
        icon={needle ? 'search' : 'sliders'}
        title={needle ? 'No results found' : 'No matching products'}
        body={
          needle
            ? `Nothing${scopeName ? ` in ${scopeName}` : ''} matches “${query.trim()}”${
                listing.hasActiveFilters ? ' with these filters' : ''
              }. Try a different word or check the spelling.`
            : 'Try removing a filter to see more products.'
        }
        actions={actions.slice(0, 2)}
        testID="shop-no-results"
      />
    );
  })();

  const showCategories = !brandFilterActive && categories.length > 0;
  const stickyVisible = depth > 0 && count > 0;
  const showSuggestions = searchActive && needle.length > 0 && draftQuery !== null;
  const showRecent = searchActive && needle.length === 0 && recentQueries.length > 0;
  const countText = `${loadingMore ? `${count}+ items` : itemLabel(count)}${
    needle ? ` for “${query.trim()}”` : listing.hasActiveFilters ? (count === 1 ? ' matches' : ' match') : ''
  }`;

  return (
    <View style={styles.screen}>
      <View style={[styles.column, { width: contentWidth }]}>
        <ShopHeader title={title} eyebrow={eyebrow} compact={compact}>
          <SearchBar
            ref={searchRef}
            controlled={{
              value: query,
              onChange: (next) => {
                setSearchActive(true);
                setDraftQuery(next);
                if (!next && routeQuery) {
                  router.setParams({ q: undefined });
                }
              },
              onSubmit: submitSearch,
              onFocusChange: (focused) => {
                setSearchFocused(focused);
                if (focused) {
                  setSearchActive(true);
                }
              },
              placeholder: scopeName ? `Search in ${scopeName}` : 'Search groceries, brands, etc.',
              hintSource: scopeName ? undefined : catalogProducts,
              testID: 'shop-search-input',
            }}
          />
        </ShopHeader>

        <View style={styles.body}>
          <FlatList
            ref={(node) => {
              listRef.current = node;
            }}
            key={columns}
            style={styles.list}
            data={visible}
            keyExtractor={(product) => product.id}
            numColumns={columns}
            columnWrapperStyle={columns > 1 ? { gap, paddingHorizontal: gutter } : undefined}
            renderItem={({ item }) => (
              <View
                style={[
                  styles.cell,
                  { width: cardWidth, marginBottom: gap },
                  columns === 1 && { marginLeft: gutter },
                ]}>
                <ProductCard product={item} compact={compact} stacked={columns > 1} />
              </View>
            )}
            ListHeaderComponent={
              <View>
                {liveEnabled && message && catalogProducts.length > 0 ? (
                  <CatalogSoftErrorBanner
                    message={message}
                    onRetry={() => void handleRetry()}
                    retrying={retrying || refreshing}
                  />
                ) : null}
                {showCategories ? (
                  <ShopCategoryStrip
                    items={categories}
                    selectedId={selectedCategoryId}
                    width={contentWidth}
                    onSelect={(item) => selectCategory(item)}
                  />
                ) : (
                  <View style={styles.spacer} />
                )}
                <View
                  style={styles.controls}
                  onLayout={(event) => {
                    const { y, height } = event.nativeEvent.layout;
                    stickyAt.current = Math.max(60, y > 60 ? y : y + height);
                  }}>
                  {subcategories.length > 0 ? (
                    <Reveal replayKey={categoryId} offset={6}>
                      <CategoryChipStrip
                        items={subcategories}
                        selectedId={selectedSubId}
                        onSelect={(item) => selectSubcategory(item)}
                        tone="onLight"
                        accessibilityLabel={`Subcategories in ${categoryName}`}
                        contentStyle={styles.chipInset}
                        testIDPrefix="shop-sub-"
                      />
                    </Reveal>
                  ) : null}
                  {toolbar}
                </View>
                {count > 0 ? (
                  <View style={[styles.summary, { paddingHorizontal: gutter }]}>
                    <Text
                      numberOfLines={1}
                      accessibilityLiveRegion="polite"
                      style={styles.summaryText}
                      testID="shop-item-count">
                      {countText}
                    </Text>
                    {brandFilterActive ? (
                      <PressScale
                        accessibilityRole="button"
                        accessibilityLabel="Clear brand and browse all products"
                        hitSlop={10}
                        onPress={() => browseAll()}
                        testID="shop-clear-brand">
                        <Text style={styles.link}>All products</Text>
                      </PressScale>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.spacer} />
                )}
              </View>
            }
            ListEmptyComponent={emptyState}
            ListFooterComponent={
              hasMore ? (
                <View style={styles.footer}>
                  <Text style={styles.footerText}>
                    Showing {visible.length} of {count}
                  </Text>
                  <PressScale
                    accessibilityRole="button"
                    accessibilityLabel="Show more products"
                    onPress={loadNextPage}
                    style={styles.moreButton}
                    testID="shop-show-more">
                    <Text style={styles.link}>Show more</Text>
                    <AppIcon name="chevronDown" color={colors.primaryInk} size={16} />
                  </PressScale>
                </View>
              ) : loadingMore && count > 0 ? (
                <View style={[styles.footer, styles.footerRow]} accessibilityLiveRegion="polite">
                  <ActivityIndicator color={colors.primaryInk} />
                  <Text style={styles.footerText}>Loading more products…</Text>
                </View>
              ) : count > 4 ? (
                <View style={styles.footer}>
                  <Text style={styles.footerText}>You’ve seen all {itemLabel(count)}</Text>
                </View>
              ) : undefined
            }
            onEndReached={() => {
              if (scrollY.current > 0) {
                loadNextPage();
              }
            }}
            onEndReachedThreshold={0.6}
            onScroll={onScroll}
            scrollEventThrottle={32}
            onLayout={(event) => {
              viewport.current = event.nativeEvent.layout.height;
            }}
            onContentSizeChange={(_w, h) => {
              if (h < stickyAt.current + viewport.current && depth > 0) {
                scrollY.current = 0;
                setDepth(0);
              }
            }}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: totalCount > 0 ? FLOATING_CART_CLEARANCE : 24 },
            ]}
            refreshControl={
              liveEnabled ? (
                <RefreshControl
                  refreshing={refreshing || retrying}
                  onRefresh={() => void handleRetry()}
                  tintColor={colors.primaryInk}
                  colors={[colors.primaryInk]}
                />
              ) : undefined
            }
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            initialNumToRender={6}
            maxToRenderPerBatch={4}
            windowSize={7}
            updateCellsBatchingPeriod={50}
            // Android + expo-image: clipping recycled cells can stick blank/wrong product images.
            removeClippedSubviews={Platform.OS === 'android' ? false : true}
            testID="shop-list"
          />

          <ShopStickyNav visible={stickyVisible}>
            {subcategories.length > 0 ? (
              <View style={styles.stickyRow}>
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel="Show all categories"
                  hitSlop={4}
                  onPress={scrollToTop}
                  style={styles.stickyHome}
                  testID="shop-sticky-categories">
                  <AppIcon name="categories" color={colors.primary} size={16} />
                </PressScale>
                <CategoryChipStrip
                  items={subcategories}
                  selectedId={selectedSubId}
                  onSelect={(item) => selectSubcategory(item)}
                  tone="onLight"
                  accessibilityLabel={`Subcategories in ${categoryName}`}
                  testIDPrefix="shop-sticky-sub-"
                />
              </View>
            ) : showCategories ? (
              <CategoryChipStrip
                items={categories.map(({ id, name, isAll }) => ({ id, name, isAll, count: 0 }))}
                selectedId={selectedCategoryId}
                onSelect={(item) => selectCategory(item)}
                tone="onLight"
                accessibilityLabel="Categories"
                contentStyle={styles.chipInset}
                testIDPrefix="shop-sticky-"
              />
            ) : null}
            {toolbar}
          </ShopStickyNav>

          {keyboardVisible || (searchFocused && Platform.OS !== 'web') ? null : (
            <View pointerEvents="box-none" style={[styles.dock, { paddingHorizontal: gutter }]}>
              <FloatingCartBar testID="shop-floating-cart" />
              {depth > 1 ? (
                <Reveal offset={10}>
                  <PressScale
                    accessibilityRole="button"
                    accessibilityLabel="Back to top"
                    hitSlop={4}
                    pressedScale={0.9}
                    onPress={scrollToTop}
                    style={styles.toTop}
                    testID="shop-back-to-top">
                    <AppIcon name="arrowUp" color={colors.text} size={20} strokeWidth={2.2} />
                  </PressScale>
                </Reveal>
              ) : null}
            </View>
          )}

          {showSuggestions || showRecent ? (
            <View style={styles.searchLayer} pointerEvents="box-none">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close search suggestions"
                tabIndex={Platform.OS === 'web' ? -1 : undefined}
                onPress={closeSearch}
                style={styles.searchScrim}
              />
              <View style={[styles.searchPanel, { paddingHorizontal: gutter }]}>
                {showSuggestions ? (
                  <SearchSuggestions
                    query={query}
                    onPick={pickSuggestion}
                    onSubmitAll={() => submitSearch(query)}
                    submitAllTestID="shop-search-all"
                  />
                ) : (
                  <Reveal offset={-8} style={styles.recent}>
                    <RecentSearchChips
                      queries={recentQueries}
                      onSelect={submitSearch}
                      onRemove={removeQuery}
                      onClearAll={clearHistory}
                    />
                  </Reveal>
                )}
              </View>
            </View>
          ) : null}
        </View>
      </View>

      <ProductFiltersSheet
        visible={listing.filtersOpen}
        applied={filters}
        categories={categoryOptions}
        categoryTitle={categoryTitle}
        subtitle={scopeName || 'All products'}
        pricePool={pricePool}
        stockFilterSupported={listing.stockFilterSupported}
        previewCount={listing.previewCount}
        onApply={applyFilters}
        onClose={listing.closeFilters}
      />
      <ProductSortSheet
        visible={listing.sortOpen}
        selected={listing.sort}
        onSelect={listing.selectSort}
        onClose={listing.closeSort}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.warmBackground,
  },
  column: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  body: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
  },
  cell: {
    flexDirection: 'row',
  },
  spacer: {
    height: 12,
  },
  controls: {
    gap: 10,
    paddingTop: 4,
  },
  chipInset: {
    paddingLeft: homeLayout.gutter,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 14,
    paddingBottom: 10,
  },
  summaryText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textOnPrimaryMuted,
  },
  link: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  footer: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
  },
  footerRow: {
    flexDirection: 'row',
  },
  footerText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  moreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.white,
  },
  stickyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: homeLayout.gutter,
  },
  stickyHome: {
    width: control.chip,
    height: control.chip,
    borderRadius: control.chip / 2,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    zIndex: 20,
  },
  toTop: {
    width: control.touch + 4,
    height: control.touch + 4,
    borderRadius: 24,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.fab,
  },
  searchLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 25,
  },
  searchScrim: {
    ...StyleSheet.absoluteFill,
    top: -radii.sheet,
    backgroundColor: 'rgba(17, 24, 39, 0.32)',
  },
  searchPanel: {
    paddingTop: 8,
  },
  recent: {
    padding: 14,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
  },
});
