import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PriceRangeDualSlider } from '@/components/catalog/PriceRangeDualSlider';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { PressScale } from '@/components/ui/Motion';
import { colors, control, fonts, radii } from '@/constants/theme';
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap';
import type { CategoryFilterOption, FilterStarRating, ProductFiltersState } from '@/types/productFilters';
import { hapticSelection } from '@/utils/haptics';
import {
  availablePriceRanges,
  catalogueHasRatingSignals,
  cloneFilters,
  countActiveFilters,
  createDefaultFilters,
  FILTER_STAR_OPTIONS,
  filtersEqual,
  parsePriceInput,
  priceBoundsFromPool,
  type ListedProduct,
} from '@/utils/productFilters';

const COLLAPSED_CATEGORIES = 8;

type ProductFiltersSheetProps = {
  visible: boolean;
  applied: ProductFiltersState;
  categories: CategoryFilterOption[];
  /** Pool used to derive price bounds and rating availability. */
  pricePool: readonly ListedProduct[];
  stockFilterSupported: boolean;
  previewCount: (draft: ProductFiltersState) => number;
  onApply: (next: ProductFiltersState) => void;
  onClose: () => void;
  categoryTitle?: string;
  subtitle?: string;
};

export function ProductFiltersSheet({
  visible,
  applied,
  categories,
  pricePool,
  stockFilterSupported,
  previewCount,
  onApply,
  onClose,
  categoryTitle = 'Categories',
  subtitle,
}: ProductFiltersSheetProps) {
  const insets = useSafeAreaInsets();
  const keyboardOverlap = useKeyboardOverlap();
  const { height } = useWindowDimensions();
  const maxHeight = Math.min(Math.round(height * 0.88), 760);
  const [draft, setDraft] = useState<ProductFiltersState>(() => cloneFilters(applied));
  const [draftForOpen, setDraftForOpen] = useState(false);
  const [syncedApplied, setSyncedApplied] = useState(applied);
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [expanded, setExpanded] = useState(false);

  const bounds = useMemo(() => priceBoundsFromPool(pricePool), [pricePool]);
  const ratingSupported = useMemo(() => catalogueHasRatingSignals(pricePool), [pricePool]);
  const presets = useMemo(
    () => availablePriceRanges(pricePool).filter((option) => option.id !== 'all'),
    [pricePool],
  );

  if (visible && (!draftForOpen || !filtersEqual(syncedApplied, applied))) {
    setDraftForOpen(true);
    setSyncedApplied(applied);
    const next = cloneFilters(applied);
    setDraft(next);
    setExpanded(false);
    setMinText(String(next.priceMin ?? bounds.min));
    setMaxText(String(next.priceMax ?? bounds.max));
  } else if (!visible && draftForOpen) {
    setDraftForOpen(false);
  }

  const displayLow = draft.priceMin ?? bounds.min;
  const displayHigh = draft.priceMax ?? bounds.max;
  const matchCount = visible ? previewCount(draft) : 0;
  const draftCount = countActiveFilters(draft);
  // Clearing every filter is always allowed, even when the listing itself is empty.
  const applyDisabled = matchCount === 0 && draftCount > 0;
  const applyLabel = applyDisabled
    ? 'No matches'
    : `Show ${matchCount} ${matchCount === 1 ? 'item' : 'items'}`;
  const shownCategories = expanded
    ? categories
    : categories.filter((c, index) => index < COLLAPSED_CATEGORIES || draft.categoryIds.includes(c.id));
  const hiddenCount = categories.length - shownCategories.length;

  function toggleCategory(id: string) {
    setDraft((current) => {
      const exists = current.categoryIds.includes(id);
      return {
        ...current,
        categoryIds: exists ? current.categoryIds.filter((entry) => entry !== id) : [...current.categoryIds, id],
      };
    });
  }

  function setPrice(priceMin: number | null, priceMax: number | null) {
    setDraft((current) => ({ ...current, priceMin, priceMax }));
    setMinText(String(priceMin ?? bounds.min));
    setMaxText(String(priceMax ?? bounds.max));
  }

  function setPriceRange(low: number, high: number) {
    const nextLow = Math.max(bounds.min, Math.min(low, high - 1));
    const nextHigh = Math.min(bounds.max, Math.max(high, nextLow + 1));
    setPrice(nextLow <= bounds.min ? null : nextLow, nextHigh >= bounds.max ? null : nextHigh);
  }

  function commitMinText(raw: string) {
    const parsed = parsePriceInput(raw);
    if (parsed == null || parsed === displayLow) {
      setMinText(String(displayLow));
      return;
    }
    setPriceRange(parsed, Math.max(displayHigh, bounds.min + 1));
  }

  function commitMaxText(raw: string) {
    const parsed = parsePriceInput(raw);
    if (parsed == null || parsed === displayHigh) {
      setMaxText(String(displayHigh));
      return;
    }
    const low = Math.min(displayLow, bounds.max - 1);
    setPriceRange(Math.min(low, Math.max(bounds.min, parsed - 1)), parsed);
  }

  function toggleStar(star: FilterStarRating) {
    setDraft((current) => {
      const exists = current.ratingStars.includes(star);
      return {
        ...current,
        ratingStars: exists
          ? current.ratingStars.filter((entry) => entry !== star)
          : [...current.ratingStars, star],
      };
    });
  }

  function clearDraft() {
    setDraft(createDefaultFilters());
    setMinText(String(bounds.min));
    setMaxText(String(bounds.max));
  }

  return (
    <BottomSheet
      visible={visible}
      title="Filters"
      subtitle={subtitle}
      name="filters"
      onClose={onClose}
      style={{ maxHeight, paddingBottom: keyboardOverlap }}
      testID="product-filters-sheet"
      closeTestID="product-filters-close">
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Offers & availability
          </Text>
          <View style={styles.chips}>
            <FilterChip
              label="On sale"
              icon="percent"
              checked={draft.discountedOnly}
              onPress={() => setDraft((current) => ({ ...current, discountedOnly: !current.discountedOnly }))}
              testID="filter-discounted"
            />
            {stockFilterSupported ? (
              <FilterChip
                label="In stock"
                icon="box"
                checked={draft.inStockOnly}
                onPress={() => setDraft((current) => ({ ...current, inStockOnly: !current.inStockOnly }))}
                testID="filter-in-stock"
              />
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Price
          </Text>
          {presets.length > 1 ? (
            <View style={styles.chips}>
              {presets.map((preset) => {
                const checked = draft.priceMin === preset.min && draft.priceMax === preset.max;
                return (
                  <FilterChip
                    key={preset.id}
                    label={preset.label}
                    checked={checked}
                    onPress={() => (checked ? setPrice(null, null) : setPrice(preset.min, preset.max))}
                    testID={`filter-price-${preset.id}`}
                  />
                );
              })}
            </View>
          ) : null}
          <View style={styles.priceInputs}>
            <PriceField
              label="Min"
              value={minText}
              onChange={setMinText}
              onCommit={() => commitMinText(minText)}
              accessibilityLabel="Minimum price"
              testID="filter-price-min"
            />
            <View style={styles.priceDash} />
            <PriceField
              label="Max"
              value={maxText}
              onChange={setMaxText}
              onCommit={() => commitMaxText(maxText)}
              accessibilityLabel="Maximum price"
              testID="filter-price-max"
            />
          </View>
          <PriceRangeDualSlider
            boundMin={bounds.min}
            boundMax={bounds.max}
            low={displayLow}
            high={displayHigh}
            onChange={setPriceRange}
          />
        </View>

        {categories.length > 0 ? (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              {categoryTitle}
            </Text>
            <View style={styles.chips}>
              <FilterChip
                label="All"
                checked={draft.categoryIds.length === 0}
                onPress={() => setDraft((current) => ({ ...current, categoryIds: [] }))}
                testID="filter-category-all"
              />
              {shownCategories.map((category) => (
                <FilterChip
                  key={category.id}
                  label={category.name}
                  count={category.count}
                  checked={draft.categoryIds.includes(category.id)}
                  onPress={() => toggleCategory(category.id)}
                  testID={`filter-category-${category.id}`}
                />
              ))}
              {hiddenCount > 0 ? (
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel={`Show ${hiddenCount} more`}
                  onPress={() => setExpanded(true)}
                  style={styles.more}
                  testID="filter-category-more">
                  <Text style={styles.moreLabel}>+{hiddenCount} more</Text>
                </PressScale>
              ) : null}
            </View>
          </View>
        ) : null}

        {ratingSupported ? (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Rating
            </Text>
            <View style={styles.chips}>
              {FILTER_STAR_OPTIONS.map((option) => (
                <FilterChip
                  key={option.id}
                  label={option.label}
                  icon="star"
                  checked={draft.ratingStars.includes(option.id)}
                  onPress={() => toggleStar(option.id)}
                  testID={`filter-star-${option.id}`}
                />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel="Reset filters"
          onPress={clearDraft}
          style={styles.resetButton}
          testID="product-filters-clear">
          <Text style={styles.buttonLabel}>Reset</Text>
        </PressScale>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={applyDisabled ? 'No matching products' : applyLabel}
          accessibilityState={{ disabled: applyDisabled }}
          aria-disabled={applyDisabled}
          disabled={applyDisabled}
          onPress={() => {
            void hapticSelection();
            onApply(draft);
          }}
          style={[styles.showButton, applyDisabled && styles.showDisabled]}
          testID="product-filters-apply">
          <Text numberOfLines={1} style={[styles.buttonLabel, !applyDisabled && styles.showLabel]}>
            {applyLabel}
          </Text>
        </PressScale>
      </View>
    </BottomSheet>
  );
}

function PriceField({
  label,
  value,
  onChange,
  onCommit,
  accessibilityLabel,
  testID,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  onCommit: () => void;
  accessibilityLabel: string;
  testID: string;
}) {
  return (
    <View style={styles.priceField}>
      <Text style={styles.priceLabel}>{label}</Text>
      <Text style={styles.rupee}>₹</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        onBlur={onCommit}
        onSubmitEditing={onCommit}
        keyboardType="numeric"
        returnKeyType="done"
        selectTextOnFocus
        style={styles.priceInput}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
      />
    </View>
  );
}

function FilterChip({
  label,
  count,
  icon,
  checked,
  onPress,
  testID,
}: {
  label: string;
  count?: number;
  icon?: AppIconName;
  checked: boolean;
  onPress: () => void;
  testID: string;
}) {
  const glyph = checked ? 'check' : icon;
  return (
    <PressScale
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      accessibilityLabel={count != null ? `${label} (${count})` : label}
      hitSlop={{ top: 3, bottom: 3 }}
      onPress={() => {
        void hapticSelection();
        onPress();
      }}
      style={[styles.chip, checked && styles.chipChecked]}
      testID={testID}>
      {glyph ? (
        <AppIcon name={glyph} color={checked ? colors.primary : colors.primaryInk} size={14} strokeWidth={2.4} />
      ) : null}
      <Text style={[styles.chipLabel, checked && styles.chipLabelChecked]} numberOfLines={1}>
        {label}
      </Text>
      {count != null ? <Text style={[styles.chipCount, checked && styles.chipCountChecked]}>{count}</Text> : null}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 22,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    maxWidth: '100%',
    paddingHorizontal: 13,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  chipChecked: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  chipLabel: {
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  chipLabelChecked: {
    color: colors.white,
  },
  chipCount: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  chipCountChecked: {
    color: colors.brightYellow,
  },
  more: {
    minHeight: 38,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  moreLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  priceInputs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  priceField: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: control.touch,
    paddingHorizontal: 12,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.surfaceMuted,
  },
  priceLabel: {
    marginRight: 4,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
  },
  rupee: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  priceInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    paddingHorizontal: 0,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  priceDash: {
    width: 10,
    height: 2,
    backgroundColor: colors.borderWarm,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: colors.white,
  },
  resetButton: {
    flex: 1,
    minHeight: control.button,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  showButton: {
    flex: 1.6,
    minHeight: control.button,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
    paddingHorizontal: 10,
  },
  showDisabled: {
    backgroundColor: colors.border,
  },
  buttonLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
    textAlign: 'center',
  },
  showLabel: {
    color: colors.primary,
  },
});
