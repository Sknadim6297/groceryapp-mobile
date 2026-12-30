import type { ImageSource } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  CATALOG_CIRCLE_SIZE,
  CATALOG_CIRCLE_SIZE_COMPACT,
  CatalogCircleChip,
} from '@/components/home/CatalogCircleChip';
import { SectionHeader } from '@/components/home/SectionHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { easeOut, Reveal } from '@/components/ui/Motion';
import { HOME_ALL_CATEGORY } from '@/constants/homeCatalogBrowse';
import { colors, fonts, homeLayout, radii, shadow } from '@/constants/theme';
import { useCatalogActions, useCatalogData } from '@/context/CatalogContext';
import { useOptionalHomeCatalogBrowse } from '@/context/HomeCatalogBrowseContext';
import { mergeRemoteCategoriesIntoTree } from '@/services/catalogMetaApi';
import type { LiveSubcategoryRecord } from '@/services/catalogMetaApi';
import type { LiveCategoryParent } from '@/types/category';
import {
  enrichLiveCategoryTreePresentation,
  localCategoryImage,
  resolvePresentationImage,
} from '@/utils/catalogPresentationAssets';
import { contentColumnWidth } from '@/utils/contentWidth';
import { deriveLiveCategoryTree } from '@/utils/liveCatalogMeta';
import { resolveShopShelfId } from '@/utils/resolveShopShelf';

/** Cap All-discovery tiles so Home stays light. */
const ALL_MAX_TILES = 24;
/** Prefer a few real children per parent in All mode. */
const ALL_PER_PARENT = 3;

type GridTile = {
  id: string;
  name: string;
  image: ImageSource;
  parentName: string;
};

/**
 * Circular subcategory strip under Explore Our Collection.
 * Loads `/subcategories?category=` children only (never repeats main categories).
 */
export function HomeSubcategoryStrip() {
  const { width } = useWindowDimensions();
  const browse = useOptionalHomeCatalogBrowse();
  const { products, remoteCategories } = useCatalogData();
  const { liveEnabled, loadSubcategories, listShelves } = useCatalogActions();
  const [rows, setRows] = useState<LiveSubcategoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const selected = browse?.selectedCategory ?? null;
  const isAll = selected?.id === HOME_ALL_CATEGORY.id;
  const content = contentColumnWidth(width);
  const compact = content < 360;
  const circleSize = compact ? CATALOG_CIRCLE_SIZE_COMPACT : CATALOG_CIRCLE_SIZE;

  const liveParents = useMemo(() => {
    if (!liveEnabled) {
      return [] as LiveCategoryParent[];
    }
    const fromProducts = enrichLiveCategoryTreePresentation(deriveLiveCategoryTree(products));
    return enrichLiveCategoryTreePresentation(
      mergeRemoteCategoriesIntoTree(fromProducts, remoteCategories),
    );
  }, [liveEnabled, products, remoteCategories]);

  useEffect(() => {
    if (!liveEnabled || !selected) {
      return;
    }

    let cancelled = false;
    const requestId = selected.id;
    const requestName = selected.name;

    async function loadForSelection() {
      await Promise.resolve();
      if (cancelled) {
        return;
      }
      setLoading(true);
      setError(null);
      setRows([]);
      try {
        if (isAll) {
          const mixed: LiveSubcategoryRecord[] = [];
          const seen = new Set<string>();
          const batchSize = 3;
          let painted = false;
          for (let offset = 0; offset < liveParents.length; offset += batchSize) {
            if (cancelled || mixed.length >= ALL_MAX_TILES) {
              break;
            }
            const slice = liveParents.slice(offset, offset + batchSize);
            const batchResults = await Promise.all(
              slice.map(async (parent) => {
                const fetched = await loadSubcategories(parent.name);
                return fetched
                  .filter(
                    (row) => row.parentId === parent.id || row.parentName === parent.name,
                  )
                  .slice(0, ALL_PER_PARENT);
              }),
            );
            if (cancelled) {
              return;
            }
            if (browse?.selectedCategory?.id !== HOME_ALL_CATEGORY.id) {
              return;
            }
            for (const group of batchResults) {
              for (const row of group) {
                if (seen.has(row.id)) {
                  continue;
                }
                seen.add(row.id);
                mixed.push(row);
                if (mixed.length >= ALL_MAX_TILES) {
                  break;
                }
              }
              if (mixed.length >= ALL_MAX_TILES) {
                break;
              }
            }
            if (mixed.length > 0) {
              setRows(mixed.slice());
              if (!painted) {
                setLoading(false);
                painted = true;
              }
            }
          }
          if (cancelled) {
            return;
          }
          if (browse?.selectedCategory?.id !== HOME_ALL_CATEGORY.id) {
            return;
          }
          setRows(mixed.slice(0, ALL_MAX_TILES));
          setLoading(false);
          return;
        }

        const fetched = await loadSubcategories(requestName);
        if (cancelled) {
          return;
        }
        if (browse?.selectedCategory?.id !== requestId) {
          return;
        }
        const scoped = fetched.filter(
          (row) => row.parentId === requestId || row.parentName === requestName,
        );
        setRows(scoped);
        setLoading(false);
      } catch {
        if (cancelled) {
          return;
        }
        setRows([]);
        setError('Could not load subcategories. Tap to retry.');
        setLoading(false);
      }
    }

    void loadForSelection();

    return () => {
      cancelled = true;
    };
  }, [
    browse?.selectedCategory?.id,
    isAll,
    liveEnabled,
    liveParents,
    loadSubcategories,
    reloadToken,
    selected,
  ]);

  const tiles = useMemo<GridTile[]>(() => {
    if (!selected) {
      return [];
    }
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      parentName: row.parentName,
      image: resolvePresentationImage(
        row.image,
        localCategoryImage(row.name, row.parentName || selected.name),
      ),
    }));
  }, [rows, selected]);

  // The panel warms up when a specific category is in focus.
  const reduced = useReducedMotion();
  const tint = useSharedValue(0);
  const scoped = selected !== null && !isAll;
  useEffect(() => {
    const target = scoped ? 1 : 0;
    tint.set(reduced ? target : withTiming(target, { duration: 360, easing: easeOut }));
  }, [reduced, scoped, tint]);
  const tintStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(tint.get(), [0, 1], [colors.white, colors.softYellow]),
    borderColor: interpolateColor(tint.get(), [0, 1], [colors.borderWarm, colors.primary]),
  }));

  if (!liveEnabled || !selected) {
    return null;
  }

  function openTile(tile: GridTile) {
    const shelves = listShelves(tile.id);
    const category = resolveShopShelfId(tile.id, shelves, products) ?? tile.id;
    router.push({
      pathname: '/shop',
      params: {
        category,
        parent: tile.parentName,
        sub: tile.name,
      },
    });
  }

  function retry() {
    setReloadToken((token) => token + 1);
  }

  const heading = isAll ? 'All Subcategories' : selected.name;
  const viewAllLabel = isAll ? 'View All Subcategories' : 'View All';

  return (
    <View style={styles.section} testID="home-subcategory-strip">
      <Animated.View style={[styles.card, tintStyle]}>
        <Reveal replayKey={selected.id} offset={6} style={styles.headerWrap}>
          <SectionHeader
            title={heading}
            actionLabel="View All"
            actionAccessibilityLabel={isAll ? viewAllLabel : undefined}
            onViewAll={() =>
              isAll
                ? router.push('/shop')
                : router.push({
                    pathname: '/shop',
                    params: { category: selected.id, parent: selected.name },
                  })
            }
          />
        </Reveal>

        {loading ? (
          <ScrollView
            accessibilityLabel="Loading subcategories"
            accessibilityState={{ busy: true }}
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}>
            {Array.from({ length: 5 }, (_, index) => (
              <CatalogCircleChip
                key={`skel-${index}`}
                label=" "
                size={circleSize}
                loading
                onPress={() => undefined}
              />
            ))}
          </ScrollView>
        ) : error ? (
          <Pressable
            onPress={retry}
            accessibilityRole="button"
            accessibilityLabel="Retry loading subcategories"
            style={[styles.statusWrap, styles.errorWrap]}>
            <AppIcon name="refresh" color={colors.danger} size={16} />
            <Text style={styles.error}>{error}</Text>
          </Pressable>
        ) : tiles.length === 0 ? (
          <View style={styles.statusWrap}>
            <AppIcon name="orders" color={colors.textSecondary} size={16} />
            <Text style={styles.empty} accessibilityRole="text">
              {isAll
                ? 'No subcategories published yet for this store.'
                : 'No subcategories in this category yet.'}
            </Text>
          </View>
        ) : (
          <ScrollView
            key={selected.id}
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            contentContainerStyle={styles.row}>
            {tiles.map((tile, index) => (
              <Reveal key={tile.id} index={index} offset={14}>
                <CatalogCircleChip
                  label={tile.name}
                  image={tile.image}
                  size={circleSize}
                  pastel={isAll ? 'muted' : 'cream'}
                  onPress={() => openTile(tile)}
                  testID={`home-subcategory-${tile.id}`}
                />
              </Reveal>
            ))}
          </ScrollView>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 14,
    paddingHorizontal: homeLayout.gutter,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.sheet,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    paddingVertical: 16,
    gap: 10,
    ...shadow.soft,
  },
  headerWrap: {
    paddingHorizontal: 14,
  },
  row: {
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingRight: 18,
    paddingTop: 4,
    paddingBottom: 2,
  },
  statusWrap: {
    marginHorizontal: 14,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  errorWrap: {
    backgroundColor: colors.dangerSoft,
  },
  empty: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  error: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
});
