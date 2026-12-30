/** Routing helpers for Support Center — FAQ content comes from the support API. */

export function supportFaqDetailsHref(id: string) {
  return {
    pathname: '/support/faq/[id]' as const,
    params: { id },
  };
}

export type { SupportCategoryId, SupportFaqCategory, SupportFaqItem, SupportFaqStep } from '@/types/supportFaq';