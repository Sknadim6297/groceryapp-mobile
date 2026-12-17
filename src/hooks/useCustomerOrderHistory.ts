import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuthSession } from '@/context/AuthSessionContext';
import { useOwnerScope } from '@/hooks/useOwnerScope';
import { isDevOtpEnabled } from '@/services/devOtp';
import { fetchCustomerOrderSummary, type CustomerOrderSummaryResult } from '@/services/ordersApi';

const NO_ORDERS: [] = [];

export function useCustomerOrderHistory(focused: boolean) {
  const { hydrated, session } = useAuthSession();
  const mobile = session?.mobile ?? '';
  const customerId = session?.customerId ?? '';
  const canQueryLive = hydrated && Boolean(mobile) && !isDevOtpEnabled();
  const scope = useOwnerScope(canQueryLive ? JSON.stringify([mobile, customerId]) : null);
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<{
    scope: typeof scope;
    pending: 'initial' | 'refresh' | null;
    result?: CustomerOrderSummaryResult;
  } | null>(null);
  const current = state?.scope === scope ? state : null;

  const loadOrders = useCallback(async ({ refresh = false }: { refresh?: boolean } = {}) => {
    if (!canQueryLive || !scope.isCurrent()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState((previous) => ({
      scope,
      pending: refresh ? 'refresh' : 'initial',
      result: previous?.scope === scope ? previous.result : undefined,
    }));
    const result = await fetchCustomerOrderSummary({ customerId, mobile, signal: controller.signal });
    if (!controller.signal.aborted && scope.isCurrent()) {
      setState({ scope, pending: null, result });
    }
  }, [canQueryLive, customerId, mobile, scope]);

  useEffect(() => {
    let active = true;
    if (focused) void Promise.resolve().then(() => {
      if (active) void loadOrders();
    });
    return () => {
      active = false;
      request.current?.abort();
    };
  }, [focused, loadOrders]);

  return {
    canQueryLive,
    loadOrders,
    remoteOrders: current?.result?.orders ?? NO_ORDERS,
    loading: canQueryLive && (!current || current.pending === 'initial'),
    refreshing: current?.pending === 'refresh',
    errorMessage: current?.pending == null && current?.result?.kind === 'error' ? current.result.message : null,
  };
}
