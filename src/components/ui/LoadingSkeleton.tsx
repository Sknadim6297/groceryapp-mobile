import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { colors, homeLayout, radii, space } from '@/constants/theme';

type LoadingSkeletonProps = {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
};

/** Soft pulse placeholder. Stays static when reduced motion is preferred. */
export function LoadingSkeleton({
  width = '100%',
  height = 16,
  borderRadius = radii.sm,
  style,
}: LoadingSkeletonProps) {
  const reduced = useReducedMotion();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.base,
        { width, height, borderRadius, opacity: reduced ? 0.35 : 0.55 },
        style,
      ]}
    />
  );
}

export function ProductCardSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[styles.card, compact && styles.cardCompact]} accessibilityLabel="Loading product">
      <LoadingSkeleton height={compact ? 88 : 110} borderRadius={radii.sm} />
      <LoadingSkeleton height={14} style={styles.gap} />
      <LoadingSkeleton height={12} width="60%" />
      <LoadingSkeleton height={compact ? 24 : 28} style={styles.gap} borderRadius={radii.xs} />
    </View>
  );
}

export function ProductGridSkeleton({
  columns = 2,
  count = 6,
  cardWidth,
}: {
  columns?: number;
  count?: number;
  cardWidth?: number;
}) {
  const items = Array.from({ length: count }, (_, index) => index);
  return (
    <View style={styles.grid} accessibilityLabel="Loading products">
      {items.map((index) => (
        <View
          key={index}
          style={[
            styles.gridCell,
            { width: cardWidth ?? `${Math.floor(100 / columns) - 1}%` as `${number}%` },
          ]}>
          <ProductCardSkeleton />
        </View>
      ))}
    </View>
  );
}

export function CategoryChipSkeleton({ count = 8 }: { count?: number }) {
  const items = Array.from({ length: count }, (_, index) => index);
  return (
    <View style={styles.chipRow} accessibilityLabel="Loading categories">
      {items.map((index) => (
        <View key={index} style={styles.chip}>
          <LoadingSkeleton width={56} height={56} borderRadius={28} />
          <LoadingSkeleton width={48} height={10} style={styles.gap} />
        </View>
      ))}
    </View>
  );
}

export function BannerSkeleton() {
  return (
    <View style={styles.banner} accessibilityLabel="Loading banner">
      <LoadingSkeleton height={120} borderRadius={radii.md} />
    </View>
  );
}

/** Product page skeleton: gallery, summary card and docked purchase bar. */
export function ProductDetailSkeleton({ gutter = homeLayout.gutter, gallerySize = 280 }: { gutter?: number; gallerySize?: number } = {}) {
  return (
    <View
      style={styles.detail}
      accessible
      accessibilityLabel="Loading product details"
      accessibilityState={{ busy: true }}
      testID="product-skeleton">
      <View style={[styles.detailBody, { paddingHorizontal: gutter }]}>
        <LoadingSkeleton height={gallerySize} borderRadius={radii.sheet} />
        <View style={styles.detailCard}>
          <LoadingSkeleton height={12} width="30%" borderRadius={6} />
          <LoadingSkeleton height={22} width="85%" borderRadius={6} />
          <LoadingSkeleton height={14} width="45%" borderRadius={6} />
          <LoadingSkeleton height={30} width="55%" borderRadius={8} style={styles.gap} />
          <LoadingSkeleton height={64} borderRadius={radii.md} style={styles.gap} />
        </View>
        <LoadingSkeleton height={56} borderRadius={radii.lg} />
      </View>
      <View style={[styles.detailFooter, { paddingHorizontal: gutter }]}>
        <LoadingSkeleton height={20} width="35%" borderRadius={6} />
        <View style={styles.thumbRow}>
          <View style={styles.detailAction}>
            <LoadingSkeleton height={50} borderRadius={radii.md} />
          </View>
          <View style={styles.detailActionWide}>
            <LoadingSkeleton height={50} borderRadius={radii.md} />
          </View>
        </View>
      </View>
    </View>
  );
}

/** Home-shaped skeleton: banner, 4x2 categories, product rails. Keeps header outside. */
export function HomeCatalogSkeleton() {
  return (
    <View style={styles.home} accessibilityLabel="Loading home catalogue">
      <BannerSkeleton />
      <CategoryChipSkeleton count={8} />
      <LoadingSkeleton height={18} width="45%" style={styles.sectionTitle} />
      <ProductGridSkeleton columns={2} count={4} />
      <LoadingSkeleton height={18} width="40%" style={styles.sectionTitle} />
      <ProductGridSkeleton columns={2} count={4} />
    </View>
  );
}

/** Product grid placeholder shaped like the stacked Shop cards. */
export function ShopGridSkeleton({
  cardWidth,
  gap,
  gutter,
  count = 6,
}: {
  cardWidth: number;
  gap: number;
  gutter: number;
  count?: number;
}) {
  return (
    <View
      accessible
      accessibilityLabel="Loading products"
      accessibilityState={{ busy: true }}
      style={[styles.shopGrid, { gap, paddingHorizontal: gutter }]}
      testID="shop-grid-skeleton">
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={[styles.shopCard, { width: cardWidth }]}>
          <LoadingSkeleton height={cardWidth - 16} borderRadius={radii.sm} />
          <LoadingSkeleton height={13} width="90%" borderRadius={6} />
          <LoadingSkeleton height={11} width="55%" borderRadius={6} />
          <LoadingSkeleton height={14} width="40%" borderRadius={6} />
          <LoadingSkeleton height={34} borderRadius={radii.sm} />
        </View>
      ))}
    </View>
  );
}

/** Shop listing skeleton: category circles, toolbar and product grid. */
export function ShopCatalogSkeleton({ cardWidth, gap, gutter }: { cardWidth: number; gap: number; gutter: number }) {
  return (
    <View style={styles.shop} accessibilityLabel="Loading shop catalogue">
      <View style={styles.shopRow}>
        {Array.from({ length: 6 }, (_, index) => (
          <View key={index} style={styles.chip}>
            <LoadingSkeleton width={56} height={56} borderRadius={28} />
            <LoadingSkeleton width={48} height={10} borderRadius={5} />
          </View>
        ))}
      </View>
      <View style={styles.shopRow}>
        {[92, 78, 96, 90].map((width, index) => (
          <LoadingSkeleton key={index} width={width} height={36} borderRadius={radii.sm} />
        ))}
      </View>
      <ShopGridSkeleton cardWidth={cardWidth} gap={gap} gutter={gutter} />
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: '#ECE8DC',
  },
  card: {
    flex: 1,
    padding: 8,
    borderRadius: radii.sm,
    backgroundColor: colors.white,
    gap: 6,
  },
  cardCompact: {
    padding: 6,
  },
  gap: {
    marginTop: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: homeLayout.gutter,
  },
  gridCell: {
    marginBottom: 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    paddingHorizontal: homeLayout.gutter,
    paddingVertical: space.sm,
  },
  chip: {
    alignItems: 'center',
    gap: 6,
    width: 64,
  },
  banner: {
    paddingHorizontal: homeLayout.gutter,
    marginTop: space.sm,
  },
  detail: {
    flex: 1,
  },
  detailBody: {
    flex: 1,
    paddingTop: space.lg,
    gap: space.lg,
    overflow: 'hidden',
  },
  detailCard: {
    padding: space.lg,
    gap: 10,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.white,
  },
  detailFooter: {
    gap: 10,
    paddingTop: space.md,
    paddingBottom: space.md,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    backgroundColor: colors.white,
  },
  detailAction: {
    flex: 1,
  },
  detailActionWide: {
    flex: 1.4,
  },
  thumbRow: {
    flexDirection: 'row',
    gap: 8,
  },
  home: {
    paddingBottom: space.xl,
    gap: space.md,
  },
  sectionTitle: {
    marginHorizontal: homeLayout.gutter,
    marginTop: space.sm,
  },
  shop: {
    flex: 1,
    paddingTop: space.lg,
    gap: space.lg,
    overflow: 'hidden',
  },
  shopRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: homeLayout.gutter,
    overflow: 'hidden',
  },
  shopGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  shopCard: {
    padding: 7,
    gap: 8,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.white,
  },
});
