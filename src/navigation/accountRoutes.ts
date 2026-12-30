import type { Href } from 'expo-router';

/** Account / side-menu destinations for wallet, invite, returns, complaints. */
export const accountRoutes = {
  wallet: '/wallet' as Href,
  invite: '/invite' as Href,
  returns: '/returns' as Href,
  complaints: '/complaints' as Href,
  complaintNew: '/complaints/new' as Href,
  settings: '/settings' as Href,
  transactions: '/transactions' as Href,
  help: '/help' as Href,
  privacy: '/privacy' as Href,
  terms: '/terms' as Href,
} as const;

export function complaintDetailsHref(id: string): Href {
  return { pathname: '/complaints/[id]', params: { id } };
}

export function complaintNewHref(params?: {
  orderId?: string;
  returnNumber?: string;
  category?: string;
  subject?: string;
}): Href {
  const clean: Record<string, string> = {};
  if (params?.orderId?.trim()) clean.orderId = params.orderId.trim();
  if (params?.returnNumber?.trim()) clean.returnNumber = params.returnNumber.trim();
  if (params?.category?.trim()) clean.category = params.category.trim();
  if (params?.subject?.trim()) clean.subject = params.subject.trim();
  return Object.keys(clean).length > 0
    ? { pathname: '/complaints/new', params: clean }
    : accountRoutes.complaintNew;
}
