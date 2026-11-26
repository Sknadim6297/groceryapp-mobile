/**
 * Device-local copy of the customer's last confirmed delivery location (GPS / map pin / search /
 * manual). Restored after an app restart so cart and checkout keep the same coordinates.
 *
 * Saved-address-book picks are NOT stored here — the address book restores those itself.
 * This is local only: no backend endpoint stores a delivery pin yet.
 */

import type { DeliveryLocation, LocationSource } from '@/types/location';
import { isValidMapCoordinate } from '@/utils/mapCameraGuards';

const STORAGE_KEY = 'groceryapp.confirmed-delivery';
const SOURCES: readonly LocationSource[] = ['gps', 'manual', 'search', 'map'];

type ConfirmedStore = {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  remove: () => Promise<void>;
};

const memory = new Map<string, string>();

const memoryStore: ConfirmedStore = {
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

let store: ConfirmedStore = memoryStore;

/** Tests replace the store so an app restart can be simulated without a device. */
export function installConfirmedDeliveryStoreForTests(next: ConfirmedStore | null): void {
  memory.clear();
  store = next ?? memoryStore;
}

export async function activateDeviceConfirmedDeliveryStore(): Promise<void> {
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

function text(value: unknown, max = 200): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim().slice(0, max);
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Only customer-chosen, non-saved locations with a real pin are persisted. */
export function isPersistableDelivery(location: DeliveryLocation): boolean {
  return (
    SOURCES.includes(location.source) &&
    isValidMapCoordinate(location.latitude, location.longitude) &&
    !(location.latitude === 0 && location.longitude === 0)
  );
}

export function serializeConfirmedDelivery(location: DeliveryLocation): string {
  return JSON.stringify({ v: 1, location });
}

export function parseConfirmedDelivery(raw: string | null): DeliveryLocation | null {
  if (!raw) {
    return null;
  }
  try {
    const root = JSON.parse(raw) as { location?: Record<string, unknown> } | null;
    const record = root?.location;
    if (!record || typeof record !== 'object') {
      return null;
    }
    const latitude = typeof record.latitude === 'number' ? record.latitude : undefined;
    const longitude = typeof record.longitude === 'number' ? record.longitude : undefined;
    const source = record.source as LocationSource;
    const addressLine1 = text(record.addressLine1, 300);
    if (
      !addressLine1 ||
      !SOURCES.includes(source) ||
      !isValidMapCoordinate(latitude, longitude) ||
      (latitude === 0 && longitude === 0)
    ) {
      return null;
    }
    return {
      id: text(record.id, 80) ?? `${source}-restored`,
      label: text(record.label, 120) ?? 'Delivery location',
      addressLine1,
      houseNumber: text(record.houseNumber, 40),
      buildingStreet: text(record.buildingStreet, 80),
      streetName: typeof record.streetName === 'string' ? record.streetName.slice(0, 200) : undefined,
      landmark: text(record.landmark, 80),
      instructions: text(record.instructions, 160),
      locality: text(record.locality),
      city: text(record.city),
      state: text(record.state),
      postalCode: text(record.postalCode, 12),
      country: text(record.country, 60),
      latitude,
      longitude,
      source,
      addressConfirmed: record.addressConfirmed === true,
      // GPS freshness/accuracy describe the moment of capture, not a restored pin.
      approximate: record.addressConfirmed === true ? undefined : true,
      fixKind:
        source === 'map' ? 'map-pin' : source === 'manual' ? 'manual' : source === 'search' ? 'search' : undefined,
    };
  } catch {
    return null;
  }
}

export async function saveConfirmedDelivery(location: DeliveryLocation): Promise<void> {
  try {
    if (isPersistableDelivery(location)) {
      await store.write(serializeConfirmedDelivery(location));
    } else {
      await store.remove();
    }
  } catch {
    // Persistence is best-effort; the in-memory pick still applies.
  }
}

export async function loadConfirmedDelivery(): Promise<DeliveryLocation | null> {
  try {
    return parseConfirmedDelivery(await store.read());
  } catch {
    return null;
  }
}

export async function clearConfirmedDelivery(): Promise<void> {
  try {
    await store.remove();
  } catch {
    // Nothing to clear.
  }
}
