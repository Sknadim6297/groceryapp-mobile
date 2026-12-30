/**
 * Account surfaces that stay muted until a real backend ships.
 * Entry points are hidden and deep links redirect to Profile.
 */
export const MUTED_ACCOUNT_FEATURES = {
  wallet: true,
  inviteFriends: true,
  /** Saved cards / Payment Methods account screen (`/my-payment`). Live checkout stays on `/checkout`. */
  savedCards: true,
} as const;

export const MUTED_ACCOUNT_HREFS = new Set<string>([
  ...(MUTED_ACCOUNT_FEATURES.wallet ? ['/wallet'] : []),
  ...(MUTED_ACCOUNT_FEATURES.inviteFriends ? ['/invite'] : []),
  ...(MUTED_ACCOUNT_FEATURES.savedCards ? ['/my-payment'] : []),
]);
