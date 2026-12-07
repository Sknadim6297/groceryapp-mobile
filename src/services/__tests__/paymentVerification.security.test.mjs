import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
  isCashfreeVerifiedAmountAcceptable,
  parseCashfreeVerificationResponse,
  singleFlightByOrder,
} from '../paymentVerification.ts';
import { mapVerifyOutcome } from '../../utils/paymentStatus.ts';
import {
  finalizeVerifiedCashfreeOrderOnce,
  resetVerifiedCashfreeFinalizationsForTests,
} from '../../utils/finalizeVerifiedCashfreeOrder.ts';

const verifiedBody = (overrides = {}) => ({
  Status: 'Success',
  OrderId: 'order-123',
  TransactionId: 'txn-456',
  PaymentStatus: 'SUCCESS',
  OrderAmount: 250,
  Currency: 'INR',
  ...overrides,
});

afterEach(() => resetVerifiedCashfreeFinalizationsForTests());

describe('Cashfree verification security', () => {
  it('accepts a complete 2xx backend verification linked to the requested order', () => {
    const result = parseCashfreeVerificationResponse({
      httpStatus: 200,
      requestedOrderId: 'order-123',
      body: verifiedBody(),
    });
    assert.equal(result.valid, true);
    assert.equal(result.transactionId, 'txn-456');
    assert.equal(mapVerifyOutcome({ apiStatus: result.apiStatus, paymentStatus: result.paymentStatus }).isPaid, true);
  });

  for (const status of [400, 401, 403, 500]) {
    it(`rejects a misleading paid body on HTTP ${status}`, () => {
      const result = parseCashfreeVerificationResponse({
        httpStatus: status,
        requestedOrderId: 'order-123',
        body: verifiedBody(),
      });
      assert.equal(result.valid, false);
      assert.equal(result.rejection, 'http');
      assert.equal(mapVerifyOutcome({ apiStatus: 'Failed', paymentStatus: 'SUCCESS' }).isPaid, false);
    });
  }

  it('keeps network failures unverified', () => {
    const result = parseCashfreeVerificationResponse({
      httpStatus: 0,
      requestedOrderId: 'order-123',
      body: null,
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejection, 'http');
  });

  it('rejects malformed, incomplete, unexpected, and contradictory responses', () => {
    for (const body of [null, 'success', [], { Status: 'Success' }, verifiedBody({ Status: 'Queued' }), verifiedBody({ Status: 'Failed' })]) {
      assert.equal(
        parseCashfreeVerificationResponse({ httpStatus: 200, requestedOrderId: 'order-123', body }).valid,
        false,
      );
    }
  });

  it('rejects a paid response with a different order ID', () => {
    const result = parseCashfreeVerificationResponse({
      httpStatus: 200,
      requestedOrderId: 'order-123',
      body: verifiedBody({ OrderId: 'other-order' }),
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejection, 'order');
  });

  it('rejects a transaction associated with a different order', () => {
    const result = parseCashfreeVerificationResponse({
      httpStatus: 200,
      requestedOrderId: 'order-123',
      body: {
        Status: 'Success',
        OrderId: 'order-123',
        Payment: {
          order_id: 'other-order',
          cf_payment_id: 'txn-456',
          payment_status: 'SUCCESS',
          payment_amount: 250,
          payment_currency: 'INR',
        },
      },
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejection, 'order');
  });

  it('rejects contradictory transaction identifiers', () => {
    const result = parseCashfreeVerificationResponse({
      httpStatus: 200,
      requestedOrderId: 'order-123',
      body: verifiedBody({ cf_payment_id: 'different-txn' }),
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejection, 'transaction');
  });

  it('rejects a paid response without its transaction reference or amount', () => {
    assert.equal(
      parseCashfreeVerificationResponse({
        httpStatus: 200,
        requestedOrderId: 'order-123',
        body: verifiedBody({ TransactionId: undefined }),
      }).valid,
      false,
    );
    assert.equal(
      parseCashfreeVerificationResponse({
        httpStatus: 200,
        requestedOrderId: 'order-123',
        body: verifiedBody({ OrderAmount: undefined }),
      }).valid,
      false,
    );
  });

  it('preserves the expected amount check and rejects mismatches or absent amounts', () => {
    assert.equal(isCashfreeVerifiedAmountAcceptable(250, 250), true);
    assert.equal(isCashfreeVerifiedAmountAcceptable(250, 245), false);
    assert.equal(isCashfreeVerifiedAmountAcceptable(250, null), false);
  });

  it('keeps pending and failed payment states from reaching paid', () => {
    for (const [apiStatus, paymentStatus] of [['Pending', 'PENDING'], ['Success', 'FAILED']]) {
      const body = verifiedBody({ Status: apiStatus, PaymentStatus: paymentStatus });
      const result = parseCashfreeVerificationResponse({ httpStatus: 200, requestedOrderId: 'order-123', body });
      assert.equal(result.valid, true);
      assert.equal(mapVerifyOutcome({ apiStatus: result.apiStatus, paymentStatus: result.paymentStatus }).isPaid, false);
    }
  });

  it('coalesces duplicate verification requests for the same order', async () => {
    const pending = new Map();
    let calls = 0;
    let release;
    const operation = () => {
      calls += 1;
      return new Promise((resolve) => { release = resolve; });
    };
    const first = singleFlightByOrder(pending, 'order-123', operation);
    const duplicate = singleFlightByOrder(pending, 'order-123', operation);
    await Promise.resolve();
    assert.equal(calls, 1);
    release('verified');
    assert.deepEqual(await Promise.all([first, duplicate]), ['verified', 'verified']);
  });

  it('runs order finalization once across duplicate callbacks', async () => {
    let calls = 0;
    const finalize = async () => { calls += 1; };
    const results = await Promise.all([
      finalizeVerifiedCashfreeOrderOnce('order-123', finalize),
      finalizeVerifiedCashfreeOrderOnce('order-123', finalize),
    ]);
    assert.equal(calls, 1);
    assert.equal(results.filter(Boolean).length, 1);
  });
});
