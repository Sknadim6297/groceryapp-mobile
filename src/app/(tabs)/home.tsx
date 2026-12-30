import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Keyboard,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandCarousel } from '@/components/home/BrandCarousel';
import { CategoryGrid } from '@/components/home/CategoryGrid';
import { DeliveryHeader } from '@/components/home/DeliveryHeader';
import { FLOATING_CART_CLEARANCE, FloatingCartBar } from '@/components/home/FloatingCartBar';
import { HomeCategoryTabs } from '@/components/home/HomeCategoryTabs';
import { HomeHighlightBanner } from '@/components/home/HomeHighlightBanner';
import { HomePromoCarousel } from '@/components/home/HomePromoCarousel';
import { HomeStickyBar } from '@/components/home/HomeStickyBar';
import { HomeSubcategoryStrip } from '@/components/home/HomeSubcategoryStrip';
import { ProductSection } from '@/components/home/ProductSection';
import type { SearchBarHandle } from '@/components/home/SearchBar';
import { AppIcon } from '@/components/ui/AppIcon';
import { CatalogSoftErrorBanner } from '@/components/ui/CatalogSoftErrorBanner';
import { CatalogStatusPanel } from '@/components/ui/CatalogStatusPanel';
import { HomeCatalogSkeleton } from '@/components/ui/LoadingSkeleton';
import { PressScale, Reveal } from '@/components/ui/Motion';
import { colors, control, homeLayout, shadow } from '@/constants/theme';
import { useCatalog, useEnsureCatalog } from '@/context/CatalogContext';
import {
  HomeCatalogBrowseProvider,
  useHomeCatalogBrowse,
  type SelectedHomeCategory,
} from '@/context/HomeCatalogBrowseContext';
import { useMockCart } from '@/context/MockCartContext';
import { useRecentlyViewed } from '@/context/RecentlyViewedContext';
import {
  recommendedProducts,
  spotlightProducts,
} from '@/data/homeFeed';
import { mockProducts } from '@/data/mockProducts';
import { contentColumnWidth } from '@/utils/contentWidth';
import { deriveCatalogueBrands } from '@/utils/brandIdentity';
import { mergeRemoteCategoriesIntoTree } from '@/services/catalogMetaApi';
import { buildHomeCatalogueSections, type HomeCatalogueRail } from '@/utils/homeCatalogueSections';
import { deriveLiveCategoryTree } from '@/utils/liveCatalogMeta';

export default function HomeScreen() {
  return (
    <HomeCatalogBrowseProvider>
      <HomeScreenBody />
    </HomeCatalogBrowseProvider>
  );
}

function HomeScreenBody() {
  useEnsureCatalog();
  const { width } = useWindowDimensions();
  const contentWidth = contentColumnWidth(width);
  const {
    liveEnabled,
    initialLoading,
    refreshing,
    state,
    products,
    remoteCategories,
    message,
    refresh,
  } = useCatalog();
  const { ids: recentlyViewedIds } = useRecentlyViewed();
  const [retrying, setRetrying] = useState(false);
  const { totalCount } = useMockCart();
  const { selectCategory } = useHomeCatalogBrowse();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const scroller = useRef<FlatList<HomeCatalogueRail> | null>(null);
  const search = useRef<SearchBarHandle | null>(null);
  const anchors = useRef({ header: 240, categories: 480 });
  const [depth, setDepth] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setKeyboardOpen(true),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setKeyboardOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // 0 = header visible, 1 = past header, 2 = past categories, 3 = deep in the feed.
  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const y = event.nativeEvent.contentOffset.y;
    const { header, categories } = anchors.current;
    const next = y > categories + 500 ? 3 : y > categories - 60 ? 2 : y > header - 40 ? 1 : 0;
    if (next !== depth) {
      setDepth(next);
    }
  }

  function scrollToY(y: number) {
    scroller.current?.scrollToOffset({ offset: Math.max(0, y), animated: !reduced });
  }

  const handleRetry = useCallback(async () => {
    if (retrying) {
      return;
    }
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  }, [refresh, retrying]);

  const liveSections = useMemo(
    () => buildHomeCatalogueSections(products, { recentlyViewedIds }),
    [products, recentlyViewedIds],
  );

  const demoRails = useMemo(
    () =>
      buildHomeCatalogueSections(
        [...recommendedProducts, ...spotlightProducts, ...mockProducts],
        { recentlyViewedIds },
      ).rails,
    [recentlyViewedIds],
  );

  const rails = liveEnabled ? liveSections.rails : demoRails;

  const catalogueBrands = useMemo(
    () => (liveEnabled ? deriveCatalogueBrands(products) : []),
    [liveEnabled, products],
  );

  const categoryTree = useMemo(() => {
    if (!liveEnabled || products.length === 0) {
      return undefined;
    }
    return mergeRemoteCategoriesIntoTree(
      deriveLiveCategoryTree(products),
      remoteCategories,
    );
  }, [liveEnabled, products, remoteCategories]);

  const renderRail = useCallback<ListRenderItem<HomeCatalogueRail>>(
    ({ item }) => (
      <View style={[styles.column, { width: contentWidth }]}>
        <ProductSection
          title={item.title}
          subtitle={item.subtitle}
          products={item.products}
          columns={4}
          seeAll={item.seeAll}
        />
      </View>
    ),
    [contentWidth],
  );

  const railKeyExtractor = useCallback((item: HomeCatalogueRail) => item.id, []);

  const listHeader = useMemo(
    () => (
      <View style={[styles.column, { width: contentWidth }]}>
        <View
          style={styles.headerSlot}
          onLayout={(event) => {
            anchors.current.header = event.nativeEvent.layout.height;
          }}>
          <DeliveryHeader searchRef={search} />
        </View>
        {liveEnabled && message && products.length > 0 ? (
          <CatalogSoftErrorBanner
            message={message}
            onRetry={() => void handleRetry()}
            retrying={retrying || refreshing}
          />
        ) : null}
        <Reveal index={0}>
          <HomePromoCarousel />
        </Reveal>
        <View
          onLayout={(event) => {
            const { y, height } = event.nativeEvent.layout;
            anchors.current.categories = y + height;
          }}>
          <Reveal index={1}>
            <HomeCategoryTabs />
          </Reveal>
        </View>
        <HomeSubcategoryStrip />
        <Reveal index={2}>
          <HomeHighlightBanner />
        </Reveal>
      </View>
    ),
    [contentWidth, handleRetry, liveEnabled, message, products.length, refreshing, retrying],
  );

  const listFooter = useMemo(
    () => (
      <View style={[styles.column, { width: contentWidth }]}>
        {categoryTree && categoryTree.length > 0 ? (
          <CategoryGrid categoryTree={categoryTree} />
        ) : null}
        {catalogueBrands.length > 0 ? <BrandCarousel brands={catalogueBrands} /> : null}
      </View>
    ),
    [catalogueBrands, categoryTree, contentWidth],
  );

  function openSearch() {
    scrollToY(0);
    search.current?.focus();
  }

  function pickStickyCategory(category: SelectedHomeCategory) {
    selectCategory(category);
    scrollToY(anchors.current.categories - 200 - insets.top);
  }

  if (liveEnabled && initialLoading) {
    return (
      <View style={styles.screen}>
        <StatusBar style="dark" />
        <DeliveryHeader />
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}>
          <View style={[styles.column, { width: contentWidth }]}>
            <HomeCatalogSkeleton />
          </View>
        </ScrollView>
      </View>
    );
  }

  if (liveEnabled && state.status === 'error' && products.length === 0) {
    return (
      <View style={styles.screen}>
        <StatusBar style="dark" />
        <DeliveryHeader />
        <CatalogStatusPanel
          kind="error"
          message={message}
          onRetry={() => void handleRetry()}
          retrying={retrying}
        />
      </View>
    );
  }

  if (liveEnabled && state.status === 'ready' && products.length === 0) {
    return (
      <View style={styles.screen}>
        <StatusBar style="dark" />
        <DeliveryHeader />
        <CatalogStatusPanel
          kind="empty"
          title="No products yet"
          message="No products are available for this store yet."
          onRetry={() => void handleRetry()}
          retrying={retrying}
        />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <FlatList
        ref={scroller}
        style={styles.scroll}
        data={rails}
        keyExtractor={railKeyExtractor}
        renderItem={renderRail}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        contentContainerStyle={[styles.content, totalCount > 0 && styles.contentWithCart]}
        onScroll={onScroll}
        scrollEventThrottle={32}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={5}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={Platform.OS === 'ios'}
        refreshControl={
          liveEnabled ? (
            <RefreshControl
              refreshing={refreshing || retrying}
              onRefresh={() => void handleRetry()}
              tintColor={colors.primaryInk}
              colors={[colors.primaryInk]}
              progressViewOffset={insets.top}
            />
          ) : undefined
        }
      />

      <HomeStickyBar
        width={contentWidth}
        visible={depth > 0}
        showCategories={depth > 1}
        onSearch={openSearch}
        onSelectCategory={pickStickyCategory}
      />

      {keyboardOpen ? null : (
        <View pointerEvents="box-none" style={styles.dockAnchor}>
          <View pointerEvents="box-none" style={[styles.dock, { width: contentWidth }]}>
            <FloatingCartBar />
            {depth > 2 ? (
              <Reveal offset={10}>
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel="Back to top"
                  hitSlop={4}
                  pressedScale={0.9}
                  onPress={() => scrollToY(0)}
                  style={styles.toTop}
                  testID="home-back-to-top">
                  <AppIcon name="arrowUp" color={colors.text} size={20} strokeWidth={2.2} />
                </PressScale>
              </Reveal>
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  scroll: {
    flex: 1,
  },
  content: {
    alignItems: 'center',
    flexGrow: 1,
    paddingBottom: 24,
  },
  contentWithCart: {
    paddingBottom: FLOATING_CART_CLEARANCE,
  },
  headerSlot: {
    zIndex: 10,
  },
  dockAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 10,
    alignItems: 'center',
    zIndex: 20,
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: homeLayout.gutter,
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
  column: {
    backgroundColor: colors.warmBackground,
    flexGrow: 1,
    maxWidth: homeLayout.maxWidth,
  },
});
