import { Redirect } from 'expo-router';

import { profileRoutes } from '@/navigation/profileRoutes';

/** Invite Friends is muted until a live referral API ships. */
export default function InviteFriendsScreen() {
  return <Redirect href={profileRoutes.profile} />;
}
