import { KeyboardAvoidingView, Platform, StyleSheet, type KeyboardAvoidingViewProps } from 'react-native';

type KeyboardFormAvoidingViewProps = KeyboardAvoidingViewProps;

/**
 * Shared keyboard layout for full-screen forms.
 * iOS: `padding` on KeyboardAvoidingView. Android: adjustResize only (no extra inset).
 */
export function KeyboardFormAvoidingView({
  children,
  style,
  behavior,
  keyboardVerticalOffset = 0,
  ...rest
}: KeyboardFormAvoidingViewProps) {
  return (
    <KeyboardAvoidingView
      {...rest}
      behavior={behavior ?? (Platform.OS === 'ios' ? 'padding' : undefined)}
      keyboardVerticalOffset={keyboardVerticalOffset}
      style={[styles.flex, style]}>
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
});