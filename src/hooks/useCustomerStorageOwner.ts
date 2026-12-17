import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useAuthSession } from '@/context/AuthSessionContext';
import { useOwnerScope } from '@/hooks/useOwnerScope';
import { isDevOtpEnabled } from '@/services/devOtp';
import { addressOwnerKey } from '@/services/savedAddressStore';
import { serialVault } from '@/services/serialVault';

const bindOwner = serialVault();

function customerSuffix(id: string): string {
  return Array.from(id, (character) => character.codePointAt(0)!.toString(16)).join('.');
}

/** Keep the old per-mobile namespace for its first confirmed customer ID only. */
async function resolveStorageOwner(legacyKey: string, customerId: string): Promise<string> {
  const key = `groceryapp.customer-owner.${legacyKey.replace(':', '.')}`;
  return bindOwner(async () => {
    if (Platform.OS === 'web') {
      try {
        const storage = globalThis.localStorage;
        if (!storage) throw new Error('Persistent browser storage is unavailable.');
        const bound = storage.getItem(key);
        if (!bound && customerId) storage.setItem(key, customerId);
        return bound && bound !== customerId ? `${legacyKey}:id.${customerSuffix(customerId)}` : legacyKey;
      } catch {
        return `${legacyKey}:id.${customerSuffix(customerId)}`;
      }
    }

    try {
      const storage = await import('expo-secure-store');
      const bound = await storage.getItemAsync(key);
      if (!bound && customerId) await storage.setItemAsync(key, customerId);
      return bound && bound !== customerId ? `${legacyKey}:id.${customerSuffix(customerId)}` : legacyKey;
    } catch {
      // Never fall back to the old namespace if its ownership could not be read.
      return `${legacyKey}:id.${customerSuffix(customerId)}`;
    }
  });
}

export function useCustomerStorageOwner() {
  const { hydrated, session, devSession } = useAuthSession();
  const mobile = session?.mobile ?? '';
  const customerId = session?.customerId.trim() ?? '';
  const legacyKey = addressOwnerKey(session
    ? { kind: 'temporary-ui', mobile }
    : isDevOtpEnabled() && devSession
      ? { kind: 'development-test', mobile: devSession.mobile }
      : null);
  const live = Boolean(session);
  const scope = useOwnerScope(hydrated ? JSON.stringify([legacyKey, customerId]) : null);
  const [resolved, setResolved] = useState<{ scope: typeof scope; key: string } | null>(null);
  const needsBinding = hydrated && live && legacyKey !== null;

  useEffect(() => {
    if (!needsBinding || !legacyKey) return;
    let active = true;
    void resolveStorageOwner(legacyKey, customerId).then((key) => {
      if (active && scope.isCurrent()) setResolved({ scope, key });
    });
    return () => { active = false; };
  }, [customerId, legacyKey, needsBinding, scope]);

  const current = resolved?.scope === scope ? resolved.key : null;
  return {
    ready: hydrated && (!needsBinding || current !== null),
    owner: needsBinding ? current : legacyKey,
    scope,
  };
}
