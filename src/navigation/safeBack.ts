import { router, type Href } from 'expo-router';

/**
 * Go back when the root router has history; otherwise replace to a safe screen.
 * Prefer this over bare `router.back()` — after `router.replace` (e.g. post-checkout)
 * `canGoBack()` can still report true while GO_BACK is unhandled.
 */
export function navigateBackOrReplace(fallback: Href = '/home') {
  try {
    if (router.canGoBack()) {
      router.back();
      return;
    }
  } catch {
    // fall through to replace
  }
  router.replace(fallback);
}

/**
 * After a checkout/payment completion, land on order details with a reliable
 * back target (Orders). Avoids empty-stack GO_BACK warnings from hardware back.
 */
export function replaceWithOrderDetails(orderId: string) {
  const id = orderId.trim();
  if (!id) {
    router.replace('/orders');
    return;
  }
  router.replace({ pathname: '/order/[id]', params: { id } });
}
