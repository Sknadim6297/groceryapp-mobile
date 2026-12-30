import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState, type Ref } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CatalogImage } from '@/components/home/CatalogImage';
import { SearchBar, type SearchBarHandle } from '@/components/home/SearchBar';
import { SideMenu } from '@/components/home/SideMenu';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { PressScale } from '@/components/ui/Motion';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, iconSizes, radii } from '@/constants/theme';
import { locationRoutes } from '@/navigation/locationRoutes';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useNotificationInbox } from '@/context/NotificationInboxContext';
import { previewDeliveryIconUrl } from '@/data/previewImageCatalog';
import { formatDeliveryAddress } from '@/data/referenceLocations';

const SELECT_LOCATION = 'Select delivery location';

type DeliveryHeaderProps = {
  searchRef?: Ref<SearchBarHandle>;
};

export function DeliveryHeader({ searchRef }: DeliveryHeaderProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { confirmed, beginLocationEdit } = useDeliveryLocation();
  const { unreadCount } = useNotificationInbox();
  const reduced = useReducedMotion();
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

  const ring = useSharedValue(0);
  useEffect(() => {
    if (unreadCount <= 0 || reduced) {
      return;
    }
    ring.set(
      withDelay(
        500,
        withSequence(
          withTiming(1, { duration: 90 }),
          withTiming(-1, { duration: 140 }),
          withTiming(0.6, { duration: 120 }),
          withTiming(-0.3, { duration: 110 }),
          withTiming(0, { duration: 100 }),
        ),
      ),
    );
  }, [reduced, ring, unreadCount]);
  const bellStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${ring.get() * 16}deg` }] }));

  function openDeliveryPicker() {
    beginLocationEdit('change', { returnTo: '/home' });
    router.push(locationRoutes.search);
  }

  return (
    <View style={[styles.header, { paddingTop: insets.top + (compact ? 8 : 12) }]}>
      <View pointerEvents="none" aria-hidden style={styles.backdrop}>
        <LinearGradient
          colors={[colors.primary, colors.brightYellow, colors.softYellow]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.6, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.haloLarge} />
        <View style={styles.haloSmall} />
      </View>

      <View style={styles.brandRow}>
        <View style={styles.brandLeft}>
          <View style={styles.logoPlate}>
            <BrandLogo height={compact ? 30 : 34} radius={10} />
          </View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.15}
            style={[styles.brandName, compact && styles.brandNameCompact]}>
            MayapurBazaar
          </Text>
        </View>

        <View style={styles.actions}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel={
              unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
            }
            hitSlop={4}
            pressedScale={0.9}
            onPress={() => router.push('/notifications')}
            style={styles.action}
            testID="home-header-notifications">
            <Animated.View style={bellStyle}>
              <AppIcon name="bell" color={colors.text} size={iconSizes.action} />
            </Animated.View>
            {unreadCount > 0 ? (
              <View style={styles.badge} aria-hidden accessibilityElementsHidden>
                <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : String(unreadCount)}</Text>
              </View>
            ) : null}
          </PressScale>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Menu"
            accessibilityState={{ expanded: menuOpen }}
            aria-expanded={menuOpen}
            hitSlop={4}
            pressedScale={0.9}
            onPress={() => setMenuOpen(true)}
            style={styles.action}>
            <AppIcon name="menu" color={colors.text} size={iconSizes.action} />
          </PressScale>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          UI_PREVIEW_MODE
            ? `Demo estimate. Ten minutes is not a confirmed delivery time. ${address}`
            : `Delivery location. ${address}`
        }
        accessibilityHint="Change delivery location"
        onPress={openDeliveryPicker}
        style={({ pressed }) => [styles.locationCard, pressed ? styles.pressed : null]}>
        <View style={[styles.locationPin, etaIcon ? styles.locationPinArt : null]}>
          {etaIcon ? (
            <CatalogImage
              source={{ uri: etaIcon }}
              style={styles.etaIcon}
              label="Preview delivery artwork. Not a confirmed delivery time."
            />
          ) : (
            <AppIcon name="mapPin" color={colors.primary} size={iconSizes.indicator} />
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
        <View style={styles.chevron}>
          <AppIcon name="chevronDown" color={colors.text} size={iconSizes.indicator} />
        </View>
      </Pressable>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />

      <SearchBar ref={searchRef} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.brightYellow,
    borderBottomLeftRadius: radii.sheet + 4,
    borderBottomRightRadius: radii.sheet + 4,
    paddingHorizontal: 16,
    paddingBottom: 18,
    gap: 12,
    zIndex: 10,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    borderBottomLeftRadius: radii.sheet + 4,
    borderBottomRightRadius: radii.sheet + 4,
    overflow: 'hidden',
  },
  haloLarge: {
    position: 'absolute',
    top: -90,
    right: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  haloSmall: {
    position: 'absolute',
    bottom: -70,
    left: -40,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(212, 167, 44, 0.14)',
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
    gap: 10,
  },
  logoPlate: {
    padding: 2,
    borderRadius: radii.sm,
    backgroundColor: colors.white,
  },
  brandName: {
    flexShrink: 1,
    fontFamily: fonts.extrabold,
    fontSize: 21,
    lineHeight: 26,
    letterSpacing: -0.5,
    color: colors.text,
  },
  brandNameCompact: {
    fontSize: 17,
    lineHeight: 22,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  action: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.9)',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 3,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.white,
  },
  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radii.md,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.7)',
  },
  locationPin: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  locationPinArt: {
    backgroundColor: colors.white,
  },
  etaIcon: {
    width: 24,
    height: 24,
  },
  locationCopy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.2,
    color: colors.primaryInk,
  },
  address: {
    marginTop: 1,
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  chevron: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
