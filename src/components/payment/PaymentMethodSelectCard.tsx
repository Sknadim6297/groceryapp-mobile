import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CheckoutPaymentMethod } from '@/components/payment/checkoutPaymentMethods';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts, radii } from '@/constants/theme';

type PaymentMethodSelectCardProps = {
  method: CheckoutPaymentMethod;
  selected: boolean;
  onSelect: () => void;
};

export function PaymentMethodSelectCard({ method, selected, onSelect }: PaymentMethodSelectCardProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${method.title}. ${method.subtitle}${method.demoBadge ? `. ${method.demoBadge}` : ''}`}
      onPress={onSelect}
      style={({ pressed }) => [styles.card, selected && styles.cardOn, pressed && styles.pressed]}>
      <View style={[styles.iconPlate, selected && styles.iconPlateOn]}>
        <AppIcon name={method.icon} color={selected ? colors.primaryInk : colors.text} size={20} />
      </View>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{method.title}</Text>
          {method.demoBadge ? (
            <View style={styles.badgePill}>
              <Text style={styles.badge}>{method.demoBadge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.subtitle}>{method.subtitle}</Text>
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? <View style={styles.radioDot} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    backgroundColor: colors.softBackground,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  cardOn: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.softYellow,
  },
  iconPlate: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPlateOn: {
    backgroundColor: colors.primary,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
  },
  badge: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    lineHeight: 14,
    color: colors.primaryInk,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  radioOn: {
    borderColor: colors.primaryDark,
  },
  radioDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primaryDark,
  },
  pressed: {
    opacity: 0.88,
  },
});
