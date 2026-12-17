import { router } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions, type ListRenderItem } from 'react-native';

import {
  CATALOG_CIRCLE_SIZE,
  CATALOG_CIRCLE_SIZE_COMPACT,
  CatalogCircleChip,
} from '@/components/home/CatalogCircleChip';
import { brandLogo } from '@/constants/brand';
import { SectionHeader } from '@/components/home/SectionHeader';
import { homeLayout } from '@/constants/theme';
import type { DemoBrand } from '@/types/catalog';
import { contentColumnWidth } from '@/utils/contentWidth';

type BrandCarouselProps = {
  /** Live brands derived from product Brand fields only. */
  brands: readonly DemoBrand[];
};

const PASTELS = ['cream', 'soft', 'muted', 'highlight'] as const;

function openBrand(brand: DemoBrand) {
  router.push({
    pathname: '/shop',
    params: {
      brand: brand.name,
      category: undefined,
      parent: undefined,
      sub: undefined,
    },
  });
}

/**
 * Home "Shop by Brand" — unique catalogue brands only.
 * Circular premium chips (same system as Categories / Subcategories).
 * Uses uploaded brand logos when available, with the bundled store logo only as a fallback.
 */
export function BrandCarousel({ brands }: BrandCarouselProps) {
  const { width } = useWindowDimensions();
  const contentWidth = contentColumnWidth(width);
  const circleSize = contentWidth < 360 ? CATALOG_CIRCLE_SIZE_COMPACT : CATALOG_CIRCLE_SIZE;

  const renderItem = useCallback<ListRenderItem<DemoBrand>>(
    ({ item, index }) => (
      <CatalogCircleChip
        label={item.name}
        image={item.image}
        fallbackImage={brandLogo}
        size={circleSize}
        pastel={PASTELS[index % PASTELS.length]}
        onPress={() => openBrand(item)}
        testID={`brand-card-${item.id}`}
      />
    ),
    [circleSize],
  );

  const keyExtractor = useCallback((item: DemoBrand) => item.id, []);

  const listStyle = useMemo(
    () => [styles.row, { gap: contentWidth < 360 ? 10 : 12 }],
    [contentWidth],
  );

  if (brands.length === 0) {
    return null;
  }

  return (
    <View style={styles.section} testID="shop-by-brand">
      <View style={styles.headerWrap}>
        <SectionHeader title="Shop by Brand" />
      </View>
      <FlatList
        horizontal
        data={brands as DemoBrand[]}
        keyExtractor={keyExtractor}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={listStyle}
        renderItem={renderItem}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 18,
    marginBottom: 2,
    gap: 10,
  },
  headerWrap: {
    paddingHorizontal: homeLayout.gutter,
  },
  row: {
    paddingHorizontal: homeLayout.gutter,
    paddingBottom: 4,
    paddingRight: homeLayout.gutter + 4,
  },
});
