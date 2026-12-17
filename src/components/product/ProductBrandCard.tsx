import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts, radii, shadow } from '@/constants/theme';
import type { DemoBrand } from '@/types/catalog';
import { brandInitials } from '@/utils/brandIdentity';

type ProductBrandCardProps = {
  brand: DemoBrand;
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

/**
 * PDP brand explore row — only when the product has a real catalogue Brand.
 * Navigates to brand-scoped Shop listing.
 */
export function ProductBrandCard({ brand }: ProductBrandCardProps) {
  const artwork = hasUsableBrandArtwork(brand);
  const initialsFallback = (
    <Text style={styles.markLetter} accessibilityElementsHidden>
      {brandInitials(brand.name)}
    </Text>
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${brand.name}. Explore all products.`}
      onPress={() =>
        router.push({
          pathname: '/shop',
          params: {
            brand: brand.name,
            category: undefined,
            parent: undefined,
            sub: undefined,
          },
        })
      }
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      testID="product-brand-card">
      <View style={styles.markFrame}>
        <View style={styles.markPad}>
          {artwork ? (
            <CatalogImage
              source={brand.image}
              label={brand.name}
              style={styles.mark}
              contentFit="contain"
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
        <Text style={styles.subtitle}>Explore all products</Text>
      </View>
      <AppIcon name="chevron" color={colors.textSecondary} size={18} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pressed: {
    opacity: 0.82,
  },
  markFrame: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  markPad: {
    width: '78%',
    height: '78%',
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
    fontFamily: fonts.semibold,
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
