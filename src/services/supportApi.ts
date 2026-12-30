import { SUPPORT_API } from '@/constants/api';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import { getJson } from '@/services/api/http';
import type { AppIconName } from '@/components/ui/AppIcon';
import type { SupportContactSettings, SupportFaqCategory, SupportFaqItem, SupportFaqStep } from '@/types/supportFaq';

const ICONS: AppIconName[] = ['box', 'card', 'truck', 'profile', 'help', 'bag', 'clock', 'bell', 'headset', 'chat'];

function iconKey(value: unknown): AppIconName {
  const key = typeof value === 'string' ? value.trim() : '';
  return (ICONS.includes(key as AppIconName) ? key : 'help') as AppIconName;
}

function unwrapData(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const record = body as Record<string, unknown>;
  if (record.Status === 'Success' && 'Data' in record) return record.Data;
  if (record.Status === 'Failed') {
    throw new Error(typeof record.Message === 'string' ? record.Message : 'Support request failed.');
  }
  return body;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function asSteps(value: unknown): SupportFaqStep[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      const title = typeof row.title === 'string' ? row.title : '';
      const body = typeof row.body === 'string' ? row.body : '';
      return title && body ? { title, body } : null;
    })
    .filter((item): item is SupportFaqStep => item != null);
}

function mapCategory(raw: unknown): SupportFaqCategory | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === 'string' ? row.id : '';
  const title = typeof row.title === 'string' ? row.title : '';
  if (!id || !title) return null;
  return {
    id,
    title,
    description: typeof row.description === 'string' ? row.description : '',
    icon: iconKey(row.icon),
    sortOrder: typeof row.sortOrder === 'number' ? row.sortOrder : 0,
  };
}

function mapFaqSummary(raw: unknown): SupportFaqItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === 'string' ? row.id : '';
  const question = typeof row.question === 'string' ? row.question : '';
  const answer = typeof row.answer === 'string' ? row.answer : '';
  const category = typeof row.category === 'string' ? row.category : '';
  if (!id || !question || !category) return null;
  return {
    id,
    question,
    answer,
    category,
    keywords: asStringArray(row.keywords),
    featured: row.featured === true,
  };
}

function mapFaqDetail(raw: unknown): SupportFaqItem | null {
  const base = mapFaqSummary(raw);
  if (!base || !raw || typeof raw !== 'object') return base;
  const row = raw as Record<string, unknown>;
  const related = Array.isArray(row.Related)
    ? row.Related.map(mapFaqSummary).filter((item): item is SupportFaqItem => item != null)
    : [];
  return {
    ...base,
    intro: typeof row.intro === 'string' ? row.intro : undefined,
    steps: asSteps(row.steps),
    keywords: asStringArray(row.keywords),
    detailIcon: row.detailIcon ? iconKey(row.detailIcon) : undefined,
    relatedIds: related.map((item) => item.id),
  };
}

export async function fetchSupportSettings(company = PRODUCTS_COMPANY): Promise<SupportContactSettings | null> {
  const response = await getJson(SUPPORT_API.settings, { company });
  if (response.status === 503) return null;
  if (response.status >= 400) return null;
  const data = unwrapData(response.body);
  if (!data || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  const channels = row.channels && typeof row.channels === 'object' ? (row.channels as Record<string, unknown>) : {};
  return {
    phone: typeof row.phone === 'string' ? row.phone : null,
    email: typeof row.email === 'string' ? row.email : null,
    whatsApp: typeof row.whatsApp === 'string' ? row.whatsApp : null,
    businessHoursSummary: typeof row.businessHoursSummary === 'string' ? row.businessHoursSummary : null,
    businessHours: Array.isArray(row.businessHours) ? (row.businessHours as SupportContactSettings['businessHours']) : [],
    channels: {
      phone: channels.phone === true,
      email: channels.email === true,
      whatsApp: channels.whatsApp === true,
    },
  };
}

export async function fetchSupportCategories(company = PRODUCTS_COMPANY): Promise<SupportFaqCategory[]> {
  const response = await getJson(SUPPORT_API.faqCategories, { company });
  if (response.status >= 400) return [];
  const data = unwrapData(response.body);
  if (!Array.isArray(data)) return [];
  return data.map(mapCategory).filter((item): item is SupportFaqCategory => item != null);
}

export async function fetchSupportFaqs(
  company = PRODUCTS_COMPANY,
  options?: { category?: string; search?: string },
): Promise<SupportFaqItem[]> {
  const response = await getJson(SUPPORT_API.faqs, {
    company,
    category: options?.category,
    search: options?.search,
  });
  if (response.status >= 400) return [];
  const data = unwrapData(response.body);
  if (!Array.isArray(data)) return [];
  return data.map(mapFaqSummary).filter((item): item is SupportFaqItem => item != null);
}

export async function fetchSupportFaqBySlug(
  company = PRODUCTS_COMPANY,
  slug: string,
): Promise<{ faq: SupportFaqItem; related: SupportFaqItem[] } | null> {
  const path = `${SUPPORT_API.faqs}/${encodeURIComponent(slug)}`;
  const response = await getJson(path, { company });
  if (response.status === 404) return null;
  if (response.status >= 400) return null;
  const data = unwrapData(response.body);
  if (!data || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  const relatedRaw = Array.isArray(row.Related) ? row.Related : [];
  const faq = mapFaqDetail(data);
  if (!faq) return null;
  const related = relatedRaw.map(mapFaqSummary).filter((item): item is SupportFaqItem => item != null);
  return { faq, related };
}

export function featuredFaqs(items: readonly SupportFaqItem[], limit = 4): SupportFaqItem[] {
  const featured = items.filter((item) => item.featured);
  if (featured.length >= limit) return featured.slice(0, limit);
  return items.slice(0, limit);
}