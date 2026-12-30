import { ORDERS_API } from '@/constants/api';
import { getJson, isCancelledApiResult } from '@/services/api/http';
import { safeServerMessage } from '@/services/api/interpretCustomerResponse';
import { isDevOtpEnabled } from '@/services/devOtp';
import type { OrderStatus } from '@/types/order';
import { deliveryCoordinatesOf } from '@/utils/deliveryCoordinates';

export type LiveOrderTracking = {
  orderId: string;
  status: OrderStatus;
  rawStatus?: string;
  statusAt?: Partial<Record<string, string>>;
  paymentChipLabel?: string;
  partner?: {
    name?: string;
    phone?: string;
    status?: string;
    driverId?: string;
  } | null;
  deliveryLocation?: { latitude: number; longitude: number } | null;
  riderLocation?: { latitude: number; longitude: number } | null;
  riderRecordedAtUtc?: string | null;
  addressTitle?: string | null;
  addressLine?: string | null;
  liveTracking: boolean;
  totalAmount?: number;
  stage?: string | null;
  assignmentStatus?: string | null;
};

export type OrderTrackingResult =
  | { kind: 'ready'; tracking: LiveOrderTracking }
  | { kind: 'not-found'; message: string }
  | { kind: 'error'; message: string };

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

function numberField(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function normalizeStatus(raw: string | null): OrderStatus {
  const value = (raw ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!value) {
    return 'placed';
  }
  if (/delivered|completed/.test(value)) {
    return 'delivered';
  }
  if (/cancel|reject|void|refund|failed|expired|dropped/.test(value)) {
    return 'cancelled';
  }
  if (/out for delivery|dispatched|in transit|shipped|on the way/.test(value)) {
    return 'out_for_delivery';
  }
  if (/picked up|pickup/.test(value)) {
    return 'picked_up';
  }
  if (/pack|prepar|process/.test(value)) {
    return 'packing';
  }
  if (/confirm|accept|paid|success|verified|approved/.test(value)) {
    return 'confirmed';
  }
  return 'placed';
}

function parseLatLng(value: unknown): { latitude: number; longitude: number } | null {
  const rec = asRecord(value);
  if (!rec) {
    return null;
  }
  return (
    deliveryCoordinatesOf({
      latitude: numberField(rec.latitude, rec.Latitude),
      longitude: numberField(rec.longitude, rec.Longitude),
    }) ?? null
  );
}

export async function fetchOrderTracking(
  orderId: string,
  options?: { signal?: AbortSignal },
): Promise<OrderTrackingResult> {
  if (isDevOtpEnabled()) {
    return {
      kind: 'not-found',
      message: 'Live tracking is skipped while Development OTP mode is on.',
    };
  }

  const id = orderId.trim();
  if (!id) {
    return { kind: 'not-found', message: 'Order id is required.' };
  }

  const result = await getJson(ORDERS_API.tracking, { order_id: id }, { signal: options?.signal });
  if (isCancelledApiResult(result)) {
    return { kind: 'error', message: 'Cancelled.' };
  }

  if (result.status === 401) {
    return { kind: 'error', message: 'Sign in again to track this order.' };
  }
  if (result.status === 404) {
    return {
      kind: 'not-found',
      message: safeServerMessage(result.body) ?? 'Order not found.',
    };
  }
  if (result.status === 0 || result.status >= 500) {
    return {
      kind: 'error',
      message: safeServerMessage(result.body) ?? 'Unable to load live tracking.',
    };
  }

  const body = asRecord(result.body);
  if (!body) {
    return { kind: 'error', message: 'Unexpected tracking response.' };
  }

  const statusText = textField(body.Status, body.status);
  if (statusText && /fail|error/i.test(statusText)) {
    const message = safeServerMessage(body) ?? 'Unable to load live tracking.';
    if (/not found/i.test(message) || result.status === 404) {
      return { kind: 'not-found', message };
    }
    return { kind: 'error', message };
  }

  const trackingRec =
    asRecord(body.Tracking) ?? asRecord(body.tracking) ?? asRecord(body.data) ?? body;

  const rawStatus = textField(
    trackingRec.status,
    trackingRec.Status,
    trackingRec.rawOrderStatus,
    trackingRec.OrderStatus,
  );
  const partnerRec = asRecord(trackingRec.partner) ?? asRecord(trackingRec.Partner);
  const statusAtRec = asRecord(trackingRec.statusAt) ?? asRecord(trackingRec.StatusAt);

  const statusAt: Partial<Record<string, string>> = {};
  if (statusAtRec) {
    for (const [key, value] of Object.entries(statusAtRec)) {
      const label = textField(value);
      if (label) {
        statusAt[key] = label;
      }
    }
  }

  return {
    kind: 'ready',
    tracking: {
      orderId: textField(trackingRec.orderId, trackingRec.OrderId) ?? id,
      status: normalizeStatus(rawStatus),
      rawStatus: rawStatus ?? undefined,
      statusAt,
      paymentChipLabel: textField(trackingRec.paymentChipLabel, trackingRec.PaymentChipLabel) ?? undefined,
      partner: partnerRec
        ? {
            name: textField(partnerRec.name, partnerRec.FullName, partnerRec.fullName) ?? undefined,
            phone: textField(partnerRec.phone, partnerRec.Mobile, partnerRec.mobile) ?? undefined,
            status: textField(partnerRec.status, partnerRec.Status) ?? undefined,
            driverId: textField(partnerRec.driverId, partnerRec.DriverId) ?? undefined,
          }
        : null,
      deliveryLocation: parseLatLng(trackingRec.deliveryLocation ?? trackingRec.DeliveryLocation),
      riderLocation: parseLatLng(trackingRec.riderLocation ?? trackingRec.RiderLocation),
      riderRecordedAtUtc: textField(trackingRec.riderRecordedAtUtc, trackingRec.RiderRecordedAtUtc),
      addressTitle: textField(trackingRec.addressTitle, trackingRec.AddressTitle),
      addressLine: textField(trackingRec.addressLine, trackingRec.AddressLine),
      liveTracking: Boolean(trackingRec.liveTracking ?? trackingRec.LiveTracking),
      totalAmount: numberField(trackingRec.totalAmount, trackingRec.TotalAmount),
      stage: textField(trackingRec.stage, trackingRec.Stage),
      assignmentStatus: textField(trackingRec.assignmentStatus, trackingRec.AssignmentStatus),
    },
  };
}
