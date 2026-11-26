import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type ListRenderItem } from 'react-native';

import { SectionHeader } from '@/components/home/SectionHeader';
import { colors, fonts, homeLayout, radii, shadow } from '@/constants/theme';
import type { DemoBrand } from '@/types/catalog';
import { brandInitials } from '@/utils/brandIdentity';

type BrandCarouselProps = {
  /** Live brands derived from product Brand fields only. */
  brands: readonly DemoBrand[];
};

function hasVerifiedBrandArtwork(brand: DemoBrand): boolean {
  return (
    typeof brand.image === 'object' &&
    brand.image != null &&
    'uri' in brand.image &&
    typeof brand.image.uri === 'string' &&
    /^https?:\/\//i.test(brand.image.uri.trim())
  );
}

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
 * Never uses product photos as logos; initials when no verified brand artwork.
 */
export function BrandCarousel({ brands }: BrandCarouselProps) {
  const renderItem = useCallback<ListRenderItem<DemoBrand>>(
    ({ item }) => <BrandTile brand={item} />,
    [],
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
        keyExtractor={brandKeyExtractor}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        renderItem={renderItem}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={false}
      />
    </View>
  );
}

function brandKeyExtractor(item: DemoBrand): string {
  return item.id;
}

const BrandTile = memo(function BrandTile({ brand }: { brand: DemoBrand }) {
  const artwork = hasVerifiedBrandArtwork(brand);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${brand.name}. Shop products from this brand.`}
      onPress={() => openBrand(brand)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      testID={`brand-card-${brand.id}`}>
      <View style={styles.markFrame}>
        {artwork ? (
          <Image source={brand.image} style={styles.mark} contentFit="contain" accessible={false} />
        ) : (
          <View style={styles.markFallback} accessibilityElementsHidden>
            <Text style={styles.markLetter}>{brandInitials(brand.name)}</Text>
          </View>
        )}
      </View>
      <Text numberOfLines={2} maxFontSizeMultiplier={1.15} style={styles.name}>
        {brand.name}
      </Text>
    </Pressable>
  );
});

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
    gap: 10,
    paddingBottom: 4,
  },
  card: {
    width: 82,
    alignItems: 'center',
    gap: 7,
  },
  pressed: {
    opacity: 0.78,
  },
  markFrame: {
    width: 74,
    height: 74,
    borderRadius: radii.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  mark: {
    width: '76%',
    height: '76%',
  },
  markFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.softYellow,
  },
  markLetter: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 24,
    color: colors.primaryInk,
  },
  name: {
    width: '100%',
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 15,
    color: colors.text,
    textAlign: 'center',
    minHeight: 30,
  },
});
