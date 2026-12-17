import type { ImageSource } from 'expo-image';
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { colors, fonts, iconSizes, shadow } from '@/constants/theme';

export const CATALOG_CIRCLE_SIZE = 68;
export const CATALOG_CIRCLE_SIZE_COMPACT = 60;

type CatalogCircleChipProps = {
  label: string;
  image?: ImageSource;
  fallbackImage?: ImageSource;
  selected?: boolean;
  size?: number;
  /** Soft pastel fill behind the image (uses brand cream/yellow surfaces). */
  pastel?: 'cream' | 'soft' | 'muted' | 'highlight';
  fallbackIcon?: 'categories' | 'orders' | 'more';
  /** Prefer initials (e.g. brands) over the icon when no usable image. */
  fallbackInitials?: string;
  onPress: () => void;
  testID?: string;
  /** Show skeleton circle while parent is loading. */
  loading?: boolean;
};

type FallbackIcon = NonNullable<CatalogCircleChipProps['fallbackIcon']>;

/**
 * Premium circular catalog chip — contain-fit image, soft pastel plate, optional selected underline.
 * Shared by Shop-by-Category and Explore subcategory strips.
 */
export const CatalogCircleChip = memo(function CatalogCircleChip({
  label,
  image,
  fallbackImage,
  selected = false,
  size = CATALOG_CIRCLE_SIZE,
  pastel = 'cream',
  fallbackIcon = 'orders',
  fallbackInitials,
  onPress,
  testID,
  loading = false,
}: CatalogCircleChipProps) {
  const plate = useMemo(() => pastelBackground(pastel), [pastel]);
  const usable = hasUsableImage(image);
  const initials = fallbackInitials?.trim() ?? '';
  const initialsFallback = initials.length > 0 ? (
    <View style={styles.fallback}>
      <Text
        style={[styles.initials, selected && styles.initialsSelected]}
        maxFontSizeMultiplier={1.1}
        accessibilityElementsHidden>
        {initials}
      </Text>
    </View>
  ) : null;
  const imageFallback = fallbackImage != null ? (
    <CatalogImage
      source={fallbackImage}
      label={`${label} logo`}
      style={styles.imageFill}
      contentFit="contain"
      identityKey={`fallback:${label}`}
    />
  ) : null;
  const unavailableImageFallback = imageFallback ?? initialsFallback;
  const tileWidth = size + 8;

  if (loading) {
    return (
      <View style={[styles.tile, { width: tileWidth }]} accessibilityElementsHidden>
        <LoadingSkeleton height={size} width={size} borderRadius={size / 2} />
        <LoadingSkeleton height={12} width="72%" />
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { width: tileWidth }, pressed && styles.pressed]}
      testID={testID}>
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: selected ? colors.softYellow : plate,
          },
          selected && styles.circleSelected,
        ]}>
        <View style={styles.imagePad}>
          {usable && image ? (
            <CatalogImage
              source={image}
              label={label}
              style={styles.imageFill}
              contentFit="contain"
              identityKey={label}
              errorFallback={unavailableImageFallback}
            />
          ) : (unavailableImageFallback ?? (
            <View style={styles.fallback}>
              <AppIcon
                name={fallbackIcon as FallbackIcon}
                color={selected ? colors.primaryInk : colors.textSecondary}
                size={iconSizes.action}
              />
            </View>
          ))}
        </View>
      </View>
      <Text
        numberOfLines={2}
        maxFontSizeMultiplier={1.15}
        style={[styles.label, selected && styles.labelSelected]}>
        {label}
      </Text>
      {selected ? <View style={styles.selectedBar} /> : <View style={styles.selectedBarSpacer} />}
    </Pressable>
  );
});

function pastelBackground(kind: NonNullable<CatalogCircleChipProps['pastel']>): string {
  switch (kind) {
    case 'soft':
      return colors.softYellow;
    case 'muted':
      return colors.surfaceMuted;
    case 'highlight':
      return colors.brightYellow;
    case 'cream':
    default:
      return colors.cream;
  }
}

function hasUsableImage(source: ImageSource | undefined): boolean {
  if (typeof source === 'number') {
    return true;
  }
  if (
    typeof source === 'object' &&
    source != null &&
    'uri' in source &&
    typeof source.uri === 'string' &&
    source.uri.trim().length > 0
  ) {
    return true;
  }
  return false;
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    gap: 6,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderWarm,
    overflow: 'hidden',
    ...shadow.soft,
  },
  circleSelected: {
    borderColor: colors.primaryDark,
    borderWidth: 1.5,
  },
  imagePad: {
    width: '78%',
    height: '78%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageFill: {
    width: '100%',
    height: '100%',
  },
  fallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  initialsSelected: {
    color: colors.primaryInk,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text,
    textAlign: 'center',
    width: '100%',
    minHeight: 28,
  },
  labelSelected: {
    fontFamily: fonts.bold,
    color: colors.primaryInk,
  },
  selectedBar: {
    width: 22,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.primaryDark,
    marginTop: -2,
  },
  selectedBarSpacer: {
    width: 22,
    height: 3,
    marginTop: -2,
  },
});
