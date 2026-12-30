import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CatalogImage } from '@/components/home/CatalogImage';
import { OrderCancelModal } from '@/components/orders/OrderCancelModal';
import { OrderReturnRefundModal } from '@/components/orders/OrderReturnRefundModal';
import { OrderTimeline } from '@/components/orders/OrderTimeline';
import { OrderSupportSection } from '@/components/support/OrderSupportSection';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { useToast } from '@/components/ui/AppToast';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCatalogActions } from '@/context/CatalogContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { canCancelOrderStatus } from '@/data/orderCancelReasons';
import { canReturnOrderStatus } from '@/data/orderReturnReasons';
import { findPastOrder } from '@/data/pastOrders';
import { profileRoutes } from '@/navigation/profileRoutes';
import { canUseDevelopmentHome, isDevOtpEnabled } from '@/services/devOtp';
import { canEnterTemporaryUi } from '@/services/temporaryUiLogin';
import { fetchOrderDetails, type RemoteOrderSummary } from '@/services/ordersApi';
import {
  createReturnRequest,
  fetchOrderReturnItems,
  fetchReturnReasons,
  stageReturnAttachment,
  type ReturnReasonOption,
  type ReturnableLine,
} from '@/services/returnsApi';
import type { SimulatedOrder } from '@/types/order';
import { formatRupee } from '@/utils/cartBill';
import {
  DEMO_ORDER_CANCEL_TOAST,
  DEMO_ORDER_RETURN_NOTE,
  DEMO_ORDER_RETURN_TOAST,
} from '@/utils/demoOrderActions';
import {
  buildOrderTimeline,
  isActiveOrder,
  orderItemCount,
  orderStatusIcon,
  orderStatusLabel,
  statusPillColors,
} from '@/utils/orderListing';

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default function OrderDetailScreen() {
  const { session, devSession } = useAuthSession();
  return <AccountOrderDetail key={JSON.stringify([session?.mobile, session?.customerId, devSession?.mobile])} />;
}

function AccountOrderDetail() {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { hydrated, session, devSession } = useAuthSession();
  const { findProduct } = useCatalogActions();
  const { findOrder, cancelOrder, requestReturn } = usePreviewSession();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const orderId = firstParam(id)?.trim() ?? '';
  const previewOrder = findOrder(orderId);
  const liveStubOrder = orderId ? findPastOrder(orderId) : null;

  const [remoteOrder, setRemoteOrder] = useState<RemoteOrderSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notFoundMessage, setNotFoundMessage] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  const canQueryLive = Boolean(orderId && !isDevOtpEnabled() && session);
  const customerId = session?.customerId ?? '';
  const mobile = session?.mobile ?? '';

  const loadOrder = useCallback(
    async (options?: { refresh?: boolean }) => {
      if (!canQueryLive) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      if (options?.refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);
      setNotFoundMessage(null);
      try {
        const result = await fetchOrderDetails(orderId, {
          signal: controller.signal,
          owner: { customerId, mobile },
        });
        if (controller.signal.aborted) {
          return;
        }
        if (result.kind === 'ready') {
          setRemoteOrder(result.order);
        } else if (result.kind === 'not-found') {
          setRemoteOrder(null);
          setNotFoundMessage(result.message);
        } else {
          setRemoteOrder(null);
          setErrorMessage(result.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canQueryLive, customerId, mobile, orderId],
  );

  useEffect(() => {
    if (!hydrated || !canQueryLive) {
      return;
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadOrder();
    });
    return () => {
      active = false;
      request.current?.abort();
    };
  }, [canQueryLive, hydrated, loadOrder]);

  // After checkout `replace` → order details, the stack may have nothing to pop.
  // Handle hardware back so Expo does not warn about unhandled GO_BACK.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace('/orders');
      return true;
    });
    return () => sub.remove();
  }, []);

  const order = useMemo<(RemoteOrderSummary | SimulatedOrder) | null>(() => {
    if (remoteOrder && previewOrder) {
      return {
        ...previewOrder,
        ...remoteOrder,
        items: remoteOrder.items.length > 0 ? remoteOrder.items : previewOrder.items,
        addressLine: remoteOrder.addressLine || previewOrder.addressLine,
        addressTitle: remoteOrder.addressTitle || previewOrder.addressTitle,
        totalAmount: remoteOrder.totalAmount ?? previewOrder.totalAmount,
        paymentLabel: remoteOrder.paymentLabel ?? previewOrder.paymentLabel,
      };
    }
    return remoteOrder ?? (previewOrder ?? (liveStubOrder as SimulatedOrder | null));
  }, [liveStubOrder, previewOrder, remoteOrder]);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [returnLines, setReturnLines] = useState<ReturnableLine[]>([]);
  const [returnReasons, setReturnReasons] = useState<ReturnReasonOption[]>([]);
  const [returnEligibleLive, setReturnEligibleLive] = useState(false);
  const canCancel = Boolean(order && canCancelOrderStatus(order.status) && previewOrder && !remoteOrder);
  const canReturnPreview = Boolean(
    order && previewOrder && !remoteOrder && canReturnOrderStatus(order.status, previewOrder.returnRequested),
  );
  const canReturnLive = Boolean(remoteOrder && order?.status === 'delivered' && returnEligibleLive);
  const canReturn = canReturnPreview || canReturnLive;

  useEffect(() => {
    if (!remoteOrder || order?.status !== 'delivered' || UI_PREVIEW_MODE) {
      setReturnEligibleLive(false);
      setReturnLines([]);
      return;
    }
    void fetchOrderReturnItems(remoteOrder.id)
      .then((result) => {
        setReturnEligibleLive(result.eligibility.eligible);
        setReturnLines(result.items);
      })
      .catch(() => {
        setReturnEligibleLive(false);
        setReturnLines([]);
      });
    void fetchReturnReasons().then(setReturnReasons).catch(() => setReturnReasons([]));
  }, [remoteOrder, order?.status]);

  if (!hydrated) {
    return null;
  }

  if (!session && !canUseDevelopmentHome(devSession)) {
    return <Redirect href={profileRoutes.login} />;
  }

  const pill = order ? statusPillColors(order.status) : null;
  const statusIcon = order ? orderStatusIcon(order.status) : 'box';
  const active = order ? isActiveOrder(order) : false;
  const remoteFields = remoteOrder ?? (order as RemoteOrderSummary | null);

  return (
    <View style={styles.screen}>
      <AppScreenHeader title="Order details" fallbackHref="/orders" preferFallback />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 28) }]}
        refreshControl={
          canQueryLive ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadOrder({ refresh: true })}
              tintColor={colors.primaryInk}
            />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}>
        {!order && loading ? (
          <View style={styles.card}>
            <ActivityIndicator color={colors.primaryInk} />
            <Text style={styles.body}>Fetching order details from the store…</Text>
          </View>
        ) : !order ? (
          <View style={styles.card}>
            <Text style={styles.heading}>
              {errorMessage ? 'Could not load order details' : 'Order not available'}
            </Text>
            <Text style={styles.body}>
              {errorMessage
                ? errorMessage
                : notFoundMessage
                  ? notFoundMessage
                  : UI_PREVIEW_MODE
                    ? 'This demo order id was not found in the preview session.'
                    : 'No matching order was returned by GetOrderDetails.'}
            </Text>
            {errorMessage ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Retry loading order details"
                onPress={() => void loadOrder()}
                style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}>
                <Text style={styles.retryLabel}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <>
            {UI_PREVIEW_MODE && previewOrder && !remoteOrder ? <DemoBanner /> : null}
            {errorMessage ? (
              <View style={styles.inlineNotice}>
                <AppIcon name="info" color={colors.primaryInk} size={16} />
                <Text style={styles.inlineNoticeText}>{errorMessage}</Text>
                <Pressable onPress={() => void loadOrder({ refresh: true })} hitSlop={8}>
                  <Text style={styles.inlineRetry}>Retry</Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <View style={[styles.heroIcon, pill ? { backgroundColor: pill.background, borderColor: pill.border } : null]}>
                  <AppIcon name={statusIcon} color={pill?.text ?? colors.primaryInk} size={28} />
                </View>
                <View style={styles.heroCopy}>
                  <Text style={styles.orderIdLabel}>Order ID</Text>
                  <Text style={styles.orderId} numberOfLines={2} selectable>
                    #{order.id}
                  </Text>
                  <Text style={styles.meta}>
                    {order.placedAtLabel && order.placedAtLabel !== 'Date unavailable'
                      ? `Placed on ${order.placedAtLabel}`
                      : 'Placed date pending from store'}
                  </Text>
                </View>
              </View>

              {pill ? (
                <View style={[styles.statusPill, { backgroundColor: pill.background, borderColor: pill.border }]}>
                  <View style={[styles.statusDot, { backgroundColor: pill.text }]} />
                  <Text style={[styles.statusPillLabel, { color: pill.text }]}>
                    {orderStatusLabel[order.status]}
                  </Text>
                </View>
              ) : null}

              {order.statusDetail ? <Text style={styles.statusDetail}>{order.statusDetail}</Text> : null}

              {active && order.eta ? (
                <View style={styles.etaRow}>
                  <View style={styles.etaIcon}>
                    <AppIcon name="clock" color={colors.primaryInk} size={20} />
                  </View>
                  <Text style={styles.etaText}>
                    Arriving in {order.eta.value} {order.eta.unit}
                  </Text>
                </View>
              ) : null}

              <View style={styles.heroStats}>
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatValue}>{orderItemCount(order)}</Text>
                  <Text style={styles.heroStatLabel}>Items</Text>
                </View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatValue}>
                    {typeof order.totalAmount === 'number'
                      ? formatRupee(order.totalAmount)
                      : 'total' in order && typeof order.total === 'number'
                        ? formatRupee(order.total)
                        : '—'}
                  </Text>
                  <Text style={styles.heroStatLabel}>Payable</Text>
                </View>
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.sectionHead}>
                <View style={styles.sectionIcon}>
                  <AppIcon name="basket" color={colors.primaryInk} size={28} />
                </View>
                <View style={styles.sectionCopy}>
                  <Text style={styles.heading}>Items</Text>
                  <Text style={styles.meta}>
                    {orderItemCount(order)} {orderItemCount(order) === 1 ? 'item' : 'items'} in this order
                  </Text>
                </View>
              </View>
              {order.items.length === 0 ? <Text style={styles.body}>No items were included with this order.</Text> : null}
              {order.items.map((item, index) => {
                const product = findProduct(item.id);
                const serverLineTotal =
                  'totalPrice' in item && typeof item.totalPrice === 'number' && Number.isFinite(item.totalPrice)
                    ? item.totalPrice
                    : 'unitPrice' in item && typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice)
                      ? item.unitPrice * item.quantity
                      : null;
                const lineTotal =
                  serverLineTotal ??
                  (product && Number.isFinite(product.price) ? product.price * item.quantity : null);
                return (
                  <Pressable
                    key={`${item.id}-${item.name}-${index}`}
                    accessibilityRole={product ? 'button' : 'text'}
                    accessibilityLabel={product ? `Open ${item.name}` : item.name}
                    disabled={!product}
                    onPress={() => {
                      if (product) {
                        router.push({ pathname: '/product/[id]', params: { id: product.id } });
                      }
                    }}
                    style={({ pressed }) => [
                      styles.line,
                      index > 0 ? styles.lineBorder : null,
                      pressed && product && styles.pressed,
                    ]}>
                    <View style={styles.thumb}>
                      {product ? (
                        <CatalogImage source={product.image} style={styles.thumbImage} contentFit="contain" framed inset={3} />
                      ) : (
                        <Text style={styles.thumbFallback}>{item.name.slice(0, 1).toUpperCase() || '?'}</Text>
                      )}
                    </View>
                    <View style={styles.lineCopy}>
                      <Text style={styles.lineName} numberOfLines={2}>
                        {item.name}
                      </Text>
                      <Text style={styles.meta}>
                        Qty {item.quantity}
                        {item.unit ? ` · ${item.unit}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.linePrice}>
                      {lineTotal != null ? formatRupee(lineTotal) : '—'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.card}>
              <View style={styles.sectionHead}>
                <View style={styles.sectionIcon}>
                  <AppIcon name="stores" color={colors.primaryInk} size={28} />
                </View>
                <View style={styles.sectionCopy}>
                  <Text style={styles.heading}>Delivery address</Text>
                  <Text style={styles.meta}>{order.addressTitle || 'Delivery location'}</Text>
                </View>
              </View>
              <Text style={styles.body}>{order.addressLine || 'Address was not included.'}</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.sectionHead}>
                <View style={styles.sectionIcon}>
                  <AppIcon name="card" color={colors.primaryInk} size={28} />
                </View>
                <View style={styles.sectionCopy}>
                  <Text style={styles.heading}>Bill details</Text>
                  <Text style={styles.meta}>
                    {'paymentLabel' in order && order.paymentLabel
                      ? order.paymentLabel
                      : 'Payment method not published'}
                  </Text>
                </View>
              </View>
              {remoteFields?.subtotal != null ? (
                <View style={styles.subRow}>
                  <Text style={styles.billLabel}>Subtotal</Text>
                  <Text style={styles.billValue}>{formatRupee(remoteFields.subtotal)}</Text>
                </View>
              ) : null}
              {remoteFields?.deliveryCharge != null ? (
                <View style={styles.subRow}>
                  <Text style={styles.billLabel}>Delivery charge</Text>
                  <Text style={styles.billValue}>{formatRupee(remoteFields.deliveryCharge)}</Text>
                </View>
              ) : null}
              {remoteFields?.couponCode ||
              (remoteFields?.discountAmount != null && remoteFields.discountAmount > 0) ? (
                <View style={styles.couponBlock}>
                  <View style={styles.subRow}>
                    <View style={styles.couponLabelRow}>
                      <AppIcon name="coupons" color={colors.primaryInk} size={18} />
                      <Text style={styles.billLabel}>
                        {remoteFields?.couponCode
                          ? `Coupon ${remoteFields.couponCode}`
                          : 'Coupon discount'}
                      </Text>
                    </View>
                    <Text style={styles.savingsValue}>
                      {remoteFields?.discountAmount != null && remoteFields.discountAmount > 0
                        ? `−${formatRupee(remoteFields.discountAmount)}`
                        : '—'}
                    </Text>
                  </View>
                  {remoteFields?.discountAmount != null && remoteFields.discountAmount > 0 ? (
                    <Text style={styles.savingsNote}>
                      You saved {formatRupee(remoteFields.discountAmount)} on this order
                    </Text>
                  ) : null}
                </View>
              ) : null}
              <View style={styles.grandTotal}>
                <Text style={styles.heading}>Payable total</Text>
                <Text style={styles.totalValue}>
                  {typeof order.totalAmount === 'number'
                    ? formatRupee(order.totalAmount)
                    : 'total' in order && typeof order.total === 'number'
                      ? formatRupee(order.total)
                      : '—'}
                </Text>
              </View>
              {UI_PREVIEW_MODE && previewOrder && !remoteOrder ? (
                <Text style={styles.note}>Bill figures are demo display values — not a store receipt.</Text>
              ) : null}
            </View>

            <View style={styles.card}>
              <View style={styles.sectionHead}>
                <View style={styles.sectionIcon}>
                  <AppIcon name="truck" color={colors.primaryInk} size={28} />
                </View>
                <View style={styles.sectionCopy}>
                  <Text style={styles.heading}>Delivery tracking</Text>
                  <Text style={styles.meta}>Follow your order from placed to delivered</Text>
                </View>
              </View>
              <OrderTimeline steps={buildOrderTimeline(order)} />
            </View>

            {canEnterTemporaryUi(session) ? (
              <OrderSupportSection orderId={order.id} compact />
            ) : null}

            {order.status !== 'cancelled' && order.status !== 'delivered' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Track Order"
                onPress={() => router.push({ pathname: '/track', params: { id: order.id } })}
                style={({ pressed }) => [styles.trackButton, pressed && styles.pressed]}>
                <AppIcon name="truck" color={colors.text} size={22} />
                <Text style={styles.trackLabel}>Track Order</Text>
              </Pressable>
            ) : null}

            {canCancel ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel order"
                onPress={() => setCancelOpen(true)}
                style={({ pressed }) => [styles.cancelOutline, pressed && styles.pressed]}
                testID="order-cancel-open">
                <Text style={styles.cancelOutlineLabel}>Cancel Order</Text>
              </Pressable>
            ) : null}

            {order.status === 'delivered' ? (
              <View style={styles.reviewActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Rate delivery"
                  onPress={() => router.push({ pathname: '/delivery-review', params: { id: order.id } })}
                  style={({ pressed }) => [styles.trackButton, styles.reviewActionHalf, pressed && styles.pressed]}>
                  <Text style={styles.trackLabel}>Rate Delivery</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Rate products"
                  onPress={() => router.push({ pathname: '/product-review', params: { id: order.id } })}
                  style={({ pressed }) => [styles.secondaryButton, styles.reviewActionHalf, pressed && styles.pressed]}>
                  <Text style={styles.secondaryLabel}>Rate Products</Text>
                </Pressable>
              </View>
            ) : null}

            {canReturn ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Return and refund"
                onPress={() => setReturnOpen(true)}
                style={({ pressed }) => [styles.returnOutline, pressed && styles.pressed]}
                testID="order-return-open">
                <AppIcon name="returns" color={colors.primaryInk} size={22} />
                <Text style={styles.returnOutlineLabel}>Return & Refund</Text>
              </Pressable>
            ) : null}

            {previewOrder?.returnRequested ? (
              <View style={styles.returnNote}>
                <AppIcon name="check" color={colors.success} size={16} />
                <Text style={styles.returnNoteText}>{DEMO_ORDER_RETURN_NOTE}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {order && canCancel ? (
        <OrderCancelModal
          visible={cancelOpen}
          orderId={order.id}
          submitting={cancelling}
          onClose={() => {
            if (!cancelling) {
              setCancelOpen(false);
            }
          }}
          onConfirm={(reasonIds) => {
            setCancelling(true);
            const ok = cancelOrder(order.id, reasonIds);
            setCancelling(false);
            setCancelOpen(false);
            if (ok) {
              showToast('info', DEMO_ORDER_CANCEL_TOAST);
            } else {
              showToast('error', 'This demo order can no longer be cancelled.');
            }
          }}
        />
      ) : null}

      {order && (canReturn || returnOpen) ? (
        <OrderReturnRefundModal
          visible={returnOpen}
          orderId={order.id}
          items={canReturnLive ? [] : order.items}
          returnLines={canReturnLive ? returnLines : undefined}
          reasons={canReturnLive ? returnReasons : undefined}
          submitting={returning}
          onClose={() => {
            if (!returning) {
              setReturnOpen(false);
            }
          }}
          onConfirm={(payload) => {
            if (canReturnLive && remoteOrder) {
              void (async () => {
                setReturning(true);
                try {
                  const attachmentIds: number[] = [];
                  for (const uri of payload.photoUris) {
                    const uploaded = await stageReturnAttachment(remoteOrder.id, uri);
                    if (!uploaded.ok) throw new Error(uploaded.message);
                    attachmentIds.push(uploaded.attachmentId);
                  }
                  const detail = await createReturnRequest({
                    orderId: remoteOrder.id,
                    lines: payload.lines,
                    reasonSlugs: payload.reasonSlugs,
                    attachmentIds,
                  });
                  setReturnOpen(false);
                  showToast('success', `Return ${detail.returnNumber} submitted.`);
                  router.push('/returns');
                } catch (error) {
                  showToast('error', error instanceof Error ? error.message : 'Could not submit return.');
                } finally {
                  setReturning(false);
                }
              })();
              return;
            }
            setReturning(true);
            const ok = requestReturn(order.id, payload);
            setReturning(false);
            setReturnOpen(false);
            if (ok) {
              showToast('info', DEMO_ORDER_RETURN_TOAST);
            } else {
              showToast('error', 'A return cannot be requested for this demo order.');
            }
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  content: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: space.sm,
    gap: 14,
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  heroCard: {
    backgroundColor: colors.white,
    borderRadius: radii.lg,
    padding: 16,
    gap: 14,
    ...shadow.soft,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.iconBadge,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    paddingTop: 2,
  },
  orderIdLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  orderId: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
    flexShrink: 1,
  },
  statusPill: {
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusPillLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 15,
  },
  statusDetail: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.primaryInk,
  },
  etaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.softYellow,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  etaIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  etaText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  heroStats: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.softBackground,
    borderRadius: radii.md,
    paddingVertical: 14,
  },
  heroStat: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  heroStatDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    backgroundColor: colors.border,
  },
  heroStatValue: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
  },
  heroStatLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.lg,
    padding: 16,
    gap: 12,
    ...shadow.soft,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sectionIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.iconBadge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heading: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 21,
    color: colors.text,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
  },
  meta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  note: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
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
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 6,
    minHeight: 40,
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  lineBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: colors.softYellow,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImage: {
    width: 64,
    height: 64,
  },
  thumbFallback: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.primaryInk,
  },
  lineCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  lineName: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  linePrice: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  subRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  billLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  billValue: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  couponBlock: {
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.softYellow,
  },
  couponLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  savingsValue: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: '#166534',
  },
  savingsNote: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: '#166534',
  },
  grandTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginTop: 2,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  totalValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  trackButton: {
    minHeight: 54,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
    ...shadow.soft,
  },
  trackLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
    textAlign: 'center',
  },
  reviewActions: {
    flexDirection: 'row',
    gap: 10,
  },
  reviewActionHalf: {
    flex: 1,
    paddingHorizontal: 8,
  },
  secondaryButton: {
    minHeight: 54,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.primaryInk,
    textAlign: 'center',
  },
  cancelOutline: {
    minHeight: 54,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.danger,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelOutlineLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.danger,
    textAlign: 'center',
  },
  returnOutline: {
    minHeight: 54,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  returnOutlineLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.primaryInk,
    textAlign: 'center',
  },
  returnNote: {
    borderRadius: radii.md,
    backgroundColor: '#DCFCE7',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#86EFAC',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  returnNoteText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#166534',
  },
  pressed: {
    opacity: 0.8,
  },
});
