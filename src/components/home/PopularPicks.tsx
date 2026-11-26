import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ProductCard } from '@/components/home/ProductCard';
import { productCardWidth, productColumns } from '@/components/home/productLayout';
import { SectionHeader } from '@/components/home/SectionHeader';
import { homeLayout } from '@/constants/theme';
import type { DemoProduct } from '@/types/catalog';

const SECTION_PAD = homeLayout.gutter * 2;
const GRID_GAP = 10;

type PopularPicksProps = {
  products?: DemoProduct[];
};

export function PopularPicks({ products = [] }: PopularPicksProps) {
  const { width } = useWindowDimensions();
  const columns = productColumns(width, 2, SECTION_PAD, GRID_GAP);
  const cardWidth = productCardWidth(width, columns, SECTION_PAD, GRID_GAP);
  const compact = cardWidth < 148;

  if (products.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Popular picks"
        subtitle="Most loved, always in demand"
      />
      <View style={styles.row}>
        {products.map((product) => (
          <View key={product.id} style={{ width: cardWidth }}>
            <ProductCard product={product} compact={compact} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 18,
    paddingBottom: 0,
    gap: 10,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
    width: '100%',
    alignItems: 'stretch',
  },
});
