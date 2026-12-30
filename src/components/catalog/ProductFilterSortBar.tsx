import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { PressScale, usePulse } from '@/components/ui/Motion';
import { colors, control, fonts, homeLayout, radii } from '@/constants/theme';
import type { ProductSortId } from '@/types/productFilters';
import { hapticSelection } from '@/utils/haptics';
import { DEFAULT_PRODUCT_SORT, sortLabel } from '@/utils/productFilters';

type ProductFilterSortBarProps = {
  sort: ProductSortId;
  activeFilterCount: number;
  onOpenFilters: () => void;
  onOpenSort: () => void;
  /** `toolbar` is a single scrolling row with one-tap filters. */
  variant?: 'split' | 'toolbar';
  quickFilters?: readonly QuickFilter[];
  onClearAll?: () => void;
};

export type QuickFilter = {
  id: string;
  label: string;
  active: boolean;
  icon?: AppIconName;
  /** Removable summary of a filter set in the sheet. */
  removable?: boolean;
  onPress: () => void;
};

const SHORT_SORT: Record<ProductSortId, string> = {
  catalogue: 'Sort',
  'price-asc': 'Price ↑',
  'price-desc': 'Price ↓',
  'name-asc': 'A to Z',
  'name-desc': 'Z to A',
};

export function ProductFilterSortBar({
  sort,
  activeFilterCount,
  onOpenFilters,
  onOpenSort,
  variant = 'split',
  quickFilters = [],
  onClearAll,
}: ProductFilterSortBarProps) {
  const filtersActive = activeFilterCount > 0;
  const badgePulse = usePulse(activeFilterCount, filtersActive);
  const badgeMotion = useAnimatedStyle(() => ({ transform: [{ scale: 1 + badgePulse.get() * 0.3 }] }));

  if (variant === 'toolbar') {
    const sorted = sort !== DEFAULT_PRODUCT_SORT;
    return (
      <ScrollView
        horizontal
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        style={styles.toolbar}
        contentContainerStyle={styles.toolbarContent}
        testID="product-filter-sort-bar">
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={filtersActive ? `Filters, ${activeFilterCount} active` : 'Filters'}
          hitSlop={{ top: 4, bottom: 4 }}
          onPress={onOpenFilters}
          style={[styles.tool, filtersActive && styles.toolActive]}
          testID="product-filters-button">
          <AppIcon name="sliders" color={colors.text} size={15} strokeWidth={2.1} />
          <Text maxFontSizeMultiplier={1.2} style={styles.toolLabel}>
            Filters
          </Text>
          {filtersActive ? (
            <Animated.View style={[styles.toolBadge, badgeMotion]} aria-hidden accessibilityElementsHidden>
              <Text style={styles.toolBadgeText}>{activeFilterCount}</Text>
            </Animated.View>
          ) : null}
        </PressScale>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={`Sort: ${sortLabel(sort)}`}
          hitSlop={{ top: 4, bottom: 4 }}
          onPress={onOpenSort}
          style={[styles.tool, sorted && styles.toolActive]}
          testID="product-sort-button">
          <AppIcon name="sort" color={colors.text} size={15} strokeWidth={2.1} />
          <Text maxFontSizeMultiplier={1.2} style={styles.toolLabel}>
            {SHORT_SORT[sort]}
          </Text>
          <AppIcon name="chevronDown" color={colors.textSecondary} size={14} />
        </PressScale>
        {quickFilters.map((filter) => (
          <PressScale
            key={filter.id}
            accessibilityRole={filter.removable ? 'button' : 'checkbox'}
            accessibilityState={filter.removable ? undefined : { checked: filter.active }}
            aria-checked={filter.removable ? undefined : filter.active}
            accessibilityLabel={filter.removable ? `Remove filter ${filter.label}` : filter.label}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => {
              void hapticSelection();
              filter.onPress();
            }}
            style={[styles.tool, filter.active && styles.toolActive]}
            testID={`quick-filter-${filter.id}`}>
            {filter.removable ? null : (
              <AppIcon
                name={filter.active ? 'check' : (filter.icon ?? 'tag')}
                color={colors.primaryInk}
                size={14}
                strokeWidth={2.3}
              />
            )}
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.toolLabel}>
              {filter.label}
            </Text>
            {filter.removable ? <AppIcon name="close" color={colors.text} size={14} strokeWidth={2.2} /> : null}
          </PressScale>
        ))}
        {filtersActive && onClearAll ? (
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Clear all filters"
            onPress={onClearAll}
            style={styles.clear}
            testID="quick-filter-clear">
            <Text style={styles.clearLabel}>Clear all</Text>
          </PressScale>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <View style={styles.row} testID="product-filter-sort-bar">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          filtersActive ? `Filters, ${activeFilterCount} active` : 'Filters'
        }
        onPress={onOpenFilters}
        style={({ pressed }) => [styles.pill, filtersActive && styles.pillActive, pressed && styles.pressed]}
        testID="product-filters-button">
        <AppIcon name="sliders" color={colors.text} size={16} />
        <Text style={styles.pillLabel}>Filters</Text>
        {filtersActive ? (
          <View style={styles.badge} accessibilityElementsHidden>
            <Text style={styles.badgeText}>{activeFilterCount}</Text>
          </View>
        ) : null}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sort: ${sortLabel(sort)}`}
        onPress={onOpenSort}
        style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
        testID="product-sort-button">
        <AppIcon name="sort" color={colors.text} size={16} />
        <Text style={styles.pillLabel} numberOfLines={1}>
          Sort: {sortLabel(sort)}
        </Text>
        <AppIcon name="chevronDown" color={colors.textSecondary} size={16} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  toolbar: {
    flexGrow: 0,
  },
  toolbarContent: {
    gap: 8,
    paddingHorizontal: homeLayout.gutter,
    alignItems: 'center',
  },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: control.chip,
    maxWidth: 200,
    paddingHorizontal: 12,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
  },
  toolActive: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.softYellow,
  },
  toolLabel: {
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  toolBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  toolBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13,
    color: colors.primary,
  },
  clear: {
    minHeight: control.chip,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  clearLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
    textDecorationLine: 'underline',
  },
  pillActive: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.cream,
  },
  pillLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 16,
    color: colors.text,
  },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13,
    color: colors.text,
  },
  pressed: {
    opacity: 0.78,
  },
});
