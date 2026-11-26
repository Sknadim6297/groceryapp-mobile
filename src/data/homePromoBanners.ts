import type { ImageSource } from 'expo-image';
import type { Href } from 'expo-router';

import type { HomeBannerImageKey } from '@/data/homeBannerImages';

/**
 * Home promotional carousel slides.
 * Legacy demo banners remain for UI_PREVIEW; live home uses honest storefront slides
 * with dedicated full-bleed hero photography.
 */
export type HomePromoBannerId = string;

export type HomePromoBannerTone = 'warm' | 'violet' | 'green' | 'mint' | 'cream';

export type HomePromoBanner = {
  id: HomePromoBannerId;
  title: string;
  subtitle: string;
  ctaLabel: string;
  href: Href;
  tone: HomePromoBannerTone;
  /** Accessibility label — must mark demo timing/offers honestly. */
  accessibilityLabel: string;
  /** Optional corner badge text already shown on the original banners. */
  badgeLabel?: string;
  /** Explicit UI-preview-only slide. */
  demoOnly?: boolean;
  /** @deprecated Prefer imageKey / presentationImage full-bleed heroes. */
  showProduceImage?: boolean;
  /** Local hero key resolved in the carousel (avoids binary requires in unit tests). */
  imageKey?: HomeBannerImageKey;
  /** Full-bleed hero photograph when already resolved (CMS / seed). */
  presentationImage?: ImageSource;
};

export const HOME_PROMO_BANNERS: readonly HomePromoBanner[] = [
  {
    id: 'savings',
    title: 'Fresh picks\nfor your kitchen',
    subtitle: 'Handpicked fruits & vegetables from our store',
    ctaLabel: 'Shop Fresh',
    href: { pathname: '/collection/[id]', params: { id: 'fresh' } },
    tone: 'warm',
    accessibilityLabel: 'Demo offer. Fresh picks for your kitchen.',
    badgeLabel: 'FRESH',
    imageKey: 'fresh',
  },
  {
    id: 'dairy',
    title: 'Dairy &\nBreakfast',
    subtitle: 'Milk, eggs and everyday morning essentials',
    ctaLabel: 'Browse Dairy',
    href: '/shop',
    tone: 'cream',
    accessibilityLabel: 'Demo banner. Dairy and breakfast essentials.',
    badgeLabel: 'DAILY',
    imageKey: 'dairy',
  },
  {
    id: 'pantry',
    title: 'Pantry\nStaples',
    subtitle: 'Rice, dals, spices and cooking oils',
    ctaLabel: 'Shop Pantry',
    href: '/shop',
    tone: 'green',
    accessibilityLabel: 'Demo banner. Pantry staples for daily cooking.',
    imageKey: 'pantry',
  },
  {
    id: 'snacks',
    title: 'Snacks &\nBeverages',
    subtitle: 'Tea, juices, biscuits and light bites',
    ctaLabel: 'Explore',
    href: '/shop',
    tone: 'mint',
    accessibilityLabel: 'Demo banner. Snacks and beverages.',
    imageKey: 'snacks',
  },
];

/**
 * Honest normal-mode home highlights — no unverified delivery timers or unconfirmed discounts.
 */
export const LIVE_HOME_PROMO_BANNERS: readonly HomePromoBanner[] = [
  {
    id: 'live-fresh',
    title: 'Fresh Fruits &\nVegetables',
    subtitle: 'Farm fresh · Handpicked · Hygienic',
    ctaLabel: 'Shop Fresh',
    href: { pathname: '/collection/[id]', params: { id: 'fresh' } },
    tone: 'warm',
    accessibilityLabel: 'Fresh fruits and vegetables. Open Fresh Essentials collection.',
    imageKey: 'fresh',
  },
  {
    id: 'live-dairy',
    title: 'Dairy &\nBreakfast',
    subtitle: 'Milk, eggs and morning essentials',
    ctaLabel: 'Browse Shop',
    href: '/shop',
    tone: 'cream',
    accessibilityLabel: 'Browse dairy and breakfast essentials in Shop.',
    imageKey: 'dairy',
  },
  {
    id: 'live-pantry',
    title: 'Daily Grocery\nEssentials',
    subtitle: 'Rice, dals, spices and cooking oils',
    ctaLabel: 'Explore Shop',
    href: '/shop',
    tone: 'green',
    accessibilityLabel: 'Browse MayapurBazaar daily grocery essentials in Shop.',
    imageKey: 'pantry',
  },
  {
    id: 'live-snacks',
    title: 'Snacks &\nBeverages',
    subtitle: 'Tea, drinks and light bites from our store',
    ctaLabel: 'Top Picks',
    href: '/top-picks',
    tone: 'mint',
    accessibilityLabel: 'Explore snacks, beverages and store top picks.',
    imageKey: 'snacks',
  },
];

export function resolveHomePromoBannersForMode(
  previewMode: boolean,
  banners?: readonly HomePromoBanner[],
): HomePromoBanner[] {
  return resolveHomePromoBanners(
    banners ?? (previewMode ? HOME_PROMO_BANNERS : LIVE_HOME_PROMO_BANNERS),
  );
}

/** Ensures the carousel always has at least two slides for peek + autoplay demo. */
export function resolveHomePromoBanners(
  banners: readonly HomePromoBanner[] = HOME_PROMO_BANNERS,
): HomePromoBanner[] {
  if (banners.length >= 2) {
    return [...banners];
  }
  const base = [...banners];
  base.push({
    id: 'demo-preview',
    title: 'Mayapur Bazaar\nDemo Banner',
    subtitle: 'UI preview only — not a live promotion',
    ctaLabel: 'Browse Shop',
    href: '/shop',
    tone: 'cream',
    accessibilityLabel: 'Demo banner for UI preview only. Not a live promotion.',
    badgeLabel: 'DEMO',
    demoOnly: true,
    imageKey: 'fresh',
  });
  return base;
}
