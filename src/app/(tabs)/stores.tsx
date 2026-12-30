import { router } from 'expo-router';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CatalogImage } from '@/components/home/CatalogImage';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { BackendStatusBanner } from '@/components/ui/BackendStatusBanner';
import { BRAND_NAME } from '@/constants/brand';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useCatalogActions, useCatalogData } from '@/context/CatalogContext';
import { DEMO_STORES } from '@/data/demoStores';

export default function StoresScreen() {
  const insets = useSafeAreaInsets();
  const { products } = useCatalogData();
  const { liveEnabled } = useCatalogActions();

  if (!UI_PREVIEW_MODE) {
    return (
      <View style={styles.screen} testID="stores-screen">
        <AppScreenHeader title="Stores" fallbackHref="/home" />
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 24) },
          ]}
          showsVerticalScrollIndicator={false}>
          <BackendStatusBanner
            title="Multi-Store Locator Pending"
            badgeLabel="Coming Soon"
            icon="stores"
            message="A live multi-branch store directory and branch hours API is not published yet. Below is your active store overview."
          />

          <View style={styles.liveStoreCard}>
            <View style={styles.liveStoreIcon}>
              <AppIcon name="stores" color={colors.primaryInk} size={24} />
            </View>
            <View style={styles.liveStoreCopy}>
              <Text style={styles.title}>{BRAND_NAME}</Text>
              <Text style={styles.meta}>
                {liveEnabled
                  ? `Active store catalogue connected · ${products.length} products loaded`
                  : 'Primary grocery storefront'}
              </Text>
              <Text style={styles.meta}>
                Additional branches, opening hours, and live store distance require backend integration.
              </Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Browse store catalogue"
            onPress={() => router.push('/shop')}
            style={({ pressed }) => [styles.shopBtn, pressed && styles.pressed]}>
            <Text style={styles.shopBtnLabel}>Browse Shop Catalogue</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppScreenHeader title="Stores" showBack={false} />
      <FlatList
        data={DEMO_STORES}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) }]}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.hero}>Nearby stores</Text>
            <DemoBanner message="Demo store list — distances and hours are fictional." />
          </View>
        }
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.name}
            onPress={() => router.push({ pathname: '/store/[id]', params: { id: item.id } })}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
            <CatalogImage source={item.image} style={styles.image} contentFit="cover" />
            <View style={styles.copy}>
              <Text style={styles.title}>{item.name}</Text>
              <Text style={styles.meta}>{item.area}</Text>
              <Text style={styles.meta}>
                {item.distanceLabel} · ★ {item.ratingLabel}
              </Text>
              <Text style={styles.meta}>{item.openLabel}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.softBackground },
  content: {
    padding: homeLayout.gutter,
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  header: { gap: 10, marginBottom: 12 },
  hero: { fontFamily: fonts.bold, fontSize: 24, color: colors.text },
  gap: { height: 12 },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  liveStoreCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    backgroundColor: colors.white,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space.md,
    ...shadow.soft,
  },
  liveStoreIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveStoreCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  image: { width: 96, height: 96 },
  copy: { flex: 1, paddingVertical: 12, paddingRight: 12, gap: 2 },
  title: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  meta: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.textSecondary },
  shopBtn: {
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  shopBtnLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  pressed: { opacity: 0.85 },
});
