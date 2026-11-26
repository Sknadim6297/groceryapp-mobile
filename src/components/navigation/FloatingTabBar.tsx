import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { colors, fonts, iconSizes, radii, shadow } from '@/constants/theme';
import { useMockCart } from '@/context/MockCartContext';
import { profileRoutes } from '@/navigation/profileRoutes';

const tabs = [
  { name: 'home', label: 'Home', icon: 'home', activeIcon: 'homeFocused' },
  { name: 'shop', label: 'Shop', icon: 'shop', activeIcon: 'shop' },
  { name: 'track', label: 'Track', icon: 'tracking', activeIcon: 'tracking' },
  { name: 'cart', label: 'Cart', icon: 'cart', activeIcon: 'cart' },
  { name: profileRoutes.tab, label: 'Profile', icon: 'profile', activeIcon: 'profile' },
] as const satisfies readonly { name: string; label: string; icon: AppIconName; activeIcon: AppIconName }[];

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
  const focusedName = state.routes[state.index]?.name;
  const [keyboardOpen, setKeyboardOpen] = useState(false);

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
          paddingBottom: Math.max(insets.bottom, 6),
          paddingLeft: 12 + (insets.left ?? 0),
          paddingRight: 12 + (insets.right ?? 0),
        },
      ]}>
      <View style={styles.menu}>
        {tabs.map((tab) => {
          const route = state.routes.find((item) => item.name === tab.name);
          if (!route) {
            return null;
          }
          const focused = focusedName === tab.name;
          const label = descriptors[route.key]?.options.title ?? tab.label;
          const count = tab.name === 'cart' ? totalCount : 0;
          return (
            <Pressable
              key={tab.name}
              accessibilityRole="tab"
              accessibilityLabel={count > 0 ? `${label}, ${count} items` : label}
              accessibilityState={{ selected: focused }}
              onPress={() => navigateToTab(route.key)}
              style={({ pressed }) => [styles.tab, pressed ? styles.pressed : null]}>
              <View style={[styles.item, focused ? styles.itemActive : null]}>
                <View style={styles.iconSlot}>
                  <AppIcon
                    name={focused ? tab.activeIcon : tab.icon}
                    color={focused ? colors.primaryInk : colors.textSecondary}
                    size={iconSizes.nav}
                    strokeWidth={focused ? 2.1 : 1.75}
                  />
                  {count > 0 ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{count > 9 ? '9+' : String(count)}</Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.15}
                  style={[styles.label, focused ? styles.labelActive : null]}>
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    backgroundColor: colors.white,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  menu: {
    minHeight: 58,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    ...shadow.card,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  item: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  itemActive: {
    backgroundColor: colors.softYellow,
  },
  iconSlot: {
    width: 28,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -7,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 9,
    lineHeight: 11,
    color: colors.white,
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
    fontFamily: fonts.semibold,
    color: colors.primaryInk,
  },
});
