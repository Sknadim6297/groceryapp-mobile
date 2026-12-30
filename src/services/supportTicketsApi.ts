import { SUPPORT_API } from '@/constants/api';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import { apiClient, getJson, postJson } from '@/services/api/http';
import { loadAuthSession } from '@/services/authSession';
import type {
  SupportIssueCategory,
  SupportOrderPickerItem,
  SupportOrderSummary,
  SupportTicketAttachment,
  SupportTicketDetail,
  SupportTicketStatus,
  SupportTicketSummary,
} from '@/types/supportTicket';

function unwrapData(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const record = body as Record<string, unknown>;
  if (record.Status === 'Success' && 'Data' in record) return record.Data;
  if (record.Status === 'Failed') {
    const err = new Error(typeof record.Message === 'string' ? record.Message : 'Support request failed.') as Error & {
      errorCode?: string;
      httpStatus?: number;
    };
    err.errorCode = typeof record.ErrorCode === 'string' ? record.ErrorCode : undefined;
    throw err;
  }
  return body;
}

function asStatus(value: unknown): SupportTicketStatus {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : 'open';
  if (raw === 'in_progress' || raw === 'resolved' || raw === 'closed') return raw;
  return 'open';
}

function mapCategory(raw: unknown): SupportIssueCategory | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === 'string' ? row.id : '';
  const title = typeof row.title === 'string' ? row.title : '';
  if (!id || !title) return null;
  return {
    id,
    title,
    sortOrder: typeof row.sortOrder === 'number' ? row.sortOrder : 0,
    requiresOrder: row.requiresOrder === true,
  };
}

function mapOrderSummary(raw: unknown): SupportOrderSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const orderId = typeof row.orderId === 'string' ? row.orderId : '';
  if (!orderId) return null;
  return {
    orderId,
    orderStatus: typeof row.orderStatus === 'string' ? row.orderStatus : null,
    paymentStatus: typeof row.paymentStatus === 'string' ? row.paymentStatus : null,
    totalAmount: typeof row.totalAmount === 'string' ? row.totalAmount : String(row.totalAmount ?? ''),
    createdDate: typeof row.createdDate === 'string' ? row.createdDate : null,
    customerName: typeof row.customerName === 'string' ? row.customerName : null,
    customerPhone: typeof row.customerPhone === 'string' ? row.customerPhone : null,
  };
}

function mapOrderPickerItem(raw: unknown): SupportOrderPickerItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const orderId = typeof row.orderId === 'string' ? row.orderId : '';
  if (!orderId) return null;
  const totalAmount =
    typeof row.totalAmount === 'number' ? row.totalAmount : Number(row.totalAmount);
  return {
    orderId,
    orderStatus: typeof row.orderStatus === 'string' ? row.orderStatus : '',
    paymentStatus: typeof row.paymentStatus === 'string' ? row.paymentStatus : '',
    totalAmount: Number.isFinite(totalAmount) ? totalAmount : 0,
    createdDate: typeof row.createdDate === 'string' ? row.createdDate : '',
  };
}

function mapAttachments(raw: unknown): SupportTicketAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      const id = typeof row.id === 'number' ? row.id : Number(row.id);
      if (!Number.isFinite(id)) return null;
      return {
        id,
        contentType: typeof row.contentType === 'string' ? row.contentType : 'image/jpeg',
        fileName: typeof row.fileName === 'string' ? row.fileName : null,
        fileSizeBytes: typeof row.fileSizeBytes === 'number' ? row.fileSizeBytes : 0,
      };
    })
    .filter((item): item is SupportTicketAttachment => item != null);
}

function mapSummary(raw: unknown): SupportTicketSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const ticketNumber = typeof row.ticketNumber === 'string' ? row.ticketNumber : '';
  const subject = typeof row.subject === 'string' ? row.subject : '';
  if (!ticketNumber || !subject) return null;
  return {
    ticketNumber,
    subject,
    category: typeof row.category === 'string' ? row.category : '',
    status: asStatus(row.status),
    orderId: typeof row.orderId === 'string' ? row.orderId : null,
    unreadAgentMessages:
      typeof row.unreadAgentMessages === 'number' ? row.unreadAgentMessages : undefined,
    createdAtUtc: typeof row.createdAtUtc === 'string' ? row.createdAtUtc : '',
    updatedAtUtc: typeof row.updatedAtUtc === 'string' ? row.updatedAtUtc : '',
  };
}

function mapDetail(data: unknown): SupportTicketDetail | null {
  const summary = mapSummary(data);
  if (!summary || !data || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  const messagesRaw = Array.isArray(row.messages) ? row.messages : [];
  const messages = messagesRaw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const m = item as Record<string, unknown>;
      const body = typeof m.body === 'string' ? m.body : '';
      const id = typeof m.id === 'number' ? m.id : Number(m.id);
      const attachments = mapAttachments(m.attachments);
      if (!Number.isFinite(id)) return null;
      if (!body.trim() && attachments.length === 0) return null;
      return {
        id,
        senderType: typeof m.senderType === 'string' ? m.senderType : 'customer',
        senderLabel: typeof m.senderLabel === 'string' ? m.senderLabel : null,
        body,
        createdAtUtc: typeof m.createdAtUtc === 'string' ? m.createdAtUtc : '',
        attachments,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item != null);

  const timelineRaw = Array.isArray(row.timeline) ? row.timeline : [];
  const timeline = timelineRaw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const t = item as Record<string, unknown>;
      const createdAtUtc = typeof t.createdAtUtc === 'string' ? t.createdAtUtc : '';
      if (t.kind === 'status') {
        return {
          kind: 'status' as const,
          fromStatus: typeof t.fromStatus === 'string' ? t.fromStatus : null,
          toStatus: asStatus(t.toStatus),
          note: typeof t.note === 'string' ? t.note : null,
          createdAtUtc,
        };
      }
      if (t.kind === 'message') {
        return {
          kind: 'message' as const,
          senderType: typeof t.senderType === 'string' ? t.senderType : 'customer',
          senderLabel: typeof t.senderLabel === 'string' ? t.senderLabel : null,
          body: typeof t.body === 'string' ? t.body : '',
          createdAtUtc,
          attachments: mapAttachments(t.attachments),
        };
      }
      return null;
    })
    .filter((item): item is NonNullable<typeof item> => item != null);

  const order = mapOrderSummary(row.order);

  return {
    ...summary,
    order,
    messages,
    statusHistory: [],
    timeline,
    canReply: row.canReply === true,
  };
}

export type SupportOrderPickerResult =
  | { ok: true; items: SupportOrderPickerItem[]; page: number; hasMore: boolean; total: number }
  | { ok: false; message: string };

export async function fetchSupportOrderPickerPage(
  page = 1,
  pageSize = 15,
  company = PRODUCTS_COMPANY,
): Promise<SupportOrderPickerResult> {
  const response = await getJson(SUPPORT_API.orders, {
    company,
    page: String(page),
    pageSize: String(pageSize),
  });
  if (response.status === 401) {
    return { ok: false, message: 'Sign in to view your orders.' };
  }
  if (response.status >= 400) {
    return { ok: false, message: 'Could not load your orders.' };
  }
  try {
    const data = unwrapData(response.body);
    if (!data || typeof data !== 'object') {
      return { ok: false, message: 'Unexpected response from support service.' };
    }
    const row = data as Record<string, unknown>;
    const itemsRaw = Array.isArray(row.items) ? row.items : [];
    const items = itemsRaw
      .map(mapOrderPickerItem)
      .filter((item): item is SupportOrderPickerItem => item != null);
    return {
      ok: true,
      items,
      page: typeof row.page === 'number' ? row.page : page,
      total: typeof row.total === 'number' ? row.total : items.length,
      hasMore: row.hasMore === true,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not load your orders.',
    };
  }
}

export type SupportTicketsForOrderResult =
  | {
      ok: true;
      items: SupportTicketSummary[];
      activeTicketNumber: string | null;
      order: SupportOrderSummary | null;
    }
  | { ok: false; message: string };

export async function fetchSupportTicketsForOrder(
  orderId: string,
  company = PRODUCTS_COMPANY,
): Promise<SupportTicketsForOrderResult> {
  const path = `${SUPPORT_API.ticketsByOrder}/${encodeURIComponent(orderId)}`;
  const response = await getJson(path, { company });
  if (response.status === 401) {
    return { ok: false, message: 'Sign in to view support requests for this order.' };
  }
  if (response.status === 403) {
    return { ok: false, message: 'This order is not linked to your account.' };
  }
  if (response.status >= 400) {
    return { ok: false, message: 'Could not load support requests for this order.' };
  }
  try {
    const data = unwrapData(response.body);
    if (!data || typeof data !== 'object') {
      return { ok: false, message: 'Unexpected response from support service.' };
    }
    const row = data as Record<string, unknown>;
    const itemsRaw = Array.isArray(row.items) ? row.items : [];
    const items = itemsRaw.map(mapSummary).filter((item): item is SupportTicketSummary => item != null);
    const activeTicketNumber =
      typeof row.activeTicketNumber === 'string' ? row.activeTicketNumber : null;
    const order = mapOrderSummary(row.order);
    return { ok: true, items, activeTicketNumber, order };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not load order support history.',
    };
  }
}

export async function fetchSupportIssueCategories(company = PRODUCTS_COMPANY): Promise<SupportIssueCategory[]> {
  const response = await getJson(SUPPORT_API.issueCategories, { company });
  if (response.status >= 400) return [];
  const data = unwrapData(response.body);
  if (!Array.isArray(data)) return [];
  return data.map(mapCategory).filter((item): item is SupportIssueCategory => item != null);
}

export type SupportTicketListResult =
  | { ok: true; items: SupportTicketSummary[]; page: number; hasMore: boolean; total: number }
  | { ok: false; status: number; message: string; authRequired?: boolean };

export async function fetchSupportTickets(
  company = PRODUCTS_COMPANY,
  page = 1,
  pageSize = 20,
): Promise<SupportTicketListResult> {
  const response = await getJson(SUPPORT_API.tickets, {
    company,
    page: String(page),
    pageSize: String(pageSize),
  });
  if (response.status === 401) {
    return { ok: false, status: 401, message: 'Sign in to view your support requests.', authRequired: true };
  }
  if (response.status === 503) {
    return { ok: false, status: 503, message: 'Support requests are not available yet.' };
  }
  if (response.status >= 400) {
    return { ok: false, status: response.status, message: 'Could not load your support requests.' };
  }
  try {
    const data = unwrapData(response.body);
    if (!data || typeof data !== 'object') {
      return { ok: false, status: response.status, message: 'Unexpected response from support service.' };
    }
    const row = data as Record<string, unknown>;
    const itemsRaw = Array.isArray(row.items) ? row.items : [];
    const items = itemsRaw.map(mapSummary).filter((item): item is SupportTicketSummary => item != null);
    const pageNum = typeof row.page === 'number' ? row.page : page;
    const total = typeof row.total === 'number' ? row.total : items.length;
    const hasMore = row.hasMore === true;
    return { ok: true, items, page: pageNum, hasMore, total };
  } catch (error) {
    return {
      ok: false,
      status: response.status,
      message: error instanceof Error ? error.message : 'Could not load support requests.',
    };
  }
}

export async function fetchSupportTicketDetail(
  ticketNumber: string,
  company = PRODUCTS_COMPANY,
): Promise<{ ok: true; ticket: SupportTicketDetail } | { ok: false; status: number; message: string }> {
  const path = `${SUPPORT_API.tickets}/${encodeURIComponent(ticketNumber)}`;
  const response = await getJson(path, { company });
  if (response.status === 404) return { ok: false, status: 404, message: 'Request not found.' };
  if (response.status === 401) return { ok: false, status: 401, message: 'Sign in to view this request.' };
  if (response.status >= 400) return { ok: false, status: response.status, message: 'Could not load request details.' };
  try {
    const ticket = mapDetail(unwrapData(response.body));
    if (!ticket) return { ok: false, status: response.status, message: 'Request details were empty.' };
    return { ok: true, ticket };
  } catch (error) {
    return {
      ok: false,
      status: response.status,
      message: error instanceof Error ? error.message : 'Could not load request details.',
    };
  }
}

export type CreateTicketResult =
  | { ok: true; ticket: SupportTicketDetail }
  | { ok: false; status: number; message: string; errorCode?: string };

export async function createSupportTicket(input: {
  category: string;
  subject: string;
  description: string;
  orderId?: string;
  returnNumber?: string;
  company?: string;
}): Promise<CreateTicketResult> {
  const company = input.company ?? PRODUCTS_COMPANY;
  const response = await postJson(SUPPORT_API.tickets, {
    Company: company,
    Category: input.category,
    Subject: input.subject,
    Description: input.description,
    OrderId: input.orderId ?? null,
    ReturnNumber: input.returnNumber ?? null,
  });
  if (response.status === 401) {
    return { ok: false, status: 401, message: 'Sign in to raise a support request.' };
  }
  try {
    const data = unwrapData(response.body);
    const ticket = mapDetail(data);
    if (response.status === 201 && ticket) return { ok: true, ticket };
    if (ticket) return { ok: true, ticket };
    return { ok: false, status: response.status, message: 'Could not create support request.' };
  } catch (error) {
    const err = error as Error & { errorCode?: string };
    return {
      ok: false,
      status: response.status,
      message: err.message,
      errorCode: err.errorCode,
    };
  }
}

export async function postSupportTicketMessage(
  ticketNumber: string,
  body: string,
  company = PRODUCTS_COMPANY,
  attachmentIds?: number[],
): Promise<{ ok: true } | { ok: false; status: number; message: string; errorCode?: string }> {
  const path = `${SUPPORT_API.tickets}/${encodeURIComponent(ticketNumber)}/messages`;
  const response = await postJson(path, {
    Company: company,
    Body: body,
    AttachmentIds: attachmentIds && attachmentIds.length > 0 ? attachmentIds : undefined,
  });
  if (response.status === 401) {
    return { ok: false, status: 401, message: 'Sign in to send a message.' };
  }
  try {
    unwrapData(response.body);
    if (response.status >= 200 && response.status < 300) return { ok: true };
    return { ok: false, status: response.status, message: 'Message was not sent.' };
  } catch (error) {
    const err = error as Error & { errorCode?: string };
    return {
      ok: false,
      status: response.status,
      message: err.message,
      errorCode: err.errorCode,
    };
  }
}

export async function uploadSupportTicketAttachment(
  ticketNumber: string,
  localUri: string,
  onProgress?: (ratio: number) => void,
  company = PRODUCTS_COMPANY,
): Promise<
  { ok: true; attachmentId: number } | { ok: false; message: string; status?: number }
> {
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

  const path = `${SUPPORT_API.tickets}/${encodeURIComponent(ticketNumber)}/attachments`;
  try {
    const response = await apiClient.post<unknown>(`${path}?company=${encodeURIComponent(company)}`, form, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'multipart/form-data',
      },
      onUploadProgress: (event) => {
        if (!onProgress || !event.total) return;
        onProgress(event.loaded / event.total);
      },
    });
    const body = response.data;
    const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
    const data =
      record?.Status === 'Success' && record.Data && typeof record.Data === 'object'
        ? (record.Data as Record<string, unknown>)
        : record;
    const attachmentId =
      typeof data?.attachmentId === 'number' ? data.attachmentId : Number(data?.attachmentId);
    if (response.status >= 200 && response.status < 300 && Number.isFinite(attachmentId)) {
      return { ok: true, attachmentId };
    }
    const message =
      typeof record?.Message === 'string' ? record.Message : 'Could not upload image.';
    return { ok: false, message, status: response.status };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not upload image.',
    };
  }
}