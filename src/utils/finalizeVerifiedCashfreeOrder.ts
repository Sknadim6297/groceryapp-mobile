import type { DeliveryCoordinates, DeliveryHandoff, SimulatedOrder } from '@/types/order';

const finalizedCashfreeOrders = new Set<string>();
const finalizingCashfreeOrders = new Set<string>();

/** Prevent duplicate local order creation/navigation for callbacks racing on the same order. */
export async function finalizeVerifiedCashfreeOrderOnce(
  orderId: string,
  finalize: () => void | Promise<void>,
): Promise<boolean> {
  const id = orderId.trim();
  if (!id || finalizedCashfreeOrders.has(id) || finalizingCashfreeOrders.has(id)) return false;
  finalizingCashfreeOrders.add(id);
  try {
    await finalize();
    finalizedCashfreeOrders.add(id);
    return true;
  } finally {
    finalizingCashfreeOrders.delete(id);
  }
}

/** Test-only reset; production session cleanup intentionally keeps completed order IDs. */
export function resetVerifiedCashfreeFinalizationsForTests(): void {
  finalizedCashfreeOrders.clear();
  finalizingCashfreeOrders.clear();
}

export type VerifiedCheckoutLine = {
  id: string;
  name: string;
  quantity: number;
  unit?: string;
};

export function buildVerifiedCashfreeOrder(input: {
  orderId: string;
  amount: number;
  addressTitle: string;
  addressLine: string;
  /** Selected delivery pin — carried onto the order so tracking can show the real destination. */
  deliveryCoordinates?: DeliveryCoordinates;
  deliveryHandoff?: DeliveryHandoff;
  items: VerifiedCheckoutLine[];
}): SimulatedOrder {
  return {
    id: input.orderId,
    placedAtLabel: 'Just now',
    status: 'confirmed',
    statusDetail: 'Online payment verified with Cashfree via Mayapur Bazaar servers.',
    statusAt: {
      placed: 'Just now',
      confirmed: 'Just now',
    },
    addressTitle: input.addressTitle,
    addressLine: input.addressLine,
    ...(input.deliveryCoordinates ? { deliveryCoordinates: input.deliveryCoordinates } : {}),
    ...(input.deliveryHandoff ? { deliveryHandoff: input.deliveryHandoff } : {}),
    items: input.items,
    totalAmount: input.amount,
    total: input.amount,
    paymentLabel: 'Online · Cashfree (verified)',
    partner: { name: 'Mayapur Bazaar', status: 'Confirmed' },
  };
}
