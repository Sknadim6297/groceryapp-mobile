import type { ImageSource } from 'expo-image';
import { memo, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PressScale, springs } from '@/components/ui/Motion';
import { colors, fonts, iconSizes, shadow } from '@/constants/theme';

export const CATALOG_CIRCLE_SIZE = 68;
export const CATALOG_CIRCLE_SIZE_COMPACT = 60;

type CatalogCircleChipProps = {
  label: string;
  image?: ImageSource;
  fallbackImage?: ImageSource;
  selected?: boolean;
  size?: number;
  /** Tile width when labels need more room than the circle. */
  width?: number;
  /** Soft pastel fill behind the image (uses brand cream/yellow surfaces). */
  pastel?: 'cream' | 'soft' | 'muted' | 'highlight';
  fallbackIcon?: 'categories' | 'orders' | 'more';
  /** Prefer initials (e.g. brands) over the icon when no usable image. */
  fallbackInitials?: string;
  onPress: () => void;
  testID?: string;
  /** Show skeleton circle while parent is loading. */
  loading?: boolean;
  /** Marks the chip as one option in a selectable tab strip. */
  tab?: boolean;
};

const RING = 4;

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
  width,
  pastel = 'cream',
  fallbackIcon = 'orders',
  fallbackInitials,
  onPress,
  testID,
  loading = false,
  tab = false,
}: CatalogCircleChipProps) {
  const plate = useMemo(() => pastelBackground(pastel), [pastel]);
  const reduced = useReducedMotion();
  const selection = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    const target = selected ? 1 : 0;
    selection.set(reduced ? target : withSpring(target, selected ? springs.pop : springs.settle));
  }, [reduced, selected, selection]);

  const lift = useAnimatedStyle(() => {
    const s = selection.get();
    return { transform: [{ scale: 1 + s * 0.05 }, { translateY: reduced ? 0 : -2 * s }] };
  });
  const ring = useAnimatedStyle(() => {
    const s = selection.get();
    return {
      opacity: interpolate(s, [0, 1], [0, 1], 'clamp'),
      transform: [{ scale: interpolate(s, [0, 1], [0.85, 1]) }],
    };
  });
  const bar = useAnimatedStyle(() => {
    const s = selection.get();
    return { opacity: interpolate(s, [0, 1], [0, 1], 'clamp'), transform: [{ scaleX: Math.max(0, s) }] };
  });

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
  const tileWidth = width ?? size + 8;

  if (loading) {
    return (
      <View style={[styles.tile, { width: tileWidth }]} accessibilityElementsHidden>
        <LoadingSkeleton height={size} width={size} borderRadius={size / 2} />
        <LoadingSkeleton height={12} width="72%" />
      </View>
    );
  }

  return (
    <PressScale
      accessibilityRole={tab ? 'tab' : 'button'}
      accessibilityState={tab || selected ? { selected } : undefined}
      aria-selected={tab ? selected : undefined}
      accessibilityLabel={label}
      pressedScale={0.93}
      onPress={onPress}
      style={[styles.tile, { width: tileWidth }]}
      testID={testID}>
      <Animated.View style={[{ width: size, height: size }, lift]}>
        {tab || selected ? (
          <Animated.View pointerEvents="none" style={[styles.ring, { borderRadius: size / 2 + RING }, ring]} />
        ) : null}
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
                framed
                inset={0}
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
        {tab || selected ? (
          <Animated.View pointerEvents="none" style={[styles.check, ring]}>
            <AppIcon name="check" color={colors.primary} size={11} strokeWidth={3} />
          </Animated.View>
        ) : null}
      </Animated.View>
      <Text
        numberOfLines={2}
        maxFontSizeMultiplier={1.15}
        style={[styles.label, selected && styles.labelSelected]}>
        {label}
      </Text>
      {tab || selected ? <Animated.View style={[styles.selectedBar, bar]} /> : null}
    </PressScale>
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
  ring: {
    position: 'absolute',
    top: -RING,
    left: -RING,
    right: -RING,
    bottom: -RING,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  check: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.ink,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderWarm,
    overflow: 'hidden',
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  circleSelected: {
    borderColor: colors.primaryDark,
    borderWidth: 1.5,
    backgroundColor: colors.softYellow,
  },
  imagePad: {
    width: '78%',
    height: '78%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderRadius: 999,
    overflow: 'hidden',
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
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 15,
    color: colors.text,
    textAlign: 'center',
    width: '100%',
    minHeight: 30,
  },
  labelSelected: {
    fontFamily: fonts.bold,
    color: colors.primaryInk,
  },
  selectedBar: {
    width: 24,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.primaryDark,
    marginTop: -2,
  },
});
