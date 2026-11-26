import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radii, space } from '@/constants/theme';
import type { OrdersFilterId } from '@/utils/orderListing';

const FILTERS: { id: OrdersFilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'delivered', label: 'Delivered' },
];

type OrdersFilterChipsProps = {
  value: OrdersFilterId;
  onChange: (next: OrdersFilterId) => void;
  counts?: Partial<Record<OrdersFilterId, number>>;
};

export function OrdersFilterChips({ value, onChange, counts }: OrdersFilterChipsProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroll}>
      {FILTERS.map((filter) => {
        const selected = filter.id === value;
        const count = counts?.[filter.id];
        return (
          <Pressable
            key={filter.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={
              typeof count === 'number' ? `${filter.label}, ${count} orders` : filter.label
            }
            onPress={() => onChange(filter.id)}
            style={({ pressed }) => [
              styles.chip,
              selected && styles.chipSelected,
              pressed && styles.pressed,
            ]}
            testID={`orders-filter-${filter.id}`}>
            <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
              {filter.label}
              {typeof count === 'number' ? ` ${count}` : ''}
            </Text>
          </Pressable>
        );
      })}
      <View style={styles.tail} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
  },
  row: {
    gap: space.sm,
    alignItems: 'center',
    paddingVertical: 2,
    paddingRight: space.sm,
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  chipLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  chipLabelSelected: {
    color: colors.white,
  },
  pressed: {
    opacity: 0.82,
  },
  tail: {
    width: 4,
  },
});
