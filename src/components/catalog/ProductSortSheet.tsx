import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { PressScale, Reveal } from '@/components/ui/Motion';
import { colors, fonts, radii } from '@/constants/theme';
import type { ProductSortId } from '@/types/productFilters';
import { hapticSelection } from '@/utils/haptics';
import { PRODUCT_SORT_OPTIONS } from '@/utils/productFilters';

type ProductSortSheetProps = {
  visible: boolean;
  selected: ProductSortId;
  onSelect: (id: ProductSortId) => void;
  onClose: () => void;
};

export function ProductSortSheet({ visible, selected, onSelect, onClose }: ProductSortSheetProps) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  return (
    <BottomSheet
      visible={visible}
      title="Sort by"
      name="sort"
      onClose={onClose}
      style={{ maxHeight: Math.round(height * 0.8) }}
      testID="product-sort-sheet"
      closeTestID="product-sort-close">
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) + 4 }]}
        accessibilityRole="radiogroup"
        accessibilityLabel="Sort products">
        {PRODUCT_SORT_OPTIONS.map((option, index) => {
          const active = option.id === selected;
          return (
            <Reveal key={option.id} index={index} offset={8}>
              <PressScale
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                aria-checked={active}
                accessibilityLabel={option.label}
                pressedScale={0.98}
                onPress={() => {
                  void hapticSelection();
                  onSelect(option.id);
                }}
                style={[styles.option, active && styles.optionActive]}
                testID={`product-sort-${option.id}`}>
                <Text style={[styles.label, active && styles.labelActive]}>{option.label}</Text>
                <View style={[styles.radio, active && styles.radioActive]}>
                  {active ? <AppIcon name="check" color={colors.primary} size={13} strokeWidth={3} /> : null}
                </View>
              </PressScale>
            </Reveal>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
  },
  list: {
    gap: 6,
    paddingHorizontal: 16,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  optionActive: {
    backgroundColor: colors.softYellow,
    borderColor: colors.primaryDark,
  },
  label: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  labelActive: {
    fontFamily: fonts.bold,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
});
