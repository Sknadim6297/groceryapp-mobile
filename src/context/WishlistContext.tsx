import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { useCustomerStorageOwner } from '@/hooks/useCustomerStorageOwner';
import {
  activateDeviceWishlistStore,
  addWishlistId,
  loadWishlistIds,
  removeWishlistId,
  saveWishlistIds,
  toggleWishlistId,
  wishlistOwnerKey,
} from '@/services/wishlistStore';

type WishlistContextValue = {
  hydrated: boolean;
  ownerKey: string | null;
  ids: string[];
  count: number;
  isSaved: (productId: string) => boolean;
  toggle: (productId: string) => void;
  add: (productId: string) => void;
  remove: (productId: string) => void;
  clearWishlist: () => void;
};

const WishlistContext = createContext<WishlistContextValue | null>(null);

const EMPTY_WISHLIST: string[] = [];

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { ready, owner, scope } = useCustomerStorageOwner();
  const ownerKey = owner ?? wishlistOwnerKey(null);
  const [activeScope, setActiveScope] = useState(scope);
  const [loadedScope, setLoadedScope] = useState<typeof scope | null>(null);
  const [storedIds, setIds] = useState<string[]>([]);
  const hydrated = ready && loadedScope === scope;
  const ids = hydrated ? storedIds : EMPTY_WISHLIST;

  if (activeScope !== scope) {
    setActiveScope(scope);
    setIds(EMPTY_WISHLIST);
  }

  useEffect(() => {
    if (!ready) return;
    void (async () => {
      if (Platform.OS !== 'web') await activateDeviceWishlistStore();
      const loaded = await loadWishlistIds(ownerKey);
      if (!scope.isCurrent()) return;
      setIds(loaded);
      setLoadedScope(scope);
    })().catch(() => {});
  }, [ready, ownerKey, scope]);

  useEffect(() => {
    if (hydrated) void saveWishlistIds(ownerKey, ids).catch(() => {});
  }, [hydrated, ids, ownerKey]);

  const isSaved = useCallback((productId: string) => ids.includes(productId.trim()), [ids]);

  const toggle = useCallback((productId: string) => {
    if (hydrated && scope.isCurrent()) setIds((current) => toggleWishlistId(current, productId));
  }, [hydrated, scope]);

  const add = useCallback((productId: string) => {
    if (hydrated && scope.isCurrent()) setIds((current) => addWishlistId(current, productId));
  }, [hydrated, scope]);

  const remove = useCallback((productId: string) => {
    if (hydrated && scope.isCurrent()) setIds((current) => removeWishlistId(current, productId));
  }, [hydrated, scope]);

  const clearWishlist = useCallback(() => {
    if (hydrated && scope.isCurrent()) setIds(EMPTY_WISHLIST);
  }, [hydrated, scope]);

  const value = useMemo(
    () => ({
      hydrated,
      ownerKey: hydrated ? ownerKey : null,
      ids,
      count: ids.length,
      isSaved,
      toggle,
      add,
      remove,
      clearWishlist,
    }),
    [add, clearWishlist, hydrated, ids, isSaved, ownerKey, remove, toggle],
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist(): WishlistContextValue {
  const value = useContext(WishlistContext);
  if (!value) {
    throw new Error('useWishlist must be used within WishlistProvider');
  }
  return value;
}
