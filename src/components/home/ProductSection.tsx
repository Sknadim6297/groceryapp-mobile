import { router } from 'expo-router';
import { memo, useCallback, useMemo } from 'react';
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ListRenderItem,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { ProductCard } from '@/components/home/ProductCard';
import {
  homeContentWidth,
  productCardWidth,
  productColumns,
  shelfCardWidth,
} from '@/components/home/productLayout';
import { SectionHeader } from '@/components/home/SectionHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale } from '@/components/ui/Motion';
import type { SoftIconName } from '@/components/ui/SoftIcon';
import { colors, fonts, homeLayout, radii } from '@/constants/theme';
import type { DemoProduct } from '@/types/catalog';
import type { HomeRailSeeAll } from '@/utils/homeCatalogueSections';

type ProductSectionProps = {
  title: string;
  subtitle?: string;
  products: DemoProduct[];
  /** 2 = wrap grid; 4 = horizontal shelf (preferred for Home rails). */
  columns: 2 | 3 | 4;
  showHeart?: boolean;
  icon?: SoftIconName;
  onViewAll?: () => void;
  seeAll?: HomeRailSeeAll;
};

const SECTION_PAD = homeLayout.gutter * 2;
const GRID_GAP = 10;
const SHELF_GAP = 12;
const TRACK_WIDTH = 56;
const THUMB_WIDTH = 22;

function openSeeAll(target: HomeRailSeeAll) {
  if (target.pathname === '/collection/[id]') {
    const id = target.params?.id?.trim();
    if (!id) {
      router.push('/shop');
      return;
    }
    router.push({ pathname: '/collection/[id]', params: { id, ...target.params } });
    return;
  }
  if (target.pathname === '/recently-viewed') {
    router.push('/recently-viewed');
    return;
  }
  router.push({ pathname: '/shop', params: target.params });
}

function ProductSectionComponent({
  title,
  subtitle,
  products,
  columns,
  showHeart,
  icon,
  onViewAll,
  seeAll,
}: ProductSectionProps) {
  const { width } = useWindowDimensions();
  const shelf = columns === 4;
  const resolved = productColumns(width, 2, SECTION_PAD, GRID_GAP);
  const cardWidth = shelf
    ? shelfCardWidth(width)
    : productCardWidth(width, resolved, SECTION_PAD, GRID_GAP);
  // Shelf cards are narrow, so they always use the stacked price and action layout.
  const compact = shelf || cardWidth < 148;
  const progress = useSharedValue(0);
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.get() * (TRACK_WIDTH - THUMB_WIDTH) }],
  }));
  const overflows = products.length * (cardWidth + SHELF_GAP) + SECTION_PAD - SHELF_GAP > homeContentWidth(width);

  const handleViewAll = useCallback(() => {
    if (onViewAll) {
      onViewAll();
      return;
    }
    if (seeAll) {
      openSeeAll(seeAll);
    }
  }, [onViewAll, seeAll]);

  const showViewAll = Boolean(onViewAll || seeAll);

  const renderItem = useCallback<ListRenderItem<DemoProduct>>(
    ({ item }) => (
      <View style={[styles.shelfCard, { width: cardWidth }]}>
        <ProductCard product={item} compact={compact} />
      </View>
    ),
    [cardWidth, compact],
  );

  const keyExtractor = useCallback((item: DemoProduct) => item.id, []);

  const endCard = useMemo(
    () =>
      showViewAll && overflows ? (
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={`See all products in ${title}`}
          onPress={handleViewAll}
          style={styles.endCard}>
          <View style={styles.endIcon}>
            <AppIcon name="arrow" color={colors.primary} size={18} strokeWidth={2.2} />
          </View>
          <Text maxFontSizeMultiplier={1.2} style={styles.endLabel}>
            See all
          </Text>
        </PressScale>
      ) : undefined,
    [handleViewAll, overflows, showViewAll, title],
  );

  if (products.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      <SectionHeader
        title={title}
        subtitle={subtitle}
        showHeart={showHeart}
        icon={icon}
        onViewAll={showViewAll ? handleViewAll : undefined}
      />
      {shelf ? (
        <>
          <FlatList
            horizontal
            data={products}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            ListFooterComponent={endCard}
            ListFooterComponentStyle={styles.shelfCard}
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            style={styles.scroller}
            contentContainerStyle={styles.shelf}
            decelerationRate="fast"
            snapToInterval={cardWidth + SHELF_GAP}
            snapToAlignment="start"
            scrollEventThrottle={16}
            onScroll={(event) => {
              const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
              const maxScroll = Math.max(1, contentSize.width - layoutMeasurement.width);
              progress.set(Math.min(1, Math.max(0, contentOffset.x / maxScroll)));
            }}
            initialNumToRender={3}
            maxToRenderPerBatch={4}
            windowSize={5}
            updateCellsBatchingPeriod={50}
            removeClippedSubviews={Platform.OS === 'ios'}
          />
          {overflows ? (
            <View
              style={styles.track}
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              <Animated.View style={[styles.thumb, thumbStyle]} />
            </View>
          ) : null}
        </>
      ) : (
        <View style={styles.grid}>
          {products.map((product) => (
            <View key={product.id} style={{ width: cardWidth }}>
              <ProductCard product={product} compact={compact} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function sectionPropsEqual(prev: ProductSectionProps, next: ProductSectionProps): boolean {
  return (
    prev.title === next.title &&
    prev.subtitle === next.subtitle &&
    prev.columns === next.columns &&
    prev.showHeart === next.showHeart &&
    prev.icon === next.icon &&
    prev.onViewAll === next.onViewAll &&
    prev.seeAll === next.seeAll &&
    prev.products === next.products
  );
}

export const ProductSection = memo(ProductSectionComponent, sectionPropsEqual);

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 24,
    gap: 12,
    overflow: 'hidden',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
    alignItems: 'stretch',
  },
  scroller: {
    marginHorizontal: -homeLayout.gutter,
  },
  shelf: {
    gap: SHELF_GAP,
    paddingHorizontal: homeLayout.gutter,
    paddingVertical: 4,
  },
  shelfCard: {
    alignSelf: 'stretch',
  },
  endCard: {
    flex: 1,
    width: 96,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.brightYellow,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  endIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  track: {
    alignSelf: 'center',
    width: TRACK_WIDTH,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderWarm,
  },
  thumb: {
    width: THUMB_WIDTH,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primaryInk,
  },
});
