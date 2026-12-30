import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';

import { UI_PREVIEW_MODE } from '@/constants/preview';
import { useAuthSession } from '@/context/AuthSessionContext';
import { isDevOtpEnabled } from '@/services/devOtp';
import { fetchCustomerNotifications } from '@/services/notificationsApi';
import {
  attachPushNotificationListeners,
  bootstrapCustomerPushNotifications,
  clearNotificationBadge,
  syncNotificationBadgeFromServer,
} from '@/services/pushNotifications';

type NotificationInboxContextValue = {
  unreadCount: number;
  refreshUnread: () => Promise<void>;
  markInboxSeenLocally: () => void;
};

const NotificationInboxContext = createContext<NotificationInboxContextValue | null>(null);

export function NotificationInboxProvider({ children }: { children: ReactNode }) {
  const { hydrated, session } = useAuthSession();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(async () => {
    if (UI_PREVIEW_MODE || isDevOtpEnabled() || !session || Platform.OS === 'web') {
      setUnreadCount(0);
      await clearNotificationBadge();
      return;
    }
    const result = await fetchCustomerNotifications();
    if (result.kind === 'ready') {
      setUnreadCount(result.unreadCount);
    } else if (result.kind === 'empty') {
      setUnreadCount(0);
    }
    await syncNotificationBadgeFromServer();
  }, [session]);

  const markInboxSeenLocally = useCallback(() => {
    setUnreadCount(0);
    void clearNotificationBadge();
  }, []);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    const detach = attachPushNotificationListeners();
    return detach;
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated || !session || UI_PREVIEW_MODE || isDevOtpEnabled()) {
      setUnreadCount(0);
      return;
    }

    let cancelled = false;
    void (async () => {
      await bootstrapCustomerPushNotifications();
      if (cancelled) {
        return;
      }
      await refreshUnread();
    })();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshUnread();
      }
    });

    const poll = setInterval(() => {
      if (AppState.currentState === 'active') {
        void refreshUnread();
      }
    }, 60_000);

    return () => {
      cancelled = true;
      sub.remove();
      clearInterval(poll);
    };
  }, [hydrated, session, refreshUnread]);

  const value = useMemo(
    () => ({ unreadCount, refreshUnread, markInboxSeenLocally }),
    [unreadCount, refreshUnread, markInboxSeenLocally],
  );

  return (
    <NotificationInboxContext.Provider value={value}>{children}</NotificationInboxContext.Provider>
  );
}

export function useNotificationInbox() {
  const ctx = useContext(NotificationInboxContext);
  if (!ctx) {
    throw new Error('useNotificationInbox must be used within NotificationInboxProvider');
  }
  return ctx;
}
