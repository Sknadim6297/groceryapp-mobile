import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { SupportOrderSummaryCard } from '@/components/support/SupportOrderSummaryCard';
import { AppIcon } from '@/components/ui/AppIcon';
import { SupportStatusBadge } from '@/components/support/SupportStatusBadge';
import { colors, fonts, radii, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { canEnterTemporaryUi } from '@/services/temporaryUiLogin';
import { complaintDetailsHref, complaintNewHref } from '@/navigation/accountRoutes';
import { fetchSupportTicketsForOrder } from '@/services/supportTicketsApi';
import type { SupportOrderSummary, SupportTicketSummary } from '@/types/supportTicket';

type Props = {
  orderId: string;
  orderSummary?: SupportOrderSummary | null;
  compact?: boolean;
};

export function OrderSupportSection({ orderId, orderSummary, compact }: Props) {
  const { session } = useAuthSession();
  const signedIn = canEnterTemporaryUi(session);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<SupportTicketSummary[]>([]);
  const [activeTicketNumber, setActiveTicketNumber] = useState<string | null>(null);
  const [order, setOrder] = useState<SupportOrderSummary | null>(orderSummary ?? null);

  useEffect(() => {
    if (!signedIn || !orderId) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      const result = await fetchSupportTicketsForOrder(orderId);
      if (cancelled) return;
      setLoading(false);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setItems(result.items);
      setActiveTicketNumber(result.activeTicketNumber);
      if (result.order) setOrder(result.order);
    })();
    return () => {
      cancelled = true;
    };
  }, [orderId, signedIn]);

  if (!signedIn) return null;

  const hasActive = Boolean(activeTicketNumber);

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <View style={styles.head}>
        <AppIcon name="help" color={colors.primaryInk} size={22} />
        <Text style={styles.title}>Help with this order</Text>
      </View>

      {order ? <SupportOrderSummaryCard order={order} compact /> : null}

      {loading ? (
        <ActivityIndicator color={colors.primaryInk} style={styles.spinner} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : items.length > 0 ? (
        <View style={styles.ticketList}>
          <Text style={styles.sub}>Your support requests</Text>
          {items.slice(0, 3).map((ticket) => (
            <Pressable
              key={ticket.ticketNumber}
              accessibilityRole="button"
              onPress={() => router.push(complaintDetailsHref(ticket.ticketNumber))}
              style={({ pressed }) => [styles.ticketRow, pressed && styles.pressed]}>
              <View style={styles.ticketCopy}>
                <Text style={styles.ticketNumber}>{ticket.ticketNumber}</Text>
                <Text style={styles.ticketSubject} numberOfLines={1}>
                  {ticket.subject}
                </Text>
              </View>
              <SupportStatusBadge status={ticket.status} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {hasActive ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View open support request"
          onPress={() => router.push(complaintDetailsHref(activeTicketNumber!))}
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}>
          <Text style={styles.primaryLabel}>View open request</Text>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Report an issue or get help"
          onPress={() => router.push(complaintNewHref({ orderId }))}
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          testID="order-report-issue">
          <AppIcon name="chat" color={colors.white} size={18} />
          <Text style={styles.primaryLabel}>Report an issue / Get help</Text>
        </Pressable>
      )}

      {hasActive ? (
        <Text style={styles.hint}>You already have an open request for this order.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.md,
  },
  cardCompact: {
    padding: space.sm,
    gap: space.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.text,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: space.xs,
  },
  spinner: {
    alignSelf: 'flex-start',
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.danger,
  },
  ticketList: {
    gap: space.xs,
  },
  ticketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xs,
  },
  ticketCopy: {
    flex: 1,
    gap: 2,
  },
  ticketNumber: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.text,
  },
  ticketSubject: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    backgroundColor: colors.primaryInk,
    borderRadius: radii.pill,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
  },
  primaryLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.white,
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.88,
  },
});