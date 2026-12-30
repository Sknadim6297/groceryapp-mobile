import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { picker } from '@/components/location/pickerTheme';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PressScale, Reveal } from '@/components/ui/Motion';
import { colors, control, fonts, radii, shadow } from '@/constants/theme';
import type { PickerNotice } from '@/utils/locationPickerCopy';

export type PanelNotice = PickerNotice & {
  id: string;
  icon: AppIconName;
  action?: { label: string; onPress: () => void };
  onDismiss?: () => void;
};

type Props = {
  gutter: number;
  title: string;
  address: string;
  /** Short context such as GPS accuracy. */
  meta?: { text: string; positive: boolean } | null;
  /** Replaces the address with a loading placeholder when set. */
  loadingLabel: string | null;
  notice: PanelNotice | null;
  canSet: boolean;
  confirming: boolean;
  onChange: () => void;
  onConfirm: () => void;
};

const TONES = {
  warning: { bg: picker.warnBg, border: '#FED7AA', ink: picker.warnText },
  error: { bg: colors.dangerSoft, border: '#FECACA', ink: '#B91C1C' },
  info: { bg: colors.cream, border: colors.borderWarm, ink: colors.primaryInk },
} as const;

/** Docked address panel with the Set Location action. */
export function LocationPickerPanel({
  gutter,
  title,
  address,
  meta,
  loadingLabel,
  notice,
  canSet,
  confirming,
  onChange,
  onConfirm,
}: Props) {
  const insets = useSafeAreaInsets();
  const enabled = canSet || confirming;

  return (
    <View
      style={[
        styles.panel,
        {
          paddingLeft: gutter + insets.left,
          paddingRight: gutter + insets.right,
          paddingBottom: Math.max(insets.bottom, 12) + (insets.bottom > 0 ? 4 : 0),
        },
      ]}
      testID="location-panel">
      <View style={styles.row}>
        <View style={styles.badge}>
          <AppIcon name="mapPin" color={colors.primaryInk} size={20} />
        </View>
        {loadingLabel ? (
          <View
            style={[styles.copy, styles.loading]}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={loadingLabel}
            testID="location-address-loading">
            <Text numberOfLines={1} style={styles.loadingLabel}>
              {loadingLabel}
            </Text>
            <LoadingSkeleton width="90%" height={12} borderRadius={6} />
            <LoadingSkeleton width="60%" height={12} borderRadius={6} />
          </View>
        ) : (
          <Reveal replayKey={`${title}|${address}`} offset={4} style={styles.copy}>
            <View accessibilityLiveRegion="polite" style={styles.copyInner}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={styles.title} testID="location-locality">
                {title}
              </Text>
              <Text numberOfLines={3} maxFontSizeMultiplier={1.25} style={styles.address} testID="location-address">
                {address}
              </Text>
              {meta ? (
                <Text
                  numberOfLines={1}
                  style={[styles.meta, meta.positive && styles.metaPositive]}
                  testID="location-meta">
                  {meta.text}
                </Text>
              ) : null}
            </View>
          </Reveal>
        )}
        <PressScale
          accessibilityRole="button"
          accessibilityLabel="Change location"
          disabled={confirming}
          hitSlop={6}
          onPress={onChange}
          style={styles.change}
          testID="location-change">
          <Text maxFontSizeMultiplier={1.2} style={styles.changeLabel}>
            Change
          </Text>
        </PressScale>
      </View>

      {notice ? <Notice notice={notice} /> : null}

      <PressScale
        accessibilityRole="button"
        accessibilityLabel="Set Location"
        accessibilityState={{ disabled: !canSet, busy: confirming }}
        disabled={!canSet}
        pressedScale={0.98}
        onPress={onConfirm}
        style={[styles.cta, !enabled && styles.ctaDisabled]}
        testID="set-delivery-location">
        {confirming ? <ActivityIndicator size="small" color={colors.ink} /> : null}
        <Text maxFontSizeMultiplier={1.25} style={[styles.ctaLabel, !enabled && styles.ctaLabelDisabled]}>
          {confirming ? 'Setting location…' : 'Set Location'}
        </Text>
      </PressScale>
    </View>
  );
}

function Notice({ notice }: { notice: PanelNotice }) {
  const tone = TONES[notice.tone];
  return (
    <Reveal offset={6} replayKey={notice.id}>
      <View
        style={[styles.notice, { backgroundColor: tone.bg, borderColor: tone.border }]}
        testID={`location-notice-${notice.id}`}>
        <View style={styles.noticeIcon}>
          <AppIcon name={notice.icon} color={tone.ink} size={16} strokeWidth={2.2} />
        </View>
        <View style={styles.noticeCopy}>
          <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.copyInner}>
            <Text style={[styles.noticeTitle, { color: tone.ink }]}>{notice.title}</Text>
            <Text style={styles.noticeBody}>{notice.body}</Text>
          </View>
          {notice.action ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={notice.action.label}
              hitSlop={8}
              onPress={notice.action.onPress}
              style={({ pressed }) => [styles.noticeAction, pressed && styles.pressed]}
              testID="location-notice-action">
              <Text style={[styles.noticeActionLabel, { color: tone.ink }]}>{notice.action.label}</Text>
            </Pressable>
          ) : null}
        </View>
        {notice.onDismiss ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss message"
            hitSlop={10}
            onPress={notice.onDismiss}
            style={({ pressed }) => [styles.dismiss, pressed && styles.pressed]}
            testID="location-notice-dismiss">
            <AppIcon name="close" color={colors.textSecondary} size={14} strokeWidth={2.2} />
          </Pressable>
        ) : null}
      </View>
    </Reveal>
  );
}

const styles = StyleSheet.create({
  panel: {
    zIndex: 20,
    gap: 12,
    paddingTop: 14,
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
    borderColor: colors.borderWarm,
    ...shadow.fab,
    shadowOffset: { width: 0, height: -4 },
  },
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: radii.sm,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  copyInner: {
    gap: 2,
  },
  loading: {
    gap: 7,
  },
  loadingLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.primaryInk,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.2,
    color: colors.text,
  },
  address: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  meta: {
    marginTop: 2,
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 15,
    color: colors.primaryInk,
  },
  metaPositive: {
    color: '#15803D',
  },
  change: {
    minHeight: control.chip,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  changeLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  noticeIcon: {
    marginTop: 1,
  },
  noticeCopy: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  noticeTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
  },
  noticeBody: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text,
  },
  noticeAction: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  noticeActionLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 13,
    lineHeight: 18,
    textDecorationLine: 'underline',
  },
  dismiss: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cta: {
    minHeight: control.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primary,
  },
  ctaDisabled: {
    backgroundColor: colors.borderSubtle,
    borderColor: colors.border,
  },
  ctaLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
  },
  ctaLabelDisabled: {
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.7,
  },
});
