import { PAYMENT_API } from '@/constants/api';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import {
  isLiveCashfreeCheckoutBlocked,
  LIVE_PAYMENT_BLOCKED_MESSAGE,
} from '@/constants/cashfree';
import { getJson, postJson } from '@/services/api/http';
import { safeServerMessage } from '@/services/api/interpretCustomerResponse';
import type {
  CashfreeCartItemModel,
  CashfreeDeliveryAddressModel,
  CashOnDeliveryCreateResult,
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
  parseCodOrderCreationResponse,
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
  clientOrderId?: string;
  couponCode?: string;
}): CashfreePaymentCreateRequest {
  const phone = input.customerPhone.replace(/\D/g, '').slice(-10);
  const name = input.customerName.trim() || 'Mayapur Bazaar Customer';

  return {
    ...(input.clientOrderId?.trim() ? { ClientOrderId: input.clientOrderId.trim() } : {}),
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
    ...(input.couponCode?.trim()
      ? { CouponCode: input.couponCode.trim().toUpperCase() }
      : {}),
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
  if (request.ClientOrderId && !/^A[0-9A-F]{18}$/i.test(request.ClientOrderId.trim())) {
    return { message: 'The checkout request ID is invalid. Restart checkout before trying again.' };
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

  const subtotal = roundCurrency(Number(request.Subtotal));
  const deliveryCharge = roundCurrency(Number(request.DeliveryCharge));
  let discountAmount = roundCurrency(Number(request.DiscountAmount));
  const couponCode = request.CouponCode?.trim().toUpperCase() || '';
  // Discount requires a coupon code — never send a reduced total without the code the server will quote.
  if (!couponCode) {
    discountAmount = 0;
  }
  if (discountAmount < 0 || discountAmount > subtotal) {
    return { message: 'Coupon discount is invalid for this cart total.' };
  }
  // Payable must match Subtotal + Delivery − Discount (same formula as the API).
  const derivedTotal = roundCurrency(subtotal + deliveryCharge - discountAmount);
  if (!Number.isFinite(derivedTotal) || derivedTotal <= 0) {
    return { message: 'A valid payable total amount is required.' };
  }

  const payload: CashfreePaymentCreateRequest = {
    ...(request.ClientOrderId?.trim() ? { ClientOrderId: request.ClientOrderId.trim().toUpperCase() } : {}),
    CustomerId: request.CustomerId.trim() || phone,
    CustomerName: request.CustomerName.trim() || 'Mayapur Bazaar Customer',
    CustomerPhone: phone,
    CustomerEmail: request.CustomerEmail.trim(),
    CompanyMobile: request.CompanyMobile.trim(),
    IsCartCheckout: request.IsCartCheckout,
    PaymentMode: request.PaymentMode.trim() || 'ONLINE',
    Currency: request.Currency.trim() || 'INR',
    Subtotal: subtotal,
    DeliveryCharge: deliveryCharge,
    DiscountAmount: discountAmount,
    TotalAmount: derivedTotal,
    ...(couponCode ? { CouponCode: couponCode } : {}),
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

export async function placeCashOnDeliveryOrder(
  request: CashfreePaymentCreateRequest,
): Promise<CashOnDeliveryCreateResult> {
  const prepared = preparePaymentPayload({ ...request, PaymentMode: 'COD' });
  if ('message' in prepared) return { status: 'Failed', message: prepared.message };
  const { payload } = prepared;
  if (!payload.ClientOrderId) {
    return { status: 'Failed', message: 'A checkout request ID is required to place this order safely.' };
  }

  const result = await postJson(PAYMENT_API.placeCOD, payload, { timeoutMs: 45000 });
  const parsed = parseCodOrderCreationResponse({
    httpStatus: result.status,
    requestedOrderId: payload.ClientOrderId,
    expectedAmount: payload.TotalAmount,
    body: result.body,
  });
  if (parsed.valid && parsed.orderId && parsed.orderStatus && parsed.paymentStatus && parsed.amount != null && parsed.currency) {
    return {
      status: 'Success',
      message: safeServerMessage(result.body) ?? 'COD order placed successfully.',
      orderId: parsed.orderId,
      orderStatus: parsed.orderStatus,
      paymentStatus: parsed.paymentStatus,
      orderAmount: parsed.amount,
      currency: parsed.currency,
    };
  }

  const record = firstRecord(result.body);
  const returnedOrderId = textField(record?.OrderId, record?.orderId, record?.order_id);
  const message = safeServerMessage(result.body) ??
    (result.status === 0 ? 'Order status is being checked. Review My Orders before trying again.' : 'Could not confirm COD order creation.');
  if (result.status === 0 || result.status >= 500 || returnedOrderId) {
    return { status: 'Unknown', message, orderId: returnedOrderId ?? payload.ClientOrderId };
  }
  return { status: 'Failed', message };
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
  if (!payload.ClientOrderId) {
    return { status: 'Failed', message: 'A checkout request ID is required to start payment safely.' };
  }

  const result = await postJson(PAYMENT_API.create, payload, { timeoutMs: 35000 });
  const record = unwrapPayloadRecord(result.body);
  const status = textField(record?.Status, record?.status) ?? (result.status >= 200 && result.status < 300 ? 'Unknown' : 'Failed');
  const message =
    safeServerMessage(result.body) ??
    textField(record?.Message, record?.message) ??
    (result.status === 0 ? 'Unable to connect. Please try again.' : 'Could not create payment order.');
  const orderId = textField(record?.OrderId, record?.orderId, record?.order_id);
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

  if (
    status.toLowerCase() === 'pending' ||
    result.status === 0 ||
    result.status >= 500 ||
    (Boolean(orderId) && !isSuccessStatus(status))
  ) {
    return {
      status: 'Pending',
      message: 'Payment order status is unresolved. Check this order before starting another payment.',
      orderId: orderId ?? payload.ClientOrderId,
      orderAmount,
      currency,
    };
  }
  if (!isSuccessStatus(status)) {
    return {
      status: status === 'Failed' || status === 'Error' ? (status as 'Failed' | 'Error') : 'Failed',
      message,
    };
  }

  const paymentSessionId = textField(
    record?.PaymentSessionId,
    record?.paymentSessionId,
    record?.payment_session_id,
  );
  if (orderId && !paymentSessionId) {
    return {
      status: 'Pending',
      message: 'Payment session creation is unresolved. Check order status before retrying.',
      orderId,
      orderAmount,
      currency,
    };
  }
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
    ...(record?.ExistingOrder === true ? { existingOrder: true } : {}),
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
