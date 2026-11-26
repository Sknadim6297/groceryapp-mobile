import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CatalogImage } from '@/components/home/CatalogImage';
import { SearchBar } from '@/components/home/SearchBar';
import { SideMenu } from '@/components/home/SideMenu';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, iconSizes, radii, shadow } from '@/constants/theme';
import { locationRoutes } from '@/navigation/locationRoutes';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { previewDeliveryIconUrl } from '@/data/previewImageCatalog';
import { formatDeliveryAddress } from '@/data/referenceLocations';

const SELECT_LOCATION = 'Select delivery location';

export function DeliveryHeader() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { confirmed, beginLocationEdit } = useDeliveryLocation();
  const compact = width < 360;
  const [menuOpen, setMenuOpen] = useState(false);
  const title = UI_PREVIEW_MODE ? 'Deliver in 10 mins' : 'Deliver to';
  const formatted = confirmed ? formatDeliveryAddress(confirmed).trim() : '';
  // Prefer a real street/area line; never leave the subtitle blank or show junk after "Deliver to".
  const address =
    formatted ||
    (confirmed?.label && !confirmed.label.trim().startsWith('{') ? confirmed.label.trim() : '') ||
    SELECT_LOCATION;
  const etaIcon = previewDeliveryIconUrl();

  function openDeliveryPicker() {
    beginLocationEdit('change', { returnTo: '/home' });
    router.push(locationRoutes.search);
  }

  return (
    <View style={[styles.header, { paddingTop: insets.top + (compact ? 8 : 10) }]}>
      <View style={styles.brandRow}>
        <View style={styles.brandLeft}>
          <BrandLogo height={compact ? 26 : 30} radius={8} />
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.15}
            style={[styles.brandName, compact && styles.brandNameCompact]}>
            MayapurBazaar
          </Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            hitSlop={4}
            onPress={() => router.push('/notifications')}
            style={({ pressed }) => [styles.action, pressed ? styles.pressed : null]}
            testID="home-header-notifications">
            <AppIcon name="bell" color={colors.text} size={iconSizes.action} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Menu"
            accessibilityState={{ expanded: menuOpen }}
            hitSlop={4}
            onPress={() => setMenuOpen(true)}
            style={({ pressed }) => [styles.action, pressed ? styles.pressed : null]}>
            <AppIcon name="menu" color={colors.text} size={iconSizes.action} />
          </Pressable>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          UI_PREVIEW_MODE
            ? `Demo estimate. Ten minutes is not a confirmed delivery time. ${address}`
            : `Delivery location. ${address}`
        }
        onPress={openDeliveryPicker}
        style={({ pressed }) => [styles.locationCard, pressed ? styles.pressed : null]}>
        <View style={styles.locationPin}>
          {etaIcon ? (
            <CatalogImage
              source={{ uri: etaIcon }}
              style={styles.etaIcon}
              label="Preview delivery artwork. Not a confirmed delivery time."
            />
          ) : (
            <AppIcon name="mapPin" color={colors.primaryInk} size={iconSizes.indicator} />
          )}
        </View>
        <View style={styles.locationCopy}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.title}>
            {title}
          </Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.address}>
            {address}
          </Text>
        </View>
        <AppIcon name="chevronDown" color={colors.text} size={iconSizes.indicator} />
      </Pressable>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />

      <View style={styles.search}>
        <SearchBar />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.brightYellow,
    borderBottomLeftRadius: radii.sheet,
    borderBottomRightRadius: radii.sheet,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderWarm,
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 10,
    zIndex: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brandLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  brandName: {
    flexShrink: 1,
    fontFamily: fonts.extrabold,
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: -0.4,
    color: colors.text,
  },
  brandNameCompact: {
    fontSize: 18,
    lineHeight: 22,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  action: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(120, 83, 10, 0.16)',
  },
  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(120, 83, 10, 0.14)',
  },
  locationPin: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  etaIcon: {
    width: 18,
    height: 18,
  },
  locationCopy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.primaryInk,
  },
  address: {
    marginTop: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 17,
    color: colors.text,
  },
  pressed: {
    opacity: 0.78,
  },
  search: {
    marginTop: 2,
    ...shadow.soft,
  },
});
