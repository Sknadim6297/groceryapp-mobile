import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { useAuthSession } from '@/context/AuthSessionContext';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useCustomerStorageOwner } from '@/hooks/useCustomerStorageOwner';
import {
  buildUpdateAddressRequest,
  fetchAddressDetails,
  mergeRemoteAddressesIntoBook,
  updateAddress,
} from '@/services/customerAddressApi';
import { isDevOtpEnabled } from '@/services/devOtp';
import {
  activateDeviceSavedAddressStore,
  draftToSavedAddress,
  loadAddressBook,
  removeAddressFromList,
  saveAddressBook,
  withDefaultAddress,
} from '@/services/savedAddressStore';
import type { SavedAddress, SavedAddressDraft } from '@/types/savedAddress';
import {
  resolveConfirmedAfterDelete,
  shouldUpdateConfirmedAfterSave,
} from '@/utils/addressSelectionRules';
import { savedAddressToDeliveryLocation } from '@/utils/savedAddressMapping';
import { findDuplicateAddress, isAddressDraftReady } from '@/utils/savedAddressValidation';

type SaveAddressResult =
  | { ok: true; address: SavedAddress; serverSynced?: boolean; syncMessage?: string | null }
  | { ok: false; reason: 'validation' | 'duplicate' | 'no-owner' | 'missing' };

type SavedAddressesContextValue = {
  hydrated: boolean;
  ownerKey: string | null;
  addresses: SavedAddress[];
  defaultAddress: SavedAddress | null;
  refreshing: boolean;
  remoteError: string | null;
  syncNotice: string | null;
  refreshAddresses: () => Promise<void>;
  saveAddress: (draft: SavedAddressDraft, options?: { id?: string; makeDefault?: boolean }) => Promise<SaveAddressResult>;
  deleteAddress: (addressId: string) => Promise<boolean>;
  setDefaultAddress: (addressId: string) => Promise<boolean>;
  selectAddressForDelivery: (addressId: string) => boolean;
  clearActiveBook: () => void;
};

const SavedAddressesContext = createContext<SavedAddressesContextValue | null>(null);

const EMPTY_ADDRESSES: SavedAddress[] = [];

export function SavedAddressesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuthSession();
  const { confirmed, applyConfirmed, clearDelivery } = useDeliveryLocation();
  const { ready, owner: expectedOwner, scope } = useCustomerStorageOwner();
  const [activeScope, setActiveScope] = useState(scope);
  const [loadedScope, setLoadedScope] = useState<typeof scope | null>(null);
  const [storedAddresses, setAddresses] = useState<SavedAddress[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const confirmedRef = useRef(confirmed);
  const request = useRef<AbortController | null>(null);
  const mobile = session?.mobile;
  const customerId = session?.customerId;
  const hydrated = ready && (!expectedOwner || loadedScope === scope);
  const ownerKey = loadedScope === scope ? expectedOwner : null;
  const addresses = ownerKey ? storedAddresses : EMPTY_ADDRESSES;
  useEffect(() => {
    confirmedRef.current = confirmed;
  }, [confirmed]);

  const loadBook = useCallback(async (initial: boolean) => {
    if (!expectedOwner || !scope.isCurrent()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const isCurrent = () => scope.isCurrent() && !controller.signal.aborted;
    setRefreshing(!initial);
    setRemoteError(null);
    if (initial) setSyncNotice(null);
    try {
      if (Platform.OS !== 'web') await activateDeviceSavedAddressStore();
      const book = await loadAddressBook(expectedOwner);
      if (!isCurrent()) return;
      let next = book.addresses;
      if (mobile && !isDevOtpEnabled()) {
        const remote = await fetchAddressDetails(mobile, { customerId, signal: controller.signal });
        if (!isCurrent()) return;
        if (remote.ok) {
          if (remote.addresses.length > 0) {
            next = mergeRemoteAddressesIntoBook(next, remote.addresses);
            await saveAddressBook({ ownerKey: expectedOwner, addresses: next });
          }
        } else {
          setRemoteError(remote.message);
        }
      }
      if (!isCurrent()) return;
      setAddresses(next);
      const defaultAddress = next.find((address) => address.isDefault) ?? next[0];
      if (initial && defaultAddress && confirmedRef.current == null) {
        applyConfirmed(savedAddressToDeliveryLocation(defaultAddress), { defaultOnly: true });
      }
    } catch {
      if (isCurrent()) {
        if (initial) setAddresses(EMPTY_ADDRESSES);
        setRemoteError('Could not load saved addresses. Please try again.');
      }
    } finally {
      if (isCurrent()) {
        setLoadedScope(scope);
        setRefreshing(false);
      }
    }
  }, [applyConfirmed, customerId, expectedOwner, mobile, scope]);

  if (activeScope !== scope) {
    setActiveScope(scope);
    setAddresses(EMPTY_ADDRESSES);
    setRefreshing(false);
    setRemoteError(null);
    setSyncNotice(null);
  }

  useEffect(() => {
    let active = true;
    if (ready) void Promise.resolve().then(() => {
      if (active) void loadBook(true);
    });
    return () => {
      active = false;
      request.current?.abort();
    };
  }, [ready, loadBook]);

  const persist = useCallback(async (nextOwner: string, nextAddresses: SavedAddress[]) => {
    if (!scope.isCurrent()) return false;
    request.current?.abort();
    setRefreshing(false);
    setAddresses(nextAddresses);
    await saveAddressBook({ ownerKey: nextOwner, addresses: nextAddresses });
    return scope.isCurrent();
  }, [scope]);

  const refreshAddresses = useCallback(() => loadBook(false), [loadBook]);

  const syncAddressBookToServer = useCallback(
    async (nextAddresses: SavedAddress[]): Promise<{ synced: boolean; message: string | null }> => {
      if (!scope.isCurrent()) return { synced: false, message: null };
      if (!mobile || isDevOtpEnabled() || nextAddresses.length === 0) {
        setSyncNotice(null);
        return { synced: false, message: null };
      }
      const built = buildUpdateAddressRequest(mobile, nextAddresses);
      if (!built.ok) {
        setSyncNotice(built.message);
        return { synced: false, message: built.message };
      }
      try {
        const result = await updateAddress(built.body);
        if (!scope.isCurrent()) return { synced: false, message: null };
        if (result.ok) {
          setSyncNotice(null);
          return { synced: true, message: result.message };
        }
        const msg = `Saved on this device. Server sync was not confirmed (${result.message}).`;
        setSyncNotice(msg);
        return { synced: false, message: result.message };
      } catch {
        const msg = 'Saved on this device. Server address sync failed.';
        if (scope.isCurrent()) setSyncNotice(msg);
        return { synced: false, message: msg };
      }
    },
    [mobile, scope],
  );

  const saveAddress = useCallback(
    async (draft: SavedAddressDraft, options?: { id?: string; makeDefault?: boolean }): Promise<SaveAddressResult> => {
      const nextOwner = ownerKey;
      if (!nextOwner || !scope.isCurrent()) {
        return { ok: false, reason: 'no-owner' };
      }
      if (!isAddressDraftReady(draft)) {
        return { ok: false, reason: 'validation' };
      }
      if (findDuplicateAddress(addresses, draft, options?.id)) {
        return { ok: false, reason: 'duplicate' };
      }

      let next = [...addresses];
      if (options?.id) {
        const index = next.findIndex((address) => address.id === options.id);
        if (index < 0) {
          return { ok: false, reason: 'missing' };
        }
        const previous = next[index];
        const updated = draftToSavedAddress(draft, {
          id: previous.id,
          isDefault: options.makeDefault === true ? true : previous.isDefault,
        });
        next[index] = updated;
        if (updated.isDefault) {
          next = withDefaultAddress(next, updated.id);
        }
        if (!(await persist(nextOwner, next))) return { ok: false, reason: 'no-owner' };
        if (
          shouldUpdateConfirmedAfterSave({
            saved: updated,
            confirmedId: confirmedRef.current?.id,
          })
        ) {
          applyConfirmed(savedAddressToDeliveryLocation(updated));
        }
        const sync = await syncAddressBookToServer(next);
        if (!scope.isCurrent()) return { ok: false, reason: 'no-owner' };
        return {
          ok: true,
          address: updated,
          serverSynced: sync.synced,
          syncMessage: sync.message,
        };
      }

      const makeDefault = options?.makeDefault === true || next.length === 0;
      const created = draftToSavedAddress(draft, { isDefault: makeDefault });
      next = makeDefault ? withDefaultAddress([...next, created], created.id) : [...next, created];
      if (!(await persist(nextOwner, next))) return { ok: false, reason: 'no-owner' };
      if (
        shouldUpdateConfirmedAfterSave({
          saved: created,
          confirmedId: confirmedRef.current?.id,
        })
      ) {
        applyConfirmed(savedAddressToDeliveryLocation(created));
      }
      const sync = await syncAddressBookToServer(next);
      if (!scope.isCurrent()) return { ok: false, reason: 'no-owner' };
      return {
        ok: true,
        address: created,
        serverSynced: sync.synced,
        syncMessage: sync.message,
      };
    },
    [addresses, applyConfirmed, ownerKey, persist, scope, syncAddressBookToServer],
  );

  const deleteAddress = useCallback(
    async (addressId: string) => {
      if (!ownerKey) {
        return false;
      }
      const existing = addresses.find((address) => address.id === addressId);
      if (!existing) {
        return false;
      }
      const next = removeAddressFromList(addresses, addressId);
      if (!(await persist(ownerKey, next))) return false;
      const decision = resolveConfirmedAfterDelete({
        confirmedId: confirmedRef.current?.id,
        deletedId: addressId,
        nextAddresses: next,
      });
      if (decision === 'clear') {
        clearDelivery();
      } else if (decision !== 'keep') {
        const selected = next.find((address) => address.id === decision.applyId);
        if (selected) {
          applyConfirmed(savedAddressToDeliveryLocation(selected));
        }
      }
      if (next.length > 0) {
        await syncAddressBookToServer(next);
      } else {
        setSyncNotice(null);
      }
      return scope.isCurrent();
    },
    [addresses, applyConfirmed, clearDelivery, ownerKey, persist, scope, syncAddressBookToServer],
  );

  const setDefaultAddress = useCallback(
    async (addressId: string) => {
      if (!ownerKey) {
        return false;
      }
      if (!addresses.some((address) => address.id === addressId)) {
        return false;
      }
      const next = withDefaultAddress(addresses, addressId);
      if (!(await persist(ownerKey, next))) return false;
      const selected = next.find((address) => address.id === addressId);
      if (selected) {
        applyConfirmed(savedAddressToDeliveryLocation(selected));
      }
      await syncAddressBookToServer(next);
      return scope.isCurrent();
    },
    [addresses, applyConfirmed, ownerKey, persist, scope, syncAddressBookToServer],
  );

  const selectAddressForDelivery = useCallback(
    (addressId: string) => {
      if (!scope.isCurrent()) return false;
      const selected = addresses.find((address) => address.id === addressId);
      if (!selected) {
        return false;
      }
      applyConfirmed(savedAddressToDeliveryLocation(selected));
      return true;
    },
    [addresses, applyConfirmed, scope],
  );

  const clearActiveBook = useCallback(() => {
    request.current?.abort();
    setLoadedScope(null);
    setAddresses([]);
    setRemoteError(null);
    setSyncNotice(null);
  }, []);

  const value = useMemo(
    () => ({
      hydrated,
      ownerKey,
      addresses,
      defaultAddress: addresses.find((address) => address.isDefault) ?? addresses[0] ?? null,
      refreshing: refreshing && loadedScope === scope,
      remoteError: loadedScope === scope ? remoteError : null,
      syncNotice: loadedScope === scope ? syncNotice : null,
      refreshAddresses,
      saveAddress,
      deleteAddress,
      setDefaultAddress,
      selectAddressForDelivery,
      clearActiveBook,
    }),
    [
      addresses,
      clearActiveBook,
      deleteAddress,
      hydrated,
      loadedScope,
      ownerKey,
      refreshAddresses,
      refreshing,
      remoteError,
      saveAddress,
      scope,
      selectAddressForDelivery,
      setDefaultAddress,
      syncNotice,
    ],
  );

  return <SavedAddressesContext.Provider value={value}>{children}</SavedAddressesContext.Provider>;
}

export function useSavedAddresses(): SavedAddressesContextValue {
  const value = useContext(SavedAddressesContext);
  if (!value) {
    throw new Error('useSavedAddresses must be used within SavedAddressesProvider');
  }
  return value;
}
