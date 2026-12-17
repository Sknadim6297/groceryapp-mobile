type SignedInSession = {
  clearAccount: () => void;
  clearAuthSession: () => Promise<boolean>;
  clearRememberedCustomer: () => void;
  clearDraft: () => void;
  clearDelivery: (options?: { memoryOnly?: boolean }) => void;
  clearSavedAddresses?: () => void;
  clearCustomerProfile?: () => void;
  /** Demo coupon / notification inbox — account-adjacent preview state on a shared device. */
  clearPreviewAccountState?: () => void;
};

/**
 * Drops the server session and remembered customer.
 * Does not wipe device-wide app settings preferences (order/offer toggles).
 * Nothing here writes a token.
 */
export function clearSignedInSession(session: SignedInSession): Promise<boolean> {
  const storageCleared = session.clearAuthSession();
  session.clearAccount();
  session.clearRememberedCustomer();
  session.clearDraft();
  session.clearDelivery({ memoryOnly: true });
  session.clearSavedAddresses?.();
  session.clearCustomerProfile?.();
  session.clearPreviewAccountState?.();
  return storageCleared;
}
