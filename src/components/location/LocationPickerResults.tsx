import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { PressScale, Reveal } from '@/components/ui/Motion';
import { colors, control, fonts, radii, shadow } from '@/constants/theme';
import type { LocationSearchResult } from '@/types/location';

export type PickerSearchState = 'short' | 'loading' | 'failed' | 'empty' | 'results';

type Props = {
  state: PickerSearchState;
  results: LocationSearchResult[];
  gutter: number;
  /** Space kept clear at the bottom for the keyboard or safe area. */
  bottomInset: number;
  offline: boolean;
  mapAvailable: boolean;
  onSelect: (result: LocationSearchResult) => void;
  onRetry: () => void;
  onManual: () => void;
  onDismiss: () => void;
};

/** Search results layered over the map, so opening them never resizes the map. */
export function LocationPickerResults({
  state,
  results,
  gutter,
  bottomInset,
  offline,
  mapAvailable,
  onSelect,
  onRetry,
  onManual,
  onDismiss,
}: Props) {
  return (
    <View style={styles.layer} testID="location-search-results">
      <Pressable
        style={styles.scrim}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Close search results"
        testID="location-search-dismiss"
      />
      <View
        pointerEvents="box-none"
        style={[styles.frame, { paddingHorizontal: gutter, paddingBottom: bottomInset + 12 }]}>
        <Reveal offset={-8} style={styles.card}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.content}>
            {state === 'short' ? (
              <Text style={styles.hint}>Type at least 2 letters to search.</Text>
            ) : state === 'loading' ? (
              <View
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel="Searching for places"
                testID="location-search-loading">
                {[0, 1, 2].map((row) => (
                  <View key={row} style={styles.row}>
                    <LoadingSkeleton width={36} height={36} borderRadius={18} />
                    <View style={[styles.copy, styles.skeletonCopy]}>
                      <LoadingSkeleton width="45%" height={13} borderRadius={6} />
                      <LoadingSkeleton width="85%" height={11} borderRadius={6} />
                    </View>
                  </View>
                ))}
              </View>
            ) : state === 'results' ? (
              results.map((result, index) => (
                <Pressable
                  key={result.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${result.title}${result.subtitle ? `, ${result.subtitle}` : ''}`}
                  onPress={() => onSelect(result)}
                  style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.rowPressed]}
                  testID={`location-search-result-${index}`}>
                  <View style={styles.badge}>
                    <AppIcon name="mapPin" color={colors.primaryInk} size={18} />
                  </View>
                  <View style={styles.copy}>
                    <Text numberOfLines={1} style={styles.title}>
                      {result.title}
                    </Text>
                    {result.subtitle ? (
                      <Text numberOfLines={2} style={styles.subtitle}>
                        {result.subtitle}
                      </Text>
                    ) : null}
                  </View>
                  <AppIcon name="chevron" color={colors.textSecondary} size={16} />
                </Pressable>
              ))
            ) : state === 'failed' ? (
              <Message
                icon="refresh"
                title={offline ? 'You’re offline' : 'Couldn’t search right now'}
                body={
                  offline
                    ? 'Check your internet connection and try again.'
                    : 'Check your connection and try again, or type your address.'
                }
                testID="location-search-error">
                <Action label="Try again" primary onPress={onRetry} testID="location-search-retry" />
                <Action label="Enter manually" onPress={onManual} testID="location-search-manual" />
              </Message>
            ) : (
              <Message
                icon="search"
                title="No places found"
                body={
                  mapAvailable
                    ? 'Try a nearby area or landmark, or move the map to your door.'
                    : 'Try a nearby area or city, or type your address.'
                }
                testID="location-search-empty">
                <Action label="Enter manually" onPress={onManual} testID="location-search-manual" />
              </Message>
            )}
          </ScrollView>
        </Reveal>
      </View>
    </View>
  );
}

function Message({
  icon,
  title,
  body,
  testID,
  children,
}: {
  icon: AppIconName;
  title: string;
  body: string;
  testID: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.message} testID={testID}>
      <View style={styles.messageRow} accessibilityLiveRegion="polite">
        <View style={styles.badge}>
          <AppIcon name={icon} color={colors.primaryInk} size={18} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{body}</Text>
        </View>
      </View>
      <View style={styles.actions}>{children}</View>
    </View>
  );
}

function Action({
  label,
  primary = false,
  onPress,
  testID,
}: {
  label: string;
  primary?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.action, primary && styles.actionPrimary]}
      testID={testID}>
      <Text style={[styles.actionLabel, primary && styles.actionLabelPrimary]}>{label}</Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    zIndex: 25,
    elevation: 12,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(17, 24, 39, 0.32)',
  },
  frame: {
    ...StyleSheet.absoluteFill,
    paddingTop: 8,
  },
  card: {
    flexShrink: 1,
    maxHeight: 420,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
    overflow: 'hidden',
    ...shadow.fab,
  },
  content: {
    paddingVertical: 4,
  },
  hint: {
    padding: 16,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  rowPressed: {
    backgroundColor: colors.cream,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  skeletonCopy: {
    gap: 8,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  message: {
    padding: 14,
    gap: 12,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  action: {
    minHeight: control.touch - 4,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  actionPrimary: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  actionLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  actionLabelPrimary: {
    color: colors.primary,
  },
});
