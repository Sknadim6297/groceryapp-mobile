import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { AppIcon } from '@/components/ui/AppIcon';
import { easeOut, PressScale } from '@/components/ui/Motion';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, iconSizes, radii } from '@/constants/theme';
import { homeBannerImage } from '@/data/homeBannerImages';
import {
  resolveHomePromoBannersForMode,
  type HomePromoBanner,
  type HomePromoBannerTone,
} from '@/data/homePromoBanners';
import { contentColumnWidth } from '@/utils/contentWidth';
import { hapticSelection } from '@/utils/haptics';

const AUTOPLAY_MS = 4200;
const SIDE_GUTTER = homeLayout.gutter;
const CARD_GAP = 12;
const BANNER_HEIGHT = 176;
const BANNER_HEIGHT_COMPACT = 164;
const DOT = 8;
const DOT_ACTIVE = 32;

type HomePromoCarouselProps = {
  banners?: readonly HomePromoBanner[];
};

export function HomePromoCarousel({ banners }: HomePromoCarouselProps) {
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const contentWidth = contentColumnWidth(windowWidth);
  const slides = useMemo(
    () => resolveHomePromoBannersForMode(UI_PREVIEW_MODE, banners),
    [banners],
  );
  const cardWidth = Math.round(Math.min(contentWidth - SIDE_GUTTER * 2, contentWidth * 0.92));
  const snapInterval = cardWidth + CARD_GAP;
  const compact = contentWidth < 360;
  const bannerHeight = compact ? BANNER_HEIGHT_COMPACT : BANNER_HEIGHT;

  const listRef = useRef<FlatList<HomePromoBanner> | null>(null);
  const targetRef = useRef<number | null>(null);
  const targetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  const scrollX = useSharedValue(0);
  const progress = useSharedValue(0);

  const playing = !reducedMotion && !paused && focused && appActive && !dragging && slides.length > 1;

  const scrollToIndex = useCallback(
    (index: number, animated: boolean) => {
      const safe = ((index % slides.length) + slides.length) % slides.length;
      targetRef.current = safe;
      if (targetTimer.current) {
        clearTimeout(targetTimer.current);
      }
      targetTimer.current = setTimeout(() => {
        targetRef.current = null;
      }, 700);
      listRef.current?.scrollToOffset({ offset: safe * snapInterval, animated });
      setActiveIndex(safe);
      setCycle((value) => value + 1);
    },
    [slides.length, snapInterval],
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => {
      sub.remove();
      if (targetTimer.current) {
        clearTimeout(targetTimer.current);
      }
    };
  }, []);

  // Keep the committed slide aligned after rotation or resize.
  const indexRef = useRef(0);
  useEffect(() => {
    indexRef.current = activeIndex;
  }, [activeIndex]);
  useEffect(() => {
    const offset = indexRef.current * snapInterval;
    listRef.current?.scrollToOffset({ offset, animated: false });
    scrollX.set(offset);
  }, [scrollX, snapInterval]);

  useEffect(() => {
    cancelAnimation(progress);
    if (!playing) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withTiming(1, { duration: AUTOPLAY_MS, easing: Easing.linear }));
    const timer = setTimeout(() => scrollToIndex(activeIndex + 1, true), AUTOPLAY_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimation(progress);
    };
  }, [activeIndex, cycle, playing, progress, scrollToIndex]);

  function nearest(offset: number) {
    return Math.max(0, Math.min(slides.length - 1, Math.round(offset / snapInterval)));
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const offset = event.nativeEvent.contentOffset.x;
    scrollX.set(offset);
    const next = nearest(offset);
    if (targetRef.current !== null) {
      if (Math.abs(offset - targetRef.current * snapInterval) < 2) {
        targetRef.current = null;
      }
      return;
    }
    if (next !== activeIndex) {
      setActiveIndex(next);
    }
  }

  function onScrollBeginDrag() {
    targetRef.current = null;
    setDragging(true);
  }

  function onScrollEndDrag(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.05) {
      setActiveIndex(nearest(event.nativeEvent.contentOffset.x));
    }
    // Resume even if the platform never reports a momentum end.
    setDragging(false);
  }

  function onMomentumScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setDragging(false);
    if (targetRef.current === null) {
      setActiveIndex(nearest(event.nativeEvent.contentOffset.x));
    }
  }

  function goTo(index: number) {
    void hapticSelection();
    scrollToIndex(index, !reducedMotion);
  }

  if (slides.length === 0) {
    return null;
  }

  return (
    <View style={styles.wrap} testID="home-promo-carousel">
      <FlatList
        ref={(node) => {
          listRef.current = node;
        }}
        data={slides}
        keyExtractor={(item) => item.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={snapInterval}
        snapToAlignment="start"
        disableIntervalMomentum
        bounces={slides.length > 1}
        nestedScrollEnabled
        scrollEventThrottle={16}
        onScroll={onScroll}
        onScrollBeginDrag={onScrollBeginDrag}
        onScrollEndDrag={onScrollEndDrag}
        onMomentumScrollEnd={onMomentumScrollEnd}
        getItemLayout={(_, index) => ({
          length: snapInterval,
          offset: snapInterval * index,
          index,
        })}
        contentContainerStyle={{
          paddingLeft: SIDE_GUTTER,
          paddingRight: Math.max(SIDE_GUTTER, contentWidth - SIDE_GUTTER - cardWidth),
        }}
        renderItem={({ item, index }) => (
          <View style={{ width: cardWidth, marginRight: CARD_GAP }}>
            <PromoBannerSlide
              banner={item}
              height={bannerHeight}
              compact={compact}
              offset={index * snapInterval}
              interval={snapInterval}
              scrollX={scrollX}
              still={reducedMotion}
            />
          </View>
        )}
      />

      {slides.length > 1 ? (
        <View style={styles.controls}>
          <View
            style={styles.dots}
            accessibilityLabel={`Banner ${activeIndex + 1} of ${slides.length}`}>
            {slides.map((slide, index) => (
              <CarouselDot
                key={slide.id}
                index={index}
                total={slides.length}
                active={index === activeIndex}
                progress={progress}
                still={reducedMotion}
                onPress={() => goTo(index)}
              />
            ))}
          </View>
          <View style={styles.buttons}>
            {reducedMotion ? null : (
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={paused ? 'Play banner slideshow' : 'Pause banner slideshow'}
                hitSlop={6}
                pressedScale={0.9}
                onPress={() => setPaused((value) => !value)}
                style={styles.control}
                testID="home-promo-pause">
                <AppIcon name={paused ? 'play' : 'pause'} color={colors.primaryInk} size={13} strokeWidth={2.2} />
              </PressScale>
            )}
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Previous banner"
              hitSlop={6}
              pressedScale={0.9}
              onPress={() => goTo(activeIndex - 1)}
              style={styles.control}
              testID="home-promo-prev">
              <AppIcon name="back" color={colors.text} size={iconSizes.indicator} />
            </PressScale>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Next banner"
              hitSlop={6}
              pressedScale={0.9}
              onPress={() => goTo(activeIndex + 1)}
              style={styles.control}
              testID="home-promo-next">
              <AppIcon name="chevron" color={colors.text} size={iconSizes.indicator} />
            </PressScale>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function CarouselDot({
  index,
  total,
  active,
  progress,
  still,
  onPress,
}: {
  index: number;
  total: number;
  active: boolean;
  progress: SharedValue<number>;
  still: boolean;
  onPress: () => void;
}) {
  const grow = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    const target = active ? 1 : 0;
    grow.set(still ? target : withTiming(target, { duration: 280, easing: easeOut }));
  }, [active, grow, still]);

  const track = useAnimatedStyle(() => ({ width: interpolate(grow.get(), [0, 1], [DOT, DOT_ACTIVE]) }));
  const fill = useAnimatedStyle(() => ({
    opacity: grow.get(),
    width: `${Math.round(progress.get() * 100)}%`,
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Go to banner ${index + 1} of ${total}`}
      accessibilityState={{ selected: active }}
      aria-selected={active}
      hitSlop={{ top: 10, bottom: 10, left: 3, right: 3 }}
      onPress={onPress}
      style={styles.dotHit}>
      <Animated.View style={[styles.dot, track]}>
        <Animated.View style={[styles.dotFill, fill]} />
      </Animated.View>
    </Pressable>
  );
}

function PromoBannerSlide({
  banner,
  height,
  compact,
  offset,
  interval,
  scrollX,
  still,
}: {
  banner: HomePromoBanner;
  height: number;
  compact: boolean;
  offset: number;
  interval: number;
  scrollX: SharedValue<number>;
  still: boolean;
}) {
  const palette = TONE[banner.tone];
  const image = banner.presentationImage ?? homeBannerImage(banner.imageKey);
  const badgeText = banner.badgeLabel?.replace('\n', ' ');

  const frame = useAnimatedStyle(() => {
    if (still) {
      return { transform: [{ scale: 1 }] };
    }
    const d = Math.abs(scrollX.get() - offset) / interval;
    return { transform: [{ scale: interpolate(d, [0, 1], [1, 0.93], Extrapolation.CLAMP) }] };
  });
  const art = useAnimatedStyle(() => {
    if (still) {
      return { transform: [{ translateX: 0 }, { scale: 1 }] };
    }
    const d = (scrollX.get() - offset) / interval;
    return {
      transform: [
        { translateX: interpolate(d, [-1, 0, 1], [-22, 0, 22], Extrapolation.CLAMP) },
        { scale: interpolate(Math.abs(d), [0, 0.3], [1.04, 1.2], Extrapolation.CLAMP) },
      ],
    };
  });
  const copy = useAnimatedStyle(() => {
    if (still) {
      return { opacity: 1, transform: [{ translateX: 0 }] };
    }
    const d = (scrollX.get() - offset) / interval;
    return {
      opacity: interpolate(Math.abs(d), [0, 0.9], [1, 0.35], Extrapolation.CLAMP),
      transform: [{ translateX: interpolate(d, [-1, 0, 1], [18, 0, -10], Extrapolation.CLAMP) }],
    };
  });

  return (
    <Animated.View style={frame}>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={banner.accessibilityLabel}
        pressedScale={0.98}
        onPress={() => router.push(banner.href)}
        style={[styles.card, { minHeight: height, backgroundColor: palette.fallback, borderColor: palette.border }]}>
        {image ? (
          <View style={styles.artWrap} pointerEvents="none">
            <Animated.View style={[styles.art, art]}>
              <Image
                source={image}
                style={styles.heroImage}
                contentFit="cover"
                contentPosition={banner.imageKey === 'fresh' ? 'right' : 'center'}
                accessible={false}
                recyclingKey={banner.id}
                transition={0}
              />
            </Animated.View>
            <LinearGradient
              colors={palette.scrim}
              locations={[0.08, 0.34, 0.5, 0.68]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.scrim}
            />
          </View>
        ) : null}

        <Animated.View style={[styles.copy, image ? styles.copySplit : null, compact && styles.copyCompact, copy]}>
          {badgeText ? (
            <View
              style={[styles.pillBadge, { backgroundColor: palette.badgeBg }]}
              importantForAccessibility="no"
              accessibilityElementsHidden>
              <Text style={[styles.pillBadgeText, { color: palette.badgeText }]}>{badgeText}</Text>
            </View>
          ) : (
            <View style={styles.mark} />
          )}

          <Text
            style={[styles.title, { color: palette.title }, compact && styles.titleCompact]}
            maxFontSizeMultiplier={1.2}
            numberOfLines={2}>
            {banner.title}
          </Text>
          <Text
            style={[styles.subtitle, { color: palette.subtitle }]}
            maxFontSizeMultiplier={1.2}
            numberOfLines={2}>
            {banner.subtitle}
          </Text>

          <View style={[styles.cta, { backgroundColor: palette.ctaBg }]}>
            <Text maxFontSizeMultiplier={1.2} style={[styles.ctaLabel, { color: palette.ctaText }]}>
              {banner.ctaLabel}
            </Text>
            <View style={[styles.ctaIcon, { backgroundColor: palette.ctaText }]}>
              <AppIcon name="arrow" color={palette.ctaBg} size={12} strokeWidth={2.4} />
            </View>
          </View>
        </Animated.View>

        {banner.demoOnly ? (
          <View style={styles.demoRibbon}>
            <Text style={styles.demoRibbonLabel}>DEMO</Text>
          </View>
        ) : null}
      </PressScale>
    </Animated.View>
  );
}

/**
 * Hero palettes — left scrim keeps copy readable over produce photography.
 */
const TONE: Record<
  HomePromoBannerTone,
  {
    fallback: string;
    border: string;
    scrim: readonly [string, string, string, string];
    title: string;
    subtitle: string;
    badgeBg: string;
    badgeText: string;
    ctaBg: string;
    ctaText: string;
  }
> = {
  warm: {
    fallback: colors.brightYellow,
    border: colors.primary,
    scrim: ['rgba(248, 230, 163, 1)', 'rgba(248, 230, 163, 0.85)', 'rgba(248, 230, 163, 0.2)', 'rgba(248, 230, 163, 0)'],
    title: colors.text,
    subtitle: colors.textOnPrimaryMuted,
    badgeBg: colors.white,
    badgeText: colors.primaryInk,
    ctaBg: colors.ink,
    ctaText: colors.white,
  },
  mint: {
    fallback: '#F3F7F1',
    border: colors.borderWarm,
    scrim: ['rgba(243, 247, 241, 1)', 'rgba(243, 247, 241, 0.85)', 'rgba(243, 247, 241, 0.2)', 'rgba(243, 247, 241, 0)'],
    title: colors.text,
    subtitle: colors.textOnPrimaryMuted,
    badgeBg: colors.softYellow,
    badgeText: colors.primaryInk,
    ctaBg: colors.ink,
    ctaText: colors.white,
  },
  green: {
    fallback: colors.softYellow,
    border: colors.brightYellow,
    scrim: ['rgba(255, 243, 205, 1)', 'rgba(255, 243, 205, 0.85)', 'rgba(255, 243, 205, 0.2)', 'rgba(255, 243, 205, 0)'],
    title: colors.text,
    subtitle: colors.textOnPrimaryMuted,
    badgeBg: colors.white,
    badgeText: colors.primaryInk,
    ctaBg: colors.ink,
    ctaText: colors.white,
  },
  cream: {
    fallback: colors.white,
    border: colors.borderWarm,
    scrim: ['rgba(255, 255, 255, 1)', 'rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.2)', 'rgba(255, 255, 255, 0)'],
    title: colors.text,
    subtitle: colors.textOnPrimaryMuted,
    badgeBg: colors.softYellow,
    badgeText: colors.primaryInk,
    ctaBg: colors.primary,
    ctaText: colors.text,
  },
  violet: {
    fallback: colors.ink,
    border: colors.ink,
    scrim: ['rgba(17, 24, 39, 1)', 'rgba(17, 24, 39, 0.85)', 'rgba(17, 24, 39, 0.2)', 'rgba(17, 24, 39, 0)'],
    title: colors.white,
    subtitle: 'rgba(255, 255, 255, 0.78)',
    badgeBg: colors.brightYellow,
    badgeText: colors.ink,
    ctaBg: colors.primary,
    ctaText: colors.ink,
  },
};

const styles = StyleSheet.create({
  wrap: {
    marginTop: 16,
  },
  card: {
    borderRadius: radii.sheet,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  artWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: '62%',
    overflow: 'hidden',
  },
  art: {
    ...StyleSheet.absoluteFill,
    // Keeps the photo edge under the opaque start of the scrim.
    left: 12,
  },
  scrim: StyleSheet.absoluteFill,
  heroImage: {
    width: '100%',
    height: '100%',
  },
  copy: {
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 18,
    gap: 6,
  },
  copySplit: {
    width: '60%',
    paddingRight: 4,
  },
  copyCompact: {
    paddingLeft: 14,
    paddingVertical: 12,
    gap: 4,
  },
  mark: {
    width: 28,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primaryDark,
    marginBottom: 2,
  },
  pillBadge: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 2,
  },
  pillBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 21,
    lineHeight: 25,
    letterSpacing: -0.5,
  },
  titleCompact: {
    fontSize: 17,
    lineHeight: 21,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  cta: {
    marginTop: 8,
    alignSelf: 'flex-start',
    minHeight: 34,
    paddingLeft: 14,
    paddingRight: 5,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ctaIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
  },
  demoRibbon: {
    position: 'absolute',
    right: 10,
    top: 10,
    backgroundColor: colors.ink,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    zIndex: 2,
  },
  demoRibbonLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.white,
  },
  controls: {
    marginTop: 10,
    paddingHorizontal: SIDE_GUTTER + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dotHit: {
    height: 28,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  dot: {
    height: DOT,
    borderRadius: DOT / 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(120, 83, 10, 0.2)',
  },
  dotFill: {
    height: '100%',
    borderRadius: DOT / 2,
    backgroundColor: colors.primaryInk,
  },
  buttons: {
    flexDirection: 'row',
    gap: 8,
  },
  control: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
});
