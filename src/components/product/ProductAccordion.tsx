import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { easeOut, Reveal } from '@/components/ui/Motion';
import { colors, fonts, motion, radii, shadow } from '@/constants/theme';

type ProductAccordionProps = {
  title: string;
  subtitle?: string;
  icon?: AppIconName;
  open: boolean;
  onToggle: () => void;
  children?: ReactNode;
  badge?: string;
  testID?: string;
};

export function ProductAccordion({ title, subtitle, icon, open, onToggle, children, badge, testID }: ProductAccordionProps) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    const target = open ? 1 : 0;
    turn.set(reduced ? target : withTiming(target, { duration: motion.expand, easing: easeOut }));
  }, [open, reduced, turn]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));

  return (
    <View style={[styles.card, open && styles.cardOpen]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
        onPress={onToggle}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
        testID={testID}>
        {icon ? (
          <View style={styles.icon}>
            <AppIcon name={icon} color={colors.primaryInk} size={16} />
          </View>
        ) : null}
        <View style={styles.copy}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? (
            <Text numberOfLines={1} style={styles.subtitle}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {badge ? <Text style={styles.badge}>{badge}</Text> : null}
        <Animated.View style={chevron}>
          <AppIcon name="chevronDown" color={colors.primaryInk} size={18} />
        </Animated.View>
      </Pressable>
      {open ? (
        <Reveal offset={-6} style={styles.body}>
          {children}
        </Reveal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
    ...shadow.soft,
  },
  cardOpen: {
    borderColor: colors.borderWarm,
  },
  header: {
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.softYellow,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  badge: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
    backgroundColor: colors.softYellow,
    borderRadius: radii.pill,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  body: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 2,
    gap: 12,
  },
  pressed: {
    opacity: 0.75,
  },
});
