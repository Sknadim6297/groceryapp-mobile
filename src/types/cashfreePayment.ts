import type { DeliveryHandoff } from '@/types/order';

/**
 * Checkout request/response types shared by the existing COD and Cashfree API endpoints.
 * Field names match CashfreePaymentRequest, DeliveryAddressModel, and CartItemModel.
 */

export type CashfreeDeliveryAddressModel = {
  AddressId: string;
  ReceiverName: string;
  ReceiverPhone: string;
  AddressLine1: string;
  AddressLine2: string;
  Landmark: string;
  City: string;
  State: string;
  Pincode: string;
  Latitude: number;
  Longitude: number;
  DeliveryInstructions: string;
};

export type CashfreeCartItemModel = {
  ProductId: string;
  ProductName: string;
  Quantity: number;
  Unit: string;
  UnitPrice: number;
  TotalPrice: number;
};

export type CashfreePaymentCreateRequest = {
  ClientOrderId?: string;
  CustomerId: string;
  CustomerName: string;
  CustomerPhone: string;
  CustomerEmail: string;
  CompanyMobile: string;
  IsCartCheckout: boolean;
  PaymentMode: string;
  Currency: string;
  Subtotal: number;
  DeliveryCharge: number;
  DiscountAmount: number;
  TotalAmount: number;
  /** Server-validated coupon code; discount is recalculated on the API. */
  CouponCode?: string;
  DeliveryAddress: CashfreeDeliveryAddressModel;
  CartItems: CashfreeCartItemModel[];
};

export type CashfreePaymentCreateSuccess = {
  status: 'Success';
  message: string;
  orderId: string;
  paymentSessionId: string;
  orderAmount: number;
  currency: string;
  existingOrder?: boolean;
};

export type CashfreePaymentCreatePending = {
  status: 'Pending';
  message: string;
  orderId: string;
  orderAmount: number;
  currency: string;
};

export type CashfreePaymentCreateFailure = {
  status: 'Failed' | 'Error' | 'Unknown';
  message: string;
};

export type CashfreePaymentCreateResult =
  | CashfreePaymentCreateSuccess
  | CashfreePaymentCreatePending
  | CashfreePaymentCreateFailure;

export type CashOnDeliveryCreateResult =
  | {
      status: 'Success';
      message: string;
      orderId: string;
      orderStatus: string;
      paymentStatus: string;
      orderAmount: number;
      currency: string;
    }
  | {
      status: 'Failed' | 'Unknown';
      message: string;
      orderId?: string;
    };

/**
 * Cashfree order-level payment status as returned by VerifyPayment.
 * ACTIVE means the order is open — never treat it as paid.
 */
export type CashfreePaymentStatusCode =
  | 'PAID'
  | 'ACTIVE'
  | 'FAILED'
  | 'EXPIRED'
  | 'USER_DROPPED'
  | 'PENDING'
  | 'UNKNOWN';

export type VerifiedPaymentOutcome =
  | 'paid'
  | 'pending'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'unknown';

export type CashfreePaymentVerifyResult = {
  /** Top-level API Status (Success / Pending / Failed). */
  apiStatus: string;
  orderId: string;
  /** Backend-confirmed Cashfree payment/transaction identifier when available. */
  transactionId: string | null;
  paymentStatus: CashfreePaymentStatusCode;
  rawPaymentStatus: string | null;
  amount: number | null;
  currency: string | null;
  message: string;
  outcome: VerifiedPaymentOutcome;
  /** True only when backend confirms PAID. */
  isPaid: boolean;
};

export type PendingPaymentSnapshot = {
  orderId: string;
  paymentSessionId?: string;
  paymentMode?: 'ONLINE' | 'COD';
  amount: number;
  currency: string;
  createdAt: number;
  customerPhone: string;
  addressTitle: string;
  addressLine: string;
  /** Selected delivery pin, kept so a resumed/retried payment still has the exact address. */
  deliveryCoordinates?: { latitude: number; longitude: number };
  /** Customer-confirmed delivery details for the driver (kept locally until the order API accepts them). */
  deliveryHandoff?: DeliveryHandoff;
  /** Buy Now orders must not remove matching products from the persistent cart on resume. */
  isBuyNow?: boolean;
  itemSummary: { id: string; name: string; quantity: number; unit?: string }[];
  /** Prevents double Pay Now for the same session. */
  submitToken: string;
};
