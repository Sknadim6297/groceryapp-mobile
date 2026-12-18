export type CashfreeVerificationFields = {
  apiStatus: string;
  orderId: string;
  transactionId: string | null;
  paymentStatus: string | null;
  amount: number | null;
  currency: string | null;
  message: string | null;
  valid: boolean;
  rejection: 'http' | 'body' | 'status' | 'order' | 'transaction' | 'amount' | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function firstRecord(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    return value.length === 1 ? asRecord(value[0]) : null;
  }
  return asRecord(value);
}

function recordField(record: Record<string, unknown> | null, ...keys: string[]): unknown {
  if (!record) return undefined;
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key];
  }
  return undefined;
}

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function uniqueTexts(record: Record<string, unknown> | null, ...keys: string[]): string[] {
  return [...new Set(keys.map((key) => text(record?.[key])).filter((value): value is string => value != null))];
}

function amount(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parse the server's verification response tied to the requested order. Flat ASP.NET
 * order verification is trusted only with a matching ID, amount, and currency; nested
 * transaction payloads must additionally identify the matching transaction.
 */
export function parseCashfreeVerificationResponse(input: {
  httpStatus: number;
  requestedOrderId: string;
  body: unknown;
}): CashfreeVerificationFields {
  const requestedOrderId = input.requestedOrderId.trim();
  const base: CashfreeVerificationFields = {
    apiStatus: 'Unknown',
    orderId: requestedOrderId,
    transactionId: null,
    paymentStatus: null,
    amount: null,
    currency: null,
    message: null,
    valid: false,
    rejection: null,
  };

  if (input.httpStatus < 200 || input.httpStatus >= 300) {
    return { ...base, apiStatus: 'Failed', rejection: 'http' };
  }

  const envelope = firstRecord(input.body);
  if (!envelope || !requestedOrderId) return { ...base, rejection: 'body' };

  const data = asRecord(recordField(envelope, 'Data', 'data'));
  const payment =
    asRecord(recordField(data, 'Payment', 'payment', 'Transaction', 'transaction')) ??
    asRecord(recordField(envelope, 'Payment', 'payment', 'Transaction', 'transaction'));
  const hasNestedTransaction = payment != null;
  const detail = payment ?? data ?? envelope;
  const apiStatuses = [...uniqueTexts(envelope, 'Status', 'status'), ...uniqueTexts(data, 'Status', 'status')];
  const apiStatus = apiStatuses[0] ?? null;
  const responseOrderIds = [
    ...uniqueTexts(envelope, 'OrderId', 'orderId', 'order_id'),
    ...uniqueTexts(data, 'OrderId', 'orderId', 'order_id'),
  ];
  const responseOrderId = text(
    recordField(envelope, 'OrderId', 'orderId', 'order_id') ??
      recordField(data, 'OrderId', 'orderId', 'order_id'),
  );
  const transactionOrderIds = uniqueTexts(detail, 'OrderId', 'orderId', 'order_id');
  const transactionOrderId = text(recordField(detail, 'OrderId', 'orderId', 'order_id'));
  const transactionIds = uniqueTexts(
    detail,
    'TransactionId',
    'transactionId',
    'transaction_id',
    'PaymentId',
    'paymentId',
    'payment_id',
    'cf_payment_id',
  );
  const transactionIdAliases = [
    ...uniqueTexts(envelope, 'TransactionId', 'transactionId', 'transaction_id', 'PaymentId', 'paymentId', 'payment_id', 'cf_payment_id'),
    ...uniqueTexts(data, 'TransactionId', 'transactionId', 'transaction_id', 'PaymentId', 'paymentId', 'payment_id', 'cf_payment_id'),
  ];
  const transactionId = transactionIds[0] ?? null;
  const paymentStatuses = uniqueTexts(detail, 'PaymentStatus', 'paymentStatus', 'payment_status');
  const paymentStatusAliases = [
    ...uniqueTexts(envelope, 'PaymentStatus', 'paymentStatus', 'payment_status'),
    ...uniqueTexts(data, 'PaymentStatus', 'paymentStatus', 'payment_status'),
  ];
  const paymentStatus = paymentStatuses[0] ?? null;
  const parsedAmount = amount(
    recordField(detail, 'OrderAmount', 'orderAmount', 'order_amount', 'PaymentAmount', 'payment_amount', 'Amount', 'amount') ??
      recordField(envelope, 'OrderAmount', 'orderAmount', 'order_amount', 'TotalAmount', 'totalAmount', 'Amount', 'amount'),
  );
  const currency = text(
    recordField(detail, 'Currency', 'currency', 'payment_currency') ??
      recordField(envelope, 'Currency', 'currency'),
  );
  const message = text(recordField(envelope, 'Message', 'message') ?? recordField(data, 'Message', 'message'));

  const parsed = {
    ...base,
    apiStatus: apiStatus ?? 'Unknown',
    orderId: responseOrderId ?? requestedOrderId,
    transactionId,
    paymentStatus,
    amount: parsedAmount,
    currency,
    message,
  };

  if (
    !apiStatus ||
    apiStatuses.some((status) => status.toLowerCase() !== apiStatus.toLowerCase()) ||
    !['success', 'pending', 'failed', 'error'].includes(apiStatus.toLowerCase())
  ) {
    return { ...parsed, rejection: 'status' };
  }
  if (
    !responseOrderId ||
    responseOrderIds.some((order) => order !== requestedOrderId) ||
    responseOrderId !== requestedOrderId ||
    (hasNestedTransaction && (
      !transactionOrderId ||
      transactionOrderIds.some((order) => order !== requestedOrderId) ||
      transactionOrderId !== requestedOrderId
    ))
  ) {
    return { ...parsed, rejection: 'order' };
  }
  if (
    !paymentStatus ||
    paymentStatuses.length !== 1 ||
    paymentStatusAliases.some((value) => value.toLowerCase() !== paymentStatus.toLowerCase()) ||
    (hasNestedTransaction && (
      !transactionId ||
      transactionIds.length !== 1 ||
      transactionIdAliases.some((value) => value !== transactionId)
    )) ||
    (!hasNestedTransaction && transactionIds.length > 1)
  ) {
    return { ...parsed, rejection: 'transaction' };
  }

  const rawPaymentStatus = paymentStatus.toLowerCase();
  const isPaid = ['paid', 'success', 'successful', 'completed'].includes(rawPaymentStatus);
  const isRecognizedPaymentStatus =
    isPaid ||
    ['pending', 'active', 'not_paid', 'not paid', 'initiated', 'new', 'failed', 'fail', 'failure', 'declined', 'unsuccessful', 'expired', 'timeout', 'timed_out', 'timed out', 'user_dropped', 'user dropped', 'cancelled', 'canceled', 'aborted', 'dropped'].includes(rawPaymentStatus);
  if (!isRecognizedPaymentStatus) return { ...parsed, rejection: 'status' };
  if (isPaid && (apiStatus.toLowerCase() !== 'success' || parsedAmount == null || parsedAmount <= 0 || currency?.toUpperCase() !== 'INR')) {
    return { ...parsed, rejection: 'amount' };
  }
  if (apiStatus.toLowerCase() === 'failed' || apiStatus.toLowerCase() === 'error') {
    if (isPaid) return { ...parsed, rejection: 'status' };
  }

  return { ...parsed, valid: true };
}

export type CodOrderCreationFields = {
  valid: boolean;
  orderId: string | null;
  paymentMode: string | null;
  paymentStatus: string | null;
  orderStatus: string | null;
  amount: number | null;
  currency: string | null;
};

export function parseCodOrderCreationResponse(input: {
  httpStatus: number;
  requestedOrderId: string;
  expectedAmount: number;
  body: unknown;
}): CodOrderCreationFields {
  const base: CodOrderCreationFields = {
    valid: false,
    orderId: null,
    paymentMode: null,
    paymentStatus: null,
    orderStatus: null,
    amount: null,
    currency: null,
  };
  if (input.httpStatus < 200 || input.httpStatus >= 300) return base;

  const envelope = firstRecord(input.body);
  if (!envelope || text(recordField(envelope, 'Status', 'status'))?.toLowerCase() !== 'success') {
    return base;
  }

  const orderId = text(recordField(envelope, 'OrderId', 'orderId', 'order_id'));
  const paymentMode = text(recordField(envelope, 'PaymentMode', 'paymentMode', 'payment_mode'));
  const paymentStatus = text(recordField(envelope, 'PaymentStatus', 'paymentStatus', 'payment_status'));
  const orderStatus = text(recordField(envelope, 'OrderStatus', 'orderStatus', 'order_status'));
  const parsedAmount = amount(recordField(envelope, 'OrderAmount', 'orderAmount', 'order_amount', 'Amount', 'amount'));
  const currency = text(recordField(envelope, 'Currency', 'currency'));
  const failedStatuses = ['failed', 'failure', 'error', 'cancelled', 'canceled', 'rejected'];
  const idMatches = orderId === input.requestedOrderId.trim();
  const modeMatches = paymentMode?.toUpperCase() === 'COD';
  const orderStatusSafe = Boolean(orderStatus && !failedStatuses.includes(orderStatus.toLowerCase()));
  const paymentStatusSafe = Boolean(paymentStatus && !failedStatuses.includes(paymentStatus.toLowerCase()));
  const amountMatches =
    Number.isFinite(input.expectedAmount) &&
    input.expectedAmount > 0 &&
    parsedAmount != null &&
    parsedAmount > 0 &&
    Math.round(parsedAmount * 100) === Math.round(input.expectedAmount * 100);
  const currencyMatches = currency?.toUpperCase() === 'INR';

  return {
    ...base,
    valid: idMatches && modeMatches && orderStatusSafe && paymentStatusSafe && amountMatches && currencyMatches,
    orderId,
    paymentMode,
    paymentStatus,
    orderStatus,
    amount: parsedAmount,
    currency,
  };
}

/** Coalesce overlapping verification calls for one order without caching their result. */
export function singleFlightByOrder<T>(
  pending: Map<string, Promise<T>>,
  orderId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const key = orderId.trim();
  const existing = pending.get(key);
  if (existing) return existing;
  const current = Promise.resolve().then(operation);
  pending.set(key, current);
  void current.finally(() => {
    if (pending.get(key) === current) pending.delete(key);
  }).catch(() => undefined);
  return current;
}

export function isCashfreeVerifiedAmountAcceptable(
  expectedTotal: number,
  verifiedAmount: number | null | undefined,
): boolean {
  return (
    Number.isFinite(expectedTotal) &&
    expectedTotal > 0 &&
    verifiedAmount != null &&
    Number.isFinite(verifiedAmount) &&
    verifiedAmount > 0 &&
    Math.abs(verifiedAmount - expectedTotal) <= 1
  );
}
