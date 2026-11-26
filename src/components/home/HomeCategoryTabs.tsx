import type { ImageSource } from 'expo-image';
import { router } from 'expo-router';
import { memo, useEffect, useMemo } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { CatalogImage } from '@/components/home/CatalogImage';
import { SectionHeader } from '@/components/home/SectionHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { HOME_ALL_CATEGORY } from '@/constants/homeCatalogBrowse';
import { colors, fonts, homeLayout, iconSizes, radii, shadow } from '@/constants/theme';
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

type TabItem = {
  id: string;
  name: string;
  image?: ImageSource;
  isAll?: boolean;
};

/**
 * Compact horizontal Shop by Category strip (scroll, never wraps to a second row).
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
  const tileWidth = compact ? 64 : 70;
  const selectedId = browse?.selectedCategory?.id ?? null;

  // Default to All so the discovery strip appears immediately.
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
          <SectionHeader title="Shop by Category" actionLabel="See all" />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          nestedScrollEnabled
          contentContainerStyle={styles.row}
          decelerationRate="fast">
          {liveTabs.map((tab) => (
            <CategoryTile
              key={tab.id}
              tab={tab}
              selected={tab.id === selectedId}
              width={tileWidth}
              compact={compact}
              onPress={() => selectLiveTab(tab)}
            />
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="More categories"
            onPress={() => router.push('/shop')}
            style={({ pressed }) => [
              styles.tile,
              { width: tileWidth },
              pressed && styles.pressed,
            ]}>
            <View style={[styles.iconBox, styles.moreBox, compact && styles.iconBoxCompact]}>
              <AppIcon name="categories" color={colors.primaryInk} size={compact ? 18 : 20} />
            </View>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
              style={[styles.label, compact && styles.labelCompact]}>
              More
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <View style={styles.headerPad}>
        <SectionHeader title="Shop by Category" actionLabel="See all" />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        contentContainerStyle={styles.row}
        decelerationRate="fast">
        {demoTabs.map((tab) => (
          <Pressable
            key={tab.id}
            accessibilityRole="button"
            accessibilityLabel={tab.badgeLabel ? `${tab.title}. ${tab.badgeLabel}` : tab.title}
            onPress={() => openCollection(tab.id)}
            style={({ pressed }) => [
              styles.tile,
              { width: tileWidth },
              pressed && styles.pressed,
            ]}
            testID={`home-shortcut-${tab.id}`}>
            <View style={[styles.iconBox, compact && styles.iconBoxCompact]}>
              <CatalogImage
                source={IMAGE_BY_COLLECTION[tab.id]}
                label={shortcutLabel(tab.id)}
                style={styles.imageFill}
                contentFit="cover"
              />
              {tab.badgeLabel ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{tab.badgeLabel}</Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
              style={[styles.label, compact && styles.labelCompact]}>
              {shortcutLabel(tab.id)}
            </Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More categories"
          onPress={() => router.push('/shop')}
          style={({ pressed }) => [
            styles.tile,
            { width: tileWidth },
            pressed && styles.pressed,
          ]}>
          <View style={[styles.iconBox, styles.moreBox, compact && styles.iconBoxCompact]}>
            <AppIcon name="categories" color={colors.primaryInk} size={iconSizes.action - 2} />
          </View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.15}
            style={[styles.label, compact && styles.labelCompact]}>
            More
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

type CategoryTileProps = {
  tab: TabItem;
  selected: boolean;
  width: number;
  compact: boolean;
  onPress: () => void;
};

const CategoryTile = memo(function CategoryTile({
  tab,
  selected,
  width,
  compact,
  onPress,
}: CategoryTileProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={tab.name}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { width }, pressed && styles.pressed]}
      testID={`home-category-${tab.id}`}>
      <View
        style={[
          styles.iconBox,
          compact && styles.iconBoxCompact,
          selected && styles.iconBoxSelected,
        ]}>
        {tab.isAll ? (
          <AppIcon
            name="categories"
            color={selected ? colors.primaryInk : colors.text}
            size={compact ? 18 : 20}
          />
        ) : tab.image && hasUsableImage(tab.image) ? (
          <CatalogImage
            source={tab.image}
            label={tab.name}
            style={styles.imageFill}
            contentFit="contain"
          />
        ) : (
          <AppIcon
            name="orders"
            color={selected ? colors.primaryInk : colors.textSecondary}
            size={compact ? 18 : 20}
          />
        )}
      </View>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.15}
        style={[
          styles.label,
          compact && styles.labelCompact,
          selected && styles.labelSelected,
        ]}>
        {tab.name}
      </Text>
    </Pressable>
  );
});

function hasUsableImage(source: ImageSource | undefined): boolean {
  if (typeof source === 'number') {
    return true;
  }
  if (
    typeof source === 'object' &&
    source != null &&
    'uri' in source &&
    typeof source.uri === 'string' &&
    source.uri.trim().length > 0
  ) {
    return true;
  }
  return false;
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
    marginTop: 14,
    gap: 8,
  },
  headerPad: {
    paddingHorizontal: homeLayout.gutter,
  },
  row: {
    paddingHorizontal: homeLayout.gutter,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingRight: homeLayout.gutter + 4,
  },
  tile: {
    alignItems: 'center',
    gap: 4,
  },
  pressed: {
    opacity: 0.78,
  },
  iconBox: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadow.soft,
  },
  iconBoxCompact: {
    padding: 5,
    borderRadius: 10,
  },
  iconBoxSelected: {
    backgroundColor: colors.softYellow,
    borderColor: colors.primaryDark,
    borderWidth: 1.5,
  },
  moreBox: {
    backgroundColor: colors.softYellow,
  },
  imageFill: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
  },
  badge: {
    position: 'absolute',
    bottom: 3,
    alignSelf: 'center',
    backgroundColor: colors.ink,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 7,
    lineHeight: 9,
    color: colors.white,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text,
    textAlign: 'center',
    width: '100%',
  },
  labelCompact: {
    fontSize: 10,
    lineHeight: 13,
  },
  labelSelected: {
    fontFamily: fonts.bold,
    color: colors.primaryInk,
  },
});
