import type { Href } from 'expo-router';

import type { AppIconName } from '@/components/ui/AppIcon';
import { MUTED_ACCOUNT_HREFS } from '@/constants/mutedAccountFeatures';
import { accountRoutes } from '@/navigation/accountRoutes';
import { profileRoutes } from '@/navigation/profileRoutes';

export type SideMenuItem = {
  label: string;
  icon: AppIconName;
  /** Existing app route. Omit for Coming Soon via `/menu`. */
  href?: Href;
  /** Special drawer actions that are not normal routes. */
  action?: 'logout';
  /** Metadata noting backend integration is pending; item remains visible in all modes. */
  backendPending?: boolean;
};

/**
 * Left sidebar destinations only — visual drawer chrome stays in SideMenu.
 * Wallet / Invite Friends / Payment Methods (saved cards) stay muted.
 */
export const sideMenuItems: SideMenuItem[] = [
  { label: 'My Profile', icon: 'profile', href: profileRoutes.account },
  { label: 'My Orders', icon: 'bag', href: '/orders' },
  { label: 'My Favourite', icon: 'heart', href: profileRoutes.wishlist },
  { label: 'Shopping Lists', icon: 'basket', href: profileRoutes.shoppingLists },
  { label: 'Saved Carts', icon: 'bag', href: profileRoutes.savedCarts },
  { label: 'Promocode', icon: 'ticket', href: '/coupons', backendPending: true },
  { label: 'Returns & Refunds', icon: 'returns', href: accountRoutes.returns, backendPending: true },
  { label: 'Manage Address', icon: 'stores', href: profileRoutes.addresses },
  { label: 'Transactions', icon: 'history', href: accountRoutes.transactions, backendPending: true },
  { label: 'Notification', icon: 'bell', href: '/notifications', backendPending: true },
  { label: 'Settings', icon: 'settings', href: accountRoutes.settings },
  { label: 'Complain', icon: 'chat', href: accountRoutes.complaints, backendPending: true },
  { label: 'Help Center', icon: 'headset', href: profileRoutes.help },
  { label: 'Privacy Policy', icon: 'shield', href: '/privacy' },
  { label: 'FAQ', icon: 'help', href: profileRoutes.help },
  { label: 'Logout', icon: 'logout', action: 'logout' },
];

export function visibleSideMenuItems(_previewMode: boolean): SideMenuItem[] {
  return sideMenuItems.filter((item) => {
    if (!item.href || typeof item.href !== 'string') {
      return true;
    }
    return !MUTED_ACCOUNT_HREFS.has(item.href);
  });
}

export function isSideMenuItemActive(item: SideMenuItem, pathname: string): boolean {
  if (!item.href || typeof item.href !== 'string') {
    return false;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
