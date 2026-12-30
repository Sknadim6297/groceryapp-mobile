import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { easeOut, PressScale, Reveal, springs } from '@/components/ui/Motion';
import { BRAND_NAME } from '@/constants/brand';
import { colors, control, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { contentColumnWidth } from '@/utils/contentWidth';
import { hapticSelection } from '@/utils/haptics';

const hero = require('@/assets/images/onboarding/welcome-hero.jpg');
const produce = require('@/assets/images/home/produce.jpg');
const carrots = require('@/assets/images/home/carrots.jpg');
const apples = require('@/assets/images/home/apples.jpg');

const highlights: readonly { icon: AppIconName; value: string; label: string }[] = [
  { icon: 'leaf', value: 'Fresh', label: 'Daily groceries' },
  { icon: 'bike', value: 'Fast', label: 'To your door' },
  { icon: 'history', value: 'Easy', label: 'Reorder later' },
];

/** Floating accents around the basket, placed as fractions of the stage. */
const accents = [
  { source: carrots, x: 0.02, y: 0.04, size: 0.24, tilt: -8, drift: 6, period: 2600 },
  { source: apples, x: 0.78, y: 0, size: 0.2, tilt: 8, drift: -5, period: 3100 },
  { source: produce, x: 0.74, y: 0.7, size: 0.25, tilt: 6, drift: 5, period: 2800 },
];

const HERO_RATIO = 4 / 3;
const STAGE_MIN = 150;
const STAGE_MAX = 380;

export default function IntroScreen() {
  const screenFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const columnWidth = contentColumnWidth(width);
  const compact = columnWidth < 360;
  const short = height > 0 && height < 680;
  const gutter = compact ? homeLayout.gutter : 20;
  const [stageHeight, setStageHeight] = useState(() =>
    Math.min(STAGE_MAX, Math.max(STAGE_MIN, (height || 720) - 420)),
  );

  function openLogin() {
    router.push('/login');
  }

  // The composition keeps one set of proportions and scales to the space left over.
  const stageWidth = Math.min(columnWidth - gutter * 2, stageHeight * 1.15);
  const frameHeight = Math.min(stageHeight, stageWidth * 0.95);
  const heroWidth = Math.min(stageWidth * 0.88, frameHeight * 0.86 * HERO_RATIO);
  const heroHeight = heroWidth / HERO_RATIO;

  return (
    <View style={styles.screen} testID="intro-screen">
      <StatusBar style="dark" />
      <LinearGradient
        pointerEvents="none"
        colors={[colors.primary, colors.brightYellow, colors.softYellow, colors.cream]}
        locations={[0, 0.3, 0.6, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.halo} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}>
        <View style={[styles.column, { width: columnWidth }]}>
          <View style={[styles.top, { paddingTop: insets.top + (short ? 8 : 12), paddingHorizontal: gutter }]}>
            <Reveal offset={-8} style={styles.brand}>
              <View style={styles.logo}>
                <BrandLogo height={short ? 36 : 42} radius={10} />
              </View>
              <View style={styles.brandCopy}>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.brandName}>
                  {BRAND_NAME}
                </Text>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.brandTag}>
                  Your neighbourhood grocery store
                </Text>
              </View>
            </Reveal>

            <View
              style={styles.stage}
              pointerEvents="none"
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              onLayout={(event) => {
                const next = Math.round(event.nativeEvent.layout.height);
                if (next > 0) {
                  setStageHeight(Math.min(STAGE_MAX, Math.max(STAGE_MIN, next)));
                }
              }}>
              <View style={[styles.frame, { width: stageWidth, height: frameHeight }]}>
                <PopIn delay={60}>
                  <View style={[styles.heroShadow, { width: heroWidth, height: heroHeight }]}>
                    <View style={styles.heroClip}>
                      <Image source={hero} style={styles.image} contentFit="cover" accessible={false} />
                    </View>
                  </View>
                </PopIn>
                {accents.map((accent, index) => {
                  const size = Math.round(stageWidth * accent.size);
                  return (
                    <FloatingAccent
                      key={index}
                      source={accent.source}
                      size={size}
                      tilt={accent.tilt}
                      drift={accent.drift}
                      period={accent.period}
                      delay={260 + index * 110}
                      motionActive={screenFocused}
                      style={{
                        left: Math.min(stageWidth - size, stageWidth * accent.x),
                        top: Math.min(frameHeight - size - 6, frameHeight * accent.y),
                      }}
                    />
                  );
                })}
              </View>
            </View>
          </View>

          <View
            style={[
              styles.sheet,
              short && styles.sheetShort,
              { paddingHorizontal: gutter, paddingBottom: Math.max(insets.bottom, space.lg) + space.xs },
            ]}>
            <Reveal index={2} offset={14}>
              <Text
                accessibilityRole="header"
                accessibilityLabel="Fresh groceries, delivered to your door."
                maxFontSizeMultiplier={1.2}
                style={[styles.title, (compact || short) && styles.titleCompact]}>
                Fresh groceries,{'\n'}
                <Text style={styles.titleAccent}>delivered to your door.</Text>
              </Text>
            </Reveal>

            <View style={styles.highlights} accessibilityRole="summary">
              {highlights.map((item, index) => (
                <Reveal key={item.value} index={3 + index} offset={12} style={styles.highlightSlot}>
                  <View
                    accessible
                    accessibilityLabel={`${item.value}, ${item.label}`}
                    style={[styles.highlight, short && styles.highlightShort, compact && styles.highlightCompact]}>
                    <View style={styles.highlightHead}>
                      <View style={styles.highlightIcon}>
                        <AppIcon name={item.icon} color={colors.primaryInk} size={15} strokeWidth={2.2} />
                      </View>
                      <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.highlightValue}>
                        {item.value}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={2}
                      maxFontSizeMultiplier={1.1}
                      style={[styles.highlightLabel, compact && styles.highlightLabelCompact]}>
                      {item.label}
                    </Text>
                  </View>
                </Reveal>
              ))}
            </View>

            <Reveal index={6} offset={12} style={styles.actions}>
              <PressScale
                accessibilityRole="button"
                accessibilityLabel="Get started"
                accessibilityHint="Log in or sign up with your mobile number"
                pressedScale={0.98}
                onPress={() => {
                  void hapticSelection();
                  openLogin();
                }}
                style={styles.start}
                testID="intro-get-started">
                <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={styles.startLabel}>
                  Get Started
                </Text>
                <View style={styles.startIcon}>
                  <AppIcon name="arrow" color={colors.primary} size={18} strokeWidth={2.4} />
                </View>
              </PressScale>
              <View style={styles.captionRow}>
                <AppIcon name="phone" color={colors.textSecondary} size={13} />
                <Text maxFontSizeMultiplier={1.25} style={styles.caption}>
                  Log in or sign up with your mobile number
                </Text>
              </View>
            </Reveal>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

/** Scales and fades its content into place once. */
function PopIn({ delay, children }: { delay: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    progress.set(reduced ? 1 : withDelay(delay, withSpring(1, springs.glide)));
  }, [delay, progress, reduced]);

  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return { opacity: Math.min(1, p * 1.6), transform: [{ scale: 0.88 + p * 0.12 }] };
  });

  return <Animated.View style={style}>{children}</Animated.View>;
}

function FloatingAccent({
  source,
  size,
  tilt,
  drift,
  period,
  delay,
  motionActive = true,
  style,
}: {
  source: number;
  size: number;
  tilt: number;
  drift: number;
  period: number;
  delay: number;
  motionActive?: boolean;
  style: ViewStyle;
}) {
  const reduced = useReducedMotion();
  const enter = useSharedValue(reduced ? 1 : 0);
  const float = useSharedValue(0);

  useEffect(() => {
    if (reduced || !motionActive) {
      enter.set(1);
      float.set(0);
      cancelAnimation(float);
      return;
    }
    enter.set(withDelay(delay, withTiming(1, { duration: 520, easing: easeOut })));
    float.set(withRepeat(withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(float);
  }, [delay, enter, float, motionActive, period, reduced]);

  const motionStyle = useAnimatedStyle(() => {
    const e = enter.get();
    const f = float.get();
    return {
      opacity: e,
      transform: [
        { translateY: (1 - e) * 16 + f * drift },
        { rotate: `${tilt + f * 3}deg` },
        { scale: 0.7 + e * 0.3 },
      ],
    };
  });

  const radius = Math.round(size * 0.3);
  return (
    <Animated.View style={[styles.accent, { width: size, height: size, borderRadius: radius }, style, motionStyle]}>
      <View style={[styles.accentClip, { borderRadius: radius }]}>
        <Image source={source} style={styles.image} contentFit="cover" accessible={false} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.cream,
    overflow: 'hidden',
  },
  halo: {
    position: 'absolute',
    top: -120,
    right: -90,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
  },
  column: {
    flexGrow: 1,
  },
  top: {
    flexGrow: 1,
    paddingBottom: space.md,
    gap: space.sm,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logo: {
    padding: 3,
    borderRadius: radii.sm,
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
  },
  brandName: {
    fontFamily: fonts.extrabold,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
    color: colors.text,
  },
  brandTag: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  stage: {
    flexGrow: 1,
    flexBasis: STAGE_MIN,
    minHeight: STAGE_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroShadow: {
    borderRadius: 32,
    backgroundColor: colors.white,
    shadowColor: colors.primaryInk,
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 6,
  },
  heroClip: {
    flex: 1,
    borderRadius: 32,
    borderWidth: 4,
    borderColor: colors.white,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  accent: {
    position: 'absolute',
    backgroundColor: colors.white,
    shadowColor: colors.primaryInk,
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  accentClip: {
    flex: 1,
    borderWidth: 3,
    borderColor: colors.white,
    overflow: 'hidden',
  },
  sheet: {
    gap: 20,
    paddingTop: space.xl,
    backgroundColor: colors.white,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    ...shadow.fab,
    shadowOffset: { width: 0, height: -6 },
  },
  sheetShort: {
    gap: 14,
    paddingTop: 18,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 27,
    lineHeight: 33,
    letterSpacing: -0.6,
    color: colors.text,
  },
  titleCompact: {
    fontSize: 23,
    lineHeight: 29,
  },
  titleAccent: {
    color: colors.primaryInk,
  },
  highlights: {
    flexDirection: 'row',
    gap: space.sm,
  },
  highlightSlot: {
    flex: 1,
    minWidth: 0,
  },
  highlight: {
    flexGrow: 1,
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  highlightCompact: {
    paddingHorizontal: 7,
  },
  highlightShort: {
    gap: 4,
    paddingVertical: space.sm,
  },
  highlightHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  highlightIcon: {
    width: 26,
    height: 26,
    borderRadius: radii.xs,
    backgroundColor: colors.brightYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightValue: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  highlightLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  highlightLabelCompact: {
    fontSize: 11,
  },
  actions: {
    gap: 10,
  },
  start: {
    minHeight: control.button + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 20,
    paddingRight: 6,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primary,
  },
  startLabel: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
  },
  startIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.sm,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  caption: {
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
