import { TRANSACTIONS_API } from '@/constants/api';
import { getJson, isCancelledApiResult } from '@/services/api/http';
import { safeServerMessage } from '@/services/api/interpretCustomerResponse';
import { isDevOtpEnabled } from '@/services/devOtp';
import type { DemoTransaction, TransactionKind, TransactionMethod, TransactionStatus, TransactionsFilterId } from '@/types/transactions';

export type TransactionsResult =
  | { kind: 'ready'; transactions: DemoTransaction[] }
  | { kind: 'empty'; transactions: []; message: string }
  | { kind: 'error'; transactions: []; message: string };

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

function asMethod(raw: string | null): TransactionMethod {
  const value = (raw ?? '').toLowerCase();
  if (value.includes('visa')) {
    return 'visa';
  }
  if (value.includes('master') || value.includes('card')) {
    return 'mastercard';
  }
  if (value.includes('upi') || value.includes('online') || value.includes('cashfree')) {
    return 'upi';
  }
  return 'cash';
}

function asStatus(raw: string | null): TransactionStatus {
  const value = (raw ?? '').toLowerCase();
  if (value.includes('fail') || value.includes('cancel')) {
    return 'failed';
  }
  if (value.includes('revers')) {
    return 'reversed';
  }
  if (value.includes('pend') || value.includes('creat')) {
    return 'pending';
  }
  return 'success';
}

function asKind(raw: string | null): TransactionKind {
  return (raw ?? '').toLowerCase().includes('refund') ? 'refund' : 'payment';
}

function formatPlacedAt(raw: string | null): string {
  if (!raw) {
    return 'Date unavailable';
  }
  const trimmed = raw.trim();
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
  if (Number.isNaN(parsed)) {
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

function parseRows(body: unknown): DemoTransaction[] {
  const root = asRecord(body);
  const list =
    (Array.isArray(body) ? body : null) ??
    (Array.isArray(root?.Transactions) ? root!.Transactions : null) ??
    (Array.isArray(root?.transactions) ? root!.transactions : null) ??
    (Array.isArray(root?.data) ? root!.data : null) ??
    [];

  const rows: DemoTransaction[] = [];
  for (const entry of list) {
    const rec = asRecord(entry);
    if (!rec) {
      continue;
    }
    const id = textField(rec.id, rec.Id, rec.orderId, rec.OrderId);
    const amount = numberField(rec.amount, rec.Amount, rec.TotalAmount);
    if (!id || amount == null) {
      continue;
    }
    rows.push({
      id,
      method: asMethod(textField(rec.method, rec.Method, rec.paymentMode, rec.PaymentMode)),
      title: textField(rec.title, rec.Title) ?? id,
      amount,
      currency: 'INR',
      placedAtLabel: formatPlacedAt(textField(rec.placedAt, rec.PlacedAt, rec.CreatedDate, rec.createdDate)),
      status: asStatus(textField(rec.status, rec.Status, rec.paymentStatus, rec.PaymentStatus)),
      kind: asKind(textField(rec.kind, rec.Kind)),
      orderId: textField(rec.orderId, rec.OrderId) ?? undefined,
      returnNumber: textField(rec.returnNumber, rec.ReturnNumber) ?? undefined,
      refundNumber: textField(rec.refundNumber, rec.RefundNumber) ?? undefined,
      note: textField(rec.note, rec.Note) ?? '',
    });
  }
  return rows;
}

export async function fetchCustomerTransactions(
  filter: TransactionsFilterId = 'all',
  options?: { signal?: AbortSignal },
): Promise<TransactionsResult> {
  if (isDevOtpEnabled()) {
    return {
      kind: 'empty',
      transactions: [],
      message: 'Live transactions are skipped while Development OTP mode is on.',
    };
  }

  const result = await getJson(
    TRANSACTIONS_API.list,
    filter === 'all' ? undefined : { kind: filter },
    { signal: options?.signal },
  );
  if (isCancelledApiResult(result)) {
    return { kind: 'empty', transactions: [], message: 'Cancelled.' };
  }
  if (result.status === 401) {
    return {
      kind: 'error',
      transactions: [],
      message: 'Sign in again to view transactions.',
    };
  }
  if (result.status === 0 || result.status >= 400) {
    return {
      kind: 'error',
      transactions: [],
      message: safeServerMessage(result.body) ?? 'Unable to load transactions.',
    };
  }

  const root = asRecord(result.body);
  const statusText = textField(root?.Status, root?.status);
  if (statusText && /fail|error/i.test(statusText)) {
    return {
      kind: 'error',
      transactions: [],
      message: safeServerMessage(result.body) ?? 'Unable to load transactions.',
    };
  }

  const transactions = parseRows(result.body);
  if (transactions.length === 0) {
    return {
      kind: 'empty',
      transactions: [],
      message: 'No payment records yet for this account.',
    };
  }
  return { kind: 'ready', transactions };
}
