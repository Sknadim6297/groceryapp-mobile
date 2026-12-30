import { StyleSheet, Text, View } from 'react-native';

import { cartStyles, SAVINGS_INK } from '@/components/cart/cartStyles';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts, radii } from '@/constants/theme';
import { formatAmount } from '@/utils/cartReview';
import type { DemoCheckoutBill } from '@/utils/demoCheckoutBill';
import { buildOrderBillRows, orderBillTotalSavings } from '@/utils/orderBillPresentation';

export function CartBillDetails({
  bill,
  couponCode,
  previewMode,
  padding,
}: {
  bill: DemoCheckoutBill;
  couponCode: string | null;
  previewMode: boolean;
  padding: number;
}) {
  const savings = orderBillTotalSavings(bill);
  const rows = buildOrderBillRows(bill, { couponCode, previewMode });

  return (
    <View style={[cartStyles.card, styles.card, { padding }]} testID="cart-bill">
      <View style={cartStyles.sectionHead}>
        <View style={cartStyles.sectionIcon}>
          <AppIcon name="transactions" color={colors.primaryInk} size={18} />
        </View>
        <Text accessibilityRole="header" style={[cartStyles.sectionTitle, cartStyles.fill]}>
          Bill details
        </Text>
      </View>

      <View style={styles.rows}>
        {rows.map((row) => (
          <BillRow key={row.id} id={row.id} label={row.label} value={row.value} hint={row.hint} saving={row.saving} />
        ))}
      </View>

      <View
        style={styles.total}
        accessible
        accessibilityLabel={`Total payable ${formatAmount(bill.grandTotal)}`}
        testID="cart-bill-total">
        <Text style={styles.totalLabel}>Total payable</Text>
        <Text style={styles.totalValue}>{formatAmount(bill.grandTotal)}</Text>
      </View>

      {savings > 0 ? (
        <View
          style={styles.savings}
          accessible
          accessibilityLabel={`Total savings ${formatAmount(savings)}`}
          testID="cart-bill-savings">
          <AppIcon name="tag" color={SAVINGS_INK} size={15} strokeWidth={2.2} />
          <Text style={[styles.savingsText, cartStyles.fill]}>Total savings</Text>
          <Text style={styles.savingsText}>{formatAmount(savings)}</Text>
        </View>
      ) : null}

      <Text style={cartStyles.meta}>
        {previewMode
          ? 'Preview prices on this device only.'
          : 'Based on current catalogue prices. Review your order at checkout.'}
      </Text>
    </View>
  );
}

function BillRow({
  id,
  label,
  value,
  hint,
  saving = false,
}: {
  id: string;
  label: string;
  value: string;
  hint?: string;
  saving?: boolean;
}) {
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${label} ${value}${hint ? `, ${hint}` : ''}`}
      testID={`cart-bill-${id}`}>
      <View style={cartStyles.fill}>
        <Text style={styles.label}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Text style={[styles.value, saving && styles.saving]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
  },
  rows: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  label: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  value: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  saving: {
    color: SAVINGS_INK,
  },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  totalLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  totalValue: {
    fontFamily: fonts.extrabold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
  },
  savings: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.sm,
    backgroundColor: colors.successSoft,
  },
  savingsText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: SAVINGS_INK,
  },
});