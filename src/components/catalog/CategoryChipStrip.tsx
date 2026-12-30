import type { ImageSource } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { CatalogImage } from '@/components/home/CatalogImage';
import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale } from '@/components/ui/Motion';
import { colors, control, fonts, homeLayout, radii } from '@/constants/theme';
import { hapticSelection } from '@/utils/haptics';

type StripHandle = { scrollTo: (options: { x?: number; animated?: boolean }) => void };

export type CategoryChip = {
  id: string;
  name: string;
  image?: ImageSource;
  count?: number;
};

type CategoryChipStripProps<T extends CategoryChip> = {
  items: readonly T[];
  selectedId?: string | null;
  onSelect: (item: T) => void;
  testIDPrefix: string;
  /** `onBrand` sits on the yellow header; `onLight` sits on cream or white. */
  tone?: 'onBrand' | 'onLight';
  accessibilityLabel?: string;
  contentStyle?: StyleProp<ViewStyle>;
};

/** Compact horizontal category chips that keep the selection centred. */
export function CategoryChipStrip<T extends CategoryChip>({
  items,
  selectedId,
  onSelect,
  testIDPrefix,
  tone = 'onBrand',
  accessibilityLabel,
  contentStyle,
}: CategoryChipStripProps<T>) {
  const reduced = useReducedMotion();
  const strip = useRef<StripHandle | null>(null);
  const positions = useRef<Record<string, { x: number; width: number }>>({});
  const [viewport, setViewport] = useState(0);

  useEffect(() => {
    const spot = selectedId ? positions.current[selectedId] : undefined;
    if (spot && viewport > 0) {
      strip.current?.scrollTo({ x: Math.max(0, spot.x - (viewport - spot.width) / 2), animated: !reduced });
    }
  }, [reduced, selectedId, viewport]);

  return (
    <ScrollView
      ref={(node) => {
        strip.current = node;
      }}
      horizontal
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
      accessibilityRole={accessibilityLabel ? 'tablist' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={styles.strip}
      contentContainerStyle={[styles.content, contentStyle]}>
      {items.map((item) => {
        const active = item.id === selectedId;
        const count = item.count && item.count > 0 ? item.count : null;
        return (
          <View
            key={item.id}
            onLayout={(event) => {
              const { x, width } = event.nativeEvent.layout;
              const first = !positions.current[item.id];
              positions.current[item.id] = { x, width };
              if (active && first) {
                strip.current?.scrollTo({ x: Math.max(0, x - (viewport - width) / 2), animated: false });
              }
            }}>
            <PressScale
              accessibilityRole={accessibilityLabel ? 'tab' : 'button'}
              accessibilityLabel={count ? `${item.name}, ${count} ${count === 1 ? 'item' : 'items'}` : item.name}
              accessibilityState={{ selected: active }}
              aria-selected={active}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                void hapticSelection();
                onSelect(item);
              }}
              style={[
                styles.chip,
                tone === 'onLight' && styles.chipLight,
                item.image ? styles.chipWithImage : null,
                active && styles.chipActive,
              ]}
              testID={`${testIDPrefix}${item.id}`}>
              {item.image ? (
                <CatalogImage source={item.image} style={styles.thumb} framed inset={2} identityKey={item.id} />
              ) : active ? (
                <AppIcon name="check" color={colors.primary} size={13} strokeWidth={2.6} />
              ) : null}
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
                style={[styles.label, active && styles.labelActive]}>
                {item.name}
              </Text>
              {count ? (
                <Text maxFontSizeMultiplier={1.2} style={[styles.count, active && styles.countActive]}>
                  {count}
                </Text>
              ) : null}
            </PressScale>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  content: {
    gap: 8,
    paddingRight: homeLayout.gutter,
    alignItems: 'center',
  },
  chip: {
    minHeight: control.chip,
    maxWidth: 220,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipLight: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  chipWithImage: {
    paddingLeft: 5,
  },
  chipActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  thumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    overflow: 'hidden',
  },
  label: {
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  labelActive: {
    color: colors.white,
  },
  count: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  countActive: {
    color: colors.brightYellow,
  },
});
