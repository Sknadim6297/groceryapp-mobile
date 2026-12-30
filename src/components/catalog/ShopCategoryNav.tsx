import { useEffect, useRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { CatalogCircleChip } from '@/components/home/CatalogCircleChip';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { easeOut, PressScale, Reveal } from '@/components/ui/Motion';
import { colors, control, fonts, homeLayout, motion, radii, shadow } from '@/constants/theme';
import { hapticSelection } from '@/utils/haptics';
import type { ShopBrowseItem } from '@/utils/shopBrowse';

const GAP = 6;
const TILE = 74;
const PASTELS = ['cream', 'soft', 'muted', 'highlight'] as const;

type StripHandle = { scrollTo: (options: { x?: number; animated?: boolean }) => void };

/** Circular category strip at the top of the Shop listing. */
export function ShopCategoryStrip({
  items,
  selectedId,
  width,
  onSelect,
}: {
  items: readonly ShopBrowseItem[];
  selectedId: string | null;
  width: number;
  onSelect: (item: ShopBrowseItem) => void;
}) {
  const reduced = useReducedMotion();
  const strip = useRef<StripHandle | null>(null);
  const placed = useRef(false);
  const size = width < 360 ? 52 : 56;
  const index = items.findIndex((item) => item.id === selectedId);

  useEffect(() => {
    if (index < 0) {
      return;
    }
    const x = Math.max(0, homeLayout.gutter + index * (TILE + GAP) + TILE / 2 - width / 2);
    const animated = placed.current && !reduced;
    placed.current = true;
    const frame = requestAnimationFrame(() => strip.current?.scrollTo({ x, animated }));
    return () => cancelAnimationFrame(frame);
  }, [index, reduced, width]);

  return (
    <ScrollView
      ref={(node) => {
        strip.current = node;
      }}
      horizontal
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      contentContainerStyle={styles.strip}>
      <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel="Categories">
        {items.map((item, i) => (
          <CatalogCircleChip
            key={item.id}
            tab
            label={item.name}
            image={item.isAll ? undefined : item.image}
            selected={item.id === selectedId}
            size={size}
            width={TILE}
            pastel={PASTELS[i % PASTELS.length]}
            fallbackIcon={item.isAll ? 'categories' : 'orders'}
            onPress={() => {
              void hapticSelection();
              onSelect(item);
            }}
            testID={`shop-shelf-${item.id}`}
          />
        ))}
      </View>
    </ScrollView>
  );
}

/** Compact navigation that slides over the grid once the full controls scroll away. */
export function ShopStickyNav({ visible, children }: { visible: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const shown = useSharedValue(0);

  useEffect(() => {
    const target = visible ? 1 : 0;
    shown.set(reduced ? target : withTiming(target, { duration: motion.expand, easing: easeOut }));
  }, [reduced, shown, visible]);

  const style = useAnimatedStyle(() => {
    const s = shown.get();
    return { opacity: s, transform: [{ translateY: reduced ? 0 : (1 - s) * -20 }] };
  });

  if (!visible) {
    return null;
  }
  return (
    <Animated.View style={[styles.sticky, style]} testID="shop-sticky-nav">
      {children}
    </Animated.View>
  );
}

export type ShopEmptyAction = {
  label: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
};

/** Empty listing message with up to two recovery actions. */
export function ShopEmptyState({
  icon,
  title,
  body,
  actions,
  testID,
}: {
  icon: AppIconName;
  title: string;
  body: string;
  actions: ShopEmptyAction[];
  testID?: string;
}) {
  return (
    <View testID={testID} accessibilityLiveRegion="polite">
      <Reveal>
        <EmptyState
          art={
            <View style={styles.artOuter} aria-hidden accessibilityElementsHidden>
              <View style={styles.artInner}>
                <AppIcon name={icon} color={colors.primaryInk} size={28} />
              </View>
            </View>
          }
          title={title}
          body={body}
          action={
            actions.length > 0 ? (
              <View style={styles.actions}>
                {actions.map((action, i) => (
                  <PressScale
                    key={action.label}
                    accessibilityRole="button"
                    accessibilityLabel={action.accessibilityLabel ?? action.label}
                    onPress={action.onPress}
                    style={[styles.button, i > 0 && styles.buttonQuiet]}
                    testID={action.testID}>
                    <Text style={[styles.buttonLabel, i > 0 && styles.buttonLabelQuiet]}>{action.label}</Text>
                  </PressScale>
                ))}
              </View>
            ) : undefined
          }
        />
      </Reveal>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    paddingHorizontal: homeLayout.gutter - 6,
    paddingTop: 14,
    paddingBottom: 6,
  },
  tabs: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: GAP,
  },
  sticky: {
    position: 'absolute',
    // Tucks under the header's rounded corners.
    top: -radii.sheet,
    left: 0,
    right: 0,
    zIndex: 10,
    gap: 8,
    paddingTop: radii.sheet + 10,
    paddingBottom: 10,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderWarm,
    borderBottomLeftRadius: radii.lg,
    borderBottomRightRadius: radii.lg,
    ...shadow.card,
  },
  artOuter: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  button: {
    minHeight: control.touch,
    paddingHorizontal: 20,
    borderRadius: radii.pill,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonQuiet: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.primaryDark,
  },
  buttonLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.primary,
  },
  buttonLabelQuiet: {
    color: colors.primaryInk,
  },
});
