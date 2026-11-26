import type { ImageSource } from 'expo-image';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { CatalogImage } from '@/components/home/CatalogImage';
import { SectionHeader } from '@/components/home/SectionHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { HOME_ALL_CATEGORY } from '@/constants/homeCatalogBrowse';
import { colors, fonts, homeLayout, iconSizes, radii, shadow } from '@/constants/theme';
import { useCatalog } from '@/context/CatalogContext';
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

const ROWS = 2;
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
 * Subcategory discovery strip below the Shop by Category grid.
 * Never repeats main categories — only `/subcategories?category=` children.
 */
export function HomeSubcategoryStrip() {
  const { width } = useWindowDimensions();
  const browse = useOptionalHomeCatalogBrowse();
  const { liveEnabled, loadSubcategories, listShelves, products, remoteCategories } = useCatalog();
  const [rows, setRows] = useState<LiveSubcategoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const selected = browse?.selectedCategory ?? null;
  const isAll = selected?.id === HOME_ALL_CATEGORY.id;
  const content = contentColumnWidth(width);
  const cardWidth = content < 360 ? 92 : content < 420 ? 98 : 104;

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
      try {
        if (isAll) {
          const groups: LiveSubcategoryRecord[][] = [];
          const batchSize = 3;
          for (let offset = 0; offset < liveParents.length; offset += batchSize) {
            if (cancelled) {
              return;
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
            groups.push(...batchResults);
          }
          if (cancelled) {
            return;
          }
          if (browse?.selectedCategory?.id !== HOME_ALL_CATEGORY.id) {
            return;
          }
          const mixed: LiveSubcategoryRecord[] = [];
          const seen = new Set<string>();
          for (const group of groups) {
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
          setRows(mixed);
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

  const columns = useMemo(() => chunkIntoColumns(tiles, ROWS), [tiles]);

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

  const heading = isAll ? 'Explore Our Collection' : selected.name;

  return (
    <View style={styles.section} testID="home-subcategory-strip">
      <View style={styles.headerWrap}>
        <SectionHeader
          title={heading}
          onViewAll={() =>
            isAll
              ? router.push('/shop')
              : router.push({
                  pathname: '/shop',
                  params: { category: selected.id, parent: selected.name },
                })
          }
        />
      </View>

      {loading ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}>
          {Array.from({ length: 4 }, (_, col) => (
            <View key={`skel-col-${col}`} style={[styles.column, { width: cardWidth }]}>
              {Array.from({ length: ROWS }, (_, row) => (
                <View key={`skel-${col}-${row}`} style={styles.skelCard}>
                  <LoadingSkeleton height={cardWidth - 26} borderRadius={10} />
                  <LoadingSkeleton height={12} width="78%" />
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      ) : error ? (
        <Pressable
          onPress={retry}
          accessibilityRole="button"
          accessibilityLabel="Retry loading subcategories"
          style={styles.statusWrap}>
          <Text style={styles.error}>{error}</Text>
        </Pressable>
      ) : tiles.length === 0 ? (
        <View style={styles.statusWrap}>
          <Text style={styles.empty} accessibilityRole="text">
            {isAll
              ? 'No subcategories published yet for this store.'
              : 'No subcategories in this category yet.'}
          </Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          contentContainerStyle={styles.row}>
          {columns.map((column, columnIndex) => (
            <View key={`col-${columnIndex}`} style={[styles.column, { width: cardWidth }]}>
              {column.map((tile) => (
                <SubcategoryCard
                  key={tile.id}
                  tile={tile}
                  onPress={() => openTile(tile)}
                />
              ))}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

type SubcategoryCardProps = {
  tile: GridTile;
  onPress: () => void;
};

const SubcategoryCard = memo(function SubcategoryCard({ tile, onPress }: SubcategoryCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tile.name}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      testID={`home-subcategory-${tile.id}`}>
      <View style={styles.imageFrame}>
        {hasUsableImage(tile.image) ? (
          <CatalogImage
            source={tile.image}
            label={tile.name}
            style={styles.imageFill}
            contentFit="contain"
          />
        ) : (
          <View style={styles.iconFallback}>
            <AppIcon name="orders" color={colors.textSecondary} size={iconSizes.action} />
          </View>
        )}
      </View>
      <Text numberOfLines={2} maxFontSizeMultiplier={1.15} style={styles.cardTitle}>
        {tile.name}
      </Text>
    </Pressable>
  );
});

function chunkIntoColumns<T>(items: T[], rows: number): T[][] {
  if (items.length === 0) {
    return [];
  }
  const columns: T[][] = [];
  for (let i = 0; i < items.length; i += rows) {
    columns.push(items.slice(i, i + rows));
  }
  return columns;
}

function hasUsableImage(source: ImageSource | undefined): boolean {
  if (typeof source === 'number') {
    return true;
  }
  if (
    typeof source === 'object' &&
    source != null &&
    'uri' in source &&
    typeof source.uri === 'string' &&
    source.uri.trim().length > 0
  ) {
    return true;
  }
  return false;
}

const styles = StyleSheet.create({
  section: {
    marginTop: 18,
    gap: 10,
  },
  headerWrap: {
    paddingHorizontal: homeLayout.gutter,
  },
  row: {
    paddingHorizontal: homeLayout.gutter,
    gap: 10,
    paddingBottom: 2,
  },
  column: {
    gap: 10,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.sm + 2,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    padding: 8,
    minHeight: 112,
    justifyContent: 'space-between',
    ...shadow.soft,
  },
  pressed: {
    opacity: 0.86,
    transform: [{ scale: 0.98 }],
  },
  imageFrame: {
    width: '100%',
    aspectRatio: 1.15,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageFill: {
    width: '100%',
    height: '100%',
  },
  iconFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    marginTop: 6,
    minHeight: 28,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text,
    textAlign: 'center',
  },
  skelCard: {
    backgroundColor: colors.white,
    borderRadius: radii.sm + 2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 8,
    minHeight: 112,
    gap: 8,
  },
  statusWrap: {
    paddingHorizontal: homeLayout.gutter,
  },
  empty: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  error: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
});
