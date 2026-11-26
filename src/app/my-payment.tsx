import { Redirect } from 'expo-router';

import { profileRoutes } from '@/navigation/profileRoutes';

/**
 * Saved cards / Payment Methods account screen is muted.
 * Live checkout still uses `/payment` (Cashfree) — unchanged.
 */
export default function MyPaymentScreen() {
  return <Redirect href={profileRoutes.profile} />;
}
