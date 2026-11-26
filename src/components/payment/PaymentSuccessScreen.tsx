import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { colors, fonts, homeLayout, radii, shadow } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { canUseDevelopmentHome } from '@/services/devOtp';
import { clearPendingPayment } from '@/services/pendingPaymentStore';
import { formatRupee } from '@/utils/cartBill';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function DetailRow({ icon, label, value, selectable }: { icon: AppIconName; label: string; value: string; selectable?: boolean }) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <AppIcon name={icon} color={colors.primaryInk} size={18} />
      </View>
      <View style={styles.detailCopy}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue} selectable={selectable}>
          {value}
        </Text>
      </View>
    </View>
  );
}

export function PaymentSuccessScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, homeLayout.maxWidth);
  const { hydrated, session, devSession } = useAuthSession();
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    amount?: string | string[];
    currency?: string | string[];
    method?: string | string[];
    txnRef?: string | string[];
  }>();

  const orderId = firstParam(params.orderId)?.trim() ?? '';
  const amount = Number(firstParam(params.amount));
  const currency = firstParam(params.currency)?.trim() || 'INR';
  const method = firstParam(params.method)?.trim();
  const txnRef = firstParam(params.txnRef)?.trim();

  useEffect(() => {
    if (orderId) {
      void clearPendingPayment(orderId);
    }
  }, [orderId]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace('/home');
      return true;
    });
    return () => sub.remove();
  }, []);

  if (hydrated && !session && !canUseDevelopmentHome(devSession)) {
    return <Redirect href="/login" />;
  }

  function trackOrder() {
    if (!orderId) {
      return;
    }
    router.replace({ pathname: '/track', params: { id: orderId } });
  }

  function viewOrderDetails() {
    if (!orderId) {
      return;
    }
    router.replace({ pathname: '/order/[id]', params: { id: orderId } });
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            width: contentWidth,
            paddingTop: Math.max(insets.top, 20) + 12,
            paddingBottom: Math.max(insets.bottom, 28),
          },
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.badgeOuter}>
            <View style={styles.badgeInner}>
              <AppIcon name="check" color={colors.primaryInk} size={34} />
            </View>
          </View>
          <Text style={styles.kicker}>Mayapur Bazaar</Text>
          <Text style={styles.title}>Payment successful</Text>
          {Number.isFinite(amount) ? (
            <Text style={styles.amountHero}>
              {formatRupee(amount)}
              {currency !== 'INR' ? ` ${currency}` : ''}
            </Text>
          ) : null}
          <Text style={styles.subtitle}>
            Your order is confirmed. Track delivery live or open full order details anytime.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.sectionHead}>
            <View style={styles.sectionIcon}>
              <AppIcon name="history" color={colors.primaryInk} size={18} />
            </View>
            <View style={styles.sectionCopy}>
              <Text style={styles.cardTitle}>Payment details</Text>
              <Text style={styles.cardSub}>Verified by Mayapur Bazaar</Text>
            </View>
          </View>

          <DetailRow icon="tag" label="Order ID" value={orderId || '—'} selectable />
          {method ? (
            <>
              <View style={styles.divider} />
              <DetailRow icon="card" label="Payment method" value={method} />
            </>
          ) : null}
          {txnRef ? (
            <>
              <View style={styles.divider} />
              <DetailRow icon="link" label="Transaction reference" value={txnRef} selectable />
            </>
          ) : null}
        </View>

        <View style={styles.trackCard}>
          <View style={styles.sectionHead}>
            <View style={styles.sectionIcon}>
              <AppIcon name="truck" color={colors.primaryInk} size={18} />
            </View>
            <View style={styles.sectionCopy}>
              <Text style={styles.cardTitle}>Track your order</Text>
              <Text style={styles.cardSub}>Live status from kitchen to your door</Text>
            </View>
          </View>
          <PrimaryButton label="Track order" showArrow disabled={!orderId} onPress={trackOrder} />
          <Pressable
            accessibilityRole="button"
            disabled={!orderId}
            onPress={viewOrderDetails}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed, !orderId && styles.inactive]}>
            <Text style={styles.secondaryLabel}>View order details</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/home')}
          style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}>
          <Text style={styles.linkLabel}>Continue shopping</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  content: {
    alignSelf: 'center',
    paddingHorizontal: homeLayout.gutter,
    gap: 14,
    flexGrow: 1,
    justifyContent: 'center',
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
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 14,
    gap: 10,
    ...shadow.soft,
  },
  trackCard: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 14,
    gap: 12,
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
  secondary: {
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  linkBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  linkLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  pressed: {
    opacity: 0.8,
  },
  inactive: {
    opacity: 0.5,
  },
});
