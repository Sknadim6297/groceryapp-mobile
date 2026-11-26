import { Redirect } from 'expo-router';

import { profileRoutes } from '@/navigation/profileRoutes';

/** Wallet is muted until a live balance / top-up API ships. */
export default function WalletScreen() {
  return <Redirect href={profileRoutes.profile} />;
}
