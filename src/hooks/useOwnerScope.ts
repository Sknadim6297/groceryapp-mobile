import { useLayoutEffect, useMemo, useRef } from 'react';

type OwnerScope = { ownerKey: string | null; isCurrent: () => boolean };

/** A new scope for every owner transition, including switching away and back. */
export function useOwnerScope(ownerKey: string | null) {
  const active = useRef<OwnerScope | null>(null);
  const scope: OwnerScope = useMemo(() => ({
    ownerKey,
    isCurrent: () => active.current === scope,
  }), [ownerKey]);

  useLayoutEffect(() => {
    active.current = scope;
    return () => { active.current = null; };
  }, [scope]);

  return scope;
}
