import { useEffect, useMemo, type ReactNode } from 'react';
import { Modal, PanResponder, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { AppIcon } from '@/components/ui/AppIcon';
import { easeOut, PressScale, springs } from '@/components/ui/Motion';
import { colors, fonts, homeLayout, motion, radii, shadow } from '@/constants/theme';

type BottomSheetProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  /** Spoken noun for the close controls, e.g. "filters". */
  name: string;
  onClose: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  closeTestID?: string;
};

/** Modal sheet with a fading backdrop and a header that can be swiped down to close. */
export function BottomSheet({ visible, onClose, ...rest }: BottomSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {visible ? <SheetBody onClose={onClose} {...rest} /> : null}
    </Modal>
  );
}

function SheetBody({
  title,
  subtitle,
  name,
  onClose,
  children,
  style,
  testID,
  closeTestID,
}: Omit<BottomSheetProps, 'visible'>) {
  const reduced = useReducedMotion();
  const enter = useSharedValue(reduced ? 1 : 0);
  const drag = useSharedValue(0);

  useEffect(() => {
    enter.set(reduced ? 1 : withTiming(1, { duration: motion.sheet, easing: easeOut }));
  }, [enter, reduced]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_event, gesture) => gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_event, gesture) => drag.set(Math.max(0, gesture.dy)),
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dy > 90 || gesture.vy > 0.9) {
            onClose();
            return;
          }
          drag.set(reduced ? 0 : withSpring(0, springs.settle));
        },
        onPanResponderTerminate: () => drag.set(0),
      }),
    [drag, onClose, reduced],
  );

  const backdrop = useAnimatedStyle(() => ({ opacity: enter.get() }));
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - enter.get()) * 320 + drag.get() }],
    opacity: Math.min(1, enter.get() * 2),
  }));

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.backdrop, backdrop]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${name}`}
          tabIndex={Platform.OS === 'web' ? -1 : undefined}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View accessibilityViewIsModal style={[styles.sheet, style, panel]} testID={testID}>
        <View>
          <View {...pan.panHandlers} style={styles.grip} testID={testID ? `${testID}-grip` : undefined}>
            <View style={styles.handle} />
          </View>
          <View style={styles.header}>
            <View {...pan.panHandlers} style={styles.copy}>
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
              {subtitle ? (
                <Text numberOfLines={1} style={styles.subtitle}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`Close ${name}`}
              hitSlop={6}
              pressedScale={0.9}
              onPress={onClose}
              style={styles.close}
              testID={closeTestID}>
              <AppIcon name="close" color={colors.text} size={18} />
            </PressScale>
          </View>
        </View>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(17, 24, 39, 0.48)',
  },
  sheet: {
    width: '100%',
    maxWidth: homeLayout.maxWidth,
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet + 4,
    borderTopRightRadius: radii.sheet + 4,
    ...shadow.fab,
  },
  grip: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 10,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderWarm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    userSelect: 'none',
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  close: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.softYellow,
  },
});
