import { NOTIFICATIONS_API } from '@/constants/api';
import { getJson, isCancelledApiResult, postJson } from '@/services/api/http';
import { safeServerMessage } from '@/services/api/interpretCustomerResponse';
import { isDevOtpEnabled } from '@/services/devOtp';
import type { NotificationDestination, NotificationListItem, NotificationType } from '@/types/notifications';

export type NotificationsResult =
  | { kind: 'ready'; items: NotificationListItem[]; unreadCount: number }
  | { kind: 'empty'; items: []; unreadCount: 0; message: string }
  | { kind: 'error'; items: []; unreadCount: 0; message: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function textField(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return null;
}

function asType(raw: string | null): NotificationType {
  const value = (raw ?? '').toLowerCase();
  if (value.includes('deliver') && value.includes('out')) {
    return 'out_for_delivery';
  }
  if (value.includes('delivered')) {
    return 'order_delivered';
  }
  if (value.includes('confirm') || value.includes('payment')) {
    return 'order_confirmed';
  }
  if (value.includes('placed') || value.includes('order')) {
    return 'order_placed';
  }
  if (value.includes('coupon')) {
    return 'coupon';
  }
  if (value.includes('offer')) {
    return 'offer';
  }
  if (value.includes('product')) {
    return 'product';
  }
  if (value.includes('support')) {
    return 'support_ticket';
  }
  if (value.includes('return')) {
    return 'return_request';
  }
  return 'announcement';
}

function parseDataJson(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return asRecord(parsed);
    } catch {
      return null;
    }
  }
  return null;
}

function destinationFor(
  type: NotificationType,
  orderId: string | null,
  data?: Record<string, unknown> | null,
): NotificationDestination {
  const returnNumber =
    typeof data?.returnNumber === 'string'
      ? data.returnNumber
      : typeof data?.returnnumber === 'string'
        ? data.returnnumber
        : null;
  if (type === 'return_request' && returnNumber) {
    return { kind: 'return', returnNumber };
  }
  if (returnNumber && (type === 'return_request' || type === 'announcement')) {
    return { kind: 'return', returnNumber };
  }
  if (type === 'support_ticket') {
    const ticketNumber =
      typeof data?.ticketNumber === 'string'
        ? data.ticketNumber
        : typeof data?.ticketnumber === 'string'
          ? data.ticketnumber
          : null;
    if (ticketNumber) {
      return { kind: 'support_ticket', ticketNumber };
    }
  }
  if (orderId) {
    return { kind: 'order', orderId };
  }
  if (type === 'coupon' || type === 'offer') {
    return { kind: 'coupons' };
  }
  return { kind: 'none' };
}

function formatPlacedAt(raw: string | null): string {
  if (!raw) {
    return 'Just now';
  }
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) {
    return raw;
  }
  try {
    return new Date(parsed).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return raw;
  }
}

function parseItems(body: unknown): { items: NotificationListItem[]; unreadCount: number } {
  const root = asRecord(body);
  const list =
    (Array.isArray(body) ? body : null) ??
    (Array.isArray(root?.Notifications) ? root!.Notifications : null) ??
    (Array.isArray(root?.notifications) ? root!.notifications : null) ??
    (Array.isArray(root?.data) ? root!.data : null) ??
    [];

  const items: NotificationListItem[] = [];
  for (const entry of list) {
    const rec = asRecord(entry);
    if (!rec) {
      continue;
    }
    const id = textField(rec.id, rec.Id, rec.NotificationId);
    const title = textField(rec.title, rec.Title);
    const bodyText = textField(rec.body, rec.Body);
    if (!id || !title || !bodyText) {
      continue;
    }
    const type = asType(textField(rec.type, rec.Type));
    const orderId = textField(rec.orderId, rec.OrderId);
    const dataRec =
      parseDataJson(rec.dataJson) ??
      parseDataJson(rec.DataJson) ??
      asRecord(rec.data) ??
      asRecord(rec.Data);
    const unread = Boolean(rec.isUnread ?? rec.unread ?? rec.IsUnread ?? !(rec.isRead ?? rec.IsRead));
    items.push({
      id,
      type,
      title,
      body: bodyText,
      placedAtLabel: formatPlacedAt(textField(rec.createdAtUtc, rec.CreatedAtUtc, rec.placedAtLabel)),
      unread,
      isUnread: unread,
      image: undefined,
      destination: destinationFor(type, orderId, dataRec),
    });
  }

  const unreadCount =
    typeof root?.UnreadCount === 'number'
      ? root.UnreadCount
      : typeof root?.unreadCount === 'number'
        ? root.unreadCount
        : items.filter((item) => item.isUnread).length;

  return { items, unreadCount };
}

export async function fetchCustomerNotifications(options?: {
  signal?: AbortSignal;
}): Promise<NotificationsResult> {
  if (isDevOtpEnabled()) {
    return {
      kind: 'empty',
      items: [],
      unreadCount: 0,
      message: 'Live notifications are skipped while Development OTP mode is on.',
    };
  }

  const result = await getJson(NOTIFICATIONS_API.list, undefined, { signal: options?.signal });
  if (isCancelledApiResult(result)) {
    return { kind: 'empty', items: [], unreadCount: 0, message: 'Cancelled.' };
  }
  if (result.status === 401) {
    return {
      kind: 'error',
      items: [],
      unreadCount: 0,
      message: 'Sign in again to view notifications.',
    };
  }
  if (result.status === 0 || result.status >= 400) {
    return {
      kind: 'error',
      items: [],
      unreadCount: 0,
      message: safeServerMessage(result.body) ?? 'Unable to load notifications.',
    };
  }

  const root = asRecord(result.body);
  const statusText = textField(root?.Status, root?.status);
  if (statusText && /fail|error/i.test(statusText)) {
    return {
      kind: 'error',
      items: [],
      unreadCount: 0,
      message: safeServerMessage(result.body) ?? 'Unable to load notifications.',
    };
  }

  const parsed = parseItems(result.body);
  if (parsed.items.length === 0) {
    return {
      kind: 'empty',
      items: [],
      unreadCount: 0,
      message: 'No notifications yet.',
    };
  }
  return { kind: 'ready', items: parsed.items, unreadCount: parsed.unreadCount };
}

export async function markCustomerNotificationRead(notificationId: string): Promise<boolean> {
  const result = await postJson(NOTIFICATIONS_API.markRead, { notificationId });
  return result.status >= 200 && result.status < 300;
}

export async function markAllCustomerNotificationsRead(): Promise<boolean> {
  const result = await postJson(NOTIFICATIONS_API.markAllRead, {});
  return result.status >= 200 && result.status < 300;
}

export async function clearCustomerNotifications(): Promise<boolean> {
  const result = await postJson(NOTIFICATIONS_API.clear, {});
  return result.status >= 200 && result.status < 300;
}

export async function registerCustomerDeviceToken(input: {
  deviceToken: string;
  platform?: string;
  deviceId?: string;
}): Promise<boolean> {
  const token = input.deviceToken.trim();
  if (!token) {
    return false;
  }
  const result = await postJson(NOTIFICATIONS_API.registerDevice, {
    deviceToken: token,
    platform: input.platform ?? 'android',
    deviceId: input.deviceId,
  });
  return result.status >= 200 && result.status < 300;
}
