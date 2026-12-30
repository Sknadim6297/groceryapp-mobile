import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { easeOut, springs } from '@/components/ui/Motion';
import { colors, fonts, radii } from '@/constants/theme';
import { OTP_LENGTH } from '@/types/auth';

type OtpInputProps = {
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  /** When false, digits stay visible but typing is blocked (e.g. while verifying). */
  editable?: boolean;
  compact?: boolean;
  onFocusChange?: (focused: boolean) => void;
  /** Pauses infinite box/caret loops when the screen is not focused. */
  motionActive?: boolean;
};

export function OtpInput({
  value,
  onChange,
  invalid = false,
  editable = true,
  compact = false,
  onFocusChange,
  motionActive = true,
}: OtpInputProps) {
  const inputRef = useRef<{ focus: () => void } | null>(null);
  const [focused, setFocused] = useState(false);
  const activeIndex = Math.min(value.length, OTP_LENGTH - 1);
  const reduced = useReducedMotion();
  const shake = useSharedValue(0);

  useEffect(() => {
    if (!invalid || reduced) {
      return;
    }
    const step = (x: number) => withTiming(x, { duration: 55 });
    shake.set(withSequence(step(-8), step(7), step(-5), step(3), step(0)));
  }, [invalid, reduced, shake]);

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));

  function setFocus(next: boolean) {
    setFocused(next);
    onFocusChange?.(next);
  }

  return (
    <Pressable
      accessible={false}
      onPressIn={() => {
        if (editable) {
          inputRef.current?.focus();
        }
      }}
      style={styles.wrap}>
      <Animated.View
        pointerEvents="none"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.boxes, compact && styles.boxesCompact, shakeStyle]}>
        {Array.from({ length: OTP_LENGTH }, (_, index) => (
          <OtpBox
            key={index}
            index={index}
            digit={value[index] ?? ''}
            active={focused && editable && index === activeIndex}
            next={!focused && editable && index === value.length}
            invalid={invalid}
            busy={!editable}
            compact={compact}
            motionActive={motionActive}
          />
        ))}
      </Animated.View>
      <TextInput
        ref={(node) => {
          inputRef.current = node;
        }}
        value={value}
        onChangeText={(next) => {
          if (!editable) {
            return;
          }
          onChange(next.replace(/\D/g, '').slice(0, OTP_LENGTH));
        }}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        autoFocus
        editable={editable}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={OTP_LENGTH}
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        importantForAutofill="yes"
        autoCorrect={false}
        spellCheck={false}
        caretHidden
        contextMenuHidden={false}
        accessibilityLabel={`${OTP_LENGTH} digit verification code`}
        style={styles.input}
        cursorColor="transparent"
        selectionColor="transparent"
        testID="otp-input"
      />
    </Pressable>
  );
}

function OtpBox({
  index,
  digit,
  active,
  next,
  invalid,
  busy,
  compact,
  motionActive,
}: {
  index: number;
  digit: string;
  active: boolean;
  /** Marks where the next digit goes while the field is not focused. */
  next: boolean;
  invalid: boolean;
  busy: boolean;
  compact: boolean;
  motionActive: boolean;
}) {
  const reduced = useReducedMotion();
  const filled = digit.length > 0;
  const focus = useSharedValue(0);
  const fill = useSharedValue(filled ? 1 : 0);
  const pop = useSharedValue(1);
  const wave = useSharedValue(0);

  useEffect(() => {
    const to = (target: number) => (reduced ? target : withTiming(target, { duration: 180, easing: easeOut }));
    focus.set(to(active ? 1 : 0));
    fill.set(to(filled ? 1 : 0));
  }, [active, fill, filled, focus, reduced]);

  useEffect(() => {
    if (!digit || reduced) {
      pop.set(1);
      return;
    }
    pop.set(0);
    pop.set(withSpring(1, springs.pop));
  }, [digit, pop, reduced]);

  useEffect(() => {
    if (!busy || !motionActive || reduced) {
      cancelAnimation(wave);
      wave.set(0);
      return;
    }
    const ease = { duration: 420, easing: Easing.inOut(Easing.sin) };
    wave.set(withDelay(index * 90, withRepeat(withSequence(withTiming(1, ease), withTiming(0, ease)), -1)));
    return () => cancelAnimation(wave);
  }, [busy, index, motionActive, reduced, wave]);

  const boxStyle = useAnimatedStyle(() => {
    const f = focus.get();
    const d = fill.get();
    const w = wave.get();
    const transform = [{ translateY: -3 * w }, { scale: 0.96 + pop.get() * 0.04 }];
    if (invalid) {
      return { borderColor: colors.danger as string, backgroundColor: colors.dangerSoft as string, transform };
    }
    return {
      borderColor:
        f > 0
          ? interpolateColor(f, [0, 1], [d > 0.5 ? colors.primaryDark : colors.borderWarm, colors.primaryInk])
          : interpolateColor(Math.max(d, w), [0, 1], [colors.borderWarm, colors.primaryDark]),
      backgroundColor: next
        ? (colors.softYellow as string)
        : interpolateColor(Math.max(d, w), [0, 1], [colors.white, colors.cream]),
      transform,
    };
  });
  const ringStyle = useAnimatedStyle(() => ({ opacity: invalid ? 0 : focus.get() }));
  const digitStyle = useAnimatedStyle(() => {
    const p = pop.get();
    return { opacity: Math.min(1, p * 1.5), transform: [{ translateY: (1 - p) * 10 }, { scale: 0.7 + p * 0.3 }] };
  });

  return (
    <View style={styles.slot}>
      <Animated.View style={[styles.ring, compact && styles.ringCompact, ringStyle]} />
      <Animated.View style={[styles.box, compact && styles.boxCompact, boxStyle]}>
        {filled ? (
          <Animated.View style={digitStyle}>
            <Text
              maxFontSizeMultiplier={1.15}
              style={[styles.digit, compact && styles.digitCompact, invalid && styles.digitInvalid]}>
              {digit}
            </Text>
          </Animated.View>
        ) : active ? (
          <Caret motionActive={motionActive} />
        ) : (
          <View style={[styles.dot, next && styles.dotNext, invalid && styles.dotInvalid]} />
        )}
      </Animated.View>
    </View>
  );
}

function Caret({ motionActive }: { motionActive: boolean }) {
  const reduced = useReducedMotion();
  const blink = useSharedValue(1);

  useEffect(() => {
    if (reduced || !motionActive) {
      blink.set(1);
      cancelAnimation(blink);
      return;
    }
    blink.set(withRepeat(withTiming(0, { duration: 520, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(blink);
  }, [blink, motionActive, reduced]);

  const style = useAnimatedStyle(() => ({ opacity: blink.get() }));
  return <Animated.View style={[styles.caret, style]} />;
}

const styles = StyleSheet.create({
  wrap: {
    justifyContent: 'center',
  },
  boxes: {
    flexDirection: 'row',
    gap: 8,
  },
  boxesCompact: {
    gap: 6,
  },
  slot: {
    flex: 1,
    minWidth: 0,
  },
  ring: {
    position: 'absolute',
    top: -3,
    bottom: -3,
    left: -3,
    right: -3,
    borderRadius: radii.md + 3,
    backgroundColor: colors.softYellow,
  },
  ringCompact: {
    borderRadius: radii.sm + 3,
  },
  box: {
    height: 58,
    borderRadius: radii.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxCompact: {
    height: 52,
    borderRadius: radii.sm,
  },
  digit: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    lineHeight: 30,
    color: colors.text,
  },
  digitCompact: {
    fontSize: 21,
    lineHeight: 27,
  },
  digitInvalid: {
    color: '#B91C1C',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.borderWarm,
  },
  dotNext: {
    backgroundColor: colors.primaryInk,
  },
  dotInvalid: {
    backgroundColor: '#FCA5A5',
  },
  caret: {
    width: 2,
    height: 24,
    borderRadius: 1,
    backgroundColor: colors.primaryInk,
  },
  input: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 2,
    opacity: 0.02,
    color: 'transparent',
    fontSize: 16,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null),
  },
});
