/**
 * Device-local recent location search picks for Select Delivery Location.
 */

import type { LocationSearchResult } from '@/types/location';

const STORAGE_KEY = 'groceryapp.recent-locations';
export const MAX_RECENT_LOCATIONS = 6;

type Store = {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
};

const memory = new Map<string, string>();
const memoryStore: Store = {
  async read() {
    return memory.get(STORAGE_KEY) ?? null;
  },
  async write(value) {
    memory.set(STORAGE_KEY, value);
  },
};

let store: Store = memoryStore;

export async function activateDeviceRecentLocationStore(): Promise<void> {
  try {
    const SecureStore = await import('expo-secure-store');
    store = {
      async read() {
        return SecureStore.getItemAsync(STORAGE_KEY);
      },
      async write(value) {
        await SecureStore.setItemAsync(STORAGE_KEY, value);
      },
    };
  } catch {
    store = memoryStore;
  }
}

function isFiniteCoord(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function sanitize(entry: LocationSearchResult): LocationSearchResult | null {
  const title = typeof entry.title === 'string' ? entry.title.trim() : '';
  const subtitle = typeof entry.subtitle === 'string' ? entry.subtitle.trim() : '';
  const id = typeof entry.id === 'string' ? entry.id.trim() : '';
  const loc = entry.location;
  if (!id || !title || !loc || typeof loc !== 'object') {
    return null;
  }
  const addressLine1 = typeof loc.addressLine1 === 'string' ? loc.addressLine1.trim() : title;
  if (addressLine1.length < 2) {
    return null;
  }
  return {
    id,
    title: title.slice(0, 80),
    subtitle: subtitle.slice(0, 160),
    location: {
      id: typeof loc.id === 'string' ? loc.id : id,
      label: typeof loc.label === 'string' ? loc.label : title,
      addressLine1,
      locality: typeof loc.locality === 'string' ? loc.locality : undefined,
      city: typeof loc.city === 'string' ? loc.city : undefined,
      state: typeof loc.state === 'string' ? loc.state : undefined,
      postalCode: typeof loc.postalCode === 'string' ? loc.postalCode : undefined,
      country: typeof loc.country === 'string' ? loc.country : undefined,
      latitude: isFiniteCoord(loc.latitude) ? loc.latitude : undefined,
      longitude: isFiniteCoord(loc.longitude) ? loc.longitude : undefined,
      source:
        loc.source === 'gps' || loc.source === 'map' || loc.source === 'saved' || loc.source === 'manual'
          ? loc.source
          : 'search',
    },
  };
}

export async function loadRecentLocations(): Promise<LocationSearchResult[]> {
  try {
    const raw = await store.read();
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const out: LocationSearchResult[] = [];
    const seen = new Set<string>();
    for (const row of parsed) {
      const item = sanitize(row as LocationSearchResult);
      if (!item || seen.has(item.id)) {
        continue;
      }
      seen.add(item.id);
      out.push(item);
      if (out.length >= MAX_RECENT_LOCATIONS) {
        break;
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function rememberRecentLocation(entry: LocationSearchResult): Promise<LocationSearchResult[]> {
  const clean = sanitize(entry);
  if (!clean) {
    return loadRecentLocations();
  }
  const current = await loadRecentLocations();
  const next = [clean, ...current.filter((row) => row.id !== clean.id)].slice(0, MAX_RECENT_LOCATIONS);
  try {
    await store.write(JSON.stringify(next));
  } catch {
    // Keep memory best-effort only.
  }
  return next;
}
