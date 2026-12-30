export const SUPPORT_TICKET_STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];

export type SupportIssueCategory = {
  id: string;
  title: string;
  sortOrder: number;
  requiresOrder?: boolean;
};

export type SupportOrderSummary = {
  orderId: string;
  orderStatus?: string | null;
  paymentStatus?: string | null;
  totalAmount?: string | null;
  createdDate?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
};

export type SupportOrderPickerItem = {
  orderId: string;
  orderStatus: string;
  paymentStatus: string;
  totalAmount: number;
  createdDate: string;
};

export type SupportTicketSummary = {
  ticketNumber: string;
  subject: string;
  category: string;
  status: SupportTicketStatus;
  orderId?: string | null;
  unreadAgentMessages?: number;
  createdAtUtc: string;
  updatedAtUtc: string;
};

export type SupportTicketAttachment = {
  id: number;
  contentType: string;
  fileName?: string | null;
  fileSizeBytes: number;
};

export type SupportTicketMessage = {
  id: number;
  senderType: 'customer' | 'agent' | string;
  senderLabel?: string | null;
  body: string;
  createdAtUtc: string;
  attachments?: SupportTicketAttachment[];
};

export type SupportTimelineEntry =
  | {
      kind: 'message';
      senderType: string;
      senderLabel?: string | null;
      body: string;
      createdAtUtc: string;
      attachments?: SupportTicketAttachment[];
    }
  | {
      kind: 'status';
      fromStatus?: string | null;
      toStatus: SupportTicketStatus;
      note?: string | null;
      createdAtUtc: string;
    };

export type SupportTicketDetail = SupportTicketSummary & {
  order?: SupportOrderSummary | null;
  messages: SupportTicketMessage[];
  statusHistory: Array<{
    fromStatus?: string | null;
    toStatus: SupportTicketStatus;
    note?: string | null;
    createdAtUtc: string;
  }>;
  timeline: SupportTimelineEntry[];
  canReply: boolean;
};

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};