import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { AppIcon } from '@/components/ui/AppIcon';
import { easeOut, PressScale, springs } from '@/components/ui/Motion';
import { colors, control, fonts, radii, shadow } from '@/constants/theme';

const PIN_WIDTH = 36;
const PIN_HEIGHT = 46;

/** Fixed center pin. Its tip sits exactly on the middle of the map. */
export function CenterPin({ lifted, hasPin }: { lifted: boolean; hasPin: boolean }) {
  const reduced = useReducedMotion();
  const lift = useSharedValue(0);

  useEffect(() => {
    const target = lifted ? 1 : 0;
    if (reduced) {
      lift.set(target);
    } else {
      lift.set(lifted ? withTiming(1, { duration: 140, easing: easeOut }) : withSpring(0, springs.pop));
    }
  }, [lift, lifted, reduced]);

  const pinStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -10 * lift.get() }] }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, lift.get())) }));
  const shadowStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.3 * lift.get() }] }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="location-center-pin">
      <Animated.View style={[styles.ground, shadowStyle]} />
      <Animated.View style={[styles.anchor, pinStyle]}>
        <Animated.View style={[styles.labelWrap, labelStyle]}>
          <View style={styles.label}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.labelText}>
              {hasPin ? 'Order will be delivered here' : 'Move the map to place the pin'}
            </Text>
          </View>
          <View style={styles.labelTip} />
        </Animated.View>
        <Svg width={PIN_WIDTH} height={PIN_HEIGHT} viewBox="0 0 36 46">
          <Path
            d="M18 45C14 37 2 28 2 18a16 16 0 0 1 32 0c0 10-12 19-16 27Z"
            fill={colors.ink}
            stroke={colors.white}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Circle cx={18} cy={18} r={7} fill={colors.primary} />
        </Svg>
      </Animated.View>
    </View>
  );
}

export function CurrentLocationButton({
  busy,
  disabled = false,
  floating = false,
  onPress,
}: {
  busy: boolean;
  disabled?: boolean;
  floating?: boolean;
  onPress: () => void;
}) {
  const button = (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={busy ? 'Finding your location' : 'Go to current location'}
      accessibilityState={{ disabled: busy || disabled, busy }}
      disabled={busy || disabled}
      onPress={onPress}
      style={[styles.locate, floating ? styles.locateFloating : styles.locateInline]}
      testID="go-to-current-location">
      {busy ? (
        <ActivityIndicator size="small" color={colors.primaryInk} />
      ) : (
        <AppIcon name="crosshair" color={colors.primaryInk} size={18} strokeWidth={2.2} />
      )}
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.locateLabel}>
        {busy ? 'Finding your location…' : 'Go to current location'}
      </Text>
    </PressScale>
  );
  return floating ? (
    <View pointerEvents="box-none" style={styles.locateWrap}>
      {button}
    </View>
  ) : (
    button
  );
}

export function ManualAddressButton({ onPress }: { onPress: () => void }) {
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel="Enter address manually"
      onPress={onPress}
      style={styles.manual}
      testID="enter-address-manually">
      <AppIcon name="pencil" color={colors.primaryInk} size={16} />
      <Text maxFontSizeMultiplier={1.2} style={styles.manualLabel}>
        Enter address manually
      </Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '50%',
    alignItems: 'center',
  },
  ground: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 14,
    height: 6,
    marginLeft: -7,
    marginTop: -3,
    borderRadius: 7,
    backgroundColor: 'rgba(17, 24, 39, 0.3)',
  },
  labelWrap: {
    alignItems: 'center',
    marginBottom: 8,
  },
  label: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.xs,
    backgroundColor: colors.ink,
    zIndex: 1,
  },
  labelText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.white,
  },
  labelTip: {
    width: 10,
    height: 10,
    marginTop: -6,
    backgroundColor: colors.ink,
    transform: [{ rotate: '45deg' }],
  },
  locateWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    // Keeps the Google logo in the bottom-left corner clear on narrow screens.
    bottom: 30,
    alignItems: 'center',
  },
  locate: {
    minHeight: control.touch,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  locateFloating: {
    backgroundColor: colors.white,
    borderColor: colors.borderWarm,
    ...shadow.fab,
    shadowOpacity: 0.16,
  },
  locateInline: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryDark,
  },
  locateLabel: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.ink,
  },
  manual: {
    minHeight: control.touch,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  manualLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.primaryInk,
  },
});
