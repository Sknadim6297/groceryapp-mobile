import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { SAVINGS_INK } from '@/components/cart/cartStyles';
import { AppIcon } from '@/components/ui/AppIcon';
import { easeOut, Reveal, springs } from '@/components/ui/Motion';
import { colors, fonts, motion, radii, space } from '@/constants/theme';
import { INDIA_CALLING_CODE } from '@/types/auth';
import { isValidIndiaMobile, sanitizeIndiaMobile } from '@/utils/phoneValidation';

const DIGITS = 10;

type MobileNumberInputProps = {
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  onBlur?: () => void;
  onFocusChange?: (focused: boolean) => void;
  /** Increment to nudge the field after a rejected submit. */
  shakeKey?: number;
  /** Dims the field while a request is in flight. Typing stays possible. */
  busy?: boolean;
};

export function MobileNumberInput({
  value,
  onChange,
  error,
  onBlur,
  onFocusChange,
  shakeKey = 0,
  busy = false,
}: MobileNumberInputProps) {
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const [focused, setFocused] = useState(false);
  const valid = !error && isValidIndiaMobile(value);
  const invalid = Boolean(error);
  const reduced = useReducedMotion();
  const focus = useSharedValue(0);
  const bad = useSharedValue(invalid ? 1 : 0);
  const good = useSharedValue(valid ? 1 : 0);
  const shake = useSharedValue(0);

  useEffect(() => {
    const to = (target: number) =>
      reduced ? target : withTiming(target, { duration: motion.enter, easing: easeOut });
    focus.set(to(focused ? 1 : 0));
    bad.set(to(invalid ? 1 : 0));
    good.set(valid && !reduced ? withSpring(1, springs.pop) : to(valid ? 1 : 0));
  }, [bad, focus, focused, good, invalid, reduced, valid]);

  useEffect(() => {
    if (shakeKey === 0 || reduced) {
      return;
    }
    const step = (x: number) => withTiming(x, { duration: 55 });
    shake.set(withSequence(step(-8), step(7), step(-5), step(3), step(0)));
  }, [reduced, shake, shakeKey]);

  const fieldStyle = useAnimatedStyle(() => {
    const f = focus.get();
    const b = bad.get();
    const g = Math.min(1, Math.max(0, good.get()));
    const borderColor =
      b > 0
        ? interpolateColor(b, [0, 1], [colors.borderWarm, colors.danger])
        : g > 0
          ? interpolateColor(g, [0, 1], [colors.borderWarm, colors.success])
          : interpolateColor(f, [0, 1], [colors.borderWarm, colors.primaryInk]);
    return {
      borderColor,
      backgroundColor: interpolateColor(b, [0, 1], [colors.white, colors.dangerSoft]),
    };
  });
  const ringStyle = useAnimatedStyle(() => ({
    opacity: Math.max(focus.get(), bad.get()),
    backgroundColor: interpolateColor(bad.get(), [0, 1], [colors.softYellow, '#FEE2E2']),
  }));
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const checkStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, good.get())),
    transform: [{ scale: 0.4 + good.get() * 0.6 }],
  }));

  function setFocus(next: boolean) {
    setFocused(next);
    onFocusChange?.(next);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text maxFontSizeMultiplier={1.25} style={styles.label}>
          Mobile number
        </Text>
        {value.length > 0 && !valid ? (
          <Text maxFontSizeMultiplier={1.2} style={styles.count} aria-hidden accessibilityElementsHidden>
            {value.length}/{DIGITS}
          </Text>
        ) : null}
      </View>

      <Animated.View style={[shakeStyle, busy && styles.busy]}>
        <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
        <Animated.View style={[styles.field, fieldStyle]}>
          <Pressable
            accessible={false}
            onPress={() => inputRef.current?.focus()}
            style={styles.country}>
            <IndiaFlag />
            <Text
              maxFontSizeMultiplier={1.25}
              style={styles.code}
              accessibilityLabel={`Country code ${INDIA_CALLING_CODE}`}>
              {INDIA_CALLING_CODE}
            </Text>
          </Pressable>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={(next) => onChange(sanitizeIndiaMobile(next))}
            onFocus={() => setFocus(true)}
            onBlur={() => {
              setFocus(false);
              onBlur?.();
            }}
            placeholder="10-digit number"
            placeholderTextColor="#94A3B8"
            maxFontSizeMultiplier={1.25}
            keyboardType="phone-pad"
            inputMode="numeric"
            maxLength={10}
            autoComplete="tel"
            textContentType="telephoneNumber"
            importantForAutofill="yes"
            autoCorrect={false}
            accessibilityLabel="Mobile number"
            accessibilityHint="10 digit Indian mobile number"
            style={[styles.input, value.length > 0 && styles.inputFilled]}
            cursorColor={colors.primaryInk}
            selectionColor={colors.primaryDark}
            testID="mobile-input"
          />
          <View style={[styles.trailing, !valid && styles.trailingIdle]}>
            {valid ? (
              <Animated.View style={[styles.check, checkStyle]} accessibilityLabel="Valid mobile number">
                <AppIcon name="check" color={colors.white} size={13} strokeWidth={3} />
              </Animated.View>
            ) : null}
          </View>
        </Animated.View>
      </Animated.View>

      {error ? (
        <Reveal offset={-4} replayKey={error} style={styles.helper}>
          <AppIcon name="info" color={colors.danger} size={14} strokeWidth={2.2} />
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.helperText, styles.error]}>
            {error}
          </Text>
        </Reveal>
      ) : (
        <View style={styles.helper}>
          <AppIcon name="shield" color={valid ? SAVINGS_INK : colors.textSecondary} size={14} />
          <Text style={[styles.helperText, valid && styles.helperValid]}>
            {valid ? 'Looks good. You’re ready to continue.' : 'Use a 10-digit Indian mobile number.'}
          </Text>
        </View>
      )}
    </View>
  );
}

function IndiaFlag() {
  return (
    <View accessibilityLabel="India" style={styles.flag}>
      <View style={styles.saffron} />
      <View style={styles.flagWhite}>
        <View style={styles.chakra} />
      </View>
      <View style={styles.green} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: space.sm,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  count: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  busy: {
    opacity: 0.7,
  },
  ring: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    left: -4,
    right: -4,
    borderRadius: radii.md + 4,
  },
  field: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    borderRadius: radii.md,
    borderWidth: 1.5,
  },
  country: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    borderRadius: radii.sm - 1,
    backgroundColor: colors.cream,
  },
  flag: {
    width: 21,
    height: 15,
    borderRadius: 3,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  saffron: {
    flex: 1,
    backgroundColor: '#FF9933',
  },
  flagWhite: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chakra: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#000080',
  },
  green: {
    flex: 1,
    backgroundColor: '#138808',
  },
  code: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  input: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.text,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null),
  },
  inputFilled: {
    fontFamily: fonts.bold,
    letterSpacing: 1,
  },
  trailing: {
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trailingIdle: {
    width: 0,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helper: {
    minHeight: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  helperText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  helperValid: {
    color: SAVINGS_INK,
  },
  error: {
    fontFamily: fonts.semibold,
    color: colors.danger,
  },
});
