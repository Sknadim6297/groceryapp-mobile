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
  type ListViewToken,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { AppIcon } from '@/components/ui/AppIcon';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, iconSizes, radii, shadow } from '@/constants/theme';
import { homeBannerImage } from '@/data/homeBannerImages';
import {
  resolveHomePromoBannersForMode,
  type HomePromoBanner,
  type HomePromoBannerTone,
} from '@/data/homePromoBanners';
import { contentColumnWidth } from '@/utils/contentWidth';

const AUTOPLAY_MS = 4200;
const SIDE_GUTTER = homeLayout.gutter;
const CARD_GAP = 12;
const BANNER_HEIGHT = 168;
const BANNER_HEIGHT_COMPACT = 156;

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
  const indexRef = useRef(0);
  const draggingRef = useRef(false);
  const appActiveRef = useRef(AppState.currentState === 'active');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scrollToIndex = useCallback(
    (index: number, animated: boolean) => {
      const safe = ((index % slides.length) + slides.length) % slides.length;
      listRef.current?.scrollToOffset({
        offset: safe * snapInterval,
        animated,
      });
      indexRef.current = safe;
      setActiveIndex(safe);
    },
    [slides.length, snapInterval],
  );

  const startTimer = useCallback(() => {
    clearTimer();
    if (
      reducedMotion ||
      !focused ||
      !appActiveRef.current ||
      draggingRef.current ||
      slides.length < 2
    ) {
      return;
    }
    timerRef.current = setInterval(() => {
      const next = (indexRef.current + 1) % slides.length;
      scrollToIndex(next, true);
    }, AUTOPLAY_MS);
  }, [clearTimer, focused, reducedMotion, scrollToIndex, slides.length]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      appActiveRef.current = state === 'active';
      if (state === 'active') {
        startTimer();
      } else {
        clearTimer();
      }
    });
    return () => sub.remove();
  }, [clearTimer, startTimer]);

  useEffect(() => {
    startTimer();
    return clearTimer;
  }, [clearTimer, startTimer]);

  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems.find((item) => item.isViewable && typeof item.index === 'number');
    if (typeof first?.index === 'number') {
      indexRef.current = first.index;
      setActiveIndex(first.index);
    }
  }, []);

  const viewabilityConfig = useMemo(
    () => ({
      itemVisiblePercentThreshold: 60,
    }),
    [],
  );

  function syncIndexFromOffset(offset: number) {
    const nearest = Math.round(offset / snapInterval);
    indexRef.current = Math.max(0, Math.min(slides.length - 1, nearest));
    setActiveIndex(indexRef.current);
  }

  function onScrollBeginDrag() {
    draggingRef.current = true;
    clearTimer();
  }

  function onScrollEndDrag(event: NativeSyntheticEvent<NativeScrollEvent>) {
    syncIndexFromOffset(event.nativeEvent.contentOffset.x);
    if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.05) {
      draggingRef.current = false;
      startTimer();
    }
  }

  function onMomentumScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    draggingRef.current = false;
    syncIndexFromOffset(event.nativeEvent.contentOffset.x);
    startTimer();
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
        onScrollBeginDrag={onScrollBeginDrag}
        onScrollEndDrag={onScrollEndDrag}
        onMomentumScrollEnd={onMomentumScrollEnd}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        getItemLayout={(_, index) => ({
          length: snapInterval,
          offset: snapInterval * index,
          index,
        })}
        contentContainerStyle={{
          paddingLeft: SIDE_GUTTER,
          paddingRight: Math.max(SIDE_GUTTER, contentWidth - SIDE_GUTTER - cardWidth),
        }}
        renderItem={({ item }) => (
          <View style={{ width: cardWidth, marginRight: CARD_GAP }}>
            <PromoBannerSlide banner={item} height={bannerHeight} compact={compact} />
          </View>
        )}
      />

      {slides.length > 1 ? (
        <View
          style={styles.dots}
          accessibilityRole="summary"
          accessibilityLabel={`Banner ${activeIndex + 1} of ${slides.length}`}>
          {slides.map((slide, index) => {
            const active = index === activeIndex;
            return (
              <Pressable
                key={slide.id}
                accessibilityRole="button"
                accessibilityLabel={`Go to banner ${index + 1}`}
                accessibilityState={{ selected: active }}
                hitSlop={8}
                onPress={() => {
                  clearTimer();
                  scrollToIndex(index, !reducedMotion);
                  startTimer();
                }}
                style={[styles.dot, active && styles.dotActive]}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function PromoBannerSlide({
  banner,
  height,
  compact,
}: {
  banner: HomePromoBanner;
  height: number;
  compact: boolean;
}) {
  const palette = TONE[banner.tone];
  const image = banner.presentationImage ?? homeBannerImage(banner.imageKey);
  const badgeText = banner.badgeLabel?.replace('\n', ' ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={banner.accessibilityLabel}
      onPress={() => router.push(banner.href)}
      style={({ pressed }) => [
        styles.card,
        {
          height,
          backgroundColor: palette.fallback,
          borderColor: palette.border,
        },
        pressed && styles.pressed,
      ]}>
      {/* Split layout: solid copy panel (always readable) + photo on the right. */}
      <View style={[styles.copy, compact && styles.copyCompact]}>
        {badgeText ? (
          <View
            style={[styles.pillBadge, { backgroundColor: palette.badgeBg }]}
            importantForAccessibility="no"
            accessibilityElementsHidden>
            <Text style={[styles.pillBadgeText, { color: palette.badgeText }]}>{badgeText}</Text>
          </View>
        ) : null}

        <Text
          style={[styles.title, { color: palette.title }, compact && styles.titleCompact]}
          numberOfLines={2}>
          {banner.title.replace('\n', ' ')}
        </Text>
        <Text style={[styles.subtitle, { color: palette.subtitle }]} numberOfLines={2}>
          {banner.subtitle}
        </Text>

        <View style={[styles.cta, { backgroundColor: palette.ctaBg }]}>
          <Text style={[styles.ctaLabel, { color: palette.ctaText }]}>{banner.ctaLabel}</Text>
          <AppIcon name="arrow" color={palette.ctaText} size={iconSizes.indicator - 2} />
        </View>
      </View>

      {image ? (
        <View style={styles.artWrap} pointerEvents="none">
          <Image
            source={image}
            style={styles.heroImage}
            contentFit="cover"
            contentPosition="center"
            accessible={false}
            recyclingKey={banner.id}
            transition={0}
          />
          <LinearGradient
            colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 0.35, y: 0.5 }}
            style={StyleSheet.absoluteFillObject}
          />
        </View>
      ) : null}

      {banner.demoOnly ? (
        <View style={styles.demoRibbon}>
          <Text style={styles.demoRibbonLabel}>DEMO</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Full-bleed hero palettes — left scrim keeps copy readable over produce photography.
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
    border: colors.borderWarm,
    scrim: ['rgba(255, 248, 220, 0.94)', 'rgba(255, 248, 220, 0.72)', 'rgba(255, 248, 220, 0.18)', 'rgba(255, 248, 220, 0)'],
    title: colors.text,
    subtitle: 'rgba(17, 24, 39, 0.72)',
    badgeBg: colors.white,
    badgeText: colors.primaryInk,
    ctaBg: colors.ink,
    ctaText: colors.white,
  },
  mint: {
    fallback: '#F3F7F1',
    border: colors.borderWarm,
    scrim: ['rgba(243, 247, 241, 0.94)', 'rgba(243, 247, 241, 0.72)', 'rgba(243, 247, 241, 0.16)', 'rgba(243, 247, 241, 0)'],
    title: colors.text,
    subtitle: colors.textSecondary,
    badgeBg: colors.softYellow,
    badgeText: colors.primaryInk,
    ctaBg: colors.ink,
    ctaText: colors.white,
  },
  green: {
    fallback: colors.softYellow,
    border: colors.borderWarm,
    scrim: ['rgba(255, 243, 205, 0.94)', 'rgba(255, 243, 205, 0.7)', 'rgba(255, 243, 205, 0.16)', 'rgba(255, 243, 205, 0)'],
    title: colors.text,
    subtitle: 'rgba(17, 24, 39, 0.72)',
    badgeBg: colors.white,
    badgeText: colors.primaryInk,
    ctaBg: colors.ink,
    ctaText: colors.white,
  },
  cream: {
    fallback: colors.white,
    border: colors.borderWarm,
    scrim: ['rgba(255, 255, 255, 0.94)', 'rgba(255, 255, 255, 0.72)', 'rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0)'],
    title: colors.text,
    subtitle: colors.textSecondary,
    badgeBg: colors.softYellow,
    badgeText: colors.primaryInk,
    ctaBg: colors.primary,
    ctaText: colors.text,
  },
  violet: {
    fallback: colors.ink,
    border: colors.ink,
    scrim: ['rgba(17, 24, 39, 0.9)', 'rgba(17, 24, 39, 0.65)', 'rgba(17, 24, 39, 0.18)', 'rgba(17, 24, 39, 0)'],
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
    marginTop: 14,
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'stretch',
    ...shadow.soft,
  },
  artWrap: {
    width: '44%',
    marginVertical: 8,
    marginRight: 8,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: colors.cream,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 10,
    gap: 5,
  },
  copyCompact: {
    paddingLeft: 12,
    paddingRight: 8,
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
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  titleCompact: {
    fontSize: 16,
    lineHeight: 20,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  cta: {
    marginTop: 8,
    alignSelf: 'flex-start',
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  ctaLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
  },
  demoRibbon: {
    position: 'absolute',
    left: 10,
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
  dots: {
    marginTop: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(17, 24, 39, 0.16)',
  },
  dotActive: {
    width: 18,
    backgroundColor: colors.primaryInk,
  },
  pressed: {
    opacity: 0.9,
  },
});
