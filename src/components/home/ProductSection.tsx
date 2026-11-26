import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ProductCard } from '@/components/home/ProductCard';
import { productCardWidth, productColumns, shelfCardWidth } from '@/components/home/productLayout';
import { SectionHeader } from '@/components/home/SectionHeader';
import type { SoftIconName } from '@/components/ui/SoftIcon';
import { homeLayout } from '@/constants/theme';
import type { DemoProduct } from '@/types/catalog';

type ProductSectionProps = {
  title: string;
  subtitle?: string;
  products: DemoProduct[];
  columns: 2 | 3 | 4;
  showHeart?: boolean;
  icon?: SoftIconName;
  onViewAll?: () => void;
};

const SECTION_PAD = homeLayout.gutter * 2;
const GRID_GAP = 10;

export function ProductSection({
  title,
  subtitle,
  products,
  columns,
  showHeart,
  icon,
  onViewAll,
}: ProductSectionProps) {
  const { width } = useWindowDimensions();
  const shelf = columns === 4;
  const resolved = productColumns(width, 2, SECTION_PAD, GRID_GAP);
  const cardWidth = shelf
    ? shelfCardWidth(width)
    : productCardWidth(width, resolved, SECTION_PAD, GRID_GAP);
  const compact = cardWidth < 148;

  return (
    <View style={styles.section}>
      <SectionHeader
        title={title}
        subtitle={subtitle}
        showHeart={showHeart}
        icon={icon}
        onViewAll={onViewAll}
      />
      {shelf ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          style={styles.scroller}
          contentContainerStyle={styles.shelf}>
          {products.map((product) => (
            <View key={product.id} style={[styles.shelfCard, { width: cardWidth }]}>
              <ProductCard product={product} compact={compact} />
            </View>
          ))}
        </ScrollView>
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

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 18,
    gap: 10,
    overflow: 'hidden',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
    alignItems: 'stretch',
  },
  scroller: {
    width: '100%',
  },
  shelf: {
    gap: GRID_GAP,
    paddingRight: 4,
  },
  shelfCard: {
    alignSelf: 'stretch',
  },
});
