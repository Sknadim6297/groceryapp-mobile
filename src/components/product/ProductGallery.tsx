import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { DiscountOff } from '@/components/ui/DiscountOff';
import { easeOut, PressScale, springs } from '@/components/ui/Motion';
import { colors, fonts, motion, radii, shadow } from '@/constants/theme';
import type { DemoProduct } from '@/types/catalog';
import { hapticSelection } from '@/utils/haptics';
import { isDiscountedProduct } from '@/utils/productFilters';
import { productPhotos } from '@/utils/productPhotos';

const DOT = 6;
const DOT_ACTIVE = 20;
const DRAG_THRESHOLD = 40;

type Pager = { scrollTo: (options: { x?: number; animated?: boolean }) => void };

type PointerLike = { pointerType: string; clientX: number; button: number; preventDefault: () => void };
type DomNode = {
  scrollLeft: number;
  style: { scrollSnapType: string; cursor: string };
  addEventListener: (type: string, listener: (event: PointerLike) => void) => void;
  removeEventListener: (type: string, listener: (event: PointerLike) => void) => void;
};

/** Gallery height that leaves the price visible on short screens. */
export function galleryHeight(width: number, windowHeight: number): number {
  const cap = windowHeight > 0 ? Math.max(220, Math.round(windowHeight * 0.35)) : 320;
  return Math.min(Math.round(width * 0.86), cap, 340);
}

export function ProductGallery({
  product,
  width,
  height,
  dimmed = false,
}: {
  product: DemoProduct;
  width: number;
  height: number;
  dimmed?: boolean;
}) {
  const reduced = useReducedMotion();
  const photos = productPhotos(product);
  const total = photos.length;
  const frame = Math.round(width);
  const pager = useRef<Pager | null>(null);
  const [index, setIndex] = useState(0);
  const selected = total === 0 ? 0 : Math.min(index, total - 1);
  const indexRef = useRef(0);
  const targetRef = useRef<number | null>(null);
  const targetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enter = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    enter.set(reduced ? 1 : withSpring(1, springs.settle));
  }, [enter, reduced]);
  const enterStyle = useAnimatedStyle(() => {
    const e = enter.get();
    return { opacity: e, transform: [{ scale: 0.95 + e * 0.05 }] };
  });

  useEffect(() => {
    pager.current?.scrollTo({ x: indexRef.current * frame, animated: false });
  }, [frame]);

  useEffect(
    () => () => {
      if (targetTimer.current) {
        clearTimeout(targetTimer.current);
      }
    },
    [],
  );

  function commit(next: number) {
    indexRef.current = next;
    setIndex(next);
  }

  function show(next: number) {
    if (total === 0) {
      return;
    }
    const safe = Math.max(0, Math.min(next, total - 1));
    if (safe !== indexRef.current) {
      void hapticSelection();
    }
    targetRef.current = safe;
    if (targetTimer.current) {
      clearTimeout(targetTimer.current);
    }
    targetTimer.current = setTimeout(() => {
      targetRef.current = null;
    }, 700);
    commit(safe);
    pager.current?.scrollTo({ x: safe * frame, animated: !reduced });
  }

  const showRef = useRef(show);
  useEffect(() => {
    showRef.current = show;
  });

  // Touch and trackpads scroll natively on web; this adds click-and-drag for a mouse.
  useEffect(() => {
    if (Platform.OS !== 'web' || total < 2) {
      return;
    }
    const node = pager.current as unknown as DomNode | null;
    const win = globalThis as unknown as DomNode;
    if (!node?.addEventListener) {
      return;
    }
    let startX = 0;
    let startLeft = 0;
    let startIndex = 0;
    let snap = '';
    const move = (event: PointerLike) => {
      node.scrollLeft = startLeft - (event.clientX - startX);
    };
    const stop = () => {
      win.removeEventListener('pointermove', move);
      win.removeEventListener('pointerup', up);
      win.removeEventListener('pointercancel', up);
    };
    function up(event: PointerLike) {
      stop();
      if (!node) {
        return;
      }
      const delta = event.clientX - startX;
      const step = Math.abs(delta) < DRAG_THRESHOLD ? 0 : delta < 0 ? 1 : -1;
      showRef.current(startIndex + step);
      setTimeout(() => {
        node.style.scrollSnapType = snap;
      }, 450);
    }
    const down = (event: PointerLike) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) {
        return;
      }
      startX = event.clientX;
      startLeft = node.scrollLeft;
      startIndex = indexRef.current;
      if (node.style.scrollSnapType !== 'none') {
        snap = node.style.scrollSnapType;
      }
      node.style.scrollSnapType = 'none';
      win.addEventListener('pointermove', move);
      win.addEventListener('pointerup', up);
      win.addEventListener('pointercancel', up);
    };
    const noGhost = (event: PointerLike) => event.preventDefault();
    node.style.cursor = 'grab';
    node.addEventListener('pointerdown', down);
    node.addEventListener('dragstart', noGhost);
    return () => {
      stop();
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('dragstart', noGhost);
    };
  }, [total]);

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (frame <= 0 || total === 0) {
      return;
    }
    const offset = event.nativeEvent.contentOffset.x;
    if (targetRef.current !== null) {
      if (Math.abs(offset - targetRef.current * frame) < 2) {
        targetRef.current = null;
      }
      return;
    }
    const next = Math.max(0, Math.min(total - 1, Math.round(offset / frame)));
    if (next !== indexRef.current) {
      commit(next);
    }
  }

  const missing = (
    <View
      style={styles.missing}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${product.name}. Image unavailable.`}>
      <View style={styles.missingRing}>
        <View style={styles.missingCore}>
          <AppIcon name="image" color={colors.primaryInk} size={26} />
        </View>
      </View>
      <Text style={styles.missingLabel}>Image unavailable</Text>
    </View>
  );

  return (
    <View style={styles.wrap} testID="product-gallery">
      <View style={[styles.frame, { width: frame, height: total === 0 ? Math.min(height, 200) : height }]}>
        <Animated.View style={[styles.fill, enterStyle]}>
          <View style={[styles.fill, dimmed && styles.dimmed]}>
            {total === 0 ? (
              missing
            ) : (
              <ScrollView
                ref={(node) => {
                  pager.current = node;
                }}
                horizontal
                pagingEnabled
                nestedScrollEnabled
                directionalLockEnabled
                scrollEnabled={total > 1}
                bounces={total > 1}
                showsHorizontalScrollIndicator={false}
                scrollEventThrottle={16}
                onScroll={onScroll}
                onScrollBeginDrag={() => {
                  targetRef.current = null;
                }}
                style={{ width: frame, height }}
                testID="product-gallery-pager">
                {photos.map((photo, photoIndex) => (
                  <View key={photoIndex} style={{ width: frame, height }}>
                    <CatalogImage
                      source={photo}
                      style={styles.photo}
                      label={`${product.name}, photo ${photoIndex + 1} of ${total}`}
                      contentFit="contain"
                      inset={16}
                      identityKey={`${product.id}:${photoIndex}`}
                      errorFallback={missing}
                    />
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </Animated.View>

        <View pointerEvents="none" style={styles.outline} />

        {isDiscountedProduct(product) && product.discountLabel ? (
          <View pointerEvents="none" style={styles.badge}>
            <DiscountOff label={product.discountLabel} tone="success" inline />
          </View>
        ) : null}

        {total > 1 ? (
          <>
            {Platform.OS === 'web' && selected > 0 ? (
              <PressScale
                accessibilityRole="button"
                accessibilityLabel="Previous photo"
                pressedScale={0.9}
                onPress={() => show(selected - 1)}
                style={[styles.arrow, styles.arrowLeft]}
                testID="product-gallery-prev">
                <AppIcon name="back" color={colors.text} size={18} />
              </PressScale>
            ) : null}
            {Platform.OS === 'web' && selected < total - 1 ? (
              <PressScale
                accessibilityRole="button"
                accessibilityLabel="Next photo"
                pressedScale={0.9}
                onPress={() => show(selected + 1)}
                style={[styles.arrow, styles.arrowRight]}
                testID="product-gallery-next">
                <AppIcon name="chevron" color={colors.text} size={18} />
              </PressScale>
            ) : null}
            <View style={styles.dots} accessibilityLabel={`Photo ${selected + 1} of ${total}`}>
              {photos.map((_, photoIndex) => (
                <GalleryDot
                  key={photoIndex}
                  index={photoIndex}
                  total={total}
                  active={photoIndex === selected}
                  still={reduced}
                  onPress={() => show(photoIndex)}
                />
              ))}
            </View>
            <View pointerEvents="none" style={styles.counter}>
              <Text maxFontSizeMultiplier={1.2} style={styles.counterLabel} testID="product-gallery-counter">
                {selected + 1}/{total}
              </Text>
            </View>
          </>
        ) : null}
      </View>

      {total > 1 ? (
          <ScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbs}>
            {photos.map((photo, photoIndex) => {
              const active = photoIndex === selected;
              return (
                <PressScale
                  key={photoIndex}
                  accessibilityRole="button"
                  accessibilityLabel={`Show photo ${photoIndex + 1} of ${product.name}`}
                  accessibilityState={{ selected: active }}
                  aria-pressed={active}
                  pressedScale={0.92}
                  onPress={() => show(photoIndex)}
                  style={[styles.thumb, active && styles.thumbOn]}
                  testID={`product-thumb-${photoIndex}`}>
                  <CatalogImage
                    source={photo}
                    style={styles.thumbPhoto}
                    contentFit="contain"
                    framed
                    inset={3}
                    identityKey={`${product.id}:thumb:${photoIndex}`}
                  />
                </PressScale>
              );
            })}
          </ScrollView>
      ) : null}
    </View>
  );
}

function GalleryDot({
  index,
  total,
  active,
  still,
  onPress,
}: {
  index: number;
  total: number;
  active: boolean;
  still: boolean;
  onPress: () => void;
}) {
  const grow = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    const target = active ? 1 : 0;
    grow.set(still ? target : withTiming(target, { duration: motion.expand, easing: easeOut }));
  }, [active, grow, still]);
  const style = useAnimatedStyle(() => ({ width: interpolate(grow.get(), [0, 1], [DOT, DOT_ACTIVE]) }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Go to photo ${index + 1} of ${total}`}
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      hitSlop={{ top: 8, bottom: 8 }}
      onPress={onPress}
      style={styles.dotHit}
      testID={`product-dot-${index}`}>
      <Animated.View style={[styles.dot, active && styles.dotOn, style]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: 10,
  },
  frame: {
    borderRadius: radii.sheet,
    backgroundColor: colors.white,
    overflow: 'hidden',
    ...shadow.soft,
  },
  // Drawn over the photos so each page keeps the full frame width.
  outline: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.sheet,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  fill: {
    flex: 1,
  },
  dimmed: {
    opacity: 0.55,
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.white,
  },
  missingRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missingCore: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missingLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  badge: {
    position: 'absolute',
    top: 12,
    left: 12,
  },
  arrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -17,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: colors.borderWarm,
    ...shadow.card,
  },
  arrowLeft: {
    left: 8,
  },
  arrowRight: {
    right: 8,
  },
  counter: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
  },
  counterLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.white,
  },
  dots: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  dotHit: {
    paddingHorizontal: 3,
    paddingVertical: 4,
  },
  dot: {
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: colors.primary,
  },
  dotOn: {
    backgroundColor: colors.primaryInk,
  },
  thumbs: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: radii.sm,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
  },
  thumbOn: {
    borderWidth: 2,
    borderColor: colors.primaryDark,
  },
  thumbPhoto: {
    width: '100%',
    height: '100%',
  },
});
