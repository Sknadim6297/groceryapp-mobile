import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CategoryChipStrip } from '@/components/catalog/CategoryChipStrip';
import { useHomeLiveTabs } from '@/components/home/HomeCategoryTabs';
import { AppIcon } from '@/components/ui/AppIcon';
import { easeOut, PressScale } from '@/components/ui/Motion';
import { colors, control, fonts, homeLayout, motion, radii, shadow } from '@/constants/theme';
import { useHomeCatalogBrowse } from '@/context/HomeCatalogBrowseContext';
import type { SelectedHomeCategory } from '@/context/HomeCatalogBrowseContext';

type HomeStickyBarProps = {
  width: number;
  visible: boolean;
  showCategories: boolean;
  onSearch: () => void;
  onSelectCategory: (category: SelectedHomeCategory) => void;
};

/** Compact search and category bar that takes over once the full header scrolls away. */
export function HomeStickyBar({ width, visible, showCategories, onSearch, onSelectCategory }: HomeStickyBarProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const tabs = useHomeLiveTabs();
  const { selectedCategory } = useHomeCatalogBrowse();
  const shown = useSharedValue(0);

  useEffect(() => {
    const target = visible ? 1 : 0;
    shown.set(reduced ? target : withTiming(target, { duration: motion.expand, easing: easeOut }));
  }, [reduced, shown, visible]);

  const style = useAnimatedStyle(() => {
    const s = shown.get();
    return { opacity: s, transform: [{ translateY: reduced ? 0 : (1 - s) * -24 }] };
  });

  const withCategories = showCategories && tabs.length > 0;

  return (
    <View pointerEvents="box-none" style={styles.anchor}>
      {insets.top > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.statusFill, { height: insets.top }, style]} />
      ) : null}
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        aria-hidden={!visible}
        accessibilityElementsHidden={!visible}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
        style={[styles.bar, { width, paddingTop: insets.top + 8 }, !visible && styles.hidden, style]}
        testID="home-sticky-bar">
        {visible ? (
          <View style={styles.row}>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Search products"
              pressedScale={0.92}
              onPress={onSearch}
              style={[styles.search, !withCategories && styles.searchWide]}
              testID="home-sticky-search">
              <AppIcon name="search" color={colors.text} size={18} />
              {withCategories ? null : (
                <Text numberOfLines={1} style={styles.searchLabel}>
                  Search groceries, brands, etc.
                </Text>
              )}
            </PressScale>
            {withCategories ? (
              <CategoryChipStrip
                items={tabs.map(({ id, name }) => ({ id, name }))}
                selectedId={selectedCategory?.id}
                onSelect={(tab) => onSelectCategory({ id: tab.id, name: tab.name })}
                testIDPrefix="home-sticky-category-"
              />
            ) : null}
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  statusFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.brightYellow,
  },
  bar: {
    backgroundColor: colors.brightYellow,
    paddingBottom: 8,
    borderBottomLeftRadius: radii.lg,
    borderBottomRightRadius: radii.lg,
    ...shadow.card,
  },
  hidden: {
    display: 'none',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: homeLayout.gutter,
  },
  search: {
    width: control.touch - 4,
    height: control.touch - 4,
    borderRadius: 20,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  searchWide: {
    flex: 1,
    width: undefined,
    marginRight: homeLayout.gutter,
    paddingHorizontal: 14,
    justifyContent: 'flex-start',
    borderRadius: radii.md,
  },
  searchLabel: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
});
