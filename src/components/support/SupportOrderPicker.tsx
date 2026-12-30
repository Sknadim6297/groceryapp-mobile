import { useCallback, useEffect, useState } from 'react';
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

import { AppIcon } from '@/components/ui/AppIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { colors, fonts, radii, space } from '@/constants/theme';
import { fetchSupportOrderPickerPage } from '@/services/supportTicketsApi';
import type { SupportOrderPickerItem } from '@/types/supportTicket';
import { formatRupee } from '@/utils/cartBill';

function formatRowDate(iso?: string) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

type Props = {
  visible: boolean;
  selectedOrderId?: string;
  onClose: () => void;
  onSelect: (order: SupportOrderPickerItem) => void;
};

export function SupportOrderPicker({ visible, selectedOrderId, onClose, onSelect }: Props) {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<SupportOrderPickerItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(async (nextPage: number, append: boolean) => {
    if (nextPage === 1) setLoading(true);
    else setLoadingMore(true);
    setError(null);
    const result = await fetchSupportOrderPickerPage(nextPage);
    if (nextPage === 1) setLoading(false);
    else setLoadingMore(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setPage(result.page);
    setHasMore(result.hasMore);
    setItems((prev) => (append ? [...prev, ...result.items] : result.items));
  }, []);

  useEffect(() => {
    if (!visible) return;
    setItems([]);
    setPage(1);
    void loadPage(1, false);
  }, [visible, loadPage]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.toolbar}>
          <Text style={styles.toolbarTitle}>Select order</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close order picker"
            onPress={onClose}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}>
            <AppIcon name="close" color={colors.text} size={22} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.primaryInk} />
          </View>
        ) : error ? (
          <View style={styles.centered}>
            <EmptyState title="Could not load orders" message={error} />
            <Pressable
              accessibilityRole="button"
              onPress={() => void loadPage(1, false)}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}>
              <Text style={styles.retryLabel}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(row) => row.orderId}
            contentContainerStyle={items.length === 0 ? styles.listEmpty : styles.list}
            ListEmptyComponent={
              <EmptyState title="No orders yet" message="Place an order before linking it to a support request." />
            }
            renderItem={({ item }) => {
              const selected = item.orderId === selectedOrderId;
              return (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    onSelect(item);
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    selected && styles.rowSelected,
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.rowMain}>
                    <Text style={styles.rowId}>{item.orderId}</Text>
                    <Text style={styles.rowMeta}>
                      {formatRowDate(item.createdDate)} · {item.orderStatus || '—'}
                    </Text>
                  </View>
                  <Text style={styles.rowAmount}>{formatRupee(item.totalAmount)}</Text>
                  {selected ? <AppIcon name="check" color={colors.primaryInk} size={18} /> : null}
                </Pressable>
              );
            }}
            ListFooterComponent={
              hasMore ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Load more orders"
                  disabled={loadingMore}
                  onPress={() => void loadPage(page + 1, true)}
                  style={({ pressed }) => [styles.moreBtn, pressed && styles.pressed]}>
                  {loadingMore ? (
                    <ActivityIndicator color={colors.primaryInk} />
                  ) : (
                    <Text style={styles.moreLabel}>Load more</Text>
                  )}
                </Pressable>
              ) : null
            }
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  toolbarTitle: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 17,
    color: colors.text,
  },
  closeBtn: {
    padding: space.xs,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    padding: space.lg,
  },
  list: {
    padding: space.md,
    gap: space.sm,
  },
  listEmpty: {
    flexGrow: 1,
    padding: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: space.sm,
  },
  rowSelected: {
    borderColor: colors.primaryInk,
  },
  rowMain: {
    flex: 1,
    gap: 2,
  },
  rowId: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  rowMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
  },
  rowAmount: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  moreBtn: {
    alignItems: 'center',
    paddingVertical: space.md,
  },
  moreLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  retryBtn: {
    marginTop: space.md,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryInk,
  },
  retryLabel: {
    fontFamily: fonts.semibold,
    color: colors.white,
    fontSize: 14,
  },
  pressed: {
    opacity: 0.85,
  },
});