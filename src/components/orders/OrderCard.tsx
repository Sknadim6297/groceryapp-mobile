import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts } from '@/constants/theme';
import { useCatalogActions } from '@/context/CatalogContext';
import type { CustomerOrder, OrderStatus } from '@/types/order';
import { useAuthSession } from '@/context/AuthSessionContext';
import { canEnterTemporaryUi } from '@/services/temporaryUiLogin';
import { complaintNewHref } from '@/navigation/accountRoutes';
import { formatRupee } from '@/utils/cartBill';
import { isActiveOrder, orderStatusIcon } from '@/utils/orderListing';

const PREVIEW_THUMBS = 4;

type OrderCardProps = {
  order: CustomerOrder;
  /** Kept for callers; card no longer uses accordion expand. */
  expanded?: boolean;
  onToggle?: () => void;
};

/**
 * Blinkit-style My Orders row: status rail (left) + amount / thumbs / actions (right).
 */
export function OrderCard({ order }: OrderCardProps) {
  const { findProduct } = useCatalogActions();
  const { session } = useAuthSession();
  const signedIn = canEnterTemporaryUi(session);
  const active = isActiveOrder(order);
  const cancelled = order.status === 'cancelled';
  const delivered = order.status === 'delivered';
  const previewItems = order.items.slice(0, PREVIEW_THUMBS);
  const extraItems = Math.max(0, order.items.length - PREVIEW_THUMBS);
  const totalLabel = formatOrderTotal(order);
  const statusTitle = orderHeadline(order.status);
  const statusTime = statusTimestamp(order);
  const iconName = orderStatusIcon(order.status);
  const statusColor = cancelled ? colors.danger : colors.text;
  const reason = cancelled ? cancelReasonText(order) : null;

  function openDetails() {
    router.push({ pathname: '/order/[id]', params: { id: order.id } });
  }

  return (
    <View style={styles.card} testID={`order-card-${order.id}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${statusTitle}. ${totalLabel}`}
        onPress={openDetails}
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}>
        <View style={styles.statusRail}>
          <View style={[styles.statusIcon, cancelled && styles.statusIconCancelled]}>
            <AppIcon name={iconName} color={statusColor} size={22} />
          </View>
          <Text style={[styles.statusTitle, { color: statusColor }]} numberOfLines={2}>
            {statusTitle}
          </Text>
          <Text style={styles.statusTime} numberOfLines={2}>
            {statusTime}
          </Text>
        </View>

        <View style={styles.contentPane}>
          <View style={styles.priceRow}>
            <Text style={styles.price}>{totalLabel}</Text>
            {order.offer?.title ? (
              <View style={styles.savedPill}>
                <Text style={styles.savedText} numberOfLines={1}>
                  {order.offer.title}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.thumbs}>
            {previewItems.length === 0 ? (
              <View style={styles.thumbEmpty}>
                <AppIcon name="bag" color={colors.primaryInk} size={14} />
              </View>
            ) : (
              previewItems.map((item, index) => {
                const product = findProduct(item.id);
                return (
                  <View key={`${item.id}-${index}`} style={styles.thumb}>
                    {product ? (
                      <CatalogImage source={product.image} style={styles.thumbImage} contentFit="contain" framed inset={3} />
                    ) : (
                      <Text style={styles.thumbFallback}>{item.name.slice(0, 1).toUpperCase()}</Text>
                    )}
                  </View>
                );
              })
            )}
            {extraItems > 0 ? (
              <View style={[styles.thumb, styles.thumbMore]}>
                <Text style={styles.thumbMoreLabel}>+{extraItems}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.actions}>
            {active ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Track order"
                onPress={() => router.push({ pathname: '/track', params: { id: order.id } })}
                style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                testID={`order-track-${order.id}`}>
                <Text style={styles.actionLabel}>Track</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reorder"
              onPress={() => router.push('/buy-again')}
              style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
              testID={`order-reorder-${order.id}`}>
              <Text style={styles.actionLabel}>Reorder</Text>
            </Pressable>
            {signedIn ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Get help with this order"
                onPress={() => router.push(complaintNewHref({ orderId: order.id }))}
                style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                testID={`order-help-${order.id}`}>
                <Text style={styles.actionLabel}>Help</Text>
              </Pressable>
            ) : null}
            {delivered ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Rate order"
                onPress={() =>
                  router.push({ pathname: '/delivery-review', params: { id: order.id } })
                }
                style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                testID={`order-rate-${order.id}`}>
                <Text style={styles.actionLabel}>Rate</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Pressable>

      {reason ? (
        <View style={styles.reasonBar} accessibilityRole="text">
          <AppIcon name="info" color={colors.white} size={14} />
          <Text style={styles.reasonText} numberOfLines={2}>
            Reason: {reason}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function orderHeadline(status: OrderStatus): string {
  switch (status) {
    case 'cancelled':
      return 'Order cancelled';
    case 'delivered':
      return 'Order delivered';
    case 'out_for_delivery':
      return 'Out for delivery';
    case 'picked_up':
      return 'Order picked up';
    case 'packing':
      return 'Preparing order';
    case 'confirmed':
      return 'Order confirmed';
    case 'placed':
    default:
      return 'Order placed';
  }
}

function statusTimestamp(order: CustomerOrder): string {
  const stamp =
    order.statusAt?.[order.status] ||
    order.statusAt?.delivered ||
    order.statusAt?.cancelled ||
    order.placedAtLabel;
  return stamp?.trim() || '—';
}

function cancelReasonText(order: CustomerOrder): string | null {
  const detail = order.statusDetail?.trim();
  if (detail) {
    return detail;
  }
  if ('cancelReasonIds' in order) {
    const ids = (order as { cancelReasonIds?: string[] }).cancelReasonIds;
    if (ids && ids.length > 0) {
      return ids.join(', ');
    }
  }
  return null;
}

function formatOrderTotal(order: CustomerOrder): string {
  if (typeof order.totalAmount === 'number' && Number.isFinite(order.totalAmount)) {
    return formatRupee(order.totalAmount);
  }
  if ('total' in order && typeof order.total === 'number' && Number.isFinite(order.total)) {
    return formatRupee(order.total);
  }
  return '—';
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.softBackground,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  body: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 148,
  },
  statusRail: {
    width: 112,
    paddingHorizontal: 12,
    paddingVertical: 16,
    justifyContent: 'center',
    gap: 6,
  },
  statusIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    marginBottom: 2,
  },
  statusIconCancelled: {
    backgroundColor: colors.dangerSoft,
  },
  statusTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 17,
  },
  statusTime: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSecondary,
  },
  contentPane: {
    flex: 1,
    minWidth: 0,
    margin: 8,
    marginLeft: 0,
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
    justifyContent: 'space-between',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  price: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.text,
  },
  savedPill: {
    maxWidth: '55%',
    backgroundColor: colors.brightYellow,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  savedText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.text,
  },
  thumbs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.softYellow,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImage: {
    width: 40,
    height: 40,
  },
  thumbFallback: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primaryInk,
  },
  thumbEmpty: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbMore: {
    backgroundColor: colors.ink,
  },
  thumbMoreLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.white,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 18,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  actionLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  reasonBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.ink,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  reasonText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.white,
  },
  pressed: {
    opacity: 0.82,
  },
});
