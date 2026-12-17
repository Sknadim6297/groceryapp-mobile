import type { ImageSource } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import {
  CATALOG_CIRCLE_SIZE,
  CATALOG_CIRCLE_SIZE_COMPACT,
  CatalogCircleChip,
} from '@/components/home/CatalogCircleChip';
import { SectionHeader } from '@/components/home/SectionHeader';
import { HOME_ALL_CATEGORY } from '@/constants/homeCatalogBrowse';
import { homeLayout } from '@/constants/theme';
import { useCatalog } from '@/context/CatalogContext';
import { useOptionalHomeCatalogBrowse } from '@/context/HomeCatalogBrowseContext';
import { listVisibleHomeShoppingShortcuts } from '@/data/shoppingCollections';
import { mergeRemoteCategoriesIntoTree } from '@/services/catalogMetaApi';
import type { LiveCategoryParent } from '@/types/category';
import type { ShoppingCollectionId } from '@/types/shoppingCollection';
import { enrichLiveCategoryTreePresentation } from '@/utils/catalogPresentationAssets';
import { contentColumnWidth } from '@/utils/contentWidth';
import { deriveLiveCategoryTree } from '@/utils/liveCatalogMeta';

/** Curated collage art for demo shopping shortcuts (local assets only). */
const IMAGE_BY_COLLECTION: Record<ShoppingCollectionId, ImageSource> = {
  all: require('@/assets/images/home/grains.jpg'),
  fresh: require('@/assets/images/home/fresh-fruits.jpg'),
  diwali: require('@/assets/images/home/snacks.jpg'),
  electronics: require('@/assets/images/home/personal.jpg'),
  organic: require('@/assets/images/home/produce.jpg'),
};

const PASTELS = ['cream', 'soft', 'muted', 'highlight'] as const;

type TabItem = {
  id: string;
  name: string;
  image?: ImageSource;
  isAll?: boolean;
};

/**
 * Explore Our Collection — horizontal circular category strip.
 */
export function HomeCategoryTabs() {
  const { width } = useWindowDimensions();
  const contentWidth = contentColumnWidth(width);
  const { liveEnabled, products, remoteCategories } = useCatalog();
  const browse = useOptionalHomeCatalogBrowse();

  const liveParents = useMemo(() => {
    if (!liveEnabled) {
      return [] as LiveCategoryParent[];
    }
    const fromProducts = enrichLiveCategoryTreePresentation(deriveLiveCategoryTree(products));
    return enrichLiveCategoryTreePresentation(
      mergeRemoteCategoriesIntoTree(fromProducts, remoteCategories),
    );
  }, [liveEnabled, products, remoteCategories]);

  const liveTabs = useMemo<TabItem[]>(() => {
    if (liveParents.length === 0) {
      return [];
    }
    return [
      { id: HOME_ALL_CATEGORY.id, name: HOME_ALL_CATEGORY.name, isAll: true },
      ...liveParents.map((parent) => ({
        id: parent.id,
        name: parent.name,
        image: parent.image,
      })),
    ];
  }, [liveParents]);

  const demoTabs = listVisibleHomeShoppingShortcuts();
  const compact = contentWidth < 360;
  const circleSize = compact ? CATALOG_CIRCLE_SIZE_COMPACT : CATALOG_CIRCLE_SIZE;
  const selectedId = browse?.selectedCategory?.id ?? null;

  useEffect(() => {
    if (!liveEnabled || !browse || liveTabs.length === 0) {
      return;
    }
    if (browse.selectedCategory) {
      const stillValid = liveTabs.some((tab) => tab.id === browse.selectedCategory?.id);
      if (stillValid) {
        return;
      }
    }
    browse.selectCategory({ id: HOME_ALL_CATEGORY.id, name: HOME_ALL_CATEGORY.name });
  }, [browse, liveEnabled, liveTabs]);

  function selectLiveTab(tab: TabItem) {
    if (!browse) {
      if (!tab.isAll) {
        router.push({ pathname: '/shop', params: { category: tab.id, parent: tab.name } });
      }
      return;
    }
    browse.selectCategory({ id: tab.id, name: tab.name });
  }

  function openCollection(id: ShoppingCollectionId) {
    router.push({
      pathname: '/collection/[id]',
      params: { id },
    });
  }

  if (liveEnabled) {
    if (liveTabs.length === 0) {
      return null;
    }

    return (
      <View style={styles.section}>
        <View style={styles.headerPad}>
          <SectionHeader
            title="Explore Our Collection"
            subtitle="Shop by category and find what you need"
            actionLabel="View All"
            icon="leaf"
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          nestedScrollEnabled
          contentContainerStyle={styles.row}
          decelerationRate="fast">
          {liveTabs.map((tab, index) => (
            <CatalogCircleChip
              key={tab.id}
              label={tab.name}
              image={tab.isAll ? undefined : tab.image}
              selected={tab.id === selectedId}
              size={circleSize}
              pastel={PASTELS[index % PASTELS.length]}
              fallbackIcon={tab.isAll ? 'categories' : 'orders'}
              onPress={() => selectLiveTab(tab)}
              testID={`home-category-${tab.id}`}
            />
          ))}
          <CatalogCircleChip
            label="More"
            size={circleSize}
            pastel="soft"
            fallbackIcon="more"
            onPress={() => router.push('/shop')}
            testID="home-category-more"
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <View style={styles.headerPad}>
        <SectionHeader
          title="Explore Our Collection"
          subtitle="Shop by category and find what you need"
          actionLabel="View All"
          icon="leaf"
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        contentContainerStyle={styles.row}
        decelerationRate="fast">
        {demoTabs.map((tab, index) => (
          <CatalogCircleChip
            key={tab.id}
            label={shortcutLabel(tab.id)}
            image={IMAGE_BY_COLLECTION[tab.id]}
            size={circleSize}
            pastel={PASTELS[index % PASTELS.length]}
            onPress={() => openCollection(tab.id)}
            testID={`home-shortcut-${tab.id}`}
          />
        ))}
        <CatalogCircleChip
          label="More"
          size={circleSize}
          pastel="soft"
          fallbackIcon="more"
          onPress={() => router.push('/shop')}
        />
      </ScrollView>
    </View>
  );
}

function shortcutLabel(id: ShoppingCollectionId): string {
  switch (id) {
    case 'all':
      return 'All';
    case 'fresh':
      return 'Fresh';
    case 'diwali':
      return 'Festive';
    case 'electronics':
      return 'Electronics';
    case 'organic':
      return 'Organic';
    default:
      return id;
  }
}

const styles = StyleSheet.create({
  section: {
    marginTop: 16,
    gap: 12,
  },
  headerPad: {
    paddingHorizontal: homeLayout.gutter,
  },
  row: {
    paddingHorizontal: homeLayout.gutter,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingRight: homeLayout.gutter + 4,
    paddingBottom: 4,
  },
});
