import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors, motion } from '@/constants/theme';

/** Shared motion vocabulary. Reanimated skips these when the OS asks for reduced motion. */
export const springs = {
  /** Settles quickly with no visible bounce. */
  settle: { duration: 340, dampingRatio: 1 },
  /** Light, tactile overshoot for selection feedback. */
  pop: { duration: 420, dampingRatio: 0.55 },
  /** Glide for indicators moving between positions. */
  glide: { duration: 380, dampingRatio: 0.85 },
} as const;

export const easeOut = Easing.bezier(0.22, 1, 0.36, 1);

const AnimatedPressableBase = Animated.createAnimatedComponent(Pressable);

export type PressScaleHandle = ComponentRef<typeof Pressable>;

type PressScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Scale reached while the finger is down. */
  pressedScale?: number;
  ref?: Ref<PressScaleHandle>;
};

/**
 * Single-node pressable with springy press feedback.
 * Reduced motion swaps the scale for a brief opacity change.
 */
export function PressScale({
  children,
  style,
  pressedScale = 0.96,
  disabled,
  onPressIn,
  onPressOut,
  ref,
  ...rest
}: PressScaleProps) {
  const reduced = useReducedMotion();
  const press = useSharedValue(0);

  const animated = useAnimatedStyle(() => {
    const value = press.get();
    return reduced
      ? { opacity: 1 - value * 0.25 }
      : { transform: [{ scale: 1 - value * (1 - pressedScale) }] };
  });

  return (
    <AnimatedPressableBase
      {...rest}
      ref={ref as never}
      disabled={disabled}
      style={[style, animated]}
      onPressIn={(event) => {
        if (!disabled) {
          press.set(reduced ? 1 : withTiming(1, { duration: motion.press, easing: easeOut }));
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        press.set(reduced ? 0 : withSpring(0, springs.pop));
        onPressOut?.(event);
      }}>
      {children}
    </AnimatedPressableBase>
  );
}

type RevealProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Stagger slot; capped so long lists never feel slow. */
  index?: number;
  /** Vertical travel in px. Negative values drop in from above. */
  offset?: number;
  /** Changing this replays the entrance. */
  replayKey?: string | number;
  /** When false, children mount visible (for virtualized / recycled list rows). */
  entrance?: boolean;
};

/** Fade-and-rise entrance. Content is interactive throughout and always ends visible. */
export function Reveal({
  children,
  style,
  index = 0,
  offset = 12,
  replayKey,
  entrance = true,
}: RevealProps) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced || !entrance ? 1 : 0);
  const delay = Math.min(index, 6) * 45;

  useEffect(() => {
    if (reduced || !entrance) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withDelay(delay, withTiming(1, { duration: motion.expand + 80, easing: easeOut })));
    return () => cancelAnimation(progress);
  }, [delay, entrance, progress, reduced, replayKey]);

  const animated = useAnimatedStyle(() => {
    const value = progress.get();
    return { opacity: value, transform: [{ translateY: (1 - value) * offset }] };
  });

  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

type RollingValueProps = {
  /** Numeric value used to pick the roll direction. */
  value: number;
  label?: string;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  lineHeight?: number;
};

/** Counter that rolls up when the value grows and down when it shrinks. */
export function RollingValue({ value, label, style, containerStyle, lineHeight = 16 }: RollingValueProps) {
  const reduced = useReducedMotion();
  const text = label ?? String(value);
  const [state, setState] = useState({ value, text, previous: null as string | null, direction: 1 });
  if (state.value !== value || state.text !== text) {
    setState({ value, text, previous: state.text, direction: value >= state.value ? 1 : -1 });
  }
  const { previous, direction } = state;
  const progress = useSharedValue(1);

  useEffect(() => {
    if (previous === null || reduced) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withTiming(1, { duration: motion.expand, easing: easeOut }));
    return () => cancelAnimation(progress);
  }, [previous, progress, reduced, text]);

  const incoming = useAnimatedStyle(() => {
    const p = progress.get();
    return { opacity: p, transform: [{ translateY: (1 - p) * lineHeight * direction }] };
  });
  const outgoing = useAnimatedStyle(() => {
    const p = progress.get();
    return { opacity: 1 - p, transform: [{ translateY: -p * lineHeight * direction }] };
  });

  return (
    <View style={[styles.rollClip, { minHeight: lineHeight }, containerStyle]}>
      {previous !== null && !reduced ? (
        <Animated.View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.rollGhost, outgoing]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={style}>
            {previous}
          </Text>
        </Animated.View>
      ) : null}
      <Animated.View style={incoming}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={style}>
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}

/** Returns a shared value that kicks to 1 and springs back to 0 whenever `trigger` changes. */
export function usePulse(trigger: unknown, enabled = true) {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0);
  const last = useRef(trigger);

  useEffect(() => {
    if (Object.is(last.current, trigger)) {
      return;
    }
    last.current = trigger;
    if (reduced || !enabled) {
      return;
    }
    pulse.set(withSequence(withTiming(1, { duration: 90, easing: easeOut }), withSpring(0, springs.pop)));
  }, [enabled, pulse, reduced, trigger]);

  return pulse;
}

const BURST = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
  const angle = (i / 8) * Math.PI * 2 + 0.3;
  return {
    x: Math.cos(angle),
    y: Math.sin(angle),
    reach: i % 2 === 0 ? 1 : 0.75,
    color: [colors.primaryDark, colors.primary, colors.primaryInk, colors.success][i % 4],
  };
});

type BurstProps = {
  /** Increment to fire. 0 stays idle. */
  fire: number;
  radius?: number;
  palette?: readonly string[];
};

/** Short decorative particle burst centred on its parent. Never intercepts touches. */
export function Burst({ fire, radius = 26, palette }: BurstProps) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(1);

  useEffect(() => {
    if (fire === 0 || reduced) {
      return;
    }
    progress.set(0);
    progress.set(withTiming(1, { duration: 520, easing: easeOut }));
    return () => cancelAnimation(progress);
  }, [fire, progress, reduced]);

  if (reduced || fire === 0) {
    return null;
  }
  return (
    <View
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.burst}>
      {BURST.map((particle, i) => (
        <Particle
          key={i}
          progress={progress}
          dx={particle.x * radius * particle.reach}
          dy={particle.y * radius * particle.reach}
          color={palette ? palette[i % palette.length] : particle.color}
        />
      ))}
    </View>
  );
}

function Particle({
  progress,
  dx,
  dy,
  color,
}: {
  progress: { get: () => number };
  dx: number;
  dy: number;
  color: string;
}) {
  const animated = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p >= 1 ? 0 : 1 - p * p,
      transform: [{ translateX: dx * p }, { translateY: dy * p }, { scale: 1.2 - p * 0.8 }],
    };
  });
  return <Animated.View style={[styles.particle, { backgroundColor: color }, animated]} />;
}

const styles = StyleSheet.create({
  rollClip: {
    overflow: 'hidden',
    justifyContent: 'center',
  },
  rollGhost: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
  },
  burst: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 0,
    height: 0,
    zIndex: 5,
  },
  particle: {
    position: 'absolute',
    top: -2.5,
    left: -2.5,
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});
