import { Image, type ImageContentFit, type ImageSource, type ImageStyle } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors } from '@/constants/theme';
import { recyclingKeyForImageUri } from '@/utils/productImageSource';

/** Default inner padding so contain-fit uploads stay sharp without touching edges. */
export const CATALOG_IMAGE_INSET = 8;
export const CATALOG_IMAGE_INSET_COMPACT = 6;
export const CATALOG_THUMB_INSET = 4;

type CatalogImageProps = {
  source: ImageSource;
  style: StyleProp<ViewStyle | ImageStyle>;
  label?: string;
  /** Prefer contain so client uploads keep proportions (default). */
  contentFit?: ImageContentFit;
  /**
   * Stable cell identity (usually product id). Required for FlatList recycling so
   * load/fail state resets when a different product reuses the same native view.
   */
  identityKey?: string;
  errorFallback?: ReactNode;
  /**
   * White plate + optional inset around the bitmap.
   * Use for products, categories, brands, and list thumbs.
   */
  framed?: boolean;
  /** Inner padding when framed (defaults by framed). Ignored when framed is false. */
  inset?: number;
  /** Cross-fade after load; use 0 in dense lists to save work on low-end devices. */
  transitionMs?: number;
};

/**
 * Shared catalog media: memory-disk cache, contain-fit by default, white framed plate,
 * pulse placeholder while loading, and a consistent soft fallback when missing/broken.
 */
export function CatalogImage({
  source,
  style,
  label,
  contentFit = 'contain',
  identityKey,
  errorFallback,
  framed = false,
  inset,
  transitionMs = 120,
}: CatalogImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const remote = isRemote(source);
  const localModule = typeof source === 'number';
  const uri = remote ? source.uri.trim() : '';
  const usable = remote && uri.length > 0;
  const pad = framed ? (inset ?? CATALOG_IMAGE_INSET) : (inset ?? 0);
  const mediaInsetStyle =
    pad > 0
      ? ({ position: 'absolute', top: pad, right: pad, bottom: pad, left: pad } as const)
      : StyleSheet.absoluteFill;
  const explicitCacheKey =
    typeof source === 'object' &&
    source != null &&
    'cacheKey' in source &&
    typeof source.cacheKey === 'string' &&
    source.cacheKey.length > 0
      ? source.cacheKey
      : undefined;
  const recyclingKey = usable
    ? `${identityKey ?? ''}|${explicitCacheKey ?? recyclingKeyForImageUri(uri)}`
    : identityKey
      ? `empty:${identityKey}`
      : undefined;

  const [seenRecyclingKey, setSeenRecyclingKey] = useState(recyclingKey);
  if (recyclingKey !== seenRecyclingKey) {
    setSeenRecyclingKey(recyclingKey);
    setFailed(false);
    setLoaded(false);
  }

  const shellStyle: StyleProp<ViewStyle> = [
    style as StyleProp<ViewStyle>,
    framed ? styles.framedShell : null,
  ];

  if (failed || (remote && !usable)) {
    if (errorFallback != null) {
      return (
        <View style={shellStyle}>
          <View style={[styles.mediaBox, mediaInsetStyle]}>{errorFallback}</View>
        </View>
      );
    }
    return (
      <View
        style={[shellStyle, styles.fallback]}
        accessibilityRole="image"
        accessibilityLabel={label ? `${label}. Image unavailable.` : 'Image unavailable.'}>
        <View style={[styles.fallbackInner, mediaInsetStyle]}>
          <AppIcon name="basket" color={colors.textSecondary} size={22} />
        </View>
      </View>
    );
  }

  if (localModule) {
    return (
      <View style={shellStyle}>
        <View style={[styles.mediaBox, mediaInsetStyle]}>
          <Image
            source={source}
            style={StyleSheet.absoluteFill}
            contentFit={contentFit}
            cachePolicy="memory-disk"
            {...(label ? { accessible: true as const, accessibilityLabel: label } : {})}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={shellStyle}>
      <View style={[styles.mediaBox, mediaInsetStyle]}>
        {!loaded ? <ImagePlaceholder /> : null}
        <Image
          source={source}
          style={[StyleSheet.absoluteFill, !loaded ? styles.hiddenUntilLoaded : null]}
          contentFit={contentFit}
          cachePolicy="memory-disk"
          recyclingKey={recyclingKey}
          transition={loaded ? transitionMs : 0}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          {...(label ? { accessible: true as const, accessibilityLabel: label } : {})}
        />
      </View>
    </View>
  );
}

function ImagePlaceholder() {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.placeholder}
    />
  );
}

function isRemote(source: ImageSource): source is { uri: string } {
  return typeof source === 'object' && source != null && 'uri' in source && typeof source.uri === 'string';
}

const styles = StyleSheet.create({
  framedShell: {
    backgroundColor: colors.white,
    overflow: 'hidden',
    position: 'relative',
  },
  mediaBox: {
    position: 'absolute',
    overflow: 'hidden',
  },
  fallback: {
    backgroundColor: colors.white,
    position: 'relative',
    overflow: 'hidden',
  },
  fallbackInner: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: 8,
  },
  placeholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.surfaceMuted,
    opacity: 0.55,
  },
  hiddenUntilLoaded: {
    opacity: 0,
  },
});
