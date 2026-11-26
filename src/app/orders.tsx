import { Redirect, router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OrderCard } from '@/components/orders/OrderCard';
import { OrdersFilterChips } from '@/components/orders/OrdersFilterChips';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCustomerProfile } from '@/context/CustomerProfileContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { profileRoutes } from '@/navigation/profileRoutes';
import { canUseDevelopmentHome, isDevOtpEnabled } from '@/services/devOtp';
import {
  fetchCustomerOrderSummary,
  mergeOrdersForDisplay,
  type RemoteOrderSummary,
} from '@/services/ordersApi';
import { filterOrders, isActiveOrder, type OrdersFilterId } from '@/utils/orderListing';

export default function OrdersScreen() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { hydrated, session, devSession } = useAuthSession();
  const { profile } = useCustomerProfile();
  const { orders: localOrders } = usePreviewSession();
  const [filter, setFilter] = useState<OrdersFilterId>('all');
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
    if (!hydrated || !focused) {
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
  }, [focused, hydrated, loadOrders]);

  const orders = useMemo(
    () => mergeOrdersForDisplay(remoteOrders, localOrders),
    [localOrders, remoteOrders],
  );

  const counts = useMemo(
    () => ({
      all: orders.length,
      active: orders.filter(isActiveOrder).length,
      delivered: orders.filter((order) => order.status === 'delivered').length,
    }),
    [orders],
  );

  const visible = useMemo(() => filterOrders(orders, filter), [filter, orders]);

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

  return (
    <View style={styles.screen}>
      <AppScreenHeader title="My orders" fallbackHref={profileRoutes.profile} />

      <FlatList
        data={visible}
        keyExtractor={(order) => order.id}
        style={styles.list}
        refreshControl={
          canQueryLive ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadOrders({ refresh: true })}
              tintColor={colors.primaryInk}
            />
          ) : undefined
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 28) },
          visible.length === 0 ? styles.listGrow : null,
        ]}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            {UI_PREVIEW_MODE ? (
              <DemoBanner message="Demo orders for UI preview — live server orders also load when signed in." />
            ) : null}

            {errorMessage && orders.length > 0 ? (
              <View style={styles.inlineNotice}>
                <AppIcon name="info" color={colors.primaryInk} size={16} />
                <Text style={styles.inlineNoticeText}>{errorMessage}</Text>
                <Pressable onPress={() => void loadOrders()} hitSlop={8}>
                  <Text style={styles.inlineRetry}>Retry</Text>
                </Pressable>
              </View>
            ) : null}

            <OrdersFilterChips value={filter} onChange={setFilter} counts={counts} />
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.empty}>
              <ActivityIndicator color={colors.primaryInk} size="large" />
              <Text style={styles.emptyBody}>Loading your orders…</Text>
            </View>
          ) : errorMessage ? (
            <ErrorOrdersState message={errorMessage} onRetry={() => void loadOrders()} />
          ) : orders.length === 0 ? (
            <EmptyOrdersState />
          ) : (
            <FilterEmptyState filter={filter} />
          )
        }
        renderItem={({ item }) => <OrderCard order={item} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        showsVerticalScrollIndicator={false}
        testID="orders-list"
      />
    </View>
  );
}

function ErrorOrdersState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.empty} testID="orders-error">
      <View style={styles.emptyIcon}>
        <AppIcon name="info" color={colors.danger} size={24} />
      </View>
      <Text style={styles.emptyTitle}>Couldn’t load orders</Text>
      <Text style={styles.emptyBody}>{message}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Retry loading orders"
        onPress={onRetry}
        style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
        <Text style={styles.primaryLabel}>Retry</Text>
      </Pressable>
    </View>
  );
}

function EmptyOrdersState() {
  return (
    <View style={styles.empty} testID="orders-empty">
      <View style={styles.emptyIcon}>
        <AppIcon name="bag" color={colors.primaryInk} size={26} />
      </View>
      <Text style={styles.emptyTitle}>No orders yet</Text>
      <Text style={styles.emptyBody}>
        {UI_PREVIEW_MODE
          ? 'Orders from checkout will show up here.'
          : 'When you place an order, it will appear in this list.'}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Start Shopping"
        onPress={() => router.push('/shop')}
        style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
        testID="orders-start-shopping">
        <Text style={styles.primaryLabel}>Start shopping</Text>
      </Pressable>
    </View>
  );
}

function FilterEmptyState({ filter }: { filter: OrdersFilterId }) {
  const copy =
    filter === 'active'
      ? 'No active orders right now.'
      : filter === 'delivered'
        ? 'No delivered orders yet.'
        : 'Nothing in this filter.';
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <AppIcon name="box" color={colors.primaryInk} size={24} />
      </View>
      <Text style={styles.emptyTitle}>{copy}</Text>
      <Text style={styles.emptyBody}>Try another filter, or browse the shop.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Browse Shop"
        onPress={() => router.push('/shop')}
        style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
        <Text style={styles.secondaryLabel}>Browse shop</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingTop: space.sm,
    paddingHorizontal: homeLayout.gutter,
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  listGrow: {
    flexGrow: 1,
  },
  headerBlock: {
    gap: space.md,
    marginBottom: space.md,
  },
  inlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: colors.softYellow,
  },
  inlineNoticeText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  inlineRetry: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primaryInk,
  },
  separator: {
    height: 12,
  },
  empty: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 48,
    gap: 8,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 8,
    maxWidth: 280,
  },
  primaryButton: {
    minHeight: 46,
    minWidth: 160,
    paddingHorizontal: 20,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  primaryLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  secondaryButton: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  pressed: {
    opacity: 0.78,
  },
});
