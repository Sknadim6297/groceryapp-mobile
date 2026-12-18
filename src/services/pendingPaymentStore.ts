/**
 * Local pending checkout snapshot for status recovery.
 * Stores the order ID and optional session metadata — never provider secrets.
 */

import type { PendingPaymentSnapshot } from '@/types/cashfreePayment';
import { parseDeliveryHandoff } from '@/utils/deliveryHandoff';

const STORAGE_KEY = 'groceryapp.pending-cashfree-payment.v1';

type PendingStore = {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  remove: () => Promise<void>;
};

const memory = new Map<string, string>();

const memoryStore: PendingStore = {
  async read() {
    return memory.get(STORAGE_KEY) ?? null;
  },
  async write(value) {
    memory.set(STORAGE_KEY, value);
  },
  async remove() {
    memory.delete(STORAGE_KEY);
  },
};

let store: PendingStore = memoryStore;

export function installPendingPaymentStoreForTests(next: PendingStore | null): void {
  memory.clear();
  store = next ?? memoryStore;
}

export async function activateDevicePendingPaymentStore(): Promise<void> {
  try {
    const SecureStore = await import('expo-secure-store');
    store = {
      async read() {
        return SecureStore.getItemAsync(STORAGE_KEY);
      },
      async write(value) {
        await SecureStore.setItemAsync(STORAGE_KEY, value);
      },
      async remove() {
        await SecureStore.deleteItemAsync(STORAGE_KEY);
      },
    };
  } catch {
    store = memoryStore;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

export function parsePendingPaymentSnapshot(raw: string | null): PendingPaymentSnapshot | null {
  if (!raw) {
    return null;
  }
  try {
    const record = asRecord(JSON.parse(raw) as unknown);
    if (!record) {
      return null;
    }
    const orderId = typeof record.orderId === 'string' ? record.orderId.trim() : '';
    const paymentSessionId =
      typeof record.paymentSessionId === 'string' ? record.paymentSessionId.trim() : '';
    const paymentMode = record.paymentMode === 'COD' ? 'COD' : 'ONLINE';
    const amount = typeof record.amount === 'number' ? record.amount : Number(record.amount);
    const currency = typeof record.currency === 'string' ? record.currency.trim() : 'INR';
    const createdAt = typeof record.createdAt === 'number' ? record.createdAt : 0;
    const customerPhone = typeof record.customerPhone === 'string' ? record.customerPhone.trim() : '';
    const addressTitle = typeof record.addressTitle === 'string' ? record.addressTitle : 'Delivery address';
    const addressLine = typeof record.addressLine === 'string' ? record.addressLine : '';
    const submitToken = typeof record.submitToken === 'string' ? record.submitToken : '';
    if (!orderId || !Number.isFinite(amount) || amount <= 0) {
      return null;
    }
    const itemSummary: PendingPaymentSnapshot['itemSummary'] = [];
    if (Array.isArray(record.itemSummary)) {
      for (const item of record.itemSummary) {
        const row = asRecord(item);
        if (!row) {
          continue;
        }
        const id = typeof row.id === 'string' ? row.id : '';
        const name = typeof row.name === 'string' ? row.name : '';
        const quantity = typeof row.quantity === 'number' ? row.quantity : Number(row.quantity);
        const unit = typeof row.unit === 'string' ? row.unit : undefined;
        if (!id || !name || !Number.isFinite(quantity) || quantity <= 0) {
          continue;
        }
        itemSummary.push(unit ? { id, name, quantity, unit } : { id, name, quantity });
      }
    }

    const coords = asRecord(record.deliveryCoordinates);
    const latitude = typeof coords?.latitude === 'number' ? coords.latitude : Number.NaN;
    const longitude = typeof coords?.longitude === 'number' ? coords.longitude : Number.NaN;
    const deliveryCoordinates =
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      Math.abs(latitude) <= 90 &&
      Math.abs(longitude) <= 180
        ? { latitude, longitude }
        : undefined;
    const deliveryHandoff = parseDeliveryHandoff(record.deliveryHandoff);

    return {
      orderId,
      ...(paymentSessionId ? { paymentSessionId } : {}),
      paymentMode,
      amount,
      currency: currency || 'INR',
      createdAt,
      customerPhone,
      addressTitle,
      addressLine,
      ...(deliveryCoordinates ? { deliveryCoordinates } : {}),
      ...(deliveryHandoff ? { deliveryHandoff } : {}),
      isBuyNow: record.isBuyNow === true,
      itemSummary,
      submitToken,
    };
  } catch {
    return null;
  }
}

export async function loadPendingPayment(): Promise<PendingPaymentSnapshot | null> {
  return parsePendingPaymentSnapshot(await store.read());
}

export async function savePendingPayment(snapshot: PendingPaymentSnapshot): Promise<boolean> {
  if (!snapshot.orderId.trim()) {
    return false;
  }
  try {
    await store.write(JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export async function clearPendingPayment(orderId?: string): Promise<void> {
  if (orderId) {
    const current = await loadPendingPayment();
    if (current && current.orderId !== orderId) {
      return;
    }
  }
  await store.remove();
}
