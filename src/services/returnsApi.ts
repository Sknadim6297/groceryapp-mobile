import { RETURNS_API } from '@/constants/api';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import { apiClient, getJson, postJson } from '@/services/api/http';
import { loadAuthSession } from '@/services/authSession';

function unwrapData(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const record = body as Record<string, unknown>;
  if (record.Status === 'Success' && 'Data' in record) return record.Data;
  if (record.Status === 'Failed') {
    throw new Error(typeof record.Message === 'string' ? record.Message : 'Return request failed.');
  }
  return body;
}

export type ReturnEligibility = {
  eligible: boolean;
  code: string;
  message: string;
  windowEndsAtUtc?: string | null;
  policySummary?: string | null;
};

export type ReturnReasonOption = {
  slug: string;
  label: string;
  sortOrder: number;
};

export type ReturnableLine = {
  orderItemRowId: number;
  productId: string;
  productName: string;
  qtyOrdered: number;
  qtyAlreadyRequested: number;
  qtyReturnable: number;
  unit?: string | null;
  unitPrice: number;
};

export type ReturnSummary = {
  returnNumber: string;
  orderId: string;
  status: string;
  createdAtUtc: string;
  lineCount: number;
  indicativeSubtotal: number;
  canCancel: boolean;
};

export type ReturnStatusHistoryItem = {
  status: string;
  actor: string;
  note?: string | null;
  createdAtUtc: string;
};

export type ReturnDetail = ReturnSummary & {
  customerNotes?: string | null;
  updatedAtUtc: string;
  cancelledAtUtc?: string | null;
  reasonSlugs: string[];
  reasonLabels: string[];
  lines: Array<{
    orderItemRowId: number;
    lineId?: number;
    productId: string;
    productName: string;
    qtyRequested: number;
    qtyOrdered: number;
    qtyApproved?: number;
    lineStatus?: string | null;
    customerVisibleReason?: string | null;
    unit?: string | null;
    unitPrice: number;
  }>;
  erpSalesInvoiceNumber?: string | null;
  erpMappingStatus?: string | null;
  pickupStatus?: string | null;
  inspectionStatus?: string | null;
  erpPostingStatus?: string | null;
  refundStatus?: string | null;
  refundAmountApproved?: number | null;
  refunds?: Array<{
    refundNumber: string;
    channel: string;
    status: string;
    amount: number;
    transactionReference?: string | null;
  }>;
  supportTickets?: Array<{
    ticketNumber: string;
    status: string;
    subject: string;
    category: string;
    updatedAtUtc: string;
  }>;
  pickupScheduledAtUtc?: string | null;
  statusHistory: ReturnStatusHistoryItem[];
  attachments: Array<{ id: number; contentType: string; fileName?: string | null; fileSizeBytes: number }>;
};

export type EligibleOrderSummary = {
  orderId: string;
  orderStatus: string;
  returnableLineCount: number;
  orderDateUtc: string;
};

function mapEligibility(raw: unknown): ReturnEligibility {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    eligible: row.eligible === true,
    code: typeof row.code === 'string' ? row.code : '',
    message: typeof row.message === 'string' ? row.message : '',
    windowEndsAtUtc: typeof row.windowEndsAtUtc === 'string' ? row.windowEndsAtUtc : null,
    policySummary: typeof row.policySummary === 'string' ? row.policySummary : null,
  };
}

function mapLine(raw: unknown): ReturnableLine | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const orderItemRowId = Number(row.orderItemRowId);
  if (!Number.isFinite(orderItemRowId)) return null;
  return {
    orderItemRowId,
    productId: String(row.productId ?? ''),
    productName: String(row.productName ?? ''),
    qtyOrdered: Number(row.qtyOrdered) || 0,
    qtyAlreadyRequested: Number(row.qtyAlreadyRequested) || 0,
    qtyReturnable: Number(row.qtyReturnable) || 0,
    unit: typeof row.unit === 'string' ? row.unit : null,
    unitPrice: Number(row.unitPrice) || 0,
  };
}

function mapSummary(raw: unknown): ReturnSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const returnNumber = typeof row.returnNumber === 'string' ? row.returnNumber : '';
  if (!returnNumber) return null;
  return {
    returnNumber,
    orderId: typeof row.orderId === 'string' ? row.orderId : '',
    status: typeof row.status === 'string' ? row.status : 'submitted',
    createdAtUtc: typeof row.createdAtUtc === 'string' ? row.createdAtUtc : '',
    lineCount: Number(row.lineCount) || 0,
    indicativeSubtotal: Number(row.indicativeSubtotal) || 0,
    canCancel: row.canCancel === true,
  };
}

export async function fetchReturnReasons(company = PRODUCTS_COMPANY): Promise<ReturnReasonOption[]> {
  const body = await getJson<unknown>(`${RETURNS_API.reasons}?company=${encodeURIComponent(company)}`);
  const data = unwrapData(body) as Record<string, unknown>;
  const items = Array.isArray(data?.items) ? data.items : [];
  return items
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      const slug = typeof row.slug === 'string' ? row.slug : '';
      const label = typeof row.label === 'string' ? row.label : '';
      if (!slug || !label) return null;
      return { slug, label, sortOrder: Number(row.sortOrder) || 0 };
    })
    .filter((item): item is ReturnReasonOption => item != null);
}

export async function fetchEligibleOrders(company = PRODUCTS_COMPANY): Promise<EligibleOrderSummary[]> {
  const body = await getJson<unknown>(`${RETURNS_API.eligibleOrders}?company=${encodeURIComponent(company)}`);
  const data = unwrapData(body) as Record<string, unknown>;
  const items = Array.isArray(data?.items) ? data.items : [];
  return items
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      const orderId = typeof row.orderId === 'string' ? row.orderId : '';
      if (!orderId) return null;
      return {
        orderId,
        orderStatus: typeof row.orderStatus === 'string' ? row.orderStatus : '',
        returnableLineCount: Number(row.returnableLineCount) || 0,
        orderDateUtc: typeof row.orderDateUtc === 'string' ? row.orderDateUtc : '',
      };
    })
    .filter((item): item is EligibleOrderSummary => item != null);
}

export async function fetchReturnHistory(page = 1, company = PRODUCTS_COMPANY): Promise<{
  items: ReturnSummary[];
  page: number;
  total: number;
  hasMore: boolean;
}> {
  const body = await getJson<unknown>(
    `${RETURNS_API.returns}?company=${encodeURIComponent(company)}&page=${page}&pageSize=20`,
  );
  const data = unwrapData(body) as Record<string, unknown>;
  const items = Array.isArray(data?.items) ? data.items : [];
  return {
    items: items.map(mapSummary).filter((item): item is ReturnSummary => item != null),
    page: Number(data?.page) || page,
    total: Number(data?.total) || 0,
    hasMore: data?.hasMore === true,
  };
}

export async function fetchOrderReturnItems(
  orderId: string,
  company = PRODUCTS_COMPANY,
): Promise<{ eligibility: ReturnEligibility; items: ReturnableLine[] }> {
  const body = await getJson<unknown>(`${RETURNS_API.orderItems(orderId)}?company=${encodeURIComponent(company)}`);
  const data = unwrapData(body) as Record<string, unknown>;
  const items = Array.isArray(data?.items) ? data.items : [];
  return {
    eligibility: mapEligibility(data?.eligibility),
    items: items.map(mapLine).filter((item): item is ReturnableLine => item != null),
  };
}

export async function fetchReturnDetail(returnNumber: string, company = PRODUCTS_COMPANY): Promise<ReturnDetail | null> {
  const body = await getJson<unknown>(
    `${RETURNS_API.returnDetail(returnNumber)}?company=${encodeURIComponent(company)}`,
  );
  const data = unwrapData(body) as Record<string, unknown>;
  const summary = mapSummary(data);
  if (!summary || !data || typeof data !== 'object') return null;
  return {
    ...summary,
    customerNotes: typeof data.customerNotes === 'string' ? data.customerNotes : null,
    updatedAtUtc: typeof data.updatedAtUtc === 'string' ? data.updatedAtUtc : '',
    cancelledAtUtc: typeof data.cancelledAtUtc === 'string' ? data.cancelledAtUtc : null,
    reasonSlugs: Array.isArray(data.reasonSlugs) ? data.reasonSlugs.filter((s): s is string => typeof s === 'string') : [],
    reasonLabels: Array.isArray(data.reasonLabels) ? data.reasonLabels.filter((s): s is string => typeof s === 'string') : [],
    lines: Array.isArray(data.lines)
      ? data.lines
          .map((line) => {
            if (!line || typeof line !== 'object') return null;
            const row = line as Record<string, unknown>;
            return {
              orderItemRowId: Number(row.orderItemRowId) || 0,
              lineId: Number(row.lineId) || undefined,
              productId: String(row.productId ?? ''),
              productName: String(row.productName ?? ''),
              qtyRequested: Number(row.qtyRequested) || 0,
              qtyOrdered: Number(row.qtyOrdered) || 0,
              qtyApproved: Number(row.qtyApproved) || 0,
              lineStatus: typeof row.lineStatus === 'string' ? row.lineStatus : null,
              customerVisibleReason:
                typeof row.customerVisibleReason === 'string' ? row.customerVisibleReason : null,
              unit: typeof row.unit === 'string' ? row.unit : null,
              unitPrice: Number(row.unitPrice) || 0,
            };
          })
          .filter((line): line is NonNullable<typeof line> => line != null && line.orderItemRowId > 0)
      : [],
    statusHistory: Array.isArray(data.statusHistory)
      ? data.statusHistory
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const row = item as Record<string, unknown>;
            return {
              status: typeof row.status === 'string' ? row.status : '',
              actor: typeof row.actor === 'string' ? row.actor : '',
              note: typeof row.note === 'string' ? row.note : null,
              createdAtUtc: typeof row.createdAtUtc === 'string' ? row.createdAtUtc : '',
            };
          })
          .filter((item): item is ReturnStatusHistoryItem => item != null)
      : [],
    pickupStatus: typeof data.pickupStatus === 'string' ? data.pickupStatus : null,
    inspectionStatus: typeof data.inspectionStatus === 'string' ? data.inspectionStatus : null,
    erpPostingStatus: typeof data.erpPostingStatus === 'string' ? data.erpPostingStatus : null,
    refundStatus: typeof data.refundStatus === 'string' ? data.refundStatus : null,
    refundAmountApproved: typeof data.refundAmountApproved === 'number' ? data.refundAmountApproved : null,
    refunds: Array.isArray(data.refunds)
      ? data.refunds
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const row = item as Record<string, unknown>;
            return {
              refundNumber: typeof row.refundNumber === 'string' ? row.refundNumber : '',
              channel: typeof row.channel === 'string' ? row.channel : '',
              status: typeof row.status === 'string' ? row.status : '',
              amount: Number(row.amount) || 0,
              transactionReference:
                typeof row.transactionReference === 'string' ? row.transactionReference : null,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item != null && item.refundNumber.length > 0)
      : [],
    supportTickets: Array.isArray(data.supportTickets)
      ? data.supportTickets
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const row = item as Record<string, unknown>;
            return {
              ticketNumber: typeof row.ticketNumber === 'string' ? row.ticketNumber : '',
              status: typeof row.status === 'string' ? row.status : '',
              subject: typeof row.subject === 'string' ? row.subject : '',
              category: typeof row.category === 'string' ? row.category : '',
              updatedAtUtc: typeof row.updatedAtUtc === 'string' ? row.updatedAtUtc : '',
            };
          })
          .filter((item): item is NonNullable<typeof item> => item != null && item.ticketNumber.length > 0)
      : [],
    pickupScheduledAtUtc: typeof data.pickupScheduledAtUtc === 'string' ? data.pickupScheduledAtUtc : null,
    attachments: Array.isArray(data.attachments)
      ? data.attachments
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const row = item as Record<string, unknown>;
            const id = Number(row.id);
            if (!Number.isFinite(id)) return null;
            return {
              id,
              contentType: typeof row.contentType === 'string' ? row.contentType : 'image/jpeg',
              fileName: typeof row.fileName === 'string' ? row.fileName : null,
              fileSizeBytes: Number(row.fileSizeBytes) || 0,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item != null)
      : [],
  };
}

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `ret-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function createReturnRequest(input: {
  orderId: string;
  lines: Array<{ orderItemRowId: number; quantity: number }>;
  reasonSlugs: string[];
  attachmentIds: number[];
  notes?: string;
  idempotencyKey?: string;
  company?: string;
}): Promise<ReturnDetail> {
  const company = input.company ?? PRODUCTS_COMPANY;
  const body = await postJson<unknown>(RETURNS_API.returns, {
    Company: company,
    OrderId: input.orderId,
    IdempotencyKey: input.idempotencyKey ?? newIdempotencyKey(),
    Notes: input.notes ?? null,
    Lines: input.lines.map((line) => ({ OrderItemRowId: line.orderItemRowId, Quantity: line.quantity })),
    ReasonSlugs: input.reasonSlugs,
    AttachmentIds: input.attachmentIds,
  });
  const data = unwrapData(body) as Record<string, unknown>;
  const detail = await fetchReturnDetail(String(data?.returnNumber ?? ''), company);
  if (!detail) throw new Error('Return was created but could not be loaded.');
  return detail;
}

export async function cancelReturnRequest(returnNumber: string, company = PRODUCTS_COMPANY): Promise<ReturnDetail> {
  const body = await postJson<unknown>(
    `${RETURNS_API.cancel(returnNumber)}?company=${encodeURIComponent(company)}`,
    {},
  );
  const data = unwrapData(body) as Record<string, unknown>;
  const detail = await fetchReturnDetail(String(data?.returnNumber ?? returnNumber), company);
  if (!detail) throw new Error('Return was cancelled but could not be loaded.');
  return detail;
}

export async function stageReturnAttachment(
  orderId: string,
  localUri: string,
  company = PRODUCTS_COMPANY,
): Promise<{ ok: true; attachmentId: number } | { ok: false; message: string }> {
  const session = await loadAuthSession();
  const token = session?.value?.trim();
  if (!token) return { ok: false, message: 'Sign in to attach images.' };

  const form = new FormData();
  const name = localUri.split('/').pop() ?? 'photo.jpg';
  form.append('file', {
    uri: localUri,
    name,
    type: 'image/jpeg',
  } as unknown as Blob);

  const path = `${RETURNS_API.stageAttachment}?company=${encodeURIComponent(company)}&orderId=${encodeURIComponent(orderId)}`;
  try {
    const response = await apiClient.post<unknown>(path, form, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'multipart/form-data',
      },
    });
    const record = response.data && typeof response.data === 'object' ? (response.data as Record<string, unknown>) : null;
    const data =
      record?.Status === 'Success' && record.Data && typeof record.Data === 'object'
        ? (record.Data as Record<string, unknown>)
        : record;
    const attachmentId = Number(data?.attachmentId);
    if (response.status >= 200 && response.status < 300 && Number.isFinite(attachmentId)) {
      return { ok: true, attachmentId };
    }
    const message = typeof record?.Message === 'string' ? record.Message : 'Could not upload image.';
    return { ok: false, message };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Could not upload image.' };
  }
}