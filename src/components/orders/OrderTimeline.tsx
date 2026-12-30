import { StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { colors, fonts, radii, space } from '@/constants/theme';
import type { OrderTimelineStep, OrderTimelineStepId } from '@/utils/orderListing';

type OrderTimelineProps = {
  steps: readonly OrderTimelineStep[];
};

const STEP_ICONS: Record<OrderTimelineStepId, AppIconName> = {
  placed: 'orders',
  confirmed: 'check',
  shipped: 'truck',
  delivered: 'bag',
};

export function OrderTimeline({ steps }: OrderTimelineProps) {
  return (
    <View style={styles.wrap} accessibilityRole="summary">
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        const done = step.state === 'done';
        const current = step.state === 'current';
        const cancelled = step.state === 'cancelled';
        const pending = step.state === 'pending';
        const iconName: AppIconName = cancelled ? 'close' : STEP_ICONS[step.id] ?? 'orders';
        const iconColor = cancelled
          ? colors.danger
          : done || current
            ? colors.primaryInk
            : colors.textSecondary;

        return (
          <View key={step.id} style={styles.row}>
            <View style={styles.rail}>
              <View
                style={[
                  styles.iconBadge,
                  done && styles.iconBadgeDone,
                  current && styles.iconBadgeCurrent,
                  cancelled && styles.iconBadgeCancelled,
                  pending && styles.iconBadgePending,
                ]}>
                <AppIcon name={iconName} color={iconColor} size={22} />
              </View>
              {!last ? (
                <View
                  style={[
                    styles.connector,
                    (done || current) && !cancelled ? styles.connectorActive : styles.connectorMuted,
                  ]}
                />
              ) : null}
            </View>
            <View style={[styles.copy, last && styles.copyLast]}>
              <View style={styles.copyMain}>
                <Text
                  style={[
                    styles.label,
                    pending && styles.labelPending,
                    cancelled && styles.labelCancelled,
                    current && styles.labelCurrent,
                  ]}
                  numberOfLines={2}>
                  {step.label}
                </Text>
                {current ? (
                  <View style={styles.nowPill}>
                    <Text style={styles.nowLabel}>Now</Text>
                  </View>
                ) : null}
              </View>
              {step.at ? (
                <Text style={styles.at} numberOfLines={2}>
                  {step.at}
                </Text>
              ) : (
                <Text style={styles.atMuted}>{pending ? 'Pending' : cancelled ? '—' : '—'}</Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingTop: 4,
    paddingBottom: 2,
  },
  row: {
    flexDirection: 'row',
    minHeight: 56,
  },
  rail: {
    width: 56,
    alignItems: 'center',
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  iconBadgeDone: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.softYellow,
  },
  iconBadgeCurrent: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.primary,
  },
  iconBadgeCancelled: {
    borderColor: '#FECACA',
    backgroundColor: '#FEE2E2',
  },
  iconBadgePending: {
    borderColor: '#E5E7EB',
    backgroundColor: '#F8FAFC',
  },
  connector: {
    width: 2,
    flex: 1,
    marginVertical: 4,
    borderRadius: 1,
  },
  connectorActive: {
    backgroundColor: colors.primaryDark,
  },
  connectorMuted: {
    backgroundColor: '#E5E7EB',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    paddingLeft: space.sm,
    paddingBottom: 18,
    justifyContent: 'center',
    gap: 4,
  },
  copyLast: {
    paddingBottom: 4,
  },
  copyMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  labelCurrent: {
    fontFamily: fonts.bold,
  },
  labelPending: {
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  labelCancelled: {
    color: colors.danger,
  },
  nowPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.softYellow,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryDark,
  },
  nowLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.primaryInk,
  },
  at: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  atMuted: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#94A3B8',
  },
});
