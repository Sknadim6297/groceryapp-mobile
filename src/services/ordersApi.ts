import { ORDERS_API } from '@/constants/api';
import { getJson, isCancelledApiResult } from '@/services/api/http';
import { safeServerMessage } from '@/services/api/interpretCustomerResponse';
import { isDevOtpEnabled } from '@/services/devOtp';
import { nationalMobile } from '@/services/rememberedCustomer';
import type { CustomerOrder, OrderLine, OrderStatus, SimulatedOrder } from '@/types/order';
import { deliveryCoordinatesOf } from '@/utils/deliveryCoordinates';

export type RemoteOrderLine = OrderLine & {
  unitPrice?: number;
  totalPrice?: number;
};

export type RemoteOrderSummary = Omit<CustomerOrder, 'items'> & {
  items: RemoteOrderLine[];
  itemCount?: number;
  paymentLabel?: string;
  subtotal?: number;
  deliveryCharge?: number;
  discountAmount?: number;
  couponCode?: string;
  rawStatus?: string;
};

export type CustomerOrderSummaryResult =
  | { kind: 'ready'; orders: RemoteOrderSummary[]; message?: string }
  | { kind: 'empty'; orders: []; message: string }
  | { kind: 'error'; orders: []; message: string };

export type OrderDetailsResult =
  | { kind: 'ready'; order: RemoteOrderSummary }
  | { kind: 'not-found'; message: string }
  | { kind: 'error'; message: string };

const EMPTY_HISTORY_MESSAGE =
  /no orders? (found|yet|available|placed|for)|order history is empty|no past orders/i;
const NOT_FOUND_MESSAGE = /order not found|not found|no order exists|invalid order/i;
const FAILURE_STATUS = /^(false|fail|failed|error)$/i;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function normalizeBody(body: unknown): unknown {
  if (typeof body !== 'string') {
    return body;
  }
  const trimmed = body.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return body;
  }
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return body;
  }
}

function textField(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) {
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
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function normalizeOrderStatus(raw: string | null): OrderStatus {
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
  if (/confirm|accept|paid|success|verified/.test(value)) {
    return 'confirmed';
  }
  return 'placed';
}

function formatPlacedAtLabel(raw: string | null): string {
  if (!raw) {
    return 'Date unavailable';
  }
  const trimmed = raw.trim();
  // SQL-style "yyyy-MM-dd HH:mm:ss" without timezone — parse as local wall clock.
  const sqlLocal = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  let parsed = Date.parse(trimmed);
  if (sqlLocal) {
    parsed = new Date(
      Number(sqlLocal[1]),
      Number(sqlLocal[2]) - 1,
      Number(sqlLocal[3]),
      Number(sqlLocal[4]),
      Number(sqlLocal[5]),
      Number(sqlLocal[6] ?? '0'),
    ).getTime();
  }
  if (Number.isNaN(parsed) || /^\d+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    return new Date(parsed).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return trimmed;
  }
}

function parseDeliveryAddressFields(
  record: Record<string, unknown>,
  fallbackAddress?: unknown,
): {
  addressTitle: string;
  addressLine: string;
  deliveryCoordinates?: { latitude: number; longitude: number };
} {
  const addrSource =
    record.DeliveryAddress ??
    record.deliveryAddress ??
    record.ShippingAddress ??
    record.shippingAddress ??
    record.AddressDetails ??
    record.addressDetails ??
    fallbackAddress;

  if (typeof addrSource === 'string' && addrSource.trim().length > 0) {
    return {
      addressTitle: textField(record.AddressLabel, record.addressLabel, record.ReceiverName, record.receiverName) ?? 'Delivery address',
      addressLine: addrSource.trim(),
    };
  }

  const addrRec = asRecord(addrSource);
  if (addrRec) {
    const lineParts = [
      textField(addrRec.AddressLine1, addrRec.addressLine1, addrRec.Address, addrRec.address),
      textField(addrRec.AddressLine2, addrRec.addressLine2),
      textField(addrRec.Landmark, addrRec.landmark),
      textField(addrRec.City, addrRec.city),
      textField(addrRec.State, addrRec.state),
      textField(addrRec.Pincode, addrRec.pincode, addrRec.PinCode),
    ].filter((part): part is string => Boolean(part));

    const coords = deliveryCoordinatesOf({
      latitude: numberField(addrRec.Latitude, addrRec.latitude),
      longitude: numberField(addrRec.Longitude, addrRec.longitude),
    });

    return {
      addressTitle:
        textField(
          addrRec.ReceiverName,
          addrRec.receiverName,
          addrRec.Label,
          addrRec.label,
          addrRec.AddressType,
          addrRec.addressType,
        ) ?? 'Delivery address',
      addressLine: lineParts.join(', '),
      ...(coords ? { deliveryCoordinates: coords } : {}),
    };
  }

  const flatLine = [
    textField(record.AddressLine1, record.addressLine1, record.Address, record.address),
    textField(record.City, record.city),
    textField(record.State, record.state),
    textField(record.Pincode, record.pincode),
  ]
    .filter((part): part is string => Boolean(part))
    .join(', ');

  return {
    addressTitle: textField(record.ReceiverName, record.receiverName, record.AddressTitle, record.addressTitle) ?? 'Delivery address',
    addressLine: flatLine,
  };
}

function parseOrderItems(raw: unknown): RemoteOrderLine[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: RemoteOrderLine[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = asRecord(raw[i]);
    if (!item) {
      continue;
    }
    const name = textField(
      item.ProductName,
      item.productName,
      item.ItemName,
      item.itemName,
      item.Name,
      item.name,
    );
    if (!name) {
      continue;
    }
    const id =
      textField(item.ProductId, item.productId, item.ItemId, item.itemId, item.Id, item.id) ??
      `item-${i + 1}`;
    const rawQty = numberField(item.Quantity, item.quantity, item.Qty, item.qty);
    const quantity = rawQty != null && rawQty > 0 ? rawQty : 1;
    const unit = textField(item.Unit, item.unit, item.PackSize, item.packSize) ?? undefined;
    const unitPrice = numberField(item.UnitPrice, item.unitPrice, item.Price, item.price, item.Rate, item.rate);
    const totalPrice = numberField(
      item.TotalPrice,
      item.totalPrice,
      item.LineTotal,
      item.lineTotal,
      item.Amount,
      item.amount,
    );

    items.push({
      id,
      name,
      quantity,
      ...(unit ? { unit } : {}),
      ...(unitPrice != null ? { unitPrice } : {}),
      ...(totalPrice != null ? { totalPrice } : {}),
    });
  }
  return items;
}

function mapOrderRecord(
  record: Record<string, unknown>,
  companionItems?: unknown,
  companionAddress?: unknown,
): RemoteOrderSummary | null {
  const id = textField(
    record.OrderId,
    record.orderId,
    record.order_id,
    record.OrderNo,
    record.orderNo,
    record.OrderNumber,
    record.orderNumber,
    record.Id,
    record.id,
  );
  if (!id) {
    return null;
  }

  const rawStatus = textField(
    record.OrderStatus,
    record.orderStatus,
    record.DeliveryStatus,
    record.deliveryStatus,
    record.Status,
    record.status,
    record.PaymentStatus,
    record.paymentStatus,
  );
  const status = normalizeOrderStatus(rawStatus);
  const placedRaw = textField(
    record.OrderDate,
    record.orderDate,
    record.CreatedDate,
    record.createdDate,
    record.CreatedAt,
    record.createdAt,
    record.PlacedAt,
    record.placedAt,
    record.Date,
    record.date,
  );
  const items = parseOrderItems(
    record.CartItems ??
      record.cartItems ??
      record.Items ??
      record.items ??
      record.OrderItems ??
      record.orderItems ??
      record.Products ??
      record.products ??
      companionItems,
  );
  const itemCount =
    numberField(record.ItemCount, record.itemCount, record.TotalItems, record.totalItems) ??
    (items.length > 0 ? items.reduce((sum, item) => sum + item.quantity, 0) : undefined);

  const subtotal = numberField(record.Subtotal, record.subtotal, record.SubTotal, record.subTotal);
  const deliveryCharge = numberField(
    record.DeliveryCharge,
    record.deliveryCharge,
    record.DeliveryFee,
    record.deliveryFee,
  );
  const discountAmount = numberField(
    record.DiscountAmount,
    record.discountAmount,
    record.Discount,
    record.discount,
  );
  const couponCode = textField(record.CouponCode, record.couponCode, record.Coupon, record.coupon);
  const totalAmount = numberField(
    record.TotalAmount,
    record.totalAmount,
    record.OrderAmount,
    record.orderAmount,
    record.GrandTotal,
    record.grandTotal,
    record.NetAmount,
    record.netAmount,
    record.Amount,
    record.amount,
  );
  const paymentMode = textField(
    record.PaymentMode,
    record.paymentMode,
    record.PaymentMethod,
    record.paymentMethod,
  );
  const paymentStatus = textField(record.PaymentStatus, record.paymentStatus);
  const paymentLabel = [paymentMode, paymentStatus].filter((part): part is string => Boolean(part)).join(' · ') || undefined;

  const address = parseDeliveryAddressFields(record, companionAddress);
  const statusDetail = textField(
    record.StatusDetail,
    record.statusDetail,
    record.StatusMessage,
    record.statusMessage,
    record.Remarks,
    record.remarks,
  );
  // Never surface raw server status codes to customers.
  const customerStatusDetail =
    statusDetail && !/^server status:/i.test(statusDetail) ? statusDetail : undefined;

  return {
    id,
    placedAtLabel: formatPlacedAtLabel(placedRaw),
    status,
    ...(customerStatusDetail ? { statusDetail: customerStatusDetail } : {}),
    ...(totalAmount != null ? { totalAmount } : {}),
    ...(subtotal != null ? { subtotal } : {}),
    ...(deliveryCharge != null ? { deliveryCharge } : {}),
    ...(discountAmount != null ? { discountAmount } : {}),
    ...(couponCode ? { couponCode } : {}),
    ...(itemCount != null ? { itemCount } : {}),
    ...(paymentLabel ? { paymentLabel } : {}),
    ...(rawStatus ? { rawStatus } : {}),
    addressTitle: address.addressTitle,
    addressLine: address.addressLine,
    ...(address.deliveryCoordinates ? { deliveryCoordinates: address.deliveryCoordinates } : {}),
    items,
  };
}

function extractOrderArray(body: unknown): unknown[] | null {
  if (Array.isArray(body)) {
    return body;
  }
  const rec = asRecord(body);
  if (!rec) {
    return null;
  }
  for (const key of [
    'Orders',
    'orders',
    'OrderSummary',
    'orderSummary',
    'Summary',
    'summary',
    'OrderList',
    'orderList',
    'Data',
    'data',
    'Records',
    'records',
    'Result',
    'result',
  ]) {
    if (Array.isArray(rec[key])) {
      return rec[key] as unknown[];
    }
  }
  // Single order object wrapped directly without array
  if (
    textField(rec.OrderId, rec.orderId, rec.order_id, rec.OrderNo, rec.orderNo, rec.Id, rec.id)
  ) {
    return [rec];
  }
  return null;
}

type OrderOwner = { customerId: string; mobile: string };

function conflictsWithOwner(entry: Record<string, unknown> | null, owner: OrderOwner): boolean {
  const customer = asRecord(entry?.Customer ?? entry?.customer);
  const customerIds = [
    textField(entry?.CustomerId, entry?.customerId, entry?.customer_id),
    textField(customer?.CustomerId, customer?.customerId, customer?.customer_id),
  ];
  const customerMobiles = [
    textField(entry?.CustomerMobile, entry?.customerMobile),
    textField(customer?.Mobile, customer?.mobile),
  ];
  return (
    customerIds.some((id) => Boolean(id && owner.customerId && id !== owner.customerId)) ||
    customerMobiles.some((mobile) => Boolean(mobile && owner.mobile && nationalMobile(mobile) !== owner.mobile))
  );
}

export function parseCustomerOrderSummaryResponse(
  status: number,
  rawBody: unknown,
  owner?: OrderOwner,
): CustomerOrderSummaryResult {
  const body = normalizeBody(rawBody);
  const message = safeServerMessage(body);

  if (status === 0) {
    return {
      kind: 'error',
      orders: [],
      message: message ?? 'Unable to connect to the order history service.',
    };
  }
  if (status < 200 || status >= 300) {
    return {
      kind: 'error',
      orders: [],
      message: message ?? `Order history service returned HTTP ${status}.`,
    };
  }

  const record = asRecord(body);
  const apiStatus = textField(record?.Status, record?.status);
  if (apiStatus && FAILURE_STATUS.test(apiStatus)) {
    if (message && EMPTY_HISTORY_MESSAGE.test(message)) {
      return { kind: 'empty', orders: [], message };
    }
    return {
      kind: 'error',
      orders: [],
      message: message ?? 'Unable to retrieve customer order history.',
    };
  }

  const list = extractOrderArray(body);
  if (!list) {
    if (message && EMPTY_HISTORY_MESSAGE.test(message)) {
      return { kind: 'empty', orders: [], message };
    }
    if (apiStatus && apiStatus.toLowerCase() === 'success') {
      return { kind: 'empty', orders: [], message: message ?? 'No orders placed yet.' };
    }
    return {
      kind: 'error',
      orders: [],
      message: message ?? 'Order history response did not contain recognizable orders.',
    };
  }

  if (owner && [record, ...list.map(asRecord)].some((entry) => conflictsWithOwner(entry, owner))) {
    return { kind: 'error', orders: [], message: 'Orders could not be verified for your account.' };
  }

  const mapped = list
    .map((entry) => {
      const rec = asRecord(entry);
      return rec ? mapOrderRecord(rec) : null;
    })
    .filter((order): order is RemoteOrderSummary => order !== null);

  if (mapped.length === 0) {
    return {
      kind: 'empty',
      orders: [],
      message: message ?? 'No orders placed yet.',
    };
  }

  return {
    kind: 'ready',
    orders: mapped,
    ...(message ? { message } : {}),
  };
}

export function parseOrderDetailsResponse(status: number, rawBody: unknown, owner?: OrderOwner): OrderDetailsResult {
  const body = normalizeBody(rawBody);
  const message = safeServerMessage(body);

  if (status === 0) {
    return {
      kind: 'error',
      message: message ?? 'Unable to reach order details service.',
    };
  }
  if (status === 404) {
    return {
      kind: 'not-found',
      message: message ?? 'Order not found.',
    };
  }
  if (status < 200 || status >= 300) {
    return {
      kind: 'error',
      message: message ?? `Order details service returned HTTP ${status}.`,
    };
  }

  const root = Array.isArray(body) ? asRecord(body[0]) : asRecord(body);
  if (!root) {
    return {
      kind: 'error',
      message: message ?? 'Order details response was empty.',
    };
  }

  const apiStatus = textField(root.Status, root.status);
  if (apiStatus && FAILURE_STATUS.test(apiStatus)) {
    if (message && NOT_FOUND_MESSAGE.test(message)) {
      return { kind: 'not-found', message };
    }
    return {
      kind: 'error',
      message: message ?? 'Could not retrieve order details.',
    };
  }

  const nestedOrder =
    asRecord(root.Order) ??
    asRecord(root.order) ??
    asRecord(root.OrderDetails) ??
    asRecord(root.orderDetails) ??
    asRecord(root.Data) ??
    asRecord(root.data);

  const companionItems =
    root.CartItems ?? root.cartItems ?? root.Items ?? root.items ?? root.OrderItems ?? root.orderItems;
  const companionAddress =
    root.DeliveryAddress ?? root.deliveryAddress ?? root.ShippingAddress ?? root.shippingAddress;

  const target = nestedOrder ? { ...root, ...nestedOrder } : root;
  if (owner && (conflictsWithOwner(root, owner) || conflictsWithOwner(nestedOrder, owner))) {
    return { kind: 'error', message: 'This order could not be verified for your account.' };
  }
  const mapped = mapOrderRecord(target, companionItems, companionAddress);
  if (!mapped) {
    return {
      kind: 'not-found',
      message: message ?? 'Order details were not found in the response.',
    };
  }

  return { kind: 'ready', order: mapped };
}

export async function fetchCustomerOrderSummary(input: {
  customerId?: string | null;
  mobile?: string | null;
  signal?: AbortSignal;
}): Promise<CustomerOrderSummaryResult> {
  if (isDevOtpEnabled()) {
    return {
      kind: 'empty',
      orders: [],
      message: 'Live order history is skipped while Development OTP mode is on.',
    };
  }

  const customerId = input.customerId?.trim() ?? '';
  const rawMobile = input.mobile?.replace(/\D/g, '') ?? '';
  const mobile = rawMobile.length >= 10 ? rawMobile.slice(-10) : rawMobile;
  if (!customerId && !mobile) {
    return {
      kind: 'empty',
      orders: [],
      message: 'Sign in with a registered account to view your orders.',
    };
  }

  const query: Record<string, string> = {};
  if (customerId) {
    query.customer_id = customerId;
  }
  if (mobile) {
    query.mobile = mobile;
  }

  const result = await getJson(ORDERS_API.summary, query, { signal: input.signal });
  if (isCancelledApiResult(result)) {
    return { kind: 'empty', orders: [], message: 'Cancelled.' };
  }
  return parseCustomerOrderSummaryResponse(result.status, result.body, { customerId, mobile });
}

export async function fetchOrderDetails(
  orderId: string,
  options?: { signal?: AbortSignal; owner?: OrderOwner },
): Promise<OrderDetailsResult> {
  if (isDevOtpEnabled()) {
    return {
      kind: 'not-found',
      message: 'Live order lookup is skipped while Development OTP mode is on.',
    };
  }
  const id = orderId.trim();
  if (!id) {
    return { kind: 'not-found', message: 'Order id is required.' };
  }
  const result = await getJson(ORDERS_API.details, { order_id: id }, { signal: options?.signal });
  if (isCancelledApiResult(result)) {
    return { kind: 'error', message: 'Cancelled.' };
  }
  const detail = parseOrderDetailsResponse(result.status, result.body, options?.owner);
  if (detail.kind === 'ready' && detail.order.id.toLowerCase() !== id.toLowerCase()) {
    return { kind: 'error', message: 'The requested order could not be verified.' };
  }
  return detail;
}

/**
 * Combines live server orders with local session orders (newly verified Cashfree payments
 * or UI preview orders), deduplicating by order id without inventing missing fields.
 */
export function mergeOrdersForDisplay(
  remoteOrders: readonly RemoteOrderSummary[],
  localOrders: readonly (CustomerOrder | SimulatedOrder)[],
): (RemoteOrderSummary | SimulatedOrder)[] {
  const byId = new Map<string, RemoteOrderSummary | SimulatedOrder>();

  for (const remote of remoteOrders) {
    byId.set(remote.id.trim().toLowerCase(), remote);
  }

  for (const local of localOrders) {
    const key = local.id.trim().toLowerCase();
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, local);
      continue;
    }
    const existingRemote = existing as RemoteOrderSummary;
    byId.set(key, {
      ...local,
      ...existingRemote,
      items: existingRemote.items.length > 0 ? existingRemote.items : local.items,
      addressLine: existingRemote.addressLine || local.addressLine,
      addressTitle: existingRemote.addressTitle || local.addressTitle,
      deliveryCoordinates: existingRemote.deliveryCoordinates ?? local.deliveryCoordinates,
      deliveryHandoff: local.deliveryHandoff ?? existingRemote.deliveryHandoff,
      totalAmount: existingRemote.totalAmount ?? local.totalAmount,
    });
  }

  return Array.from(byId.values());
}
