import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AppIcon } from '@/components/ui/AppIcon';
import { easeOut } from '@/components/ui/Motion';
import { colors, control, fonts, iconSizes, motion, radii, shadow } from '@/constants/theme';

type SearchHeaderFieldProps = {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (next: string) => void;
  onFocusChange?: (focused: boolean) => void;
  placeholder?: string;
  autoFocus?: boolean;
  testID?: string;
};

export function SearchHeaderField({
  value,
  onChange,
  onSubmit,
  onFocusChange,
  placeholder = 'Search groceries, brands, etc.',
  autoFocus = false,
  testID = 'search-input',
}: SearchHeaderFieldProps) {
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const reduced = useReducedMotion();
  const focus = useSharedValue(0);

  useEffect(() => {
    if (autoFocus) {
      const timer = setTimeout(() => inputRef.current?.focus(), 120);
      return () => clearTimeout(timer);
    }
  }, [autoFocus]);

  const fieldStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(focus.get(), [0, 1], [colors.borderWarm, colors.primaryInk]),
  }));

  function setFocus(next: boolean) {
    onFocusChange?.(next);
    const target = next ? 1 : 0;
    focus.set(reduced ? target : withTiming(target, { duration: motion.enter, easing: easeOut }));
  }

  return (
    <Animated.View style={[styles.field, fieldStyle]}>
      <AppIcon name="search" color={colors.primaryInk} size={iconSizes.input} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onKeyPress={(event) => {
          if (event.nativeEvent.key === 'Escape') {
            onChange('');
            onSubmit('');
            inputRef.current?.blur();
          }
        }}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        maxFontSizeMultiplier={1.25}
        style={styles.input}
        returnKeyType="search"
        onSubmitEditing={() => onSubmit(value.trim())}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        textContentType="none"
        importantForAutofill="no"
        accessibilityLabel="Search products"
        testID={testID}
        cursorColor={colors.primaryInk}
        selectionColor={colors.primaryInk}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
          onPress={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
          testID={`${testID}-clear`}>
          <AppIcon name="close" color={colors.text} size={14} strokeWidth={2.2} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: control.input,
    borderRadius: radii.md,
    borderWidth: 1.5,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 10,
    gap: 10,
    ...shadow.card,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    paddingVertical: 10,
    paddingHorizontal: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null),
  },
  clear: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.75,
  },
});