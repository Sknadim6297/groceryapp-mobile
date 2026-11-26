import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radii } from '@/constants/theme';

export type CheckoutStep = 'checkout' | 'payment' | 'confirmed';

type CheckoutStepStripProps = {
  active: CheckoutStep;
};

const CHECKOUT_STEPS: { id: CheckoutStep; label: string }[] = [
  { id: 'checkout', label: 'Checkout' },
  { id: 'payment', label: 'Payment' },
];

const CONFIRM_STEPS: { id: CheckoutStep; label: string }[] = [
  { id: 'checkout', label: 'Checkout' },
  { id: 'payment', label: 'Payment' },
  { id: 'confirmed', label: 'Done' },
];

/** Shared step chrome so Checkout → Payment → confirmation read as one flow. */
export function CheckoutStepStrip({ active }: CheckoutStepStripProps) {
  const steps = active === 'confirmed' ? CONFIRM_STEPS : CHECKOUT_STEPS;
  const activeIndex = Math.max(
    0,
    steps.findIndex((step) => step.id === active),
  );

  return (
    <View
      style={styles.row}
      accessibilityRole="summary"
      accessibilityLabel={`Step ${activeIndex + 1} of ${steps.length}, ${steps[activeIndex]?.label}`}>
      {steps.map((step, index) => {
        const isActive = step.id === active;
        const isDone = index < activeIndex;
        return (
          <View key={step.id} style={styles.stepWrap}>
            {index > 0 ? <View style={[styles.connector, (isActive || isDone) && styles.connectorOn]} /> : null}
            <View style={[styles.pill, isActive && styles.pillOn, isDone && styles.pillDone]}>
              <Text style={[styles.index, (isActive || isDone) && styles.indexOn]}>{index + 1}</Text>
              <Text style={[styles.label, (isActive || isDone) && styles.labelOn]} numberOfLines={1}>
                {step.label}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stepWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  connector: {
    width: 10,
    height: 2,
    marginHorizontal: 2,
    borderRadius: 1,
    backgroundColor: colors.border,
  },
  connectorOn: {
    backgroundColor: colors.primaryDark,
  },
  pill: {
    flex: 1,
    minHeight: 36,
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pillOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryDark,
  },
  pillDone: {
    backgroundColor: colors.softYellow,
    borderColor: colors.borderWarm,
  },
  index: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  indexOn: {
    color: colors.primaryInk,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  labelOn: {
    color: colors.primaryInk,
  },
});
