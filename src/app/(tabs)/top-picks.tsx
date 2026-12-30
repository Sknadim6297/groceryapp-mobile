import { useMemo } from 'react';
import { FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProductCard } from '@/components/home/ProductCard';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { CatalogStatusPanel } from '@/components/ui/CatalogStatusPanel';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout } from '@/constants/theme';
import { useCatalog, useEnsureCatalog } from '@/context/CatalogContext';
import { topSelling } from '@/data/homeFeed';
import { buildHomeCatalogueSections } from '@/utils/homeCatalogueSections';

export default function TopPicksScreen() {
  useEnsureCatalog();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { liveEnabled, products, initialLoading, state, message, refresh, refreshing } = useCatalog();
  const contentWidth = Math.min(width, homeLayout.maxWidth);
  const gutter = homeLayout.gutter;
  const gap = 10;
  const cardWidth = (contentWidth - gutter * 2 - gap) / 2;

  const items = useMemo(() => {
    if (liveEnabled) {
      const liveTop = buildHomeCatalogueSections(products).topSelling;
      return liveTop.length > 0 ? liveTop : products;
    }
    return UI_PREVIEW_MODE ? topSelling : [];
  }, [liveEnabled, products]);

  return (
    <View style={styles.screen} testID="top-picks-screen">
      <AppScreenHeader title="Top Picks" showBack={false} />
      {!liveEnabled && !UI_PREVIEW_MODE ? (
        <CatalogStatusPanel
          kind="empty"
          title="Catalogue not configured"
          message="Top Picks loads from the store catalogue once EXPO_PUBLIC_PRODUCTS_COMPANY is configured."
        />
      ) : liveEnabled && !initialLoading && state.status === 'error' && items.length === 0 ? (
        <CatalogStatusPanel
          kind="error"
          message={message}
          onRetry={() => void refresh()}
          retrying={refreshing}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 24), maxWidth: homeLayout.maxWidth, width: '100%', alignSelf: 'center' },
          ]}
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={styles.hero}>{liveEnabled ? 'Store highlights' : 'Popular this week'}</Text>
              {UI_PREVIEW_MODE && !liveEnabled ? (
                <DemoBanner message="Top Picks uses local catalogue fixtures — rankings are not live." />
              ) : (
                <Text style={styles.note}>
                  Products from the store catalogue. Dedicated popularity ranking is not published yet.
                </Text>
              )}
            </View>
          }
          ListEmptyComponent={
            <CatalogStatusPanel
              kind="empty"
              title="No products yet"
              message="No products are available in this store yet."
              onRetry={liveEnabled ? () => void refresh() : undefined}
              retrying={refreshing}
            />
          }
          renderItem={({ item }) => (
            <View style={{ width: cardWidth }}>
              <ProductCard product={item} compact={cardWidth < 140} />
            </View>
          )}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.softBackground },
  content: { paddingHorizontal: homeLayout.gutter, paddingTop: 8 },
  header: { gap: 10, marginBottom: 12 },
  hero: { fontFamily: fonts.bold, fontSize: 24, color: colors.text },
  row: { gap: 10, marginBottom: 10 },
  note: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
});
