import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { RecentSearchChips } from '@/components/catalog/RecentSearchChips';
import { ShopEmptyState } from '@/components/catalog/ShopCategoryNav';
import { ShopHeader } from '@/components/catalog/ShopHeader';
import { ProductFilterSortBar, type QuickFilter } from '@/components/catalog/ProductFilterSortBar';
import { ProductFiltersSheet } from '@/components/catalog/ProductFiltersSheet';
import { ProductSortSheet } from '@/components/catalog/ProductSortSheet';
import { CategoryChipStrip } from '@/components/catalog/CategoryChipStrip';
import { FLOATING_CART_CLEARANCE, FloatingCartBar } from '@/components/home/FloatingCartBar';
import { ProductCard } from '@/components/home/ProductCard';
import { productCardWidth, productColumns } from '@/components/home/productLayout';
import { SearchSuggestions } from '@/components/home/SearchSuggestions';
import { PopularSearchChips } from '@/components/search/PopularSearchChips';
import { RelatedSearchChips } from '@/components/search/RelatedSearchChips';
import { SearchHeaderField } from '@/components/search/SearchHeaderField';
import { AppIcon } from '@/components/ui/AppIcon';
import { CatalogSoftErrorBanner } from '@/components/ui/CatalogSoftErrorBanner';
import { CatalogStatusPanel } from '@/components/ui/CatalogStatusPanel';
import { ShopCatalogSkeleton, ShopGridSkeleton } from '@/components/ui/LoadingSkeleton';
import { PressScale, Reveal } from '@/components/ui/Motion';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout } from '@/constants/theme';
import { useCatalog, useEnsureCatalog } from '@/context/CatalogContext';
import { useMockCart } from '@/context/MockCartContext';
import { useRecentSearches } from '@/context/RecentSearchesContext';
import { buildReviewSummary, previewReviewsForProduct } from '@/data/productReviews';
import type { SearchSuggestion } from '@/data/searchSuggestions';
import type { ShopShelf } from '@/data/shopCatalog';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useKeyboardVisible } from '@/hooks/useKeyboardOverlap';
import { useProductListingControls } from '@/hooks/useProductListingControls';
import type { DemoProduct } from '@/types/catalog';
import type { CategoryFilterOption, ProductFiltersState, ProductSortId } from '@/types/productFilters';
import { formatRupee } from '@/utils/cartBill';
import { contentColumnWidth } from '@/utils/contentWidth';
import { popularSearchTerms } from '@/utils/popularSearchTerms';
import { isDiscountedProduct, type ListedProduct } from '@/utils/productFilters';
import { relatedSearchTerms } from '@/utils/relatedSearchTerms';
import { buildShopBrowseTree, SHOP_ALL_ID, type ShopBrowseItem } from '@/utils/shopBrowse';
import {
  decodeShopFilters,
  decodeShopSort,
  encodeShopFilters,
  encodeShopSort,
} from '@/utils/shopListingParams';

const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 280;
const SEARCH_SCOPE = 'global-search';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function itemLabel(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

function toListed(product: DemoProduct, shelfId: string): ListedProduct {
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

export function SearchScreen() {
  useEnsureCatalog();
  const params = useLocalSearchParams<{
    q?: string | string[];
    sort?: string | string[];
    filters?: string | string[];
    focus?: string | string[];
  }>();
  const routeQuery = firstParam(params.q) ?? '';
  const routeSort = decodeShopSort(firstParam(params.sort));
  const rawFilters = firstParam(params.filters);
  const routeFilters = useMemo(() => decodeShopFilters(rawFilters), [rawFilters]);
  const listingSeedKey = [routeQuery, firstParam(params.sort) ?? '', rawFilters ?? ''].join('|');
  const shouldAutoFocus = firstParam(params.focus) === '1' || routeQuery.length === 0;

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
    message,
    refresh,
    refreshing,
  } = useCatalog();
  const { totalCount } = useMockCart();
  const { queries: recentQueries, remember, removeQuery, clearHistory } = useRecentSearches();
  const shelves = useMemo(() => listShelves(undefined), [listShelves]);

  const [draftQuery, setDraftQuery] = useState<string | null>(null);
  const [seenQuery, setSeenQuery] = useState(routeQuery);
  const [retrying, setRetrying] = useState(false);
  const [fieldFocused, setFieldFocused] = useState(shouldAutoFocus);
  const listRef = useRef<{ scrollToOffset: (options: { offset: number; animated?: boolean }) => void } | null>(null);

  if (routeQuery !== seenQuery) {
    setSeenQuery(routeQuery);
    setDraftQuery(null);
  }

  const inputQuery = draftQuery ?? routeQuery;
  const trimmedInput = inputQuery.trim();
  const debouncedDraft = useDebouncedValue(trimmedInput, SEARCH_DEBOUNCE_MS);
  const resultsNeedle = (draftQuery === null ? routeQuery : debouncedDraft).trim();
  const typing = draftQuery !== null;
  const committed = draftQuery === null && routeQuery.trim().length > 0;
  const showExplore = trimmedInput.length === 0;
  const showSuggestPanel = trimmedInput.length > 0 && typing;
  const showResultsGrid = !showExplore && !showSuggestPanel && resultsNeedle.length > 0;

  const catalogue = useMemo(() => uniqueProducts(shelves), [shelves]);
  const tree = useMemo(
    () => buildShopBrowseTree({ liveEnabled, products: catalogProducts, shelves, remoteCategories }),
    [catalogProducts, liveEnabled, remoteCategories, shelves],
  );

  const categoryOptions = useMemo<CategoryFilterOption[]>(
    () => tree.filter((item) => item.count > 0).map((item) => ({ id: item.id, name: item.name, count: item.count })),
    [tree],
  );

  const pool = useMemo(
  () => catalogue.map((row) => toListed(row.product, row.shelfId)),
    [catalogue],
  );

  const syncListingParams = useCallback((next: { filters: ProductFiltersState; sort: ProductSortId }) => {
    router.setParams({ filters: encodeShopFilters(next.filters), sort: encodeShopSort(next.sort) });
  }, []);

  const listing = useProductListingControls({
    pool,
    query: resultsNeedle,
    scopeKey: SEARCH_SCOPE,
    seedFilters: routeFilters,
    seedSort: routeSort,
    seedKey: listingSeedKey,
    onListingChange: syncListingParams,
  });

  const { products, filters, applyFilters } = listing;
  const count = products.length;
  const popular = useMemo(
    () => popularSearchTerms(catalogProducts, shelves, 8),
    [catalogProducts, shelves],
  );

  const related = useMemo(
    () =>
      count === 0 && resultsNeedle
        ? relatedSearchTerms(resultsNeedle, { products: catalogProducts, shelves })
        : [],
    [catalogProducts, count, resultsNeedle, shelves],
  );

  const viewKey = `${resultsNeedle}|${listing.sort}|${encodeShopFilters(filters) ?? ''}`;
  const [paging, setPaging] = useState({ key: viewKey, limit: PAGE_SIZE });
  if (paging.key !== viewKey) {
    setPaging({ key: viewKey, limit: PAGE_SIZE });
  }
  const limit = paging.key === viewKey ? paging.limit : PAGE_SIZE;
  const visible = useMemo(() => products.slice(0, limit), [limit, products]);
  const hasMore = count > limit;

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

  function commitSearch(next: string) {
    const trimmed = next.trim();
    setDraftQuery(trimmed === routeQuery ? null : trimmed);
    router.setParams({
      q: trimmed.length > 0 ? trimmed : undefined,
      focus: undefined,
    });
    if (trimmed) {
      remember(trimmed);
    }
    Keyboard.dismiss();
    listRef.current?.scrollToOffset({ offset: 0, animated: !reduced });
  }

  function submitSearch(next: string) {
    commitSearch(next);
  }

  function pickSuggestion(item: SearchSuggestion) {
    Keyboard.dismiss();
    if (item.kind === 'product' && item.productId) {
      router.push({ pathname: '/product/[id]', params: { id: item.productId } });
      return;
    }
    if (item.kind === 'brand' && item.title) {
      router.push({ pathname: '/shop', params: { brand: item.title, q: undefined } });
      return;
    }
    if (item.kind === 'category' && item.categoryId) {
      router.push({ pathname: '/shop', params: { category: item.categoryId } });
      return;
    }
    submitSearch(item.title);
  }

  function selectCategory(item: ShopBrowseItem) {
    if (item.isAll) {
      applyFilters({ ...filters, categoryIds: [] });
      return;
    }
    applyFilters({ ...filters, categoryIds: [item.id] });
  }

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
      label: filters.categoryIds.length === 1 && only ? only.name : `${filters.categoryIds.length} categories`,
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
  if (filters.discountedOnly || pool.some(isDiscountedProduct)) {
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

  const toolbar = showResultsGrid ? (
    <ProductFilterSortBar
      variant="toolbar"
      sort={listing.sort}
      activeFilterCount={listing.activeFilterCount}
      quickFilters={quickFilters}
      onClearAll={listing.clearFilters}
      onOpenFilters={listing.openFilters}
      onOpenSort={listing.openSort}
    />
  ) : null;

  const awaitingPages = loadingMore && count === 0 && resultsNeedle.length > 0;
  const countText = `${loadingMore && count === 0 ? '…' : itemLabel(count)}${
    resultsNeedle ? ` for “${resultsNeedle}”` : ''
  }`;

  const emptyResults =
    count > 0 || !showResultsGrid || awaitingPages ? null : (
      <View style={styles.emptyWrap}>
        <ShopEmptyState
          icon="search"
          title="No results found"
          body={`Nothing matches “${resultsNeedle}”${listing.hasActiveFilters ? ' with these filters' : ''}. Try another word or check the spelling.`}
          actions={[
            ...(listing.hasActiveFilters
              ? [{ label: 'Clear filters', onPress: listing.clearFilters, testID: 'search-clear-filters' }]
              : []),
            {
              label: 'Clear search',
              onPress: () => submitSearch(''),
              testID: 'search-clear-query',
            },
          ].slice(0, 2)}
          testID="search-no-results"
        />
        <RelatedSearchChips terms={related} onSelect={submitSearch} />
      </View>
    );

  const headerTitle = committed ? 'Search results' : 'Search';
  const headerBadge = committed && count > 0 ? itemLabel(count) : undefined;

  if (liveEnabled && initialLoading) {
    return (
      <View style={styles.screen}>
        <View style={[styles.column, { width: contentWidth }]}>
          <ShopHeader title={headerTitle} compact={compact} idPrefix="search">
            <SearchHeaderField
              value={inputQuery}
              onChange={(next) => setDraftQuery(next)}
              onSubmit={submitSearch}
              autoFocus={shouldAutoFocus}
            />
          </ShopHeader>
          <ShopCatalogSkeleton cardWidth={cardWidth} gap={gap} gutter={gutter} />
        </View>
      </View>
    );
  }

  if (liveEnabled && state.status === 'error' && catalogProducts.length === 0) {
    return (
      <View style={styles.screen}>
        <View style={[styles.column, { width: contentWidth }]}>
          <ShopHeader title={headerTitle} compact={compact} idPrefix="search">
            <SearchHeaderField value={inputQuery} onChange={setDraftQuery} onSubmit={submitSearch} />
          </ShopHeader>
          <CatalogStatusPanel
            kind="error"
            message={message}
            onRetry={() => void handleRetry()}
            retrying={retrying || refreshing}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.column, { width: contentWidth }]}>
        <ShopHeader
          title={headerTitle}
          badge={headerBadge}
          compact={compact}
          idPrefix="search"
          actions={undefined}
          showBack>
          <SearchHeaderField
            value={inputQuery}
            onChange={(next) => {
              setDraftQuery(next);
            }}
            onSubmit={submitSearch}
            onFocusChange={setFieldFocused}
            autoFocus={shouldAutoFocus}
          />
        </ShopHeader>

        <View style={styles.body}>
          {showExplore ? (
            <Reveal offset={6} style={[styles.explore, { paddingHorizontal: gutter }]}>
              {recentQueries.length > 0 ? (
                <RecentSearchChips
                  queries={recentQueries}
                  onSelect={submitSearch}
                  onRemove={removeQuery}
                  onClearAll={clearHistory}
                />
              ) : null}
              <PopularSearchChips terms={popular} onSelect={submitSearch} />
              {!recentQueries.length && !popular.length ? (
                <Text style={styles.hint}>Search by product name, brand or category.</Text>
              ) : null}
            </Reveal>
          ) : null}

          {showSuggestPanel ? (
            <Reveal offset={-6} style={[styles.suggestPanel, { paddingHorizontal: gutter }]}>
              <SearchSuggestions
                query={trimmedInput}
                onPick={pickSuggestion}
                onSubmitAll={() => submitSearch(trimmedInput)}
                submitAllTestID="search-see-all"
              />
            </Reveal>
          ) : null}

          {showResultsGrid ? (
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
                  {categoryOptions.length > 1 ? (
                    <CategoryChipStrip
                      items={[
                        { id: SHOP_ALL_ID, name: 'All', count: 0, isAll: true },
                        ...tree.filter((item) => item.count > 0),
                      ]}
                      selectedId={filters.categoryIds[0] ?? SHOP_ALL_ID}
                      onSelect={selectCategory}
                      tone="onLight"
                      accessibilityLabel="Filter search by category"
                      contentStyle={{ paddingHorizontal: gutter }}
                      testIDPrefix="search-cat-"
                    />
                  ) : null}
                  <View style={[styles.controls, { paddingHorizontal: gutter }]}>{toolbar}</View>
                  {count > 0 || resultsNeedle ? (
                    <View style={[styles.summary, { paddingHorizontal: gutter }]}>
                      <Text
                        numberOfLines={1}
                        accessibilityLiveRegion="polite"
                        style={styles.summaryText}
                        testID="search-results-count">
                        {countText}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.spacer} />
                  )}
                </View>
              }
              ListEmptyComponent={
                awaitingPages ? <ShopGridSkeleton cardWidth={cardWidth} gap={gap} gutter={gutter} count={4} /> : emptyResults
              }
              ListFooterComponent={
                hasMore ? (
                  <View style={styles.footer}>
                    <Text style={styles.footerText}>
                      Showing {visible.length} of {count}
                    </Text>
                    <PressScale
                      accessibilityRole="button"
                      accessibilityLabel="Show more products"
                      onPress={() => setPaging({ key: viewKey, limit: limit + PAGE_SIZE })}
                      style={styles.moreButton}
                      testID="search-show-more">
                      <Text style={styles.link}>Show more</Text>
                      <AppIcon name="chevronDown" color={colors.primaryInk} size={16} />
                    </PressScale>
                  </View>
                ) : loadingMore && count > 0 ? (
                  <View style={[styles.footer, styles.footerRow]} accessibilityLiveRegion="polite">
                    <ActivityIndicator color={colors.primaryInk} />
                    <Text style={styles.footerText}>Loading more products…</Text>
                  </View>
                ) : undefined
              }
              onEndReached={() => {
                if (hasMore) {
                  setPaging({ key: viewKey, limit: limit + PAGE_SIZE });
                }
              }}
              onEndReachedThreshold={0.6}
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
              removeClippedSubviews={Platform.OS === 'android' ? false : true}
              testID="search-results-list"
            />
          ) : null}

          {keyboardVisible || (fieldFocused && Platform.OS !== 'web') ? null : (
            <View pointerEvents="box-none" style={[styles.dock, { paddingHorizontal: gutter }]}>
              <FloatingCartBar testID="search-floating-cart" />
            </View>
          )}
        </View>
      </View>

      <ProductFiltersSheet
        visible={listing.filtersOpen}
        applied={filters}
        categories={categoryOptions}
        categoryTitle="Categories"
        subtitle={resultsNeedle ? `“${resultsNeedle}”` : 'All products'}
        pricePool={pool}
        ratingFilterSupported={listing.ratingFilterSupported}
        stockFilterSupported={listing.stockFilterSupported}
        onClose={listing.closeFilters}
        onApply={listing.applyFilters}
      />
      <ProductSortSheet
        visible={listing.sortOpen}
        value={listing.sort}
        onClose={listing.closeSort}
        onSelect={listing.applySort}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
    alignItems: 'center',
  },
  column: {
    flex: 1,
    maxWidth: homeLayout.maxWidth,
  },
  body: {
    flex: 1,
  },
  explore: {
    paddingTop: 12,
    gap: 16,
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    paddingVertical: 8,
  },
  suggestPanel: {
    paddingTop: 8,
    zIndex: 2,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingTop: 4,
    flexGrow: 1,
  },
  controls: {
    gap: 8,
    paddingTop: 4,
  },
  summary: {
    paddingVertical: 8,
  },
  summaryText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  spacer: {
    height: 8,
  },
  cell: {
    alignSelf: 'flex-start',
  },
  footer: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 16,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  footerText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  moreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  link: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  emptyWrap: {
    gap: 12,
    paddingBottom: 24,
  },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    gap: 10,
  },
});