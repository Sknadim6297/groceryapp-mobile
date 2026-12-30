import { useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { MapFallbackInfo } from '@/components/location/mapRegion';
import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale, Reveal } from '@/components/ui/Motion';
import { colors, control, fonts, radii } from '@/constants/theme';

/** Covers the map surface until it is ready. Shows no pin and no stand-in map. */
export function MapLoading() {
  return (
    <View
      style={styles.loading}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading map"
      testID="map-loading">
      <ActivityIndicator color={colors.primaryInk} />
      <Text style={styles.loadingLabel}>Loading map…</Text>
    </View>
  );
}

/** Shown in place of the map. Deliberately has no pin or drag instructions. */
export function MapUnavailable({
  reason,
  retry,
  offline = false,
  children,
}: MapFallbackInfo & { offline?: boolean; children?: ReactNode }) {
  const [tight, setTight] = useState(false);
  const body =
    reason === 'load'
      ? offline
        ? 'You’re offline, so the map can’t load. Reconnect and try again.'
        : 'The map couldn’t load right now. Try again, or choose your address another way.'
      : 'The map isn’t available here. You can still search for your area or use your current location.';

  return (
    <ScrollView
      style={styles.scroll}
      onLayout={(event) => setTight(event.nativeEvent.layout.height < 330)}
      contentContainerStyle={[styles.content, tight && styles.contentTight]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      testID="map-unavailable">
      <Reveal offset={8} style={[styles.inner, tight && styles.innerTight]}>
        {tight ? null : (
          <View style={styles.artOuter} aria-hidden accessibilityElementsHidden>
            <View style={styles.artInner}>
              <AppIcon name={reason === 'load' ? 'refresh' : 'addresses'} color={colors.primaryInk} size={26} />
            </View>
          </View>
        )}
        <View style={styles.copy} accessibilityLiveRegion="polite">
          <Text accessibilityRole="header" style={styles.title}>
            {reason === 'load' ? 'Map couldn’t load' : 'Map unavailable'}
          </Text>
          <Text style={styles.body}>{body}</Text>
        </View>
        <View style={[styles.actions, tight && styles.actionsTight]}>
          {retry ? (
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Retry loading map"
              onPress={retry}
              style={styles.retry}
              testID="map-retry">
              <AppIcon name="refresh" color={colors.primary} size={16} strokeWidth={2.2} />
              <Text style={styles.retryLabel}>Retry map</Text>
            </PressScale>
          ) : null}
          {children}
        </View>
      </Reveal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.cream,
  },
  loadingLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  scroll: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.warmBackground,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  contentTight: {
    paddingVertical: 8,
  },
  innerTight: {
    gap: 10,
  },
  actionsTight: {
    gap: 2,
  },
  inner: {
    alignItems: 'center',
    gap: 14,
  },
  artOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.brightYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    gap: 4,
    maxWidth: 320,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  actions: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 10,
  },
  retry: {
    minHeight: control.touch,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    backgroundColor: colors.ink,
  },
  retryLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.primary,
  },
});
