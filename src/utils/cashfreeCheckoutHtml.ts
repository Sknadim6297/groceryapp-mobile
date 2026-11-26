import { cashfreeSessionCheckoutUrl, type CashfreeClientEnvironment } from '@/constants/cashfree';

/**
 * Official Cashfree session-checkout bootstrap HTML (form POST).
 * Same pattern Cashfree documents for WKWebView / web session checkout —
 * not a merchant-specific shortcut page.
 */
export function buildCashfreeSessionCheckoutHtml(
  paymentSessionId: string,
  env: CashfreeClientEnvironment,
): string {
  const session = paymentSessionId.trim();
  const action = cashfreeSessionCheckoutUrl(env);
  const safeSession = session
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeAction = action
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <title>Mayapur Bazaar · Secure Payment</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px;
      background: #FFF9EC; color: #1C1917; text-align: center; }
    .card { margin-top: 40px; padding: 20px; border-radius: 12px; background: #fff;
      box-shadow: 0 1px 3px rgba(0,0,0,.08); }
    .title { font-weight: 700; font-size: 18px; margin: 0 0 8px; }
    .copy { font-size: 14px; color: #57534E; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <p class="title">Opening Cashfree checkout…</p>
    <p class="copy">Please wait. Do not close this screen.</p>
  </div>
  <form id="redirectForm" method="post" action="${safeAction}">
    <input type="hidden" name="payment_session_id" value="${safeSession}" />
  </form>
  <script>
    window.onload = function () {
      var form = document.getElementById('redirectForm');
      if (form) { form.submit(); }
    };
  </script>
</body>
</html>`;
}

/** Cashfree (or bank) success UI — brief pause then hand off to app confirmation. */
export function isCashfreeSuccessNavigation(url: string): boolean {
  const value = url.trim().toLowerCase();
  if (!value) {
    return false;
  }
  if (
    value.includes('payment-success') ||
    value.includes('paymentsuccess') ||
    value.includes('payment_success') ||
    value.includes('/success') ||
    value.includes('status=success') ||
    value.includes('txstatus=success') ||
    value.includes('payment_status=success') ||
    value.includes('order_status=paid') ||
    value.includes('cf_status=success')
  ) {
    return true;
  }
  // Cashfree hosted thank-you / status pages often keep order id in query.
  if (
    (value.includes('cashfree.com') || value.includes('cashfree.net')) &&
    (value.includes('success') || value.includes('paid') || value.includes('thank'))
  ) {
    return true;
  }
  return false;
}

export function isCashfreeFailureNavigation(url: string): boolean {
  const value = url.trim().toLowerCase();
  return (
    value.includes('payment-failure') ||
    value.includes('paymentfailure') ||
    value.includes('payment_failure') ||
    value.includes('status=failed') ||
    value.includes('txstatus=failed') ||
    value.includes('payment_status=failed') ||
    value.includes('user_dropped') ||
    value.includes('cancelled') ||
    value.includes('canceled')
  );
}

/** Heuristic: Cashfree redirected after a completed attempt — always verify server-side. */
export function shouldVerifyAfterCashfreeNavigation(url: string): boolean {
  const value = url.trim().toLowerCase();
  if (!value) {
    return false;
  }
  if (isCashfreeSuccessNavigation(value) || isCashfreeFailureNavigation(value)) {
    return true;
  }
  if (!value.startsWith('http')) {
    // Custom scheme / deep link return from Cashfree
    if (value.includes('order_id') || value.includes('orderid') || value.includes('payment')) {
      return true;
    }
    return false;
  }
  return (
    value.includes('payment-status') ||
    value.includes('paymentstatus') ||
    value.includes('verify-payment') ||
    value.includes('payments/return') ||
    value.includes('pg/orders/') ||
    value.includes('checkout/post/status') ||
    value.includes('order/status') ||
    /[?&]order_id=/.test(value) ||
    /[?&]orderid=/.test(value)
  );
}

/** Injected into WebView — posts when Cashfree success copy appears even if URL is stable. */
export const CASHFREE_SUCCESS_WATCH_JS = `
(function () {
  if (window.__mayapurCfWatch) { return true; }
  window.__mayapurCfWatch = true;
  function textLooksPaid(raw) {
    var t = (raw || '').toLowerCase();
    return (
      t.indexOf('payment successful') !== -1 ||
      t.indexOf('payment success') !== -1 ||
      t.indexOf('paid successfully') !== -1 ||
      t.indexOf('transaction successful') !== -1 ||
      t.indexOf('order is confirmed') !== -1 ||
      t.indexOf('payment completed') !== -1
    );
  }
  function scan() {
    try {
      var body = document.body ? (document.body.innerText || '') : '';
      if (textLooksPaid(body) && window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cashfree-success' }));
        return true;
      }
    } catch (e) {}
    return false;
  }
  if (scan()) { return true; }
  var n = 0;
  var timer = setInterval(function () {
    n += 1;
    if (scan() || n > 40) { clearInterval(timer); }
  }, 500);
  return true;
})();
true;
`;
