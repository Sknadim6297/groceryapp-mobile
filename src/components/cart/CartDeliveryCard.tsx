import { StyleSheet, Text, View } from 'react-native';

import { cartStyles } from '@/components/cart/cartStyles';
import { AppIcon } from '@/components/ui/AppIcon';
import { PressScale } from '@/components/ui/Motion';
import { colors, fonts } from '@/constants/theme';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import type { DeliveryLocation } from '@/types/location';
import { isCompleteDeliveryLocation } from '@/utils/deliveryAddress';

export function CartDeliveryCard({
  location,
  padding,
  onChange,
}: {
  location: DeliveryLocation | null;
  padding: number;
  onChange: () => void;
}) {
  const complete = isCompleteDeliveryLocation(location);
  const rawLabel = location?.label?.trim() ?? '';
  const label = rawLabel.startsWith('{') ? '' : rawLabel;
  const address = location
    ? formatDeliveryAddress(location)
        .split(', ')
        .filter((part, index, parts) => part.toLowerCase() !== parts[index - 1]?.toLowerCase())
        .join(', ')
        .trim()
    : '';
  const title = location ? (label ? `Deliver to ${label}` : 'Delivery address') : 'Delivery address';
  const line = address || (location ? '' : 'Add an address to continue to checkout');
  const action = location ? 'Change' : 'Add';

  return (
    <View style={[cartStyles.card, styles.card, { padding }]} testID="cart-delivery">
      <View style={cartStyles.sectionIcon}>
        <AppIcon name="mapPin" color={colors.primaryInk} size={18} />
      </View>
      <View style={cartStyles.fill} accessible>
        <Text numberOfLines={1} style={styles.title} testID="cart-delivery-title">
          {title}
        </Text>
        {line ? (
          <Text numberOfLines={2} style={cartStyles.meta} testID="cart-delivery-address">
            {line}
          </Text>
        ) : null}
        {location && !complete ? (
          <Text style={styles.warn} testID="cart-delivery-incomplete">
            Add a full address with city and PIN before ordering
          </Text>
        ) : null}
      </View>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={location ? 'Change delivery address' : 'Add delivery address'}
        hitSlop={6}
        onPress={onChange}
        style={cartStyles.chip}
        testID="cart-delivery-change">
        <Text maxFontSizeMultiplier={1.2} style={cartStyles.chipLabel}>
          {action}
        </Text>
      </PressScale>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  warn: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 17,
    color: colors.primaryInk,
  },
});
