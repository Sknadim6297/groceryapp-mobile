import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { colors, fonts } from '@/constants/theme';
import { useCatalog } from '@/context/CatalogContext';
import { findCatalogParent } from '@/data/subcategoryCatalog';
import { findLiveCategoryParent } from '@/utils/liveCatalogMeta';
import { enrichLiveCategoryTreePresentation } from '@/utils/catalogPresentationAssets';

function paramValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

/**
 * Category deep-links land on the Shop split layout (sidebar + product grid),
 * matching the quick-commerce browse structure.
 */
export default function CategoryRedirectScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const parentId = paramValue(id);
  const { liveEnabled, products, remoteCategories, initialLoading } = useCatalog();
  const [redirected, setRedirected] = useState(false);

  const liveParent = useMemo(() => {
    if (!liveEnabled) {
      return undefined;
    }
    const parent = findLiveCategoryParent(products, parentId);
    if (parent) {
      return enrichLiveCategoryTreePresentation([parent])[0];
    }
    const remote = remoteCategories.find((row) => row.id === parentId);
    if (!remote) {
      return undefined;
    }
    return { id: remote.id, name: remote.name, image: remote.image, children: [] as const };
  }, [liveEnabled, parentId, products, remoteCategories]);

  const demoParent = liveEnabled ? undefined : findCatalogParent(parentId);
  const parent = liveParent
    ? { id: liveParent.id, name: liveParent.name }
    : demoParent
      ? { id: demoParent.id, name: demoParent.name }
      : undefined;

  useEffect(() => {
    if (!parent || redirected) {
      return;
    }
    setRedirected(true);
    router.replace({
      pathname: '/shop',
      params: {
        category: parent.id,
        parent: parent.name,
      },
    });
  }, [parent, redirected]);

  if (liveEnabled && initialLoading) {
    return (
      <View style={styles.screen}>
        <AppScreenHeader title="Category" fallbackHref="/home" titleWeight="semibold" />
        <View style={styles.center}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      </View>
    );
  }

  if (!parent) {
    return (
      <View style={styles.screen}>
        <AppScreenHeader title="Category" fallbackHref="/home" titleWeight="semibold" />
        <View style={styles.center}>
          <Text style={styles.title}>Category unavailable</Text>
          <Text style={styles.body}>This category could not be found.</Text>
          <PrimaryButton label="Back to Home" onPress={() => router.replace('/home')} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppScreenHeader title={parent.name} fallbackHref="/home" titleWeight="semibold" />
      <View style={styles.center}>
        <ActivityIndicator color={colors.primaryInk} />
        <Text style={styles.body}>Opening shop…</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
