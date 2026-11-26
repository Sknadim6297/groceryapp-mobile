import { Redirect, router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CatalogImage } from '@/components/home/CatalogImage';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { useToast } from '@/components/ui/AppToast';
import { CatalogSoftErrorBanner } from '@/components/ui/CatalogSoftErrorBanner';
import { EmptyState } from '@/components/ui/EmptyState';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, shadow } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCatalog } from '@/context/CatalogContext';
import { useCustomerProfile } from '@/context/CustomerProfileContext';
import { useMockCart } from '@/context/MockCartContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { isProductInStock } from '@/data/resolveWishlistProducts';
import { profileRoutes } from '@/navigation/profileRoutes';
import { canUseDevelopmentHome, isDevOtpEnabled } from '@/services/devOtp';
import { fetchCustomerOrderSummary, type RemoteOrderSummary } from '@/services/ordersApi';
import { formatRupee } from '@/utils/cartBill';

/**
 * Buy Again displays real previously ordered items from CustomerOrderSummary when available,
 * priced against the live catalogue. Never invents past purchases from the catalogue.
 */
export default function BuyAgainScreen() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { hydrated, session, devSession } = useAuthSession();
  const { profile } = useCustomerProfile();
  const {
    liveEnabled,
    initialLoading: catalogInitialLoading,
    state: catalogState,
    message: catalogMessage,
    products: catalogProducts,
    refresh: refreshCatalog,
    refreshing: catalogRefreshing,
    findProduct,
  } = useCatalog();
  const { add, quantities, totalCount } = useMockCart();
  const { orders: localOrders } = usePreviewSession();
  const [remoteOrders, setRemoteOrders] = useState<RemoteOrderSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const customerId = session?.customerId?.trim() ?? '';
  const mobile = profile?.mobile?.trim() || session?.mobile?.trim() || '';
  const canQueryLive = Boolean(!isDevOtpEnabled() && (customerId || mobile));

  const loadOrders = useCallback(
    async (options?: { refresh?: boolean; signal?: AbortSignal }) => {
      if (!canQueryLive) {
        setRemoteOrders([]);
        setErrorMessage(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (options?.refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);
      try {
        const result = await fetchCustomerOrderSummary({
          customerId,
          mobile,
          signal: options?.signal,
        });
        if (options?.signal?.aborted) {
          return;
        }
        if (result.kind === 'ready') {
          setRemoteOrders(result.orders);
          setErrorMessage(null);
        } else if (result.kind === 'empty') {
          setRemoteOrders([]);
          setErrorMessage(null);
        } else {
          setRemoteOrders([]);
          setErrorMessage(result.message);
        }
      } finally {
        if (!options?.signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canQueryLive, customerId, mobile],
  );

  useEffect(() => {
    if (!hydrated || !focused || !canQueryLive) {
      return;
    }
    let active = true;
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (active) {
        void loadOrders({ signal: controller.signal });
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [canQueryLive, focused, hydrated, loadOrders]);

  const handleRefresh = useCallback(async () => {
    await Promise.all([
      loadOrders({ refresh: true }),
      liveEnabled ? refreshCatalog() : Promise.resolve(),
    ]);
  }, [liveEnabled, loadOrders, refreshCatalog]);

  const purchasedItems = useMemo(() => {
    const activeRemote = canQueryLive ? remoteOrders : [];
    const sourceOrders =
      activeRemote.length > 0
        ? activeRemote
        : UI_PREVIEW_MODE
          ? localOrders
          : [];
    const seen = new Map<string, { id: string; name: string; unit?: string; count: number }>();
    for (const order of sourceOrders) {
      if (order.status === 'cancelled') {
        continue;
      }
      for (const line of order.items) {
        const key = line.id.trim().toLowerCase();
        if (!key) {
          continue;
        }
        const existing = seen.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          seen.set(key, { id: line.id, name: line.name, unit: line.unit, count: 1 });
        }
      }
    }
    return Array.from(seen.values());
  }, [canQueryLive, localOrders, remoteOrders]);

  if (!hydrated) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }

  if (!session && !canUseDevelopmentHome(devSession)) {
    if (!focused) {
      return null;
    }
    return <Redirect href={profileRoutes.login} />;
  }

  const waitingForInitialData =
    (loading && purchasedItems.length === 0) ||
    (liveEnabled && catalogInitialLoading && purchasedItems.length > 0);

  return (
    <View style={styles.screen}>
      <AppScreenHeader title="Buy Again" fallbackHref="/home" />
      {UI_PREVIEW_MODE ? (
        <View style={styles.bannerPad}>
          <DemoBanner message="Buy Again shows real past purchases when available and never invents purchases." />
        </View>
      ) : null}

      {waitingForInitialData ? (
        <View style={[styles.body, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <ActivityIndicator color={colors.primaryInk} size="large" />
          <Text style={styles.footnote}>Checking your past purchases…</Text>
        </View>
      ) : errorMessage && purchasedItems.length === 0 ? (
        <View style={[styles.body, { paddingBottom: Math.max(insets.bottom, 24) }]} testID="buy-again-error">
          <EmptyState
            title="Could not load past purchases"
            body={errorMessage}
            art={
              <View style={styles.emptyIcon}>
                <AppIcon name="info" color={colors.danger} size={32} />
              </View>
            }
            action={
              <View style={styles.emptyAction}>
                <PrimaryButton
                  label="Retry"
                  accessibilityLabel="Retry loading past purchases"
                  onPress={() => void loadOrders()}
                />
              </View>
            }
          />
        </View>
      ) : purchasedItems.length > 0 ? (
        <>
          <ScrollView
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 24) + (totalCount > 0 ? 76 : 0) },
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing || catalogRefreshing}
                onRefresh={() => void handleRefresh()}
                tintColor={colors.primaryInk}
              />
            }
            showsVerticalScrollIndicator={false}>
            {liveEnabled && catalogMessage && catalogProducts.length > 0 ? (
              <CatalogSoftErrorBanner
                message={catalogMessage}
                onRetry={() => void refreshCatalog()}
                retrying={catalogRefreshing}
              />
            ) : null}
            {liveEnabled && catalogState.status === 'error' && catalogProducts.length === 0 ? (
              <CatalogSoftErrorBanner
                message={catalogMessage || 'Current catalogue prices could not be loaded.'}
                onRetry={() => void refreshCatalog()}
                retrying={catalogRefreshing}
              />
            ) : null}
            {purchasedItems.map((entry) => {
              const product = findProduct(entry.id);
              const canAdd = Boolean(product && isProductInStock(product));
              const inCartQty = product ? (quantities[product.id] ?? 0) : 0;
              const showMrp = Boolean(product?.compareAt && product.compareAt > product.price);
              return (
                <View key={entry.id} style={styles.rowCard} testID={`buy-again-row-${entry.id}`}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={product ? `Open ${product.name}` : entry.name}
                    disabled={!product}
                    onPress={() => {
                      if (product) {
                        router.push({ pathname: '/product/[id]', params: { id: product.id } });
                      }
                    }}
                    style={({ pressed }) => [styles.rowMain, pressed && product && styles.pressed]}>
                    <View style={styles.thumb}>
                      {product ? (
                        <CatalogImage source={product.image} style={styles.thumbImg} contentFit="cover" />
                      ) : (
                        <AppIcon name="bag" color={colors.primaryInk} size={22} />
                      )}
                    </View>
                    <View style={styles.rowCopy}>
                      <Text numberOfLines={2} style={styles.rowTitle}>
                        {product?.name ?? entry.name}
                      </Text>
                      <View style={styles.priceRow}>
                        <Text style={styles.rowPrice}>
                          {product ? formatRupee(product.price) : 'Unavailable'}
                        </Text>
                        {showMrp && product?.compareAt ? (
                          <Text style={styles.rowMrp}>{formatRupee(product.compareAt)}</Text>
                        ) : null}
                        <Text style={styles.rowMeta}>
                          {product?.unit ?? entry.unit ? `· ${product?.unit ?? entry.unit}` : ''}
                        </Text>
                      </View>
                      <Text style={styles.rowSubMeta}>
                        {product
                          ? entry.count > 1
                            ? `Ordered ${entry.count} times · Current price`
                            : 'Ordered previously · Current price'
                          : 'No longer in the current catalogue'}
                      </Text>
                    </View>
                  </Pressable>
                  {product ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={canAdd ? `Add ${product.name} to cart` : `${product.name} out of stock`}
                      disabled={!canAdd}
                      onPress={() => {
                        add(product.id);
                        showToast('success', `${product.name} added to cart.`);
                      }}
                      style={({ pressed }) => [
                        styles.addBtn,
                        !canAdd && styles.addBtnDisabled,
                        pressed && styles.pressed,
                      ]}>
                      <Text style={styles.addBtnLabel}>
                        {!canAdd ? 'Out of stock' : inCartQty > 0 ? `Add (${inCartQty})` : 'Add'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>

          {totalCount > 0 ? (
            <View style={[styles.cartBarWrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`View cart with ${totalCount} items`}
                onPress={() => router.push('/cart')}
                style={({ pressed }) => [styles.cartBar, pressed && styles.pressed]}>
                <Text style={styles.cartBarText}>
                  {totalCount} {totalCount === 1 ? 'item' : 'items'} in cart
                </Text>
                <Text style={styles.cartBarCta}>View Cart</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : (
        <View style={[styles.body, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <EmptyState
            title="No purchase history yet"
            body="Items you buy will appear here once past orders are returned. We never invent past purchases from the catalogue."
            art={
              <View style={styles.emptyIcon}>
                <AppIcon name="refresh" color={colors.primaryInk} size={32} />
              </View>
            }
            action={
              <View style={styles.emptyAction}>
                <PrimaryButton
                  label="Browse shop"
                  accessibilityLabel="Browse shop"
                  onPress={() => router.push('/shop')}
                />
              </View>
            }
          />
          <Text style={styles.footnote}>
            Looking for something you viewed recently? Open Home after browsing products — Recently Viewed is saved on
            this device.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.softBackground },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerPad: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 8,
  },
  body: {
    flex: 1,
    paddingHorizontal: homeLayout.gutter,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  listContent: {
    padding: homeLayout.gutter,
    gap: 10,
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  rowCard: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...shadow.soft,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: colors.softYellow,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: {
    width: 52,
    height: 52,
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  rowPrice: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  rowMrp: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
  rowMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  rowSubMeta: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSecondary,
  },
  addBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnDisabled: {
    backgroundColor: colors.softBackground,
  },
  addBtnLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.text,
  },
  cartBarWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 8,
    backgroundColor: 'rgba(248, 250, 252, 0.96)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  cartBar: {
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...shadow.soft,
  },
  cartBarText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  cartBarCta: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  pressed: {
    opacity: 0.78,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyAction: {
    minWidth: 200,
  },
  footnote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
});
