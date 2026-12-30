import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { router, type Href } from 'expo-router';

import { UI_PREVIEW_MODE } from '@/constants/preview';
import { isDevOtpEnabled } from '@/services/devOtp';
import {
  fetchCustomerNotifications,
  registerCustomerDeviceToken,
} from '@/services/notificationsApi';
import { resolveNotificationRoute } from '@/utils/notificationNavigation';
import type { NotificationDestination, NotificationType } from '@/types/notifications';

type NotificationsModule = typeof import('expo-notifications');

let notificationsModule: NotificationsModule | null | undefined;
let androidChannelReady = false;
let listenersAttached = false;

function loadNotificationsModule(): NotificationsModule | null {
  if (notificationsModule !== undefined) {
    return notificationsModule;
  }
  try {
    // Native module; absent or unlinked until a custom build includes the plugin.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    notificationsModule = require('expo-notifications') as NotificationsModule;
  } catch {
    notificationsModule = null;
  }
  return notificationsModule;
}

function easProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const fromExtra = extra?.eas?.projectId?.trim();
  if (fromExtra) {
    return fromExtra;
  }
  const fromEas = Constants.easConfig?.projectId?.trim();
  return fromEas || undefined;
}

function googleServicesConfigured(): boolean {
  return Boolean(
    (Constants.expoConfig?.extra as { googleServicesFileConfigured?: boolean } | undefined)
      ?.googleServicesFileConfigured,
  );
}

export type PushBootstrapResult = {
  permission: 'granted' | 'denied' | 'undetermined' | 'unavailable';
  tokenRegistered: boolean;
  reason?: string;
};

/**
 * Configures notification handler, Android channel, permission, Expo push token,
 * and backend device registration. Safe to call repeatedly after login.
 */
export async function bootstrapCustomerPushNotifications(): Promise<PushBootstrapResult> {
  if (UI_PREVIEW_MODE || isDevOtpEnabled() || Platform.OS === 'web') {
    return { permission: 'unavailable', tokenRegistered: false, reason: 'preview-or-web' };
  }

  const Notifications = loadNotificationsModule();
  if (!Notifications) {
    return {
      permission: 'unavailable',
      tokenRegistered: false,
      reason: 'expo-notifications-not-linked',
    };
  }

  if (isRunningInExpoGo()) {
    return {
      permission: 'unavailable',
      tokenRegistered: false,
      reason: 'expo-go-unsupported-use-dev-build',
    };
  }

  if (!Device.isDevice) {
    return {
      permission: 'unavailable',
      tokenRegistered: false,
      reason: 'physical-device-required',
    };
  }

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });

  if (Platform.OS === 'android' && !androidChannelReady) {
    await Notifications.setNotificationChannelAsync('order-updates', {
      name: 'Order updates',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FFD633',
    });
    androidChannelReady = true;
  }

  const current = await Notifications.getPermissionsAsync();
  let status = current.status;
  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }

  if (status !== 'granted') {
    return { permission: status === 'denied' ? 'denied' : 'undetermined', tokenRegistered: false };
  }

  const projectId = easProjectId();
  if (!projectId) {
    return {
      permission: 'granted',
      tokenRegistered: false,
      reason: 'missing-eas-project-id',
    };
  }

  if (!googleServicesConfigured() && Platform.OS === 'android') {
    // Token fetch may still work for Expo push once google-services.json is present at build time.
    // Report the gap explicitly so build prep is not mistaken for a live FCM setup.
  }

  let token: string | undefined;
  try {
    const push = await Notifications.getExpoPushTokenAsync({ projectId });
    token = push.data?.trim();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'push-token-failed';
    return {
      permission: 'granted',
      tokenRegistered: false,
      reason: message,
    };
  }

  if (!token) {
    return {
      permission: 'granted',
      tokenRegistered: false,
      reason: 'empty-push-token',
    };
  }

  const registered = await registerCustomerDeviceToken({
    deviceToken: token,
    platform: Platform.OS,
    deviceId: Device.modelId ?? Device.modelName ?? undefined,
  });

  return {
    permission: 'granted',
    tokenRegistered: registered,
    reason: registered
      ? undefined
      : googleServicesConfigured()
        ? 'backend-register-failed'
        : 'google-services-json-missing-at-build',
  };
}

export function attachPushNotificationListeners(): () => void {
  if (listenersAttached || Platform.OS === 'web' || UI_PREVIEW_MODE) {
    return () => undefined;
  }
  const Notifications = loadNotificationsModule();
  if (!Notifications) {
    return () => undefined;
  }

  listenersAttached = true;

  const received = Notifications.addNotificationReceivedListener(() => {
    void syncNotificationBadgeFromServer();
  });

  const response = Notifications.addNotificationResponseReceivedListener((event) => {
    const data = event.notification.request.content.data as Record<string, unknown> | undefined;
    navigateFromPushData(data);
  });

  return () => {
    received.remove();
    response.remove();
    listenersAttached = false;
  };
}

export async function syncNotificationBadgeFromServer(): Promise<number> {
  if (Platform.OS === 'web' || UI_PREVIEW_MODE || isDevOtpEnabled()) {
    return 0;
  }

  const result = await fetchCustomerNotifications();
  const unread =
    result.kind === 'ready' ? result.unreadCount : result.kind === 'empty' ? 0 : 0;

  const Notifications = loadNotificationsModule();
  if (Notifications) {
    try {
      await Notifications.setBadgeCountAsync(Math.max(0, unread));
    } catch {
      // Badge APIs are best-effort on Android launchers.
    }
  }
  return unread;
}

export async function clearNotificationBadge(): Promise<void> {
  const Notifications = loadNotificationsModule();
  if (!Notifications) {
    return;
  }
  try {
    await Notifications.setBadgeCountAsync(0);
  } catch {
    // ignore
  }
}

function navigateFromPushData(data: Record<string, unknown> | undefined) {
  if (!data) {
    router.push('/notifications');
    return;
  }

  const orderId =
    (typeof data.orderId === 'string' && data.orderId.trim()) ||
    (typeof data.OrderId === 'string' && data.OrderId.trim()) ||
    '';
  const returnNumber =
    (typeof data.returnNumber === 'string' && data.returnNumber.trim()) ||
    (typeof data.ReturnNumber === 'string' && data.ReturnNumber.trim()) ||
    '';
  const typeRaw = typeof data.type === 'string' ? data.type : 'announcement';
  const type = typeRaw as NotificationType;
  const destination: NotificationDestination = returnNumber
    ? { kind: 'return', returnNumber }
    : orderId
      ? { kind: 'order', orderId }
      : type === 'coupon' || type === 'offer'
        ? { kind: 'coupons' }
        : { kind: 'none' };

  const resolved = resolveNotificationRoute({
    id: 'push',
    type,
    title: '',
    body: '',
    placedAtLabel: '',
    unread: false,
    destination,
  });

  if (resolved.kind === 'href') {
    router.push(resolved.href as Href);
    return;
  }
  router.push('/notifications');
}
