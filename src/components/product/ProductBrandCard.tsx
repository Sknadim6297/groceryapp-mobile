import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale } from '@/components/ui/Motion';
import { colors, fonts, radii, shadow } from '@/constants/theme';
import type { DemoBrand } from '@/types/catalog';
import { brandInitials } from '@/utils/brandIdentity';

type ProductBrandCardProps = {
  brand: DemoBrand;
  /** Number of catalogue products from this brand. */
  count?: number;
};

function hasUsableBrandArtwork(brand: DemoBrand): boolean {
  if (typeof brand.image === 'number') {
    return true;
  }
  return (
    typeof brand.image === 'object' &&
    brand.image != null &&
    'uri' in brand.image &&
    typeof brand.image.uri === 'string' &&
    brand.image.uri.trim().length > 0
  );
}

export function openBrandListing(brand: string) {
  router.push({
    pathname: '/shop',
    params: {
      brand,
      category: undefined,
      parent: undefined,
      sub: undefined,
    },
  });
}

/**
 * PDP brand explore row — only when the product has a real catalogue Brand.
 * Navigates to brand-scoped Shop listing.
 */
export function ProductBrandCard({ brand, count }: ProductBrandCardProps) {
  const artwork = hasUsableBrandArtwork(brand);
  const initialsFallback = (
    <Text style={styles.markLetter} accessibilityElementsHidden>
      {brandInitials(brand.name)}
    </Text>
  );

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${brand.name}. Explore all products.`}
      onPress={() => openBrandListing(brand.name)}
      pressedScale={0.98}
      style={styles.card}
      testID="product-brand-card">
      <View style={styles.markFrame}>
        <View style={styles.markPad}>
          {artwork ? (
            <CatalogImage
              source={brand.image}
              label={brand.name}
              style={styles.mark}
              contentFit="contain"
              framed
              inset={4}
              identityKey={brand.id}
              errorFallback={initialsFallback}
            />
          ) : initialsFallback}
        </View>
      </View>
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.name}>
          {brand.name}
        </Text>
        <Text style={styles.subtitle}>{count && count > 1 ? `Explore all ${count} products` : 'Explore all products'}</Text>
      </View>
      <View style={styles.go}>
        <AppIcon name="chevron" color={colors.primaryInk} size={16} strokeWidth={2.2} />
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    ...shadow.soft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  go: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.softYellow,
  },
  markFrame: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markPad: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    width: '100%',
    height: '100%',
  },
  markLetter: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.primaryInk,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
});
