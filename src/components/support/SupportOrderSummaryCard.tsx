import { StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts, radii, space } from '@/constants/theme';
import type { SupportOrderSummary } from '@/types/supportTicket';
import { formatRupee } from '@/utils/cartBill';

function formatPlaced(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function parseAmount(value?: string | null) {
  if (!value) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

type Props = {
  order: SupportOrderSummary;
  compact?: boolean;
};

export function SupportOrderSummaryCard({ order, compact }: Props) {
  const amount = parseAmount(order.totalAmount);
  const placed = formatPlaced(order.createdDate);

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <View style={styles.head}>
        <AppIcon name="bag" color={colors.primaryInk} size={20} />
        <Text style={styles.title} numberOfLines={1}>
          Order {order.orderId}
        </Text>
      </View>
      {placed ? <Text style={styles.meta}>{placed}</Text> : null}
      <Text style={styles.meta} numberOfLines={2}>
        {[order.orderStatus, order.paymentStatus].filter(Boolean).join(' · ') || 'Status updating'}
      </Text>
      {amount != null ? <Text style={styles.amount}>{formatRupee(amount)}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.xs,
  },
  cardCompact: {
    padding: space.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  title: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.text,
  },
  meta: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  amount: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.text,
    marginTop: space.xs,
  },
});