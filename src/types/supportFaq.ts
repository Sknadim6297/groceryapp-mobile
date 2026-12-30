import type { AppIconName } from '@/components/ui/AppIcon';

export type SupportCategoryId = string;

export type SupportFaqStep = {
  title: string;
  body: string;
};

export type SupportFaqCategory = {
  id: SupportCategoryId;
  title: string;
  description: string;
  icon: AppIconName;
  sortOrder: number;
};

export type SupportFaqItem = {
  id: string;
  question: string;
  answer: string;
  category: SupportCategoryId;
  keywords: string[];
  featured?: boolean;
  intro?: string;
  steps?: SupportFaqStep[];
  relatedIds?: string[];
  detailIcon?: AppIconName;
};

export type SupportContactSettings = {
  phone: string | null;
  email: string | null;
  whatsApp: string | null;
  businessHoursSummary: string | null;
  businessHours: { day?: string; open?: string; close?: string }[];
  channels: { phone: boolean; email: boolean; whatsApp: boolean };
};