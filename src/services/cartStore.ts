/**
 * Owner-scoped local cart quantities.
 * Buy Now sessions are never stored here — only the persistent basket.
 */

import { Platform } from 'react-native';

import { addressOwnerKey } from '@/services/savedAddressStore';
import { serialVault } from '@/services/serialVault';

const STORAGE_KEY = 'groceryapp.cart-quantities';
const SYNC_STORAGE_KEY = 'groceryapp.cart-sync.v1';
export const GUEST_CART_OWNER = 'guest';

type CartStore = {
  read: (key?: string) => Promise<string | null>;
  write: (value: string, key?: string) => Promise<void>;
  remove: (key?: string) => Promise<void>;
};

const memory = new Map<string, string>();

const memoryStore: CartStore = {
  async read(key = STORAGE_KEY) {
    return memory.get(key) ?? null;
  },
  async write(value, key = STORAGE_KEY) {
    memory.set(key, value);
  },
  async remove(key = STORAGE_KEY) {
    memory.delete(key);
  },
};

let store: CartStore = memoryStore;
const runVaultOperation = serialVault();

/** Tests replace the store so a restart can be simulated without a device. */
export function installCartStoreForTests(next: CartStore | null): void {
  memory.clear();
  store = next ?? memoryStore;
}

export function cartOwnerKey(
  input: { mobile?: string | null; kind: 'temporary-ui' | 'development-test' } | null,
): string {
  return addressOwnerKey(input) ?? GUEST_CART_OWNER;
}

/**
 * Trim ids, drop invalid/zero qty, clamp 1–99, collapse duplicates by last write per id.
 */
export function normalizeCartQuantities(
  raw: Record<string, unknown> | null | undefined,
): Record<string, number> {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const next: Record<string, number> = {};
  for (const [rawId, rawQty] of Object.entries(raw)) {
    const id = rawId.trim();
    if (!id) {
      continue;
    }
    const qty = typeof rawQty === 'number' ? rawQty : Number(rawQty);
    if (!Number.isFinite(qty)) {
      continue;
    }
    const clamped = Math.min(99, Math.max(0, Math.floor(qty)));
    if (clamped <= 0) {
      continue;
    }
    next[id] = clamped;
  }
  return next;
}

type CartVault = Record<string, Record<string, number>>;

export type CartSyncOperation =
  | { mutationId: string; kind: 'add'; productId: string; quantity: number }
  | { mutationId: string; kind: 'set'; productId: string; quantity: number }
  | { mutationId: string; kind: 'remove'; productId: string }
  | { mutationId: string; kind: 'clear' }
  | { mutationId: string; kind: 'merge'; items: { productId: string; quantity: number }[] }
  | { mutationId: string; kind: 'complete-order'; orderId: string };

export type CartSyncState = {
  initialized: boolean;
  version: number;
  pending: CartSyncOperation[];
};

type CartSyncVault = Record<string, CartSyncState>;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

export function parseCartVault(raw: string | null): CartVault {
  if (!raw) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('Saved cart data is invalid and was not changed.');
  }
  const root = asRecord(parsed);
  if (!root) {
    throw new Error('Saved cart data has an invalid format and was not changed.');
  }
  // Legacy single-cart shape: { "productId": 2 }
  const looksLikeQuantities = Object.values(root).every(
    (value) => typeof value === 'number' || value == null,
  );
  if (looksLikeQuantities) {
    return { [GUEST_CART_OWNER]: normalizeCartQuantities(root) };
  }
  const vault: CartVault = {};
  for (const [owner, value] of Object.entries(root)) {
    const key = owner.trim();
    if (!key) {
      continue;
    }
    const quantities = asRecord(value);
    if (!quantities) {
      throw new Error('Saved cart data has an invalid owner record and was not changed.');
    }
    vault[key] = normalizeCartQuantities(quantities);
  }
  return vault;
}

export function serializeCartVault(vault: CartVault): string {
  const cleaned: CartVault = {};
  for (const [owner, quantities] of Object.entries(vault)) {
    const normalized = normalizeCartQuantities(quantities);
    if (Object.keys(normalized).length > 0) {
      cleaned[owner] = normalized;
    }
  }
  return JSON.stringify(cleaned);
}

async function readVault(): Promise<CartVault> {
  return parseCartVault(await store.read(STORAGE_KEY));
}

async function writeVault(vault: CartVault): Promise<void> {
  const serialized = serializeCartVault(vault);
  if (serialized === '{}') {
    await store.remove(STORAGE_KEY);
    return;
  }
  await store.write(serialized, STORAGE_KEY);
}

export async function loadCartQuantities(ownerKey: string): Promise<Record<string, number>> {
  return runVaultOperation(async () => {
    const vault = await readVault();
    const current = normalizeCartQuantities(vault[ownerKey] ?? {});
    if (ownerKey === GUEST_CART_OWNER) {
      return current;
    }

    const guest = normalizeCartQuantities(vault[GUEST_CART_OWNER] ?? {});
    if (Object.keys(guest).length === 0) {
      return current;
    }

    const merged = { ...guest };
    for (const [productId, quantity] of Object.entries(current)) {
      merged[productId] = Math.min(99, quantity + (guest[productId] ?? 0));
    }
    vault[ownerKey] = merged;
    delete vault[GUEST_CART_OWNER];
    await writeVault(vault);
    return merged;
  });
}

export async function loadGuestCartQuantities(): Promise<Record<string, number>> {
  return runVaultOperation(async () => {
    const vault = await readVault();
    return normalizeCartQuantities(vault[GUEST_CART_OWNER] ?? {});
  });
}

export async function saveCartQuantities(
  ownerKey: string,
  quantities: Record<string, number>,
): Promise<void> {
  return runVaultOperation(async () => {
    const vault = await readVault();
    const normalized = normalizeCartQuantities(quantities);
    if (Object.keys(normalized).length === 0) {
      delete vault[ownerKey];
    } else {
      vault[ownerKey] = normalized;
    }
    await writeVault(vault);
  });
}

export async function clearCartQuantities(ownerKey: string): Promise<void> {
  return runVaultOperation(async () => {
    const vault = await readVault();
    delete vault[ownerKey];
    await writeVault(vault);
  });
}

function emptyCartSyncState(): CartSyncState {
  return { initialized: false, version: 0, pending: [] };
}

function parseSyncOperation(value: unknown): CartSyncOperation | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const mutationId = typeof record.mutationId === 'string' ? record.mutationId : '';
  const kind = record.kind;
  if (!mutationId) return null;
  if ((kind === 'add' || kind === 'set') &&
      typeof record.productId === 'string' &&
      typeof record.quantity === 'number' &&
      Number.isInteger(record.quantity) &&
      record.quantity > 0 &&
      record.quantity <= 99) {
    return { mutationId, kind, productId: record.productId, quantity: record.quantity };
  }
  if (kind === 'remove' && typeof record.productId === 'string') {
    return { mutationId, kind, productId: record.productId };
  }
  if (kind === 'clear') return { mutationId, kind };
  if (kind === 'complete-order' && typeof record.orderId === 'string') {
    return { mutationId, kind, orderId: record.orderId };
  }
  if (kind === 'merge' && Array.isArray(record.items)) {
    const items: { productId: string; quantity: number }[] = [];
    for (const rawItem of record.items) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return null;
      const item = rawItem as Record<string, unknown>;
      if (typeof item.productId !== 'string' ||
          typeof item.quantity !== 'number' ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 99) return null;
      items.push({ productId: item.productId, quantity: item.quantity });
    }
    return { mutationId, kind, items };
  }
  return null;
}

function parseCartSyncVault(raw: string | null): CartSyncVault {
  if (!raw) return {};
  const parsed = JSON.parse(raw) as unknown;
  const root = asRecord(parsed);
  if (!root) throw new Error('Saved cart sync data has an invalid format.');
  const vault: CartSyncVault = {};
  for (const [ownerKey, rawState] of Object.entries(root)) {
    const state = asRecord(rawState);
    if (!state || typeof state.initialized !== 'boolean' ||
        typeof state.version !== 'number' || !Number.isSafeInteger(state.version) ||
        state.version < 0 ||
        !Array.isArray(state.pending)) {
      throw new Error('Saved cart sync data has an invalid owner record.');
    }
    const pending = state.pending.map((operation) => {
      const parsedOperation = parseSyncOperation(operation);
      if (!parsedOperation) throw new Error('Saved cart sync data has an invalid operation.');
      return parsedOperation;
    });
    const version = state.version;
    vault[ownerKey] = { initialized: state.initialized, version, pending };
  }
  return vault;
}

async function writeCartSyncVault(vault: CartSyncVault): Promise<void> {
  if (Object.keys(vault).length === 0) {
    await store.remove(SYNC_STORAGE_KEY);
    return;
  }
  await store.write(JSON.stringify(vault), SYNC_STORAGE_KEY);
}

async function readCartSyncVault(): Promise<CartSyncVault> {
  try {
    return parseCartSyncVault(await store.read(SYNC_STORAGE_KEY));
  } catch {
    throw new Error('Saved cart sync data could not be read.');
  }
}

export async function loadCartSyncState(ownerKey: string): Promise<CartSyncState> {
  return runVaultOperation(async () => {
    const vault = await readCartSyncVault();
    return vault[ownerKey] ?? emptyCartSyncState();
  });
}

export async function enqueueCartSyncOperation(
  ownerKey: string,
  operation: CartSyncOperation,
): Promise<void> {
  return runVaultOperation(async () => {
    const vault = await readCartSyncVault();
    const state = vault[ownerKey] ?? emptyCartSyncState();
    if (state.pending.some((item) => item.mutationId === operation.mutationId)) return;
    if (!state.initialized && operation.kind !== 'complete-order') return;
    state.pending.push(operation);
    vault[ownerKey] = state;
    await writeCartSyncVault(vault);
  });
}

export async function initializeCartSyncState(
  ownerKey: string,
  getLocalQuantities: () => Record<string, number>,
  serverVersion: number,
  createMergeOperation: (items: { productId: string; quantity: number }[]) => CartSyncOperation,
): Promise<CartSyncState> {
  return runVaultOperation(async () => {
    const vault = await readCartSyncVault();
    const state = vault[ownerKey] ?? emptyCartSyncState();
    if (!state.initialized) {
      const local = normalizeCartQuantities(getLocalQuantities());
      const items = Object.entries(local).map(([productId, quantity]) => ({ productId, quantity }));
      if (items.length > 0) {
        state.pending.unshift(createMergeOperation(items));
      }
      state.initialized = true;
    }
    state.version = Math.max(state.version, serverVersion);
    vault[ownerKey] = state;
    await writeCartSyncVault(vault);
    return state;
  });
}

export async function updateCartSyncVersion(ownerKey: string, version: number): Promise<void> {
  return runVaultOperation(async () => {
    const vault = await readCartSyncVault();
    const state = vault[ownerKey] ?? emptyCartSyncState();
    state.version = Math.max(0, version);
    vault[ownerKey] = state;
    await writeCartSyncVault(vault);
  });
}

export async function acknowledgeCartSyncOperation(
  ownerKey: string,
  mutationId: string,
  version: number,
): Promise<void> {
  return runVaultOperation(async () => {
    const vault = await readCartSyncVault();
    const state = vault[ownerKey] ?? emptyCartSyncState();
    state.pending = state.pending.filter((item) => item.mutationId !== mutationId);
    state.version = Math.max(0, version);
    vault[ownerKey] = state;
    await writeCartSyncVault(vault);
  });
}

export async function secureCartStore(): Promise<CartStore> {
  const SecureStore = await import('expo-secure-store');
  return {
    async read(key = STORAGE_KEY) {
      return SecureStore.getItemAsync(key);
    },
    async write(value, key = STORAGE_KEY) {
      await SecureStore.setItemAsync(key, value);
    },
    async remove(key = STORAGE_KEY) {
      await SecureStore.deleteItemAsync(key);
    },
  };
}

export async function activateDeviceCartStore(): Promise<void> {
  if (Platform.OS === 'web') {
    const storage = globalThis.localStorage;
    if (!storage) {
      throw new Error('Persistent browser storage is unavailable.');
    }
    store = {
      async read(key = STORAGE_KEY) {
        return storage.getItem(key);
      },
      async write(value, key = STORAGE_KEY) {
        storage.setItem(key, value);
      },
      async remove(key = STORAGE_KEY) {
        storage.removeItem(key);
      },
    };
    return;
  }
  store = await secureCartStore();
}
