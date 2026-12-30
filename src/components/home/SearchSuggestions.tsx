import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { Reveal } from '@/components/ui/Motion';
import { colors, fonts, iconSizes, radii } from '@/constants/theme';
import { useCatalogActions, useCatalogData } from '@/context/CatalogContext';
import { searchSuggestions, type SearchSuggestion } from '@/data/searchSuggestions';
import { resolveParentIdForCategory } from '@/data/subcategoryCatalog';

type SearchSuggestionsProps = {
  query: string;
  onPick?: (item: SearchSuggestion) => void;
  style?: StyleProp<ViewStyle>;
  /** Adds a trailing row that runs the full search for the typed query. */
  onSubmitAll?: () => void;
  submitAllTestID?: string;
};

function HighlightedTitle({ title, query }: { title: string; query: string }) {
  const needle = query.trim().toLowerCase();
  const at = needle ? title.toLowerCase().indexOf(needle) : -1;
  if (at < 0) {
    return title;
  }
  return (
    <>
      {title.slice(0, at)}
      <Text style={styles.match}>{title.slice(at, at + needle.length)}</Text>
      {title.slice(at + needle.length)}
    </>
  );
}

export function SearchSuggestions({
  query,
  onPick,
  style,
  onSubmitAll,
  submitAllTestID = 'home-search-all',
}: SearchSuggestionsProps) {
  const { products } = useCatalogData();
  const { listShelves } = useCatalogActions();
  const shelves = useMemo(() => listShelves(), [listShelves]);
  const items = useMemo(
    () => searchSuggestions(query, { products, shelves }),
    [products, query, shelves],
  );
  const trimmed = query.trim();
  if (items.length === 0 && !(onSubmitAll && trimmed.length > 0)) {
    return null;
  }

  return (
    <Reveal offset={-8} style={[styles.list, style]}>
      <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={styles.scroll}>
        {items.map((item, index) => (
          <Reveal key={item.key} index={index} offset={8}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.subtitle ? `${item.title}, ${item.subtitle}` : item.title}
              onPress={() => (onPick ? onPick(item) : openSuggestion(item))}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <CatalogImage source={item.image} style={styles.photo} label={item.title} contentFit="contain" framed inset={4} />
              <View style={styles.copy}>
                <Text numberOfLines={1} style={styles.title}>
                  <HighlightedTitle title={item.title} query={query} />
                </Text>
                {item.subtitle ? (
                  <Text numberOfLines={1} style={styles.subtitle}>
                    {item.subtitle}
                  </Text>
                ) : null}
              </View>
              <AppIcon name="chevron" color={colors.textSecondary} size={iconSizes.indicator} />
            </Pressable>
          </Reveal>
        ))}
      </ScrollView>
      {onSubmitAll ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`See all results for ${trimmed}`}
          onPress={onSubmitAll}
          style={({ pressed }) => [styles.all, pressed && styles.pressed]}
          testID={submitAllTestID}>
          <AppIcon name="search" color={colors.primaryInk} size={iconSizes.indicator} />
          <Text numberOfLines={1} style={styles.allLabel}>
            See all results for “{trimmed}”
          </Text>
          <AppIcon name="arrow" color={colors.primaryInk} size={iconSizes.indicator} />
        </Pressable>
      ) : null}
    </Reveal>
  );
}

export function openSuggestion(item: SearchSuggestion) {
  if (item.kind === 'product' && item.productId) {
    router.push({ pathname: '/product/[id]', params: { id: item.productId } });
    return;
  }
  if (item.kind === 'brand' && item.title) {
    router.push({
      pathname: '/shop',
      params: { brand: item.title, category: undefined, parent: undefined, sub: undefined },
    });
    return;
  }
  if (item.kind === 'category' && item.categoryId) {
    const parentId = resolveParentIdForCategory(item.categoryId);
    if (parentId) {
      router.push({ pathname: '/category/[id]', params: { id: parentId } });
      return;
    }
    router.push({ pathname: '/shop', params: { category: item.categoryId } });
    return;
  }
  router.push('/shop');
}

const styles = StyleSheet.create({
  list: {
    maxHeight: 320,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  scroll: {
    maxHeight: 260,
    flexShrink: 1,
  },
  all: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 14,
    backgroundColor: colors.softYellow,
  },
  allLabel: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  match: {
    fontFamily: fonts.extrabold,
    color: colors.primaryInk,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  pressed: {
    backgroundColor: colors.cream,
  },
  photo: {
    width: 42,
    height: 42,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.softBackground,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
});
