import { PAYMENT_API } from '@/constants/api';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import {
  isLiveCashfreeCheckoutBlocked,
  LIVE_PAYMENT_BLOCKED_MESSAGE,
} from '@/constants/cashfree';
import { DEVELOPMENT_COD_ENABLED } from '@/constants/preview';
import { getJson, postJson } from '@/services/api/http';
import { safeServerMessage } from '@/services/api/interpretCustomerResponse';
import type {
  CashfreeCartItemModel,
  CashfreeDeliveryAddressModel,
  CashfreePaymentCreateRequest,
  CashfreePaymentCreateResult,
  CashfreePaymentVerifyResult,
} from '@/types/cashfreePayment';
import type { DeliveryLocation } from '@/types/location';
import type { DemoCheckoutBill } from '@/utils/demoCheckoutBill';
import { deliveryCoordinatesOf } from '@/utils/deliveryCoordinates';
import { mapVerifyOutcome } from '@/utils/paymentStatus';
import { normalizePostalCode } from '@/utils/savedAddressValidation';
import {
  parseCashfreeVerificationResponse,
  singleFlightByOrder,
} from '@/services/paymentVerification';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function firstRecord(body: unknown): Record<string, unknown> | null {
  if (Array.isArray(body)) {
    return asRecord(body[0]);
  }
  return asRecord(body);
}

function unwrapPayloadRecord(body: unknown): Record<string, unknown> | null {
  const top = firstRecord(body);
  if (!top) {
    return null;
  }
  const nested = asRecord(top.Data ?? top.data ?? top.Payment ?? top.payment ?? top.Order ?? top.order);
  return nested ? { ...nested, ...top } : top;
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

function numberField(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 100) / 100;
}

function isSuccessStatus(status: string | null): boolean {
  return Boolean(status && status.trim().toLowerCase() === 'success');
}

export function buildCashfreeDeliveryAddress(input: {
  location: DeliveryLocation;
  receiverName: string;
  receiverPhone: string;
  extraInstructions?: string;
}): CashfreeDeliveryAddressModel {
  const loc = input.location;
  const coords = deliveryCoordinatesOf(loc);
  const houseAndStreet = [loc.houseNumber?.trim(), loc.addressLine1?.trim()]
    .filter((part, index, list): part is string => {
      if (!part || part.length === 0) {
        return false;
      }
      if (index === 1 && list[0] && part.toLowerCase().startsWith(list[0].toLowerCase())) {
        return false;
      }
      return true;
    })
    .join(', ');
  const addressLine1 = houseAndStreet || loc.addressLine1.trim();
  const addressLine2Parts = [loc.buildingStreet?.trim(), loc.locality?.trim()].filter(
    (part): part is string => Boolean(part && part.length > 0 && !addressLine1.toLowerCase().includes(part.toLowerCase())),
  );
  const instructionParts = [loc.instructions?.trim(), input.extraInstructions?.trim()].filter(
    (part, index, list): part is string => Boolean(part && part.length > 0 && list.indexOf(part) === index),
  );

  return {
    AddressId: loc.id?.trim() || '',
    ReceiverName: input.receiverName.trim() || 'Mayapur Bazaar Customer',
    ReceiverPhone: input.receiverPhone.replace(/\D/g, '').slice(-10),
    AddressLine1: addressLine1,
    AddressLine2: addressLine2Parts.join(', '),
    Landmark: loc.landmark?.trim() || '',
    City: loc.city?.trim() || '',
    State: loc.state?.trim() || '',
    Pincode: normalizePostalCode(loc.postalCode ?? ''),
    Latitude: coords?.latitude ?? 0,
    Longitude: coords?.longitude ?? 0,
    DeliveryInstructions: instructionParts.join(' · '),
  };
}

export function buildCashfreeCartItems(
  lines: readonly {
    product: { id: string; name: string; unit: string; price: number };
    quantity: number;
  }[],
): CashfreeCartItemModel[] {
  return lines
    .filter((line) => line.product.id.trim().length > 0 && Number.isFinite(line.quantity) && line.quantity > 0)
    .map((line) => {
      const unitPrice = roundCurrency(line.product.price);
      const quantity = Math.floor(line.quantity);
      return {
        ProductId: line.product.id.trim(),
        ProductName: line.product.name.trim(),
        Quantity: quantity,
        Unit: line.product.unit.trim() || '1 pc',
        UnitPrice: unitPrice,
        TotalPrice: roundCurrency(unitPrice * quantity),
      };
    });
}

export function buildCashfreePaymentRequest(input: {
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  paymentMode?: string;
  currency?: string;
  bill: Pick<DemoCheckoutBill, 'itemTotal' | 'deliveryFee' | 'discount' | 'grandTotal'>;
  location: DeliveryLocation;
  lines: readonly {
    product: { id: string; name: string; unit: string; price: number };
    quantity: number;
  }[];
  isCartCheckout?: boolean;
  extraInstructions?: string;
}): CashfreePaymentCreateRequest {
  const phone = input.customerPhone.replace(/\D/g, '').slice(-10);
  const name = input.customerName.trim() || 'Mayapur Bazaar Customer';

  return {
    CustomerId: input.customerId.trim() || phone,
    CustomerName: name,
    CustomerPhone: phone,
    CustomerEmail: input.customerEmail.trim(),
    CompanyMobile: PRODUCTS_COMPANY,
    IsCartCheckout: input.isCartCheckout !== false,
    PaymentMode: (input.paymentMode ?? 'ONLINE').trim() || 'ONLINE',
    Currency: (input.currency ?? 'INR').trim() || 'INR',
    Subtotal: roundCurrency(input.bill.itemTotal),
    DeliveryCharge: roundCurrency(input.bill.deliveryFee),
    DiscountAmount: roundCurrency(input.bill.discount),
    TotalAmount: roundCurrency(input.bill.grandTotal),
    DeliveryAddress: buildCashfreeDeliveryAddress({
      location: input.location,
      receiverName: name,
      receiverPhone: phone,
      extraInstructions: input.extraInstructions,
    }),
    CartItems: buildCashfreeCartItems(input.lines),
  };
}

function preparePaymentPayload(request: CashfreePaymentCreateRequest):
  { payload: CashfreePaymentCreateRequest } | { message: string } {
  const totalAmount = roundCurrency(Number(request.TotalAmount));
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    return { message: 'A valid payable total amount is required.' };
  }
  const phone = request.CustomerPhone.replace(/\D/g, '').slice(-10);
  if (phone.length < 10) {
    return { message: 'A valid mobile number is required for payment.' };
  }
  if (!request.CompanyMobile.trim()) {
    return { message: 'A valid store is required for checkout.' };
  }
  if (!Array.isArray(request.CartItems) || request.CartItems.length === 0) {
    return { message: 'At least one in-stock cart item is required for payment.' };
  }
  const addr = request.DeliveryAddress;
  if (
    !addr ||
    addr.AddressLine1.trim().length < 5 ||
    addr.City.trim().length < 2 ||
    normalizePostalCode(addr.Pincode).length !== 6
  ) {
    return { message: 'A complete delivery address with city and 6-digit PIN is required.' };
  }

  const cartItems = request.CartItems.map((item) => {
    const qty = Number(item.Quantity);
    const unitPrice = roundCurrency(Number(item.UnitPrice));
    return {
      ProductId: String(item.ProductId ?? '').trim(),
      ProductName: String(item.ProductName ?? '').trim(),
      Quantity: qty,
      Unit: String(item.Unit ?? '').trim() || '1 pc',
      UnitPrice: unitPrice,
      TotalPrice: roundCurrency(Number.isFinite(Number(item.TotalPrice)) ? Number(item.TotalPrice) : unitPrice * qty),
    };
  });
  if (cartItems.some((item) => !item.ProductId || !Number.isFinite(item.Quantity) || item.Quantity <= 0 || item.UnitPrice < 0)) {
    return { message: 'One or more cart items are invalid.' };
  }

  const payload: CashfreePaymentCreateRequest = {
    CustomerId: request.CustomerId.trim() || phone,
    CustomerName: request.CustomerName.trim() || 'Mayapur Bazaar Customer',
    CustomerPhone: phone,
    CustomerEmail: request.CustomerEmail.trim(),
    CompanyMobile: request.CompanyMobile.trim(),
    IsCartCheckout: request.IsCartCheckout,
    PaymentMode: request.PaymentMode.trim() || 'ONLINE',
    Currency: request.Currency.trim() || 'INR',
    Subtotal: roundCurrency(Number(request.Subtotal)),
    DeliveryCharge: roundCurrency(Number(request.DeliveryCharge)),
    DiscountAmount: roundCurrency(Number(request.DiscountAmount)),
    TotalAmount: totalAmount,
    DeliveryAddress: {
      AddressId: addr.AddressId.trim(),
      ReceiverName: addr.ReceiverName.trim() || request.CustomerName.trim() || 'Mayapur Bazaar Customer',
      ReceiverPhone: addr.ReceiverPhone.replace(/\D/g, '').slice(-10) || phone,
      AddressLine1: addr.AddressLine1.trim(),
      AddressLine2: addr.AddressLine2.trim(),
      Landmark: addr.Landmark.trim(),
      City: addr.City.trim(),
      State: addr.State.trim(),
      Pincode: normalizePostalCode(addr.Pincode),
      Latitude: Number.isFinite(addr.Latitude) ? addr.Latitude : 0,
      Longitude: Number.isFinite(addr.Longitude) ? addr.Longitude : 0,
      DeliveryInstructions: addr.DeliveryInstructions.trim(),
    },
    CartItems: cartItems,
  };
  return { payload };
}

let developmentCodAttempted = false;

export function hasSubmittedDevelopmentCod(): boolean {
  return developmentCodAttempted;
}

const DIAGNOSTIC_STATUS = new Set([
  'SUCCESS', 'FAILED', 'ERROR', 'OK', 'CREATED', 'CONFIRMED', 'PLACED', 'APPROVED',
  'UNPAID', 'PENDING', 'NOT_PAID', 'CASH_DUE', 'DUE', 'PAID', 'COD', 'ONLINE',
  'CASH_ON_DELIVERY',
]);

function createCodMessageSanitizer(payload: CashfreePaymentCreateRequest) {
  const address = payload.DeliveryAddress;
  const echoedValues = [
    payload.CustomerId, payload.CustomerName, payload.CustomerPhone, payload.CustomerEmail,
    address.AddressId, address.ReceiverName, address.ReceiverPhone, address.AddressLine1,
    address.AddressLine2, address.Landmark, address.City, address.State, address.Pincode,
    address.DeliveryInstructions,
  ]
    .map((value) => value.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  return (message: string): string => {
    let sanitized = message
      .split(/\r?\n\s*(?:at\s|stack\s*trace|inner\s+exception)/i, 1)[0]
      .replace(/<[^>]*>/g, ' ');
    for (const value of echoedValues) {
      const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      sanitized = sanitized.replace(
        new RegExp(`(^|[^\\w])${escaped}(?=$|[^\\w])`, 'gi'),
        '$1[redacted]',
      );
    }

    return sanitized
      .replace(/\b(?:bearer|basic)\s+[A-Za-z0-9._~+\/=-]+/gi, '[redacted credential]')
      .replace(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, '[redacted URL]')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted email]')
      .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted credential]')
      .replace(/\b(?:(?:access|refresh|payment|session)[_ ]?)?(?:otp|token|secret|password|authorization|cookie|session(?:[_ ]?id)?|api[_ ]?key|customer[_ ]?id|order[_ ]?id)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '[redacted sensitive field]')
      .replace(/(?:\+?\d[ .()-]*){7,}/g, '[redacted number]')
      .replace(/\b\d{4,}\b/g, '[redacted number]')
      .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[redacted identifier]')
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, 500);
  };
}

function redactCodResponse(
  value: unknown,
  sanitizeMessage: (message: string) => string,
  field = '',
  depth = 0,
): unknown {
  if (value == null || typeof value === 'boolean') return value ?? null;
  if (depth >= 6) return '[truncated]';
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((entry) => redactCodResponse(entry, sanitizeMessage, field, depth + 1));
  }
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).slice(0, 40).map(([key, child], index) => {
      const safeKey = /^[A-Za-z_][A-Za-z0-9_-]{0,47}$/.test(key) && !/\d{5,}/.test(key);
      const sensitive = /token|secret|pass|otp|auth|cookie|session|address|phone|mobile|email|name|coordinates|latitude|longitude/i.test(key);
      return [
        safeKey ? key : `[redacted key ${index + 1}]`,
        safeKey && !sensitive ? redactCodResponse(child, sanitizeMessage, key, depth + 1) : '[redacted]',
      ];
    }));
  }
  if (typeof value === 'string' && /^message$/i.test(field)) return sanitizeMessage(value);
  if (typeof value === 'string' && /^(status|order_?status|payment_?(status|mode|method))$/i.test(field)) {
    const status = value.trim().toUpperCase().replace(/[ -]+/g, '_');
    if (DIAGNOSTIC_STATUS.has(status)) return value.trim();
  }
  return `[redacted ${typeof value}]`;
}

/** One explicit test request per app session. Never interprets success or requires a Cashfree session. */
export async function submitDevelopmentCod(request: CashfreePaymentCreateRequest): Promise<number> {
  if (!DEVELOPMENT_COD_ENABLED || developmentCodAttempted) {
    throw new Error('The COD test is unavailable or has already been sent.');
  }
  const prepared = preparePaymentPayload({ ...request, PaymentMode: 'COD' });
  if ('message' in prepared) throw new Error(prepared.message);

  developmentCodAttempted = true;
  const result = await postJson(PAYMENT_API.create, prepared.payload, { suppressDevLog: true });
  console.info('[customer-cod-diagnostic]', JSON.stringify({
    endpoint: PAYMENT_API.create,
    status: result.status,
    request: {
      paymentMode: prepared.payload.PaymentMode,
      fields: Object.keys(prepared.payload),
      deliveryAddressFields: Object.keys(prepared.payload.DeliveryAddress),
      cartItemFields: Object.keys(prepared.payload.CartItems[0] ?? {}),
    },
    body: redactCodResponse(result.body, createCodMessageSanitizer(prepared.payload)),
  }));
  return result.status;
}

/**
 * POST /api/values/PaymentGatway
 * Sends the documented CashfreePaymentRequest DTO (CartItems, Subtotal, DeliveryCharge,
 * DiscountAmount, TotalAmount, DeliveryAddress) and obtains a Cashfree payment_session_id.
 */
export async function createCashfreePaymentOrder(
  request: CashfreePaymentCreateRequest,
): Promise<CashfreePaymentCreateResult> {
  if (isLiveCashfreeCheckoutBlocked()) {
    return { status: 'Failed', message: LIVE_PAYMENT_BLOCKED_MESSAGE };
  }
  const prepared = preparePaymentPayload(request);
  if ('message' in prepared) return { status: 'Failed', message: prepared.message };
  const { payload } = prepared;
  const totalAmount = payload.TotalAmount;

  const result = await postJson(PAYMENT_API.create, payload);
  const record = unwrapPayloadRecord(result.body);
  const status = textField(record?.Status, record?.status) ?? (result.status >= 200 && result.status < 300 ? 'Unknown' : 'Failed');
  const message =
    safeServerMessage(result.body) ??
    textField(record?.Message, record?.message) ??
    (result.status === 0 ? 'Unable to connect. Please try again.' : 'Could not create payment order.');

  if (!isSuccessStatus(status)) {
    return {
      status: status === 'Failed' || status === 'Error' ? (status as 'Failed' | 'Error') : 'Failed',
      message,
    };
  }

  const orderId = textField(record?.OrderId, record?.orderId, record?.order_id);
  const paymentSessionId = textField(
    record?.PaymentSessionId,
    record?.paymentSessionId,
    record?.payment_session_id,
  );
  const orderAmount =
    numberField(
      record?.OrderAmount,
      record?.orderAmount,
      record?.order_amount,
      record?.TotalAmount,
      record?.totalAmount,
      record?.Amount,
      record?.amount,
    ) ?? totalAmount;
  const currency = textField(record?.Currency, record?.currency) ?? payload.Currency;

  if (!orderId || !paymentSessionId) {
    return {
      status: 'Failed',
      message: 'Payment order response was incomplete. No charge was started.',
    };
  }

  return {
    status: 'Success',
    message: message || 'Payment order created successfully.',
    orderId,
    paymentSessionId,
    orderAmount,
    currency,
  };
}

/**
 * GET /api/values/VerifyPayment?order_id=
 * Server verifies with Cashfree — never trust the client SDK callback alone.
 */
const pendingCashfreeVerifications = new Map<string, Promise<CashfreePaymentVerifyResult>>();

export function verifyCashfreePayment(orderId: string): Promise<CashfreePaymentVerifyResult> {
  const id = orderId.trim();
  return singleFlightByOrder(pendingCashfreeVerifications, id, () => verifyCashfreePaymentOnce(id));
}

async function verifyCashfreePaymentOnce(id: string): Promise<CashfreePaymentVerifyResult> {
  if (!id) {
    return {
      apiStatus: 'Failed',
      orderId: '',
      transactionId: null,
      paymentStatus: 'UNKNOWN',
      rawPaymentStatus: null,
      amount: null,
      currency: null,
      message: 'Order id is required for verification.',
      outcome: 'unknown',
      isPaid: false,
    };
  }

  const result = await getJson(PAYMENT_API.verify, { order_id: id });
  const parsed = parseCashfreeVerificationResponse({
    httpStatus: result.status,
    requestedOrderId: id,
    body: result.body,
  });
  const message = parsed.valid
    ? safeServerMessage(result.body) ?? parsed.message ?? 'Payment status received from the server.'
    : result.status === 0
      ? 'Unable to verify payment right now. Status stays unresolved.'
      : 'Payment verification could not be confirmed. Keep the order pending and try again.';

  // Network/timeout: keep unresolved — do not mark failed.
  if (result.status === 0) {
    return {
      apiStatus: 'Pending',
      orderId: id,
      transactionId: null,
      paymentStatus: 'ACTIVE',
      rawPaymentStatus: parsed.paymentStatus,
      amount: parsed.amount,
      currency: parsed.currency,
      message,
      outcome: 'pending',
      isPaid: false,
    };
  }

  if (!parsed.valid) {
    return {
      apiStatus: result.status >= 200 && result.status < 300 ? parsed.apiStatus : 'Failed',
      orderId: id,
      transactionId: null,
      paymentStatus: 'UNKNOWN',
      rawPaymentStatus: parsed.paymentStatus,
      amount: parsed.amount,
      currency: parsed.currency,
      message,
      outcome: 'unknown',
      isPaid: false,
    };
  }

  const mapped = mapVerifyOutcome({ apiStatus: parsed.apiStatus, paymentStatus: parsed.paymentStatus });

  return {
    apiStatus: parsed.apiStatus,
    orderId: parsed.orderId,
    transactionId: parsed.transactionId,
    paymentStatus: mapped.code,
    rawPaymentStatus: parsed.paymentStatus,
    amount: parsed.amount,
    currency: parsed.currency,
    message,
    outcome: mapped.outcome,
    isPaid: mapped.isPaid,
  };
}
