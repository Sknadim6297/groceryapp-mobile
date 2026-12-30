import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cartStyles, SAVINGS_INK } from '@/components/cart/cartStyles';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { easeOut, PressScale, Reveal, usePulse } from '@/components/ui/Motion';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { colors, control, fonts, motion, radii, space } from '@/constants/theme';
import type { AddressLabel, SavedAddress } from '@/types/savedAddress';
import { hapticSelection } from '@/utils/haptics';
import { formatSavedAddressLines } from '@/utils/savedAddressMapping';
import { displayAddressLabel } from '@/utils/savedAddressValidation';

const labelIcon: Record<AddressLabel, AppIconName> = {
  Home: 'home',
  Work: 'briefcase',
  Other: 'mapPin',
};

function iconFor(address: SavedAddress): AppIconName {
  return labelIcon[address.label] ?? 'mapPin';
}

type SavedAddressCardProps = {
  address: SavedAddress;
  index: number;
  phoneLabel: string;
  selected: boolean;
  busy: boolean;
  /** True while this card is being removed. */
  removing: boolean;
  compact: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onDefault: () => void;
  onDelete: () => void;
};

export function SavedAddressCard({
  address,
  index,
  phoneLabel,
  selected,
  busy,
  removing,
  compact,
  onSelect,
  onEdit,
  onDefault,
  onDelete,
}: SavedAddressCardProps) {
  const title = displayAddressLabel(address);
  const lines = formatSavedAddressLines(address);
  const customOther = address.label === 'Other' && title.toLowerCase() !== 'other';
  const reduced = useReducedMotion();
  const active = useSharedValue(selected ? 1 : 0);
  const leaving = useSharedValue(0);
  const pulse = usePulse(selected, selected);

  useEffect(() => {
    const target = selected ? 1 : 0;
    active.set(reduced ? target : withTiming(target, { duration: motion.expand, easing: easeOut }));
  }, [active, reduced, selected]);

  useEffect(() => {
    const target = removing ? 1 : 0;
    leaving.set(reduced ? target : withTiming(target, { duration: motion.enter, easing: easeOut }));
  }, [leaving, reduced, removing]);

  const cardStyle = useAnimatedStyle(() => {
    const a = active.get();
    const out = leaving.get();
    return {
      backgroundColor: interpolateColor(a, [0, 1], [colors.white, colors.softYellow]),
      borderColor: interpolateColor(a, [0, 1], [colors.borderWarm, colors.primaryDark]),
      opacity: 1 - out * 0.5,
      transform: [{ scale: reduced ? 1 : 1 - out * 0.04 }],
    };
  });
  const iconStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(active.get(), [0, 1], [colors.softYellow, colors.primary]),
    transform: [{ scale: 1 + pulse.get() * 0.1 }],
  }));
  const checkStyle = useAnimatedStyle(() => ({
    opacity: active.get(),
    transform: [{ scale: 0.5 + active.get() * 0.5 + pulse.get() * 0.15 }],
  }));

  const status = [selected ? 'Selected' : null, address.isDefault ? 'Default' : null].filter(Boolean).join(', ');

  return (
    <Reveal index={index} offset={10}>
      <Animated.View style={[cartStyles.card, styles.card, cardStyle]}>
        <PressScale
          accessibilityRole="radio"
          accessibilityLabel={`${title}${status ? `, ${status}` : ''}. ${phoneLabel}. ${lines}`}
          accessibilityHint="Delivers to this address"
          accessibilityState={{ disabled: busy, checked: selected, busy }}
          aria-checked={selected}
          disabled={busy}
          pressedScale={0.985}
          onPress={() => {
            void hapticSelection();
            onSelect();
          }}
          style={[styles.body, compact && styles.bodyCompact]}
          testID={`address-row-${address.id}`}>
          <Animated.View style={[styles.icon, iconStyle]}>
            <AppIcon name={iconFor(address)} color={selected ? colors.ink : colors.primaryInk} size={20} />
          </Animated.View>

          <View style={styles.copy}>
            <View style={styles.titleRow}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.title}>
                {title}
              </Text>
              {customOther ? (
                <View style={styles.tag}>
                  <Text maxFontSizeMultiplier={1.2} style={styles.tagLabel}>
                    Other
                  </Text>
                </View>
              ) : null}
              {address.isDefault ? (
                <View style={[styles.tag, styles.tagDefault]}>
                  <Text maxFontSizeMultiplier={1.2} style={[styles.tagLabel, styles.tagDefaultLabel]}>
                    Default
                  </Text>
                </View>
              ) : null}
            </View>
            <Text numberOfLines={3} maxFontSizeMultiplier={1.3} style={styles.lines}>
              {lines}
            </Text>
            <View style={styles.phoneRow}>
              <AppIcon name="phone" color={colors.textSecondary} size={12} />
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.phone}>
                {phoneLabel}
              </Text>
            </View>
            {selected ? (
              <Reveal offset={4}>
                <Text maxFontSizeMultiplier={1.3} style={styles.selectedLabel}>
                  Delivering here
                </Text>
              </Reveal>
            ) : null}
          </View>

          <View style={styles.radio}>
            {busy ? (
              <ActivityIndicator size="small" color={colors.primaryInk} />
            ) : (
              <Animated.View style={[styles.radioFill, checkStyle]}>
                <AppIcon name="check" color={colors.primary} size={13} strokeWidth={3} />
              </Animated.View>
            )}
          </View>
        </PressScale>

        <View style={[styles.actions, selected && styles.actionsSelected]}>
          {!address.isDefault ? (
            <CardAction
              icon="star"
              label="Set default"
              accessibilityLabel={`Set ${title} as default`}
              color={colors.primaryInk}
              disabled={busy}
              onPress={onDefault}
            />
          ) : null}
          <View style={styles.spacer} />
          <CardAction
            icon="pencil"
            label="Edit"
            accessibilityLabel={`Edit ${title}`}
            color={colors.text}
            disabled={busy}
            onPress={onEdit}
          />
          <CardAction
            icon="trash"
            label="Delete"
            accessibilityLabel={`Delete ${title}`}
            color={colors.danger}
            disabled={busy}
            onPress={onDelete}
          />
        </View>
      </Animated.View>
    </Reveal>
  );
}

function CardAction({
  icon,
  label,
  accessibilityLabel,
  color,
  disabled,
  onPress,
}: {
  icon: AppIconName;
  label: string;
  accessibilityLabel: string;
  color: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      pressedScale={0.94}
      onPress={onPress}
      style={styles.action}>
      <View style={[styles.actionInner, disabled && styles.actionDisabled]}>
        <AppIcon name={icon} color={color} size={15} strokeWidth={2} />
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.actionLabel, { color }]}>
          {label}
        </Text>
      </View>
    </PressScale>
  );
}

export function AddAddressButton({ onPress, testID }: { onPress: () => void; testID?: string }) {
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel="Add New Address"
      pressedScale={0.98}
      onPress={() => {
        void hapticSelection();
        onPress();
      }}
      style={styles.add}
      testID={testID}>
      <View style={styles.addIcon}>
        <AppIcon name="plus" color={colors.primary} size={15} strokeWidth={2.6} />
      </View>
      <Text maxFontSizeMultiplier={1.25} style={styles.addLabel}>
        Add New Address
      </Text>
    </PressScale>
  );
}

export function AddressNotice({
  message,
  tone,
  onRetry,
}: {
  message: string;
  tone: 'success' | 'error' | 'info';
  onRetry?: () => void;
}) {
  const ink = tone === 'success' ? SAVINGS_INK : tone === 'error' ? colors.danger : colors.primaryInk;
  return (
    <Reveal offset={-6} replayKey={message}>
      <View
        style={[styles.notice, tone === 'success' && styles.noticeSuccess, tone === 'error' && styles.noticeError]}
        accessibilityLiveRegion="polite">
        <AppIcon name={tone === 'success' ? 'check' : 'info'} color={ink} size={16} strokeWidth={2.2} />
        <Text accessibilityRole="text" style={[styles.noticeText, { color: ink }]}>
          {message}
        </Text>
        {onRetry ? (
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Retry loading saved addresses"
            onPress={onRetry}
            hitSlop={8}
            style={styles.retry}>
            <Text style={styles.retryLabel}>Retry</Text>
          </PressScale>
        ) : null}
      </View>
    </Reveal>
  );
}

export function SavedAddressSkeleton() {
  return (
    <View style={styles.skeletonList} accessible accessibilityRole="progressbar" accessibilityLabel="Loading addresses">
      {[0, 1, 2].map((row) => (
        <View key={row} style={[cartStyles.card, styles.skeleton]}>
          <LoadingSkeleton width={40} height={40} borderRadius={radii.sm} />
          <View style={styles.skeletonCopy}>
            <LoadingSkeleton width="35%" height={15} borderRadius={6} />
            <LoadingSkeleton width="95%" height={12} borderRadius={6} />
            <LoadingSkeleton width="70%" height={12} borderRadius={6} />
            <LoadingSkeleton width="45%" height={12} borderRadius={6} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function DeleteAddressSheet({
  address,
  onCancel,
  onConfirm,
}: {
  address: SavedAddress | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <BottomSheet
      visible={address !== null}
      title="Delete address?"
      subtitle="It will be removed from your list."
      name="delete confirmation"
      onClose={onCancel}
      testID="address-delete-sheet">
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 4 }]}>
        {address ? (
          <View style={styles.preview}>
            <View style={[styles.icon, styles.previewIcon]}>
              <AppIcon name={iconFor(address)} color={colors.danger} size={20} />
            </View>
            <View style={styles.copy}>
              <Text numberOfLines={1} style={styles.title}>
                {displayAddressLabel(address)}
              </Text>
              <Text numberOfLines={4} style={styles.lines}>
                {formatSavedAddressLines(address)}
              </Text>
            </View>
          </View>
        ) : null}
        <View style={styles.sheetActions}>
          <View style={styles.sheetSlot}>
            <SecondaryButton label="Cancel" onPress={onCancel} />
          </View>
          <View style={styles.sheetSlot}>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Delete address"
              pressedScale={0.98}
              onPress={onConfirm}
              style={styles.confirmDelete}>
              <AppIcon name="trash" color={colors.white} size={16} strokeWidth={2.2} />
              <Text style={styles.confirmDeleteLabel}>Delete</Text>
            </PressScale>
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1.5,
  },
  body: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    padding: 14,
  },
  bodyCompact: {
    gap: 10,
    padding: space.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
    rowGap: 4,
  },
  title: {
    flexShrink: 1,
    fontFamily: fonts.extrabold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
    color: colors.text,
  },
  tag: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radii.pill,
    backgroundColor: colors.borderSubtle,
  },
  tagLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 15,
    color: colors.textSecondary,
  },
  tagDefault: {
    backgroundColor: colors.ink,
  },
  tagDefaultLabel: {
    color: colors.primary,
  },
  lines: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  phone: {
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  selectedLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioFill: {
    position: 'absolute',
    top: -1.5,
    left: -1.5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  actionsSelected: {
    borderTopColor: colors.brightYellow,
  },
  spacer: {
    flexGrow: 1,
  },
  action: {
    minHeight: control.touch,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  actionInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionDisabled: {
    opacity: 0.45,
  },
  actionLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
  },
  add: {
    minHeight: control.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: space.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primary,
  },
  addIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.brightYellow,
    backgroundColor: colors.softYellow,
  },
  noticeSuccess: {
    backgroundColor: colors.successSoft,
    borderColor: '#BBF7D0',
  },
  noticeError: {
    backgroundColor: colors.dangerSoft,
    borderColor: '#FECACA',
  },
  noticeText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  retry: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.xs,
    backgroundColor: colors.ink,
  },
  retryLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primary,
  },
  skeletonList: {
    gap: space.md,
    paddingTop: space.lg,
  },
  skeleton: {
    flexDirection: 'row',
    gap: space.md,
    padding: 14,
  },
  skeletonCopy: {
    flex: 1,
    gap: 10,
  },
  sheet: {
    gap: space.lg,
    paddingHorizontal: 18,
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surfaceMuted,
  },
  previewIcon: {
    backgroundColor: '#FEE2E2',
  },
  sheetActions: {
    flexDirection: 'row',
    gap: space.md,
  },
  sheetSlot: {
    flex: 1,
  },
  confirmDelete: {
    minHeight: control.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radii.md,
    backgroundColor: colors.danger,
  },
  confirmDeleteLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.white,
  },
});
