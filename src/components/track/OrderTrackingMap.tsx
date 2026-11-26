import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { OrderTrackingMapProps } from '@/components/track/orderTrackingMap.types';
import { GOOGLE_MAPS_ATTRIBUTION } from '@/constants/mapStyle';
import { colors, fonts } from '@/constants/theme';

/**
 * Web / default entry. Metro swaps this for `OrderTrackingMap.native.tsx` on Android + iOS,
 * where react-native-maps renders the real Google Map. Web shows the pin as a Maps link.
 */
export function OrderTrackingMap({ delivery, caption }: OrderTrackingMapProps) {
  const href = delivery
    ? `https://www.google.com/maps/search/?api=1&query=${delivery.latitude.toFixed(6)},${delivery.longitude.toFixed(6)}`
    : null;

  return (
    <View style={styles.root} testID="order-tracking-map-web">
      <Text style={styles.title}>{delivery ? 'Delivery location' : 'No delivery pin for this order'}</Text>
      <Text style={styles.body}>{caption}</Text>
      {href ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Open delivery location in Google Maps"
          onPress={() => {
            void Linking.openURL(href);
          }}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.buttonLabel}>Open in Google Maps</Text>
        </Pressable>
      ) : null}
      <Text style={styles.attribution}>{GOOGLE_MAPS_ATTRIBUTION}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
    backgroundColor: colors.softBackground,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  button: {
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  buttonLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  pressed: {
    opacity: 0.85,
  },
  attribution: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
  },
});
