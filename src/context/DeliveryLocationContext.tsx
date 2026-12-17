import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Href } from 'expo-router';
import { Platform } from 'react-native';

import { useCustomerStorageOwner } from '@/hooks/useCustomerStorageOwner';
import type { LocationIntent } from '@/navigation/locationFlow';
import {
  activateDeviceConfirmedDeliveryStore,
  clearConfirmedDelivery,
  loadConfirmedDelivery,
  saveConfirmedDelivery,
} from '@/services/confirmedDeliveryStore';
import type { DeliveryLocation } from '@/types/location';

type BeginLocationEditOptions = {
  /** Screen to reopen after Set Location (must not be the location picker itself). */
  returnTo?: Href;
};

type DeliveryLocationContextValue = {
  selection: DeliveryLocation | null;
  confirmed: DeliveryLocation | null;
  locationIntent: LocationIntent;
  /** Caller screen for Set Location exit. Cleared after a successful confirm navigation. */
  returnTo: Href | null;
  /** When true, Location Continue returns to the address form instead of onboarding/home. */
  addressBookPick: boolean;
  /** When address-book pick should return to checkout/cart select mode after save. */
  addressBookSelectMode: boolean;
  /** Filled when Location Continue finishes an address-book pick. */
  addressBookResult: DeliveryLocation | null;
  setSelection: (location: DeliveryLocation | null) => void;
  beginLocationEdit: (intent: LocationIntent, options?: BeginLocationEditOptions) => void;
  beginAddressBookPick: (options?: { selectMode?: boolean; returnTo?: Href }) => void;
  clearAddressBookPick: () => void;
  completeAddressBookPick: (location?: DeliveryLocation | null) => DeliveryLocation | null;
  consumeAddressBookResult: () => void;
  consumeReturnTo: () => Href | null;
  confirmSelection: () => void;
  applyConfirmed: (location: DeliveryLocation, options?: { defaultOnly?: boolean }) => void;
  clearDelivery: (options?: { memoryOnly?: boolean }) => void;
};

const DeliveryLocationContext = createContext<DeliveryLocationContextValue | null>(null);

export function DeliveryLocationProvider({ children }: { children: ReactNode }) {
  const { ready, owner, scope } = useCustomerStorageOwner();
  const [activeScope, setActiveScope] = useState(scope);
  const [selection, setSelectionState] = useState<DeliveryLocation | null>(null);
  const [confirmed, setConfirmed] = useState<DeliveryLocation | null>(null);
  const [locationIntent, setLocationIntent] = useState<LocationIntent>('change');
  const [returnTo, setReturnTo] = useState<Href | null>(null);
  const [addressBookPick, setAddressBookPick] = useState(false);
  const [addressBookSelectMode, setAddressBookSelectMode] = useState(false);
  const [addressBookResult, setAddressBookResult] = useState<DeliveryLocation | null>(null);
  const selectionEdited = useRef<typeof scope | null>(null);
  if (activeScope !== scope) {
    setActiveScope(scope);
    setSelectionState(null);
    setConfirmed(null);
    setLocationIntent('change');
    setReturnTo(null);
    setAddressBookPick(false);
    setAddressBookSelectMode(false);
    setAddressBookResult(null);
  }

  // Restore the last customer-confirmed pin after an app restart (never overwrites a newer pick).
  useEffect(() => {
    if (!ready || !owner) return;
    let cancelled = false;
    void (async () => {
      if (Platform.OS !== 'web') {
        await activateDeviceConfirmedDeliveryStore();
      }
      const restored = await loadConfirmedDelivery(owner);
      if (cancelled || !scope.isCurrent() || selectionEdited.current === scope || !restored) {
        return;
      }
      setConfirmed(restored);
      setSelectionState(restored);
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, owner, scope]);

  const clearDelivery = useCallback((options?: { memoryOnly?: boolean }) => {
    if (!scope.isCurrent()) return;
    selectionEdited.current = scope;
    if (owner && !options?.memoryOnly) void clearConfirmedDelivery(owner);
    setSelectionState(null);
    setConfirmed(null);
    setLocationIntent('change');
    setReturnTo(null);
    setAddressBookPick(false);
    setAddressBookSelectMode(false);
    setAddressBookResult(null);
  }, [owner, scope]);
  const setSelection = useCallback((location: DeliveryLocation | null) => {
    if (!scope.isCurrent()) return;
    selectionEdited.current = scope;
    setSelectionState(location);
  }, [scope]);
  const beginLocationEdit = useCallback((intent: LocationIntent, options?: BeginLocationEditOptions) => {
    setLocationIntent(intent);
    setReturnTo(options?.returnTo ?? null);
    setAddressBookPick(false);
    setAddressBookSelectMode(false);
  }, []);
  const beginAddressBookPick = useCallback((options?: { selectMode?: boolean; returnTo?: Href }) => {
    setAddressBookPick(true);
    setAddressBookSelectMode(options?.selectMode === true);
    setAddressBookResult(null);
    setReturnTo(options?.returnTo ?? null);
    setLocationIntent('change');
  }, []);
  const clearAddressBookPick = useCallback(() => {
    setAddressBookPick(false);
  }, []);
  const completeAddressBookPick = useCallback(
    (location?: DeliveryLocation | null) => {
      if (!scope.isCurrent()) return null;
      const picked = location ?? selection;
      setAddressBookPick(false);
      setAddressBookResult(picked);
      return picked;
    },
    [scope, selection],
  );
  const consumeAddressBookResult = useCallback(() => {
    setAddressBookResult(null);
  }, []);
  const consumeReturnTo = useCallback(() => {
    const next = returnTo;
    setReturnTo(null);
    return next;
  }, [returnTo]);
  const confirmSelection = useCallback(() => {
    if (!scope.isCurrent()) return;
    selectionEdited.current = scope;
    setConfirmed(selection);
  }, [scope, selection]);
  const applyConfirmed = useCallback((location: DeliveryLocation, options?: { defaultOnly?: boolean }) => {
    if (!scope.isCurrent()) return;
    if (options?.defaultOnly) {
      setSelectionState((current) => current ?? location);
      setConfirmed((current) => current ?? location);
      return;
    }
    selectionEdited.current = scope;
    setSelectionState(location);
    setConfirmed(location);
    // Saved-book picks are restored by the address book; every other pick is kept on the device.
    if (owner) void saveConfirmedDelivery(location, owner);
  }, [owner, scope]);
  const value = useMemo(
    () => ({
      selection,
      confirmed,
      locationIntent,
      returnTo,
      addressBookPick,
      addressBookSelectMode,
      addressBookResult,
      setSelection,
      beginLocationEdit,
      beginAddressBookPick,
      clearAddressBookPick,
      completeAddressBookPick,
      consumeAddressBookResult,
      consumeReturnTo,
      confirmSelection,
      applyConfirmed,
      clearDelivery,
    }),
    [
      selection,
      confirmed,
      locationIntent,
      returnTo,
      addressBookPick,
      addressBookSelectMode,
      addressBookResult,
      setSelection,
      beginLocationEdit,
      beginAddressBookPick,
      clearAddressBookPick,
      completeAddressBookPick,
      consumeAddressBookResult,
      consumeReturnTo,
      confirmSelection,
      applyConfirmed,
      clearDelivery,
    ],
  );

  return <DeliveryLocationContext.Provider value={value}>{children}</DeliveryLocationContext.Provider>;
}

export function useDeliveryLocation(): DeliveryLocationContextValue {
  const value = useContext(DeliveryLocationContext);

  if (!value) {
    throw new Error('useDeliveryLocation must be used within DeliveryLocationProvider');
  }

  return value;
}
