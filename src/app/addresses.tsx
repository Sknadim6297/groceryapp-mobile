import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ShopEmptyState } from '@/components/catalog/ShopCategoryNav';
import { ShopHeader } from '@/components/catalog/ShopHeader';
import {
  AddAddressButton,
  AddressNotice,
  DeleteAddressSheet,
  SavedAddressCard,
  SavedAddressSkeleton,
} from '@/components/location/SavedAddressCard';
import { BRAND_NAME } from '@/constants/brand';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useSavedAddresses } from '@/context/SavedAddressesContext';
import { resolveAddressBookAddReturnTo, resolveLocationExitHref } from '@/navigation/locationFlow';
import { locationRoutes } from '@/navigation/locationRoutes';
import { profileRoutes } from '@/navigation/profileRoutes';
import { canUseDevelopmentHome, isDevOtpEnabled } from '@/services/devOtp';
import type { SavedAddress } from '@/types/savedAddress';
import { contentColumnWidth } from '@/utils/contentWidth';
import { formatIndiaMobileDisplay, isValidIndiaMobile } from '@/utils/phoneValidation';
import { displayAddressLabel } from '@/utils/savedAddressValidation';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function AddressesScreen() {
  const { session, devSession } = useAuthSession();
  return <AccountAddresses key={JSON.stringify([session?.mobile, session?.customerId, devSession?.mobile])} />;
}

function AccountAddresses() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = contentColumnWidth(width) < 360;
  const gutter = compact ? space.md : homeLayout.gutter;
  const sides = { paddingLeft: gutter + insets.left, paddingRight: gutter + insets.right };
  const params = useLocalSearchParams<{ mode?: string | string[] }>();
  const selectMode = firstParam(params.mode) === 'select';
  const { hydrated: authHydrated, session, devSession } = useAuthSession();
  const {
    hydrated,
    addresses,
    refreshing,
    remoteError,
    syncNotice,
    refreshAddresses,
    deleteAddress,
    setDefaultAddress,
    selectAddressForDelivery,
  } = useSavedAddresses();
  const canRefreshRemote = Boolean(session?.mobile && !isDevOtpEnabled());
  const { beginAddressBookPick, returnTo, confirmed } = useDeliveryLocation();
  const [pendingDelete, setPendingDelete] = useState<SavedAddress | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const cancelDelete = useCallback(() => setPendingDelete(null), []);

  const contactPhone = session?.mobile ?? devSession?.mobile ?? '';
  const phoneLabel = isValidIndiaMobile(contactPhone)
    ? `+91 ${formatIndiaMobileDisplay(contactPhone)}`
    : contactPhone || 'Phone not on file';

  function openAddAddress() {
    beginAddressBookPick({
      selectMode,
      returnTo: resolveAddressBookAddReturnTo({ selectMode, existingReturnTo: returnTo }),
    });
    router.push(locationRoutes.search);
  }

  // Delivery picking uses the unified Select Delivery Location screen only.
  if (selectMode) {
    return <Redirect href={locationRoutes.search} />;
  }

  const header = (badge?: string) => (
    <ShopHeader
      title="My Addresses"
      eyebrow={BRAND_NAME}
      badge={badge}
      compact={compact}
      fallbackHref={profileRoutes.profile}
      actions={<></>}
      idPrefix="addresses"
    />
  );

  if (!authHydrated || !hydrated) {
    return (
      <View style={styles.screen}>
        <View style={styles.column}>
          {header()}
          <View style={sides}>
            <SavedAddressSkeleton />
          </View>
        </View>
      </View>
    );
  }

  if (!session && !canUseDevelopmentHome(devSession)) {
    if (!focused) {
      return null;
    }
    return <Redirect href={profileRoutes.login} />;
  }

  async function onDefault(address: SavedAddress) {
    setBusyId(address.id);
    setNotice(null);
    const ok = await setDefaultAddress(address.id);
    setBusyId(null);
    setNotice(ok ? 'Default delivery address updated.' : 'Could not update the default address.');
  }

  function onSelect(address: SavedAddress) {
    const ok = selectAddressForDelivery(address.id);
    if (!ok) {
      setNotice('Could not select this address.');
      return;
    }
    if (selectMode) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace(resolveLocationExitHref(returnTo, '/cart'));
      }
      return;
    }
    setNotice(`Delivering to ${displayAddressLabel(address)}.`);
  }

  async function confirmDelete() {
    if (!pendingDelete) {
      return;
    }
    const id = pendingDelete.id;
    setBusyId(id);
    setRemovingId(id);
    setPendingDelete(null);
    const ok = await deleteAddress(id);
    setBusyId(null);
    setRemovingId(null);
    setNotice(ok ? 'Address removed.' : 'Could not remove this address.');
  }

  const banner = notice || syncNotice || remoteError;
  const bannerTone = notice
    ? notice.startsWith('Could not')
      ? 'error'
      : 'success'
    : syncNotice
      ? 'info'
      : 'error';

  return (
    <View style={styles.screen} testID="location-addresses-screen">
      <View style={styles.column}>
        {header(addresses.length > 0 ? `${addresses.length} saved` : undefined)}

        {banner ? (
          <View style={[styles.bannerWrap, sides]}>
            <AddressNotice
              message={banner}
              tone={bannerTone}
              onRetry={remoteError && canRefreshRemote ? () => void refreshAddresses() : undefined}
            />
          </View>
        ) : null}

        {addresses.length === 0 ? (
          <ScrollView
            contentContainerStyle={[styles.empty, sides, { paddingBottom: Math.max(insets.bottom, 24) }]}
            showsVerticalScrollIndicator={false}>
            <ShopEmptyState
              icon="addresses"
              title="No saved addresses yet"
              body="Add a delivery address once and reuse it at checkout."
              actions={[{ label: 'Add New Address', onPress: openAddAddress, testID: 'addresses-empty-add' }]}
            />
          </ScrollView>
        ) : (
          <FlatList
            style={styles.fill}
            data={addresses}
            extraData={`${confirmed?.id ?? ''}|${busyId ?? ''}|${removingId ?? ''}|${compact}`}
            keyExtractor={(item) => item.id}
            refreshControl={
              canRefreshRemote ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => void refreshAddresses()}
                  tintColor={colors.primaryInk}
                  colors={[colors.primaryInk]}
                />
              ) : undefined
            }
            contentContainerStyle={[styles.list, sides]}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={<Text style={styles.hint}>Tap an address to deliver there.</Text>}
            renderItem={({ item, index }) => (
              <SavedAddressCard
                address={item}
                index={index}
                phoneLabel={phoneLabel}
                selected={confirmed?.id === item.id}
                busy={busyId === item.id}
                removing={removingId === item.id}
                compact={compact}
                onSelect={() => onSelect(item)}
                onEdit={() =>
                  router.push({
                    pathname: '/address-form',
                    params: { id: item.id, ...(selectMode ? { mode: 'select' } : {}) },
                  })
                }
                onDefault={() => void onDefault(item)}
                onDelete={() => setPendingDelete(item)}
              />
            )}
          />
        )}

        {addresses.length > 0 ? (
          <View
            style={[
              styles.footer,
              sides,
              { paddingBottom: Math.max(insets.bottom, space.md) + (insets.bottom > 0 ? space.xs : 0) },
            ]}>
            <AddAddressButton onPress={openAddAddress} testID="addresses-add-new" />
          </View>
        ) : null}
      </View>

      <DeleteAddressSheet address={pendingDelete} onCancel={cancelDelete} onConfirm={() => void confirmDelete()} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.warmBackground,
  },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: homeLayout.maxWidth,
  },
  fill: {
    flex: 1,
  },
  bannerWrap: {
    paddingTop: space.md,
  },
  empty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  list: {
    gap: space.md,
    paddingTop: space.lg,
    paddingBottom: space.xl,
  },
  hint: {
    paddingHorizontal: 2,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  footer: {
    paddingTop: space.md,
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
    borderColor: colors.borderWarm,
    ...shadow.fab,
    shadowOffset: { width: 0, height: -4 },
  },
});
