import { CUSTOMER_CART_API } from '@/constants/api';
import {
  acknowledgeCartSyncOperation,
  initializeCartSyncState,
  loadCartSyncState,
  normalizeCartQuantities,
  updateCartSyncVersion,
  type CartSyncOperation,
  type CartSyncState,
} from '@/services/cartStore';
import { getJson, postJson } from '@/services/api/http';

export type CustomerCartSnapshot = {
  version: number;
  quantities: Record<string, number>;
};

let mutationSequence = 0;

export function createCartMutationId(): string {
  mutationSequence += 1;
  return `cart:${Date.now().toString(36)}:${mutationSequence.toString(36)}:${Math.random().toString(36).slice(2, 12)}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function firstRecord(value: unknown): Record<string, unknown> | null {
  return Array.isArray(value) ? asRecord(value[0]) : asRecord(value);
}

function field(record: Record<string, unknown>, upper: string, lower: string): unknown {
  return record[upper] ?? record[lower];
}

function parseSnapshot(body: unknown): CustomerCartSnapshot | null {
  const record = firstRecord(body);
  if (!record) return null;
  const version = Number(field(record, 'Version', 'version'));
  const rawItems = field(record, 'Items', 'items');
  if (!Number.isSafeInteger(version) || version < 0 || !Array.isArray(rawItems)) return null;

  const quantities: Record<string, number> = {};
  for (const rawItem of rawItems) {
    const item = asRecord(rawItem);
    if (!item) continue;
    const productId = String(field(item, 'ProductId', 'productId') ?? '').trim();
    const quantity = Number(field(item, 'Quantity', 'quantity'));
    if (productId && Number.isInteger(quantity) && quantity > 0) {
      quantities[productId] = Math.min(99, quantity);
    }
  }
  return { version, quantities: normalizeCartQuantities(quantities) };
}

async function fetchSnapshot(companyMobile: string): Promise<CustomerCartSnapshot | null> {
  const response = await getJson(
    CUSTOMER_CART_API.get,
    { companyMobile },
    { suppressDevLog: true },
  );
  if (response.status < 200 || response.status >= 300) {
    reportSyncFailure('Cart snapshot could not be loaded.', response.status);
    return null;
  }
  const snapshot = parseSnapshot(response.body);
  if (!snapshot) reportSyncFailure('Cart snapshot response was invalid.', response.status);
  return snapshot;
}

type MutationResponse = {
  snapshot: CustomerCartSnapshot | null;
  versionConflict: boolean;
  success: boolean;
  status: number;
};

function reportSyncFailure(message: string, status: number): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(`[customer-cart] ${message}`, { status });
  }
}

async function sendOperation(
  companyMobile: string,
  version: number,
  operation: CartSyncOperation,
): Promise<MutationResponse> {
  const common = {
    CompanyMobile: companyMobile,
    MutationId: operation.mutationId,
    ExpectedVersion: version,
  };
  let path: string;
  let body: Record<string, unknown>;

  switch (operation.kind) {
    case 'add':
      path = CUSTOMER_CART_API.add;
      body = { ...common, ProductId: operation.productId, Quantity: operation.quantity };
      break;
    case 'set':
      path = CUSTOMER_CART_API.set;
      body = { ...common, ProductId: operation.productId, Quantity: operation.quantity };
      break;
    case 'remove':
      path = CUSTOMER_CART_API.remove;
      body = { ...common, ProductId: operation.productId };
      break;
    case 'clear':
      path = CUSTOMER_CART_API.clear;
      body = common;
      break;
    case 'merge':
      path = CUSTOMER_CART_API.merge;
      body = {
        ...common,
        Items: operation.items.map((item) => ({
          ProductId: item.productId,
          Quantity: item.quantity,
        })),
      };
      break;
    case 'complete-order':
      path = CUSTOMER_CART_API.completeOrder;
      body = { ...common, OrderId: operation.orderId };
      break;
  }

  const response = await postJson(path, body, { suppressDevLog: true });
  const record = firstRecord(response.body);
  const errorCode = record
    ? String(field(record, 'ErrorCode', 'errorCode') ?? '')
    : '';
  return {
    snapshot: parseSnapshot(response.body),
    versionConflict: response.status === 409 && errorCode === 'CART_VERSION_CONFLICT',
    success:
      response.status >= 200 &&
      response.status < 300 &&
      String(field(record ?? {}, 'Status', 'status') ?? '').toLowerCase() === 'success',
    status: response.status,
  };
}

const activeSyncs = new Map<string, {
  promise: Promise<CustomerCartSnapshot | null>;
  rerun: boolean;
  reconcile: boolean;
}>();

async function syncOnce(
  ownerKey: string,
  companyMobile: string,
  getLocalQuantities: () => Record<string, number>,
  reconcile: boolean,
): Promise<CustomerCartSnapshot | null> {
  let state: CartSyncState = await loadCartSyncState(ownerKey);
  let latestSnapshot: CustomerCartSnapshot | null = null;

  if (reconcile || !state.initialized) {
    if (!reconcile && !state.initialized) return null;
    latestSnapshot = await fetchSnapshot(companyMobile);
    if (!latestSnapshot) return null;
    if (!state.initialized) {
      state = await initializeCartSyncState(
        ownerKey,
        getLocalQuantities,
        latestSnapshot.version,
        (items) => ({
          mutationId: createCartMutationId(),
          kind: 'merge',
          items,
        }),
      );
    } else {
      await updateCartSyncVersion(ownerKey, latestSnapshot.version);
    }
  }

  let conflicts = 0;
  while (true) {
    state = await loadCartSyncState(ownerKey);
    const operation = state.pending[0];
    if (!operation) break;

    const response = await sendOperation(companyMobile, state.version, operation);
    if (response.versionConflict && response.snapshot) {
      conflicts += 1;
      if (conflicts > 4) {
        reportSyncFailure('Cart version conflict retry limit was reached.', response.status);
        return null;
      }
      await updateCartSyncVersion(ownerKey, response.snapshot.version);
      continue;
    }
    if (!response.success || !response.snapshot) {
      reportSyncFailure('Cart mutation was not accepted; it remains queued.', response.status);
      return null;
    }

    latestSnapshot = response.snapshot;
    await acknowledgeCartSyncOperation(
      ownerKey,
      operation.mutationId,
      response.snapshot.version,
    );
    conflicts = 0;
  }

  state = await loadCartSyncState(ownerKey);
  if (state.pending.length > 0) return null;
  if (reconcile && latestSnapshot) {
    const refreshed = await fetchSnapshot(companyMobile);
    if (refreshed) {
      await updateCartSyncVersion(ownerKey, refreshed.version);
      return refreshed;
    }
  }
  return latestSnapshot;
}

function scheduleSync(
  ownerKey: string,
  companyMobile: string,
  getLocalQuantities: () => Record<string, number>,
  reconcile: boolean,
): Promise<CustomerCartSnapshot | null> {
  const key = `${ownerKey}\u001f${companyMobile}`;
  const active = activeSyncs.get(key);
  if (active) {
    active.rerun = true;
    active.reconcile = active.reconcile || reconcile;
    return active.promise;
  }

  const entry = { promise: Promise.resolve(null) as Promise<CustomerCartSnapshot | null>, rerun: false, reconcile };
  entry.promise = (async () => {
    let result: CustomerCartSnapshot | null = null;
    do {
      entry.rerun = false;
      const shouldReconcile = entry.reconcile;
      entry.reconcile = false;
      result = await syncOnce(ownerKey, companyMobile, getLocalQuantities, shouldReconcile);
    } while (entry.rerun);
    return result;
  })().finally(() => {
    if (activeSyncs.get(key) === entry) activeSyncs.delete(key);
  });
  activeSyncs.set(key, entry);
  return entry.promise;
}

export function reconcileCustomerCart(
  ownerKey: string,
  companyMobile: string,
  getLocalQuantities: () => Record<string, number>,
): Promise<CustomerCartSnapshot | null> {
  return scheduleSync(ownerKey, companyMobile, getLocalQuantities, true);
}

export async function flushCustomerCartQueue(
  ownerKey: string,
  companyMobile: string,
  getLocalQuantities: () => Record<string, number>,
): Promise<CustomerCartSnapshot | null> {
  const state = await loadCartSyncState(ownerKey);
  return scheduleSync(ownerKey, companyMobile, getLocalQuantities, !state.initialized);
}
