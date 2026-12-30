import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DemoBanner } from '@/components/preview/DemoBanner';
import { TransactionCard } from '@/components/transactions/TransactionCard';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii } from '@/constants/theme';
import {
  DEMO_TRANSACTIONS,
  filterDemoTransactions,
  formatTransactionAmount,
} from '@/data/demoTransactions';
import { fetchCustomerTransactions } from '@/services/transactionsApi';
import type { DemoTransaction, TransactionsFilterId } from '@/types/transactions';

const FILTERS: { id: TransactionsFilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'payments', label: 'Payments' },
  { id: 'refunds', label: 'Refunds' },
];

export default function TransactionsScreen() {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<TransactionsFilterId>('all');
  const [selected, setSelected] = useState<DemoTransaction | null>(null);
  const [loading, setLoading] = useState(!UI_PREVIEW_MODE);
  const [error, setError] = useState<string | null>(null);
  const [remote, setRemote] = useState<DemoTransaction[]>([]);

  useEffect(() => {
    if (UI_PREVIEW_MODE) {
      return;
    }
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void fetchCustomerTransactions(filter, { signal: controller.signal }).then((result) => {
      if (!active || controller.signal.aborted) {
        return;
      }
      if (result.kind === 'ready') {
        setRemote(result.transactions);
        setError(null);
      } else if (result.kind === 'empty') {
        setRemote([]);
        setError(null);
      } else {
        setRemote([]);
        setError(result.message);
      }
      setLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [filter]);

  const visible = useMemo(
    () => (UI_PREVIEW_MODE ? filterDemoTransactions(DEMO_TRANSACTIONS, filter) : remote),
    [filter, remote],
  );

  return (
    <View style={styles.screen} testID="transactions-screen">
      <AppScreenHeader title="Transactions" fallbackHref="/profile" />
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        style={styles.list}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) },
          visible.length === 0 ? styles.grow : null,
        ]}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            {UI_PREVIEW_MODE ? (
              <DemoBanner message="Demo ledger only — no banks, wallets, or live refunds are involved." />
            ) : null}
            <View style={styles.filters}>
              {FILTERS.map((entry) => {
                const active = filter === entry.id;
                return (
                  <Pressable
                    key={entry.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setFilter(entry.id)}
                    style={[styles.chip, active && styles.chipOn]}
                    testID={`transactions-filter-${entry.id}`}>
                    <Text style={[styles.chipLabel, active && styles.chipLabelOn]}>{entry.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {!UI_PREVIEW_MODE && error ? (
              <Text style={styles.errorText} testID="transactions-error">
                {error}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.empty} testID="transactions-loading">
              <ActivityIndicator color={colors.primaryInk} />
              <Text style={styles.emptyBody}>Loading transactions…</Text>
            </View>
          ) : (
            <View style={styles.empty} testID="transactions-empty">
              <View style={styles.emptyIcon}>
                <AppIcon name="history" color={colors.primaryInk} size={28} />
              </View>
              <Text style={styles.emptyTitle}>No transactions yet</Text>
              <Text style={styles.emptyBody}>
                {!UI_PREVIEW_MODE
                  ? filter === 'refunds'
                    ? 'No refund records for this account yet.'
                    : filter === 'payments'
                      ? 'No payment records yet. Place an order to see it here.'
                      : 'Payment entries from your authenticated orders will appear here.'
                  : filter === 'refunds'
                    ? 'No demo refunds in this filter.'
                    : filter === 'payments'
                      ? 'No demo payments in this filter.'
                      : 'Demo payments and refunds will appear here.'}
              </Text>
              {!UI_PREVIEW_MODE ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="View My Orders"
                  onPress={() => router.push('/orders')}
                  style={({ pressed }) => [styles.ordersBtn, pressed && styles.pressed]}>
                  <Text style={styles.ordersBtnLabel}>View My Orders</Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        renderItem={({ item }) => (
          <TransactionCard item={item} onPress={() => setSelected(item)} />
        )}
        showsVerticalScrollIndicator={false}
        testID="transactions-list"
      />

      <Modal visible={selected !== null} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.backdrop} onPress={() => setSelected(null)}>
          <Pressable
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
            onPress={(event) => event.stopPropagation()}>
            {selected ? (
              <>
                <Text style={styles.sheetTitle}>Transaction details</Text>
                {UI_PREVIEW_MODE ? <Text style={styles.demoPill}>Demo record</Text> : null}
                <DetailRow label="Transaction ID" value={selected.id} />
                {selected.orderId ? <DetailRow label="Order ID" value={selected.orderId} /> : null}
                {selected.returnNumber ? <DetailRow label="Return" value={selected.returnNumber} /> : null}
                {selected.refundNumber ? <DetailRow label="Refund" value={selected.refundNumber} /> : null}
                <DetailRow label="Payment method" value={selected.title} />
                <DetailRow label="Amount" value={formatTransactionAmount(selected)} />
                <DetailRow label="Date / time" value={selected.placedAtLabel} />
                <DetailRow label="Status" value={selected.status} />
                <DetailRow label="Type" value={selected.kind} />
                <Text style={styles.note}>{selected.note}</Text>
                {!UI_PREVIEW_MODE && selected.returnNumber ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View return details"
                    onPress={() => {
                      const returnNumber = selected.returnNumber;
                      setSelected(null);
                      router.push({ pathname: '/returns', params: { openReturn: returnNumber } });
                    }}
                    style={({ pressed }) => [styles.ordersBtn, pressed && styles.pressed]}>
                    <Text style={styles.ordersBtnLabel}>View return details</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={() => setSelected(null)}
                  style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
                  testID="transaction-detail-close">
                  <Text style={styles.closeLabel}>Close</Text>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.softBackground,
  },
  list: {
    flex: 1,
  },
  content: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 12,
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  grow: {
    flexGrow: 1,
  },
  headerBlock: {
    gap: 12,
    marginBottom: 14,
  },
  filters: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryDark,
  },
  chipLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  chipLabelOn: {
    fontFamily: fonts.semibold,
    color: colors.text,
  },
  errorText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.danger,
  },
  gap: {
    height: 10,
  },
  empty: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
    gap: 10,
  },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  ordersBtn: {
    marginTop: 6,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ordersBtnLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 10,
  },
  sheetTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  demoPill: {
    alignSelf: 'flex-start',
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.primaryInk,
    backgroundColor: colors.softYellow,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  detailValue: {
    flex: 1,
    textAlign: 'right',
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.text,
  },
  note: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  closeButton: {
    marginTop: 8,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primaryDark,
  },
  closeLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  pressed: {
    opacity: 0.88,
  },
});
