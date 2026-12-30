import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale, Reveal, RollingValue } from '@/components/ui/Motion';
import { colors, control, fonts, radii, space } from '@/constants/theme';

/** On-screen wait before another code can be requested. */
const RESEND_WAIT_SECONDS = 30;

type OtpResendProps = {
  /** Resolve `false` when no new code was sent, so the customer can retry at once. */
  onPress: () => Promise<boolean>;
  disabled?: boolean;
  sending?: boolean;
};

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}

export function OtpResend({ onPress, disabled = false, sending = false }: OtpResendProps) {
  const [deadline, setDeadline] = useState(() => Date.now() + RESEND_WAIT_SECONDS * 1000);
  const [remaining, setRemaining] = useState(RESEND_WAIT_SECONDS);
  const waiting = remaining > 0;

  useEffect(() => {
    if (!waiting) {
      return;
    }
    const timer = setInterval(() => {
      setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    }, 250);
    return () => clearInterval(timer);
  }, [deadline, waiting]);

  async function resend() {
    const sent = await onPress();
    if (sent) {
      setDeadline(Date.now() + RESEND_WAIT_SECONDS * 1000);
      setRemaining(RESEND_WAIT_SECONDS);
    }
  }

  return (
    <View style={styles.row}>
      <Text maxFontSizeMultiplier={1.25} style={styles.prompt}>
        Didn&apos;t get the code?
      </Text>
      {sending ? (
        <View style={styles.pill} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.primaryInk} />
          <Text maxFontSizeMultiplier={1.2} style={styles.action}>
            Sending…
          </Text>
        </View>
      ) : waiting ? (
        <View
          style={[styles.pill, styles.pillWaiting]}
          accessible
          accessibilityLabel={`Resend OTP available in ${remaining} seconds`}
          testID="otp-resend-countdown">
          <AppIcon name="clock" color={colors.textSecondary} size={14} />
          <Text maxFontSizeMultiplier={1.2} style={styles.waitLabel}>
            Resend in
          </Text>
          <RollingValue value={remaining} label={clock(remaining)} lineHeight={18} style={styles.clock} />
        </View>
      ) : (
        <Reveal offset={4}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Resend OTP"
            accessibilityHint="Request another code"
            accessibilityState={{ disabled }}
            disabled={disabled}
            hitSlop={6}
            onPress={() => void resend()}
            style={[styles.pill, styles.pillReady, disabled && styles.disabled]}
            testID="otp-resend">
            <AppIcon name="refresh" color={colors.primaryInk} size={14} strokeWidth={2.2} />
            <Text maxFontSizeMultiplier={1.2} style={styles.action}>
              Resend OTP
            </Text>
          </PressScale>
        </Reveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: control.chip,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  prompt: {
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  pill: {
    minHeight: control.chip,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    borderRadius: radii.sm,
  },
  pillWaiting: {
    gap: 5,
    backgroundColor: colors.surfaceMuted,
  },
  pillReady: {
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  waitLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  clock: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
    color: colors.text,
  },
  action: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  disabled: {
    opacity: 0.45,
  },
});
