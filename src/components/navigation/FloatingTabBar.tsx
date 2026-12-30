import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { easeOut, RollingValue, springs, usePulse } from '@/components/ui/Motion';
import { colors, fonts, homeLayout, iconSizes, radii, shadow } from '@/constants/theme';
import { useMockCart } from '@/context/MockCartContext';
import { profileRoutes } from '@/navigation/profileRoutes';
import { hapticSelection } from '@/utils/haptics';

type TabMotion = 'hop' | 'sway' | 'drive' | 'roll' | 'nod';

const tabs = [
  { name: 'home', label: 'Home', icon: 'home', activeIcon: 'homeFocused', motion: 'hop' },
  { name: 'shop', label: 'Shop', icon: 'shop', activeIcon: 'shop', motion: 'sway' },
  { name: 'track', label: 'Track', icon: 'tracking', activeIcon: 'tracking', motion: 'drive' },
  { name: 'cart', label: 'Cart', icon: 'cart', activeIcon: 'cart', motion: 'roll' },
  { name: profileRoutes.tab, label: 'Profile', icon: 'profile', activeIcon: 'profile', motion: 'nod' },
] as const satisfies readonly {
  name: string;
  label: string;
  icon: AppIconName;
  activeIcon: AppIconName;
  motion: TabMotion;
}[];

const MENU_PAD = 4;

type FloatingTabBarProps = {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  descriptors: Record<string, { options: { title?: string } }>;
  navigateToTab: (routeKey: string) => void;
  insets: { bottom: number; left?: number; right?: number };
};

export function FloatingTabBar({ state, descriptors, navigateToTab, insets }: FloatingTabBarProps) {
  const { totalCount } = useMockCart();
  const reduced = useReducedMotion();
  const focusedName = state.routes[state.index]?.name;
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [menuWidth, setMenuWidth] = useState(0);

  const visibleTabs = tabs.flatMap((tab) => {
    const route = state.routes.find((item) => item.name === tab.name);
    return route ? [{ tab, route }] : [];
  });
  const activeIndex = visibleTabs.findIndex(({ tab }) => tab.name === focusedName);
  const slotWidth = visibleTabs.length > 0 ? Math.max(0, (menuWidth - MENU_PAD * 2) / visibleTabs.length) : 0;

  const indicatorX = useSharedValue(0);
  const placedWidth = useRef(0);

  useEffect(() => {
    if (activeIndex < 0 || slotWidth <= 0) {
      return;
    }
    const target = activeIndex * slotWidth;
    // Jump on first layout and after resizes; glide only between tabs.
    const jump = reduced || placedWidth.current !== slotWidth;
    placedWidth.current = slotWidth;
    indicatorX.set(jump ? target : withSpring(target, springs.glide));
  }, [activeIndex, indicatorX, reduced, slotWidth]);

  const indicatorStyle = useAnimatedStyle(() => ({ transform: [{ translateX: indicatorX.get() }] }));

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardOpen) {
    return null;
  }

  return (
    <View
      style={[
        styles.slot,
        {
          paddingBottom: Math.max(insets.bottom, 8),
          paddingLeft: 12 + (insets.left ?? 0),
          paddingRight: 12 + (insets.right ?? 0),
        },
      ]}>
      <View style={styles.menu}>
        <View
          accessibilityRole="tablist"
          style={styles.track}
          onLayout={(event) => setMenuWidth(Math.round(event.nativeEvent.layout.width))}>
          {activeIndex >= 0 && slotWidth > 0 ? (
            <Animated.View pointerEvents="none" style={[styles.indicator, { width: slotWidth }, indicatorStyle]}>
              <View style={styles.indicatorFill} />
            </Animated.View>
          ) : null}
          {visibleTabs.map(({ tab, route }) => {
            const focused = focusedName === tab.name;
            const label = descriptors[route.key]?.options.title ?? tab.label;
            const count = tab.name === 'cart' ? totalCount : 0;
            return (
              <TabButton
                key={tab.name}
                label={label}
                icon={focused ? tab.activeIcon : tab.icon}
                kind={tab.motion}
                focused={focused}
                count={count}
                onPress={() => {
                  if (!focused) {
                    void hapticSelection();
                  }
                  navigateToTab(route.key);
                }}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

function TabButton({
  label,
  icon,
  kind,
  focused,
  count,
  onPress,
}: {
  label: string;
  icon: AppIconName;
  kind: TabMotion;
  focused: boolean;
  count: number;
  onPress: () => void;
}) {
  const reduced = useReducedMotion();
  const kick = useSharedValue(0);
  const press = useSharedValue(0);
  const wasFocused = useRef(focused);
  const badgePulse = usePulse(count);

  useEffect(() => {
    const activated = focused && !wasFocused.current;
    wasFocused.current = focused;
    if (!activated || reduced) {
      return;
    }
    kick.set(withSequence(withTiming(1, { duration: 130, easing: easeOut }), withSpring(0, springs.pop)));
  }, [focused, kick, reduced]);

  const iconStyle = useAnimatedStyle(() => {
    const k = kick.get();
    const scale = 1 - press.get() * 0.12;
    switch (kind) {
      case 'hop':
        return { transform: [{ translateY: -5 * k }, { scale: scale + 0.08 * k }] };
      case 'sway':
        return { transform: [{ rotate: `${-14 * k}deg` }, { scale }] };
      case 'drive':
        return { transform: [{ translateX: 7 * k }, { scale }] };
      case 'roll':
        return { transform: [{ translateX: 4 * k }, { rotate: `${-10 * k}deg` }, { scale }] };
      default:
        return { transform: [{ translateY: 3 * k }, { scale: scale + 0.1 * k }] };
    }
  });
  const badgeStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + badgePulse.get() * 0.35 }] }));

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={count > 0 ? `${label}, ${count} ${count === 1 ? 'item' : 'items'}` : label}
      accessibilityState={{ selected: focused }}
      aria-selected={focused}
      onPress={onPress}
      onPressIn={() => {
        if (!reduced) {
          press.set(withTiming(1, { duration: 90 }));
        }
      }}
      onPressOut={() => {
        if (!reduced) {
          press.set(withSpring(0, springs.pop));
        }
      }}
      style={({ pressed }) => [styles.tab, pressed && reduced ? styles.pressed : null]}>
      <View style={styles.iconSlot}>
        <Animated.View style={iconStyle}>
          <AppIcon
            name={icon}
            color={focused ? colors.primaryInk : colors.textSecondary}
            size={iconSizes.nav}
            strokeWidth={focused ? 2.2 : 1.75}
          />
        </Animated.View>
        {count > 0 ? (
          <Animated.View style={[styles.badge, badgeStyle]}>
            <RollingValue
              value={count}
              label={count > 9 ? '9+' : String(count)}
              lineHeight={12}
              style={styles.badgeText}
            />
          </Animated.View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.15}
        style={[styles.label, focused ? styles.labelActive : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: {
    backgroundColor: colors.warmBackground,
    paddingTop: 6,
    alignItems: 'center',
  },
  menu: {
    width: '100%',
    maxWidth: homeLayout.maxWidth - 24,
    borderRadius: radii.sheet,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
    ...shadow.fab,
  },
  track: {
    flexDirection: 'row',
    alignItems: 'stretch',
    padding: MENU_PAD,
  },
  indicator: {
    position: 'absolute',
    top: MENU_PAD,
    bottom: MENU_PAD,
    left: MENU_PAD,
  },
  indicatorFill: {
    flex: 1,
    marginHorizontal: 2,
    borderRadius: 20,
    backgroundColor: colors.softYellow,
    borderWidth: 1,
    borderColor: colors.brightYellow,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    paddingVertical: 6,
    gap: 3,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  iconSlot: {
    width: 28,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -9,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 3,
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.white,
    textAlign: 'center',
    includeFontPadding: false,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  labelActive: {
    fontFamily: fonts.bold,
    color: colors.primaryInk,
  },
});
