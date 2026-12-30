import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ComponentRef, type Ref } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { headerActionStyle } from '@/components/catalog/ShopHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { easeOut, PressScale } from '@/components/ui/Motion';
import { BRAND_NAME } from '@/constants/brand';
import { colors, control, fonts, iconSizes, motion, radii, shadow } from '@/constants/theme';

export type PickerInputHandle = ComponentRef<typeof TextInput>;

type LocationPickerHeaderProps = {
  gutter: number;
  compact: boolean;
  onBack: () => void;
  inputRef: Ref<PickerInputHandle>;
  query: string;
  focused: boolean;
  onChangeQuery: (next: string) => void;
  onFocusChange: (focused: boolean) => void;
  onClear: () => void;
  onSubmit: () => void;
  onDismiss: () => void;
};

/** Compact branded header with the location search field. */
export function LocationPickerHeader({
  gutter,
  compact,
  onBack,
  inputRef,
  query,
  focused,
  onChangeQuery,
  onFocusChange,
  onClear,
  onSubmit,
  onDismiss,
}: LocationPickerHeaderProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const focus = useSharedValue(0);

  useEffect(() => {
    const target = focused ? 1 : 0;
    focus.set(reduced ? target : withTiming(target, { duration: motion.enter, easing: easeOut }));
  }, [focus, focused, reduced]);

  const fieldStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(focus.get(), [0, 1], [colors.borderWarm, colors.primaryInk]),
  }));

  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: insets.top + 8,
          paddingLeft: gutter + insets.left,
          paddingRight: gutter + insets.right,
        },
      ]}
      testID="location-picker-header">
      <StatusBar style="dark" />
      <View pointerEvents="none" aria-hidden style={styles.backdrop}>
        <LinearGradient
          colors={[colors.primary, colors.brightYellow, colors.softYellow]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.6, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.halo} />
      </View>

      <View style={styles.row}>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={4}
          pressedScale={0.9}
          onPress={onBack}
          style={headerActionStyle}
          testID="location-picker-back">
          <AppIcon name="back" color={colors.text} size={iconSizes.action} strokeWidth={2.2} />
        </PressScale>
        <View style={styles.logo} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <BrandLogo height={compact ? 26 : 30} radius={8} />
        </View>
        <View style={styles.copy}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.eyebrow}>
            {BRAND_NAME}
          </Text>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            maxFontSizeMultiplier={1.15}
            style={[styles.title, compact && styles.titleCompact]}>
            Select Delivery Location
          </Text>
        </View>
      </View>

      <Animated.View style={[styles.field, fieldStyle]}>
        <AppIcon name="search" color={colors.primaryInk} size={iconSizes.input} />
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={onChangeQuery}
          onFocus={() => onFocusChange(true)}
          onBlur={() => onFocusChange(false)}
          onSubmitEditing={onSubmit}
          onKeyPress={(event) => {
            if (event.nativeEvent.key === 'Escape') {
              onDismiss();
            }
          }}
          placeholder="Search area, street or locality"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Search for location"
          maxFontSizeMultiplier={1.25}
          autoCorrect={false}
          autoCapitalize="words"
          autoComplete="off"
          returnKeyType="search"
          cursorColor={colors.primaryInk}
          selectionColor={colors.primaryInk}
          style={styles.input}
          testID="location-search-input"
        />
        {query.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={8}
            onPress={onClear}
            style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
            testID="location-search-clear">
            <AppIcon name="close" color={colors.text} size={14} strokeWidth={2.2} />
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.brightYellow,
    borderBottomLeftRadius: radii.sheet,
    borderBottomRightRadius: radii.sheet,
    paddingBottom: 12,
    gap: 10,
    zIndex: 30,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    borderBottomLeftRadius: radii.sheet,
    borderBottomRightRadius: radii.sheet,
    overflow: 'hidden',
  },
  halo: {
    position: 'absolute',
    top: -90,
    right: -50,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    padding: 2,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.2,
    color: colors.primaryInk,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
    color: colors.text,
  },
  titleCompact: {
    fontSize: 15,
    lineHeight: 20,
  },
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
