import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { useAuthSession } from '@/context/AuthSessionContext';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import { useCustomerStorageOwner } from '@/hooks/useCustomerStorageOwner';
import { useNetworkConnectivity } from '@/hooks/useNetworkConnectivity';
import {
  activateDeviceCartStore,
  enqueueCartSyncOperation,
  cartOwnerKey,
  loadCartQuantities,
  loadCartSyncState,
  loadGuestCartQuantities,
  normalizeCartQuantities,
  saveCartQuantities,
  type CartSyncOperation,
} from '@/services/cartStore';
import { loadAuthSession, isUsableSession } from '@/services/authSession';
import {
  createCartMutationId,
  flushCustomerCartQueue,
  reconcileCustomerCart,
} from '@/services/customerCartSync';

export type CheckoutMode = 'CART_CHECKOUT' | 'BUY_NOW_CHECKOUT';

/** Isolated Buy Now session — never merges into the persistent cart. */
export type BuyNowSession = {
  mode: 'BUY_NOW_CHECKOUT';
  productId: string;
  quantity: number;
  sessionId: string;
};

type MockCartContextValue = {
  /** False until the owner-scoped cart has been restored from device storage. */
  hydrated: boolean;
  /** Persistent basket (badge + Cart tab). */
  quantities: Record<string, number>;
  /** Active Buy Now session, if any. */
  buyNowSession: BuyNowSession | null;
  checkoutMode: CheckoutMode;
  isBuyNow: boolean;
  /**
   * Items for Checkout / Payment only.
   * BUY_NOW_CHECKOUT → session product only.
   * CART_CHECKOUT → persistent cart.
   */
  checkoutQuantities: Record<string, number>;
  totalCount: number;
  leaveAtDoor: boolean;
  add: (productId: string) => void;
  addToCart: (productId: string, quantity?: number) => void;
  /** Cart qty edits always touch the persistent cart (never the Buy Now session). */
  setQuantity: (productId: string, quantity: number) => void;
  /** Buy Now qty edits (checkout screen) — session only. */
  setBuyNowQuantity: (quantity: number) => void;
  /**
   * Start / replace a Buy Now session. Does not change the cart.
   * Returns the session (sync) so navigation can happen immediately.
   */
  startBuyNow: (productId: string, quantity: number) => BuyNowSession | null;
  clearBuyNow: () => void;
  /** Empties the persistent basket for the active owner (not Buy Now). */
  clearCart: () => void;
  /** Removes only purchased quantities from the active owner's persistent basket. */
  clearPurchasedItems: (items: readonly { id: string; quantity: number }[]) => void;
  /** Completes a verified server-side cart order and removes its purchased quantities. */
  completeServerOrder: (orderId: string) => Promise<void>;
  setLeaveAtDoor: (value: boolean) => void;
};

const MockCartContext = createContext<MockCartContextValue | null>(null);

const EMPTY_CART: Record<string, number> = {};

function withQuantity(
  current: Record<string, number>,
  productId: string,
  quantity: number,
): Record<string, number> {
  const id = productId.trim();
  if (!id) {
    return current;
  }
  const next = { ...current };
  const clamped = Math.min(99, Math.max(0, Math.floor(quantity)));
  if (clamped <= 0) {
    delete next[id];
  } else {
    next[id] = clamped;
  }
  return next;
}

function isServerProductId(productId: string): boolean {
  const value = Number(productId);
  return /^\d+$/.test(productId) &&
    String(value) === productId &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= 2147483647;
}

function mergeServerCartWithLocalOnlyItems(
  serverQuantities: Record<string, number>,
  localQuantities: Record<string, number>,
): Record<string, number> {
  const merged = normalizeCartQuantities(serverQuantities);
  for (const [productId, quantity] of Object.entries(localQuantities)) {
    if (!isServerProductId(productId)) merged[productId] = quantity;
  }
  return merged;
}

let buyNowSessionSeq = 0;

export function MockCartProvider({ children }: { children: ReactNode }) {
  const { ready, owner, scope } = useCustomerStorageOwner();
  const { session } = useAuthSession();
  const sessionMobile = session?.mobile;
  const network = useNetworkConnectivity();
  const ownerKey = owner ?? cartOwnerKey(null);
  const syncOwnerKey = `${ownerKey}|company:${PRODUCTS_COMPANY}`;
  const [activeScope, setActiveScope] = useState(scope);
  const [loadedScope, setLoadedScope] = useState<typeof scope | null>(null);
  const [storedQuantities, setQuantities] = useState<Record<string, number>>({});
  const [buyNow, setBuyNow] = useState<{ scope: typeof scope; session: BuyNowSession } | null>(null);
  const [door, setDoor] = useState<{ scope: typeof scope; value: boolean } | null>(null);
  const syncBuyNow = useRef<typeof buyNow>(null);
  const quantitiesRef = useRef<Record<string, number>>(EMPTY_CART);
  const localRevision = useRef(0);
  const buyNowTapLock = useRef(0);
  const hydrated = ready && loadedScope === scope;
  const quantities = hydrated ? storedQuantities : EMPTY_CART;
  const leaveAtDoor = door?.scope === scope && door.value;

  if (activeScope !== scope) {
    setActiveScope(scope);
    setBuyNow(null);
    setDoor(null);
    setQuantities(EMPTY_CART);
  }

  useEffect(() => {
    quantitiesRef.current = EMPTY_CART;
    localRevision.current += 1;
  }, [scope]);

  useEffect(() => {
    syncBuyNow.current = null;
    if (!ready) return;
    void (async () => {
      await activateDeviceCartStore();
      const guestQuantities = ownerKey === cartOwnerKey(null)
        ? {}
        : await loadGuestCartQuantities();
      if (
        sessionMobile &&
        PRODUCTS_COMPANY &&
        Object.keys(guestQuantities).length > 0
      ) {
        const syncState = await loadCartSyncState(syncOwnerKey);
        const items = Object.entries(guestQuantities)
          .filter(([productId]) => isServerProductId(productId))
          .map(([productId, quantity]) => ({ productId, quantity }));
        if (syncState.initialized && items.length > 0) {
          await enqueueCartSyncOperation(syncOwnerKey, {
            mutationId: createCartMutationId(),
            kind: 'merge',
            items,
          });
        }
      }
      const restored = await loadCartQuantities(ownerKey);
      if (!scope.isCurrent()) return;
      quantitiesRef.current = restored;
      localRevision.current += 1;
      setQuantities(restored);
      setLoadedScope(scope);
    })().catch((error: unknown) => {
      if (scope.isCurrent()) {
        console.error('Unable to restore the saved cart from device storage.', error);
      }
    });
  }, [ready, ownerKey, scope, sessionMobile, syncOwnerKey]);

  useEffect(() => {
    if (hydrated) {
      void saveCartQuantities(ownerKey, quantities).catch((error: unknown) => {
        if (scope.isCurrent()) {
          console.error('Unable to save the cart to device storage.', error);
        }
      });
    }
  }, [hydrated, ownerKey, quantities, scope]);

  const commitQuantities = useCallback((next: Record<string, number>) => {
    quantitiesRef.current = next;
    localRevision.current += 1;
    setQuantities(next);
  }, []);

  const synchronizeServerCart = useCallback(async () => {
    const mobile = session?.mobile?.trim();
    if (
      !hydrated ||
      !mobile ||
      !PRODUCTS_COMPANY ||
      network.isConnected === false ||
      !scope.isCurrent()
    ) return;

    const credential = await loadAuthSession();
    if (
      !isUsableSession(credential) ||
      credential.mobile !== mobile ||
      !/(access.?token|jwt|bearer|^token$)/i.test(credential.field) ||
      !scope.isCurrent()
    ) return;

    const revision = localRevision.current;
    const snapshot = await reconcileCustomerCart(
      syncOwnerKey,
      PRODUCTS_COMPANY,
      () => Object.fromEntries(
        Object.entries(quantitiesRef.current).filter(([productId]) => isServerProductId(productId)),
      ),
    );
    if (snapshot && scope.isCurrent() && localRevision.current === revision) {
      const restored = mergeServerCartWithLocalOnlyItems(snapshot.quantities, quantitiesRef.current);
      quantitiesRef.current = restored;
      localRevision.current += 1;
      setQuantities(restored);
    }
  }, [hydrated, network.isConnected, scope, session?.mobile, syncOwnerKey]);

  useEffect(() => {
    void synchronizeServerCart().catch((error: unknown) => {
      if (scope.isCurrent()) {
        console.error('Unable to synchronize the saved customer cart.', error);
      }
    });
  }, [
    network.isConnected,
    network.isInternetReachable,
    scope,
    session?.mobile,
    synchronizeServerCart,
  ]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void synchronizeServerCart().catch((error: unknown) => {
          if (scope.isCurrent()) {
            console.error('Unable to synchronize the saved customer cart.', error);
          }
        });
      }
    });
    return () => subscription.remove();
  }, [scope, synchronizeServerCart]);

  const queueCartOperation = useCallback(async (operation: CartSyncOperation) => {
    if (!hydrated || !sessionMobile || !PRODUCTS_COMPANY || !scope.isCurrent()) return;
    if ('productId' in operation && !isServerProductId(operation.productId)) return;
    await enqueueCartSyncOperation(syncOwnerKey, operation);
    if (network.isConnected === false || !scope.isCurrent()) return;

    const credential = await loadAuthSession();
    if (
      !isUsableSession(credential) ||
      credential.mobile !== sessionMobile ||
      !/(access.?token|jwt|bearer|^token$)/i.test(credential.field) ||
      !scope.isCurrent()
    ) return;

    const revision = localRevision.current;
    const snapshot = await flushCustomerCartQueue(
      syncOwnerKey,
      PRODUCTS_COMPANY,
      () => Object.fromEntries(
        Object.entries(quantitiesRef.current).filter(([productId]) => isServerProductId(productId)),
      ),
    );
    if (snapshot && scope.isCurrent() && localRevision.current === revision) {
      const restored = mergeServerCartWithLocalOnlyItems(snapshot.quantities, quantitiesRef.current);
      quantitiesRef.current = restored;
      localRevision.current += 1;
      setQuantities(restored);
    }
  }, [hydrated, network.isConnected, scope, sessionMobile, syncOwnerKey]);

  const setLeaveAtDoor = useCallback((value: boolean) => {
    if (scope.isCurrent()) setDoor({ scope, value });
  }, [scope]);

  const add = useCallback((productId: string) => {
    if (!hydrated || !scope.isCurrent()) return;
    const id = productId.trim();
    if (!id) {
      return;
    }
    const currentQuantity = quantitiesRef.current[id] ?? 0;
    if (currentQuantity >= 99) return;
    commitQuantities({ ...quantitiesRef.current, [id]: currentQuantity + 1 });
    void queueCartOperation({
      mutationId: createCartMutationId(),
      kind: 'add',
      productId: id,
      quantity: 1,
    }).catch((error: unknown) => {
      if (scope.isCurrent()) console.error('Unable to queue the cart update.', error);
    });
  }, [commitQuantities, hydrated, queueCartOperation, scope]);

  const addToCart = useCallback((productId: string, quantity: number = 1) => {
    if (!hydrated || !scope.isCurrent()) return;
    const id = productId.trim();
    if (!id) {
      return;
    }
    const qty = Math.max(1, Math.min(99, Math.floor(quantity)));
    const currentQuantity = quantitiesRef.current[id] ?? 0;
    const nextQuantity = Math.min(99, currentQuantity + qty);
    if (nextQuantity === currentQuantity) return;
    commitQuantities({ ...quantitiesRef.current, [id]: nextQuantity });
    void queueCartOperation({
      mutationId: createCartMutationId(),
      kind: 'add',
      productId: id,
      quantity: nextQuantity - currentQuantity,
    }).catch((error: unknown) => {
      if (scope.isCurrent()) console.error('Unable to queue the cart update.', error);
    });
  }, [commitQuantities, hydrated, queueCartOperation, scope]);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    if (!hydrated || !scope.isCurrent()) return;
    const id = productId.trim();
    if (!id) return;
    const current = quantitiesRef.current;
    const next = withQuantity(current, id, quantity);
    const nextQuantity = next[id] ?? 0;
    if (nextQuantity === (current[id] ?? 0)) return;
    commitQuantities(next);
    void queueCartOperation(nextQuantity === 0
      ? { mutationId: createCartMutationId(), kind: 'remove', productId: id }
      : { mutationId: createCartMutationId(), kind: 'set', productId: id, quantity: nextQuantity })
      .catch((error: unknown) => {
        if (scope.isCurrent()) console.error('Unable to queue the cart update.', error);
      });
  }, [commitQuantities, hydrated, queueCartOperation, scope]);

  const setBuyNowQuantity = useCallback((quantity: number) => {
    const current = syncBuyNow.current;
    if (!scope.isCurrent() || current?.scope !== scope) return;
    const next = {
      scope,
      session: { ...current.session, quantity: Math.max(1, Math.min(99, Math.floor(quantity))) },
    };
    syncBuyNow.current = next;
    setBuyNow(next);
  }, [scope]);

  const clearBuyNow = useCallback(() => {
    if (!scope.isCurrent()) return;
    syncBuyNow.current = null;
    setBuyNow(null);
  }, [scope]);

  const clearCart = useCallback(() => {
    if (!hydrated || !scope.isCurrent()) return;
    if (Object.keys(quantitiesRef.current).length > 0) commitQuantities(EMPTY_CART);
    void queueCartOperation({
      mutationId: createCartMutationId(),
      kind: 'clear',
    }).catch((error: unknown) => {
      if (scope.isCurrent()) console.error('Unable to queue the cart clear.', error);
    });
  }, [commitQuantities, hydrated, queueCartOperation, scope]);

  const clearPurchasedItems = useCallback((items: readonly { id: string; quantity: number }[]) => {
    if (!hydrated || !scope.isCurrent()) return;
    const purchased = normalizeCartQuantities(
      Object.fromEntries(items.map(({ id, quantity }) => [id, quantity])),
    );
    if (Object.keys(purchased).length === 0) return;
    const next = { ...quantitiesRef.current };
    for (const [id, quantity] of Object.entries(purchased)) {
      const remaining = (next[id] ?? 0) - quantity;
      if (remaining <= 0) {
        delete next[id];
      } else {
        next[id] = remaining;
      }
    }
    if (Object.keys(next).length !== Object.keys(quantitiesRef.current).length ||
        Object.entries(next).some(([id, quantity]) => quantitiesRef.current[id] !== quantity)) {
      commitQuantities(next);
    }
  }, [commitQuantities, hydrated, scope]);

  const completeServerOrder = useCallback(async (orderId: string) => {
    const id = orderId.trim();
    if (!id || !hydrated || !session || !PRODUCTS_COMPANY || !scope.isCurrent()) return;
    await enqueueCartSyncOperation(syncOwnerKey, {
      mutationId: `order:${id}`,
      kind: 'complete-order',
      orderId: id,
    });
    if (network.isConnected === false || !scope.isCurrent()) return;
    const credential = await loadAuthSession();
    if (
      isUsableSession(credential) &&
      credential.mobile === session.mobile &&
      /(access.?token|jwt|bearer|^token$)/i.test(credential.field) &&
      scope.isCurrent()
    ) {
      void flushCustomerCartQueue(
        syncOwnerKey,
        PRODUCTS_COMPANY,
        () => Object.fromEntries(
          Object.entries(quantitiesRef.current).filter(([productId]) => isServerProductId(productId)),
        ),
      ).catch((error: unknown) => {
        if (scope.isCurrent()) console.error('Unable to complete the saved server cart order.', error);
      });
    }
  }, [hydrated, network.isConnected, scope, session, syncOwnerKey]);

  const startBuyNow = useCallback((productId: string, quantity: number): BuyNowSession | null => {
    const id = productId.trim();
    if (!hydrated || !scope.isCurrent() || !id) return null;
    const now = Date.now();
    const current = syncBuyNow.current;
    if (now - buyNowTapLock.current < 600 && current?.scope === scope && current.session.productId === id) {
      return current.session;
    }
    buyNowTapLock.current = now;
    const session: BuyNowSession = {
      mode: 'BUY_NOW_CHECKOUT',
      productId: id,
      quantity: Math.max(1, Math.min(99, Math.floor(quantity))),
      sessionId: `buy-now-${++buyNowSessionSeq}-${now}`,
    };
    const next = { scope, session };
    syncBuyNow.current = next;
    setBuyNow(next);
    return session;
  }, [hydrated, scope]);

  const activeSession = buyNow?.scope === scope ? buyNow.session : null;
  const isBuyNow = activeSession != null;
  const checkoutMode: CheckoutMode = isBuyNow ? 'BUY_NOW_CHECKOUT' : 'CART_CHECKOUT';
  const checkoutQuantities = useMemo(() => {
    if (!activeSession) {
      return quantities;
    }
    return { [activeSession.productId]: activeSession.quantity };
  }, [activeSession, quantities]);

  const totalCount = useMemo(
    () => Object.values(normalizeCartQuantities(quantities)).reduce((sum, count) => sum + count, 0),
    [quantities],
  );

  const value = useMemo(
    () => ({
      hydrated,
      quantities,
      buyNowSession: activeSession,
      checkoutMode,
      isBuyNow,
      checkoutQuantities,
      totalCount,
      leaveAtDoor,
      add,
      addToCart,
      setQuantity,
      setBuyNowQuantity,
      startBuyNow,
      clearBuyNow,
      clearCart,
      clearPurchasedItems,
      completeServerOrder,
      setLeaveAtDoor,
    }),
    [
      activeSession,
      add,
      addToCart,
      checkoutMode,
      checkoutQuantities,
      clearBuyNow,
      clearCart,
      clearPurchasedItems,
      completeServerOrder,
      hydrated,
      isBuyNow,
      leaveAtDoor,
      quantities,
      setBuyNowQuantity,
      setLeaveAtDoor,
      setQuantity,
      startBuyNow,
      totalCount,
    ],
  );

  return <MockCartContext.Provider value={value}>{children}</MockCartContext.Provider>;
}

export function useMockCart(): MockCartContextValue {
  const value = useContext(MockCartContext);

  if (!value) {
    throw new Error('useMockCart must be used within MockCartProvider');
  }

  return value;
}
