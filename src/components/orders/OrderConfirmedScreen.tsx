import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCustomerProfile } from '@/context/CustomerProfileContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { formatRupee } from '@/utils/cartBill';
import { orderItemCount } from '@/utils/orderListing';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function DetailRow({ icon, label, value }: { icon: AppIconName; label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <AppIcon name={icon} color={colors.primaryInk} size={18} />
      </View>
      <View style={styles.detailCopy}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue} numberOfLines={2}>
          {value}
        </Text>
      </View>
    </View>
  );
}

export function OrderConfirmedScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, homeLayout.maxWidth);

  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const orderId = firstParam(id)?.trim();
  const { findOrder } = usePreviewSession();
  const { profile } = useCustomerProfile();
  const { session } = useAuthSession();

  const order = UI_PREVIEW_MODE && orderId ? findOrder(orderId) : null;
  const customerName = profile?.name?.trim() || session?.name?.trim() || 'there';
  const itemCount = order ? orderItemCount(order) : 0;
  const canTrack = Boolean(order?.id);

  function goHome() {
    try {
      if (typeof router.canDismiss === 'function' && router.canDismiss()) {
        router.dismissAll();
      }
    } catch {
      // Fall through to replace.
    }
    router.replace('/home');
  }

  function trackOrder() {
    if (!order?.id) {
      return;
    }
    router.replace({ pathname: '/track', params: { id: order.id } });
  }

  function viewOrderDetails() {
    if (!order?.id) {
      return;
    }
    router.push({ pathname: '/order/[id]', params: { id: order.id } });
  }

  return (
    <View style={styles.screen} testID="order-confirmed-screen">
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            width: contentWidth,
            paddingTop: Math.max(insets.top, 20) + 8,
            paddingBottom: 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
        bounces={false}>
        {UI_PREVIEW_MODE ? (
          <DemoBanner message="Demo confirmation — this order was not sent to a store." />
        ) : null}

        <View style={styles.hero}>
          <View style={styles.badgeOuter}>
            <View style={styles.badgeInner}>
              <AppIcon name="box" color={colors.primaryInk} size={34} />
            </View>
            <View style={styles.checkBadge}>
              <AppIcon name="check" color={colors.white} size={14} />
            </View>
          </View>
          <Text style={styles.kicker}>Mayapur Bazaar</Text>
          <Text style={styles.title}>{order ? 'Order placed' : 'Order confirmation'}</Text>
          {order ? <Text style={styles.amountHero}>{formatRupee(order.total)}</Text> : null}
          <Text style={styles.subtitle}>
            {order
              ? `Thanks ${customerName}. We’ll keep you updated as your groceries move out.`
              : UI_PREVIEW_MODE
                ? `Hi ${customerName} — place an order from checkout to see confirmation details.`
                : `Hi ${customerName} — verified live orders appear in My Orders after payment verification.`}
          </Text>
        </View>

        <View style={styles.card}>
          {order ? (
            <>
              <View style={styles.sectionHead}>
                <View style={styles.sectionIcon}>
                  <AppIcon name="tag" color={colors.primaryInk} size={18} />
                </View>
                <View style={styles.sectionCopy}>
                  <Text style={styles.cardTitle}>Order summary</Text>
                  <Text style={styles.cardSub}>Confirmation details for this order</Text>
                </View>
              </View>

              <DetailRow icon="tag" label="Order ID" value={`#${order.id}`} />
              <View style={styles.divider} />
              <DetailRow
                icon="box"
                label="Items"
                value={`${itemCount} ${itemCount === 1 ? 'item' : 'items'} · ${formatRupee(order.total)}`}
              />
              {order.paymentLabel ? (
                <>
                  <View style={styles.divider} />
                  <DetailRow icon="card" label="Payment" value={order.paymentLabel} />
                </>
              ) : null}
              {order.addressLine ? (
                <>
                  <View style={styles.divider} />
                  <DetailRow icon="stores" label="Delivering to" value={order.addressLine} />
                </>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="View order details"
                onPress={viewOrderDetails}
                style={({ pressed }) => [styles.detailsLink, pressed && styles.pressed]}>
                <Text style={styles.detailsLinkLabel}>View order details</Text>
                <AppIcon name="chevron" color={colors.primaryInk} size={16} />
              </Pressable>
            </>
          ) : (
            <View style={styles.emptyBlock}>
              <Text style={styles.emptyTitle}>No confirmation loaded</Text>
              <Text style={styles.emptyBody}>
                {!UI_PREVIEW_MODE
                  ? 'Check My Orders for verified server orders.'
                  : orderId
                    ? `Demo order ${orderId} is not in this session.`
                    : 'Open this screen after placing a demo order from Payment.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.replace(UI_PREVIEW_MODE ? '/shop' : '/orders')}
                style={({ pressed }) => [styles.emptyAction, pressed && styles.pressed]}>
                <Text style={styles.emptyActionLabel}>
                  {UI_PREVIEW_MODE ? 'Continue shopping' : 'View My Orders'}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Home"
          onPress={goHome}
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}>
          <Text style={styles.secondaryLabel}>Home</Text>
        </Pressable>
        <View style={styles.primaryWrap}>
          <PrimaryButton
            label={canTrack ? 'Track order' : 'My orders'}
            showArrow
            onPress={canTrack ? trackOrder : () => router.replace('/orders')}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  scroll: {
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    paddingHorizontal: homeLayout.gutter,
    gap: 14,
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  badgeOuter: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  badgeInner: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  checkBadge: {
    position: 'absolute',
    right: 4,
    bottom: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
    textAlign: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 32,
    color: colors.text,
    textAlign: 'center',
  },
  amountHero: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.primaryInk,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 8,
    maxWidth: 360,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 14,
    gap: 10,
    ...shadow.soft,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.iconBadge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  cardSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
  },
  detailIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.softBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  detailLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  detailValue: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: 48,
  },
  detailsLink: {
    marginTop: 2,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  detailsLinkLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  emptyBlock: {
    paddingVertical: 12,
    gap: 8,
    alignItems: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyAction: {
    marginTop: 4,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primaryInk,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 10,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...shadow.soft,
  },
  secondaryBtn: {
    minWidth: 88,
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  secondaryLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  primaryWrap: {
    flex: 1,
    minWidth: 0,
  },
  pressed: {
    opacity: 0.82,
  },
});
