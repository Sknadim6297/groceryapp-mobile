import { router } from 'expo-router';
import { useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProductCard } from '@/components/home/ProductCard';
import { productCardWidth, productColumns } from '@/components/home/productLayout';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { colors, fonts, homeLayout, radii } from '@/constants/theme';
import { useCatalogActions } from '@/context/CatalogContext';
import { useWishlist } from '@/context/WishlistContext';
import { resolveWishlistEntries, type WishlistEntry } from '@/data/resolveWishlistProducts';
import { profileRoutes } from '@/navigation/profileRoutes';
import { contentColumnWidth } from '@/utils/contentWidth';

const PAGE_PAD = 32;
const CARD_GAP = 10;

export default function WishlistScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { findProduct } = useCatalogActions();
  const { hydrated, ids, count, remove } = useWishlist();
  const columns = productColumns(width, 2, PAGE_PAD, CARD_GAP);
  const cardWidth = productCardWidth(width, columns, PAGE_PAD, CARD_GAP);
  const contentWidth = contentColumnWidth(width);
  const entries = useMemo(() => resolveWishlistEntries(ids, findProduct), [findProduct, ids]);

  if (!hydrated) {
    return (
      <View style={[styles.screen, styles.centered]} accessibilityLabel="Loading wishlist">
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppScreenHeader title="Wishlist" fallbackHref={profileRoutes.profile} />

      {entries.length === 0 ? (
        <View style={[styles.empty, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <View style={styles.emptyIcon}>
            <AppIcon name="heart" color={colors.primaryInk} size={28} />
          </View>
          <Text style={styles.emptyTitle}>No favourites yet</Text>
          <Text style={styles.emptyBody}>Tap the heart on a product to save it here.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Browse shop"
            onPress={() => router.push('/shop')}
            style={({ pressed }) => [styles.shopBtn, pressed && styles.pressed]}>
            <Text style={styles.shopLabel}>Browse shop</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={entries}
          key={columns}
          keyExtractor={(item) => item.id}
          numColumns={columns}
          style={styles.list}
          contentContainerStyle={[
            styles.listContent,
            {
              width: contentWidth,
              alignSelf: 'center',
              paddingBottom: Math.max(insets.bottom, 24),
            },
          ]}
          ListHeaderComponent={
            <Text style={styles.count}>
              {count === 1 ? '1 item' : `${count} items`}
            </Text>
          }
          columnWrapperStyle={columns > 1 ? styles.row : undefined}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          windowSize={7}
          removeClippedSubviews
          renderItem={({ item }) => (
            <View style={{ width: cardWidth }}>
              {item.kind === 'ready' ? (
                <ProductCard product={item.product} compact={cardWidth < 140} />
              ) : (
                <UnavailableCard entry={item} onRemove={() => remove(item.id)} />
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}

function UnavailableCard({
  entry,
  onRemove,
}: {
  entry: Extract<WishlistEntry, { kind: 'unavailable' }>;
  onRemove: () => void;
}) {
  return (
    <View style={styles.unavailable}>
      <View style={styles.unavailablePhoto}>
        <AppIcon name="bag" color={colors.textSecondary} size={24} />
      </View>
      <Text numberOfLines={2} style={styles.unavailableName}>
        Unavailable
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove unavailable item ${entry.id} from wishlist`}
        onPress={onRemove}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
        <Text style={styles.removeLabel}>Remove</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: {
    marginBottom: 12,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 12,
  },
  row: {
    gap: CARD_GAP,
    marginBottom: CARD_GAP,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 260,
    marginBottom: 10,
  },
  shopBtn: {
    minHeight: 44,
    minWidth: 160,
    paddingHorizontal: 20,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  unavailable: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.softBackground,
    padding: 8,
    gap: 6,
  },
  unavailablePhoto: {
    aspectRatio: 1.1,
    borderRadius: 10,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unavailableName: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  remove: {
    minHeight: 30,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.78,
  },
});
