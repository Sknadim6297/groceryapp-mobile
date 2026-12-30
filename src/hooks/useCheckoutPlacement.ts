import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';

import {
  getCheckoutPaymentMethod,
  type CheckoutPaymentMethodId,
} from '@/components/payment/checkoutPaymentMethods';
import { useToast } from '@/components/ui/AppToast';
import { LIVE_CASHFREE_CHECKOUT_BLOCKED, LIVE_PAYMENT_BLOCKED_MESSAGE } from '@/constants/cashfree';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCatalogActions } from '@/context/CatalogContext';
import { useCoupon } from '@/context/CouponContext';
import { useCustomerProfile } from '@/context/CustomerProfileContext';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useMockCart } from '@/context/MockCartContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { computeDemoCouponDiscount, demoCouponById, isCouponExpired } from '@/data/demoCoupons';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { isProductInStock } from '@/data/resolveWishlistProducts';
import {
  isCashfreeNativeCheckoutAvailable,
  startCashfreeNativeCheckout,
  unbindCashfreeCheckoutCallbacks,
} from '@/services/cashfreeCheckout';
import { replaceWithOrderDetails } from '@/navigation/safeBack';
import { clearApiNetworkCooldown } from '@/services/api/http';
import { buildCouponCartLines } from '@/services/couponsApi';
import { reviewCartLines } from '@/utils/cartReview';
import { resolveProductStock } from '@/utils/productDetailInfo';
import {
  buildCashfreePaymentRequest,
  createCashfreePaymentOrder,
  placeCashOnDeliveryOrder,
  verifyCashfreePayment,
} from '@/services/paymentsApi';
import {
  activateDevicePendingPaymentStore,
  clearPendingPayment,
  loadPendingPayment,
  savePendingPayment,
} from '@/services/pendingPaymentStore';
import type { CartLine } from '@/utils/cartBill';
import { isCompleteDeliveryLocation } from '@/utils/deliveryAddress';
import { deliveryCoordinatesOf } from '@/utils/deliveryCoordinates';
import { buildDeliveryHandoff } from '@/utils/deliveryHandoff';
import {
  buildCheckoutBillForMode,
  type DemoCheckoutBill,
  isVerifiedPaymentAmountAcceptable,
} from '@/utils/demoCheckoutBill';
import {
  buildVerifiedCashfreeOrder,
  finalizeVerifiedCashfreeOrderOnce,
} from '@/utils/finalizeVerifiedCashfreeOrder';

export type CheckoutActionError = {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
};

function buildSubmitToken(): string {
  return `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildClientOrderId(): string {
  const timestamp = Date.now().toString(16).toUpperCase().slice(-10).padStart(10, '0');
  const randomPart = Array.from({ length: 8 }, () =>
    Math.floor(Math.random() * 16).toString(16),
  )
    .join('')
    .toUpperCase();
  return `A${timestamp}${randomPart}`;
}

type UseCheckoutPlacementArgs = {
  methodId: CheckoutPaymentMethodId;
  bill: DemoCheckoutBill;
  lines: CartLine[];
  missingCount: number;
  outOfStockCount: number;
  extraInstructions: string;
  openAddressFlow: () => void;
};

export function useCheckoutPlacement({
  methodId,
  bill,
  lines,
  missingCount,
  outOfStockCount,
  extraInstructions,
  openAddressFlow,
}: UseCheckoutPlacementArgs) {
  const { showToast } = useToast();
  const { session, devSession } = useAuthSession();
  const { profile } = useCustomerProfile();
  const { isBuyNow, clearBuyNow, clearPurchasedItems, completeServerOrder } = useMockCart();
  const { refresh: refreshCatalog } = useCatalogActions();
  const { confirmed } = useDeliveryLocation();
  const { couponId, recordVerifiedPaidOrder } = usePreviewSession();
  const { applied, clearCoupon, previewCode, applyQuote } = useCoupon();

  const [submitting, setSubmitting] = useState(false);
  const [processingOnline, setProcessingOnline] = useState(false);
  const [actionError, setActionError] = useState<CheckoutActionError | null>(null);

  const submitLock = useRef(false);
  const clientOrderId = useRef(buildClientOrderId());
  const nativeHandoffTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeOrderId = useRef<string | null>(null);
  const activePurchaseItems = useRef<{
    orderId: string;
    isBuyNow: boolean;
    items: { id: string; name: string; quantity: number; unit?: string }[];
  } | null>(null);
  const routedRef = useRef(false);

  const complete = isCompleteDeliveryLocation(confirmed);
  const addressLine = complete && confirmed ? formatDeliveryAddress(confirmed) : null;
  const addressLabel = confirmed?.label?.trim()
    ? `Delivery to ${confirmed.label}`
    : 'Delivery address';
  const deliveryCoordinates = deliveryCoordinatesOf(confirmed);
  const deliveryHandoff = useMemo(() => {
    const base = buildDeliveryHandoff(confirmed);
    if (!base) return undefined;
    const merged = [base.instructions, extraInstructions.trim()]
      .filter(
        (part, index, list): part is string =>
          Boolean(part && part.length > 0 && list.indexOf(part) === index),
      )
      .join(' · ');
    return merged ? { ...base, instructions: merged } : base;
  }, [confirmed, extraInstructions]);

  const customerPhone =
    profile?.mobile?.trim() || session?.mobile?.trim() || devSession?.mobile?.trim() || '';
  const customerName =
    profile?.name?.trim() || session?.name?.trim() || 'Mayapur Bazaar Customer';
  const customerEmail = profile?.email?.trim() || '';
  const customerId = session?.customerId?.trim() || customerPhone;

  const foundCoupon = UI_PREVIEW_MODE ? demoCouponById(couponId) : undefined;
  const previewCoupon = foundCoupon && !isCouponExpired(foundCoupon) ? foundCoupon : undefined;
  const liveCouponCode = !UI_PREVIEW_MODE ? applied?.code : undefined;
  const method = getCheckoutPaymentMethod(methodId);

  const resumePendingCheckout = useCallback(async () => {
    try {
      await activateDevicePendingPaymentStore();
      const pending = await loadPendingPayment();
      if (!pending) return false;
      if (
        pending.customerPhone.replace(/\D/g, '').slice(-10) !==
        customerPhone.replace(/\D/g, '').slice(-10)
      ) {
        setActionError({
          title: 'Another order needs confirmation',
          body: 'A checkout on this device is still unresolved. Sign in with the account that started it and check My Orders before placing another order.',
        });
        showToast('warning', 'Resolve the previous checkout before starting another.');
        return true;
      }
      router.replace({
        pathname: '/payment-pending',
        params: {
          orderId: pending.orderId,
          amount: String(pending.amount),
          currency: pending.currency,
          paymentMode: pending.paymentMode ?? 'ONLINE',
          auto: '1',
        },
      });
      return true;
    } catch {
      setActionError({
        title: 'Could not verify previous checkout',
        body: 'Check My Orders before starting another order.',
      });
      showToast('warning', 'Check your orders before starting another checkout.');
      return true;
    }
  }, [customerPhone, showToast]);

  const finalizePaidOrder = useCallback(
    async (input: { orderId: string; amount: number; currency: string }) => {
      await finalizeVerifiedCashfreeOrderOnce(input.orderId, async () => {
        const purchase = activePurchaseItems.current;
        const purchasedOrder = purchase?.orderId === input.orderId ? purchase : null;
        recordVerifiedPaidOrder(
          buildVerifiedCashfreeOrder({
            orderId: input.orderId,
            amount: input.amount,
            addressTitle: confirmed?.label ? `Delivery to ${confirmed.label}` : 'Delivery address',
            addressLine: confirmed ? formatDeliveryAddress(confirmed) : 'No address selected',
            deliveryCoordinates,
            deliveryHandoff,
            items:
              purchasedOrder?.items ??
              lines.map((line) => ({
                id: line.product.id,
                name: line.product.name,
                quantity: line.quantity,
                unit: line.product.unit,
              })),
          }),
        );
        if (purchasedOrder) {
          if (purchasedOrder.isBuyNow) {
            clearBuyNow();
          } else {
            await completeServerOrder(input.orderId);
            clearPurchasedItems(purchasedOrder.items);
          }
        }
        activePurchaseItems.current = null;
        await clearPendingPayment(input.orderId);
        router.replace({
          pathname: '/payment-success',
          params: {
            orderId: input.orderId,
            amount: String(input.amount),
            currency: input.currency,
            method: 'Cashfree',
          },
        });
      });
    },
    [
      clearBuyNow,
      clearPurchasedItems,
      completeServerOrder,
      confirmed,
      deliveryCoordinates,
      deliveryHandoff,
      lines,
      recordVerifiedPaidOrder,
    ],
  );

  const verifyAndRoute = useCallback(
    async (orderId: string) => {
      if (routedRef.current) return;
      routedRef.current = true;
      if (nativeHandoffTimer.current) {
        clearTimeout(nativeHandoffTimer.current);
        nativeHandoffTimer.current = null;
      }
      unbindCashfreeCheckoutCallbacks();
      try {
        const verified = await verifyCashfreePayment(orderId);
        if (verified.isPaid) {
          if (!isVerifiedPaymentAmountAcceptable(bill.grandTotal, verified.amount)) {
            setProcessingOnline(false);
            submitLock.current = false;
            router.replace({
              pathname: '/payment-pending',
              params: {
                orderId: verified.orderId || orderId,
                amount: String(verified.amount ?? bill.grandTotal),
                currency: verified.currency ?? 'INR',
                auto: '0',
              },
            });
            return;
          }
          await finalizePaidOrder({
            orderId: verified.orderId || orderId,
            amount: verified.amount ?? bill.grandTotal,
            currency: verified.currency ?? 'INR',
          });
          return;
        }
        setProcessingOnline(false);
        submitLock.current = false;
        router.replace({
          pathname: '/payment-pending',
          params: {
            orderId: verified.orderId || orderId,
            amount: String(verified.amount ?? bill.grandTotal),
            currency: verified.currency ?? 'INR',
            auto: '1',
          },
        });
      } catch {
        routedRef.current = false;
        setProcessingOnline(false);
        submitLock.current = false;
        setActionError({
          title: 'Could not verify payment',
          body: 'Server payment verification failed due to a connection issue. Check Payment Pending or Orders before retrying.',
        });
      }
    },
    [bill.grandTotal, finalizePaidOrder],
  );

  useEffect(() => {
    if (Platform.OS !== 'web') {
      void activateDevicePendingPaymentStore();
    }
    return () => {
      if (nativeHandoffTimer.current) clearTimeout(nativeHandoffTimer.current);
      nativeHandoffTimer.current = null;
      unbindCashfreeCheckoutCallbacks();
    };
  }, []);

  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === 'active' && activeOrderId.current && processingOnline) {
        void verifyAndRoute(activeOrderId.current);
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [processingOnline, verifyAndRoute]);

  const placeCodOrder = useCallback(async () => {
    if (submitLock.current || submitting || processingOnline) return;
    if (!session || !confirmed || !complete || lines.length === 0) {
      setActionError({
        title: 'Checkout details required',
        body: 'Sign in and select a complete delivery address and in-stock items before placing your order.',
      });
      return;
    }
    if (missingCount > 0 || outOfStockCount > 0) {
      setActionError({
        title: 'Review unavailable products',
        body: 'Remove products that are missing or out of stock before placing your order.',
      });
      return;
    }
    if (!customerPhone || customerPhone.replace(/\D/g, '').length < 10) {
      setActionError({
        title: 'Mobile required',
        body: 'Sign in with a valid Indian mobile number before placing your order.',
      });
      return;
    }
    if (bill.grandTotal <= 0) {
      setActionError({ title: 'Invalid amount', body: 'Order total must be greater than zero.' });
      return;
    }
    submitLock.current = true;
    if (await resumePendingCheckout()) {
      submitLock.current = false;
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      const itemSummary = lines.map((line) => ({
        id: line.product.id,
        name: line.product.name,
        quantity: line.quantity,
        unit: line.product.unit,
      }));
      const snapshotSaved = await savePendingPayment({
        orderId: clientOrderId.current,
        paymentMode: 'COD',
        amount: bill.grandTotal,
        currency: 'INR',
        createdAt: Date.now(),
        customerPhone,
        addressTitle: addressLabel,
        addressLine: addressLine ?? '',
        ...(deliveryCoordinates ? { deliveryCoordinates } : {}),
        ...(deliveryHandoff ? { deliveryHandoff } : {}),
        isBuyNow,
        itemSummary,
        submitToken: buildSubmitToken(),
      });
      if (!snapshotSaved) {
        throw new Error('Unable to safely save this checkout attempt. Try again.');
      }

      const request = buildCashfreePaymentRequest({
        customerId,
        customerName,
        customerPhone,
        customerEmail,
        paymentMode: 'COD',
        currency: 'INR',
        bill,
        location: confirmed,
        lines,
        isCartCheckout: !isBuyNow,
        extraInstructions,
        clientOrderId: clientOrderId.current,
        couponCode: liveCouponCode,
      });
      const result = await placeCashOnDeliveryOrder(request);

      if (result.status === 'Success') {
        if (isBuyNow) {
          clearBuyNow();
        } else {
          await completeServerOrder(result.orderId);
          clearPurchasedItems(lines.map((line) => ({ id: line.product.id, quantity: line.quantity })));
        }
        await clearPendingPayment(result.orderId);
        showToast('success', 'Cash on Delivery order placed.');
        replaceWithOrderDetails(result.orderId);
        return;
      }

      if (result.status === 'Unknown') {
        showToast('warning', 'Order status is unclear. Check My Orders before retrying.');
        router.replace({
          pathname: '/payment-pending',
          params: {
            orderId: result.orderId ?? clientOrderId.current,
            amount: String(bill.grandTotal),
            currency: 'INR',
            paymentMode: 'COD',
            auto: '1',
          },
        });
        return;
      }

      if (result.status === 'Failed') {
        await clearPendingPayment(clientOrderId.current);
      }

      setActionError({ title: 'Could not place order', body: result.message });
      showToast('error', result.message);
    } catch {
      setActionError({
        title: 'Order status is unclear',
        body: 'Check My Orders before retrying. Your cart has been kept.',
        actionLabel: 'View My Orders',
        onAction: () => router.replace('/orders'),
      });
      showToast('warning', 'Check My Orders before retrying this order.');
    } finally {
      setSubmitting(false);
      submitLock.current = false;
    }
  }, [
    addressLabel,
    addressLine,
    bill,
    clearBuyNow,
    clearPurchasedItems,
    complete,
    completeServerOrder,
    confirmed,
    customerEmail,
    customerId,
    customerName,
    customerPhone,
    deliveryCoordinates,
    deliveryHandoff,
    extraInstructions,
    isBuyNow,
    lines,
    liveCouponCode,
    missingCount,
    outOfStockCount,
    processingOnline,
    resumePendingCheckout,
    session,
    showToast,
    submitting,
  ]);

  const startOnlinePayment = useCallback(async () => {
    if (submitLock.current || submitting || processingOnline) return;
    if (LIVE_CASHFREE_CHECKOUT_BLOCKED) {
      setActionError({
        title: 'Online payments paused',
        body: LIVE_PAYMENT_BLOCKED_MESSAGE,
      });
      return;
    }
    if (lines.length === 0) {
      setActionError({
        title: 'Cart is empty',
        body: 'Add items from the shop before paying.',
        actionLabel: 'Browse shop',
        onAction: () => router.replace('/shop'),
      });
      return;
    }
    if (missingCount > 0 || outOfStockCount > 0) {
      setActionError({
        title: 'Review unavailable products',
        body: 'Remove products that are missing or out of stock before paying.',
      });
      return;
    }
    if (!complete) {
      setActionError({
        title: 'Address required',
        body: 'Add a complete delivery address with city and PIN before paying.',
        actionLabel: 'Add address',
        onAction: openAddressFlow,
      });
      return;
    }
    if (!customerPhone || customerPhone.replace(/\D/g, '').length < 10) {
      setActionError({
        title: 'Mobile required',
        body: 'Sign in with a valid Indian mobile number before starting Cashfree checkout.',
        actionLabel: 'Go to login',
        onAction: () => router.replace('/login'),
      });
      return;
    }
    if (bill.grandTotal <= 0) {
      setActionError({
        title: 'Invalid amount',
        body: 'Payable amount must be greater than zero.',
      });
      return;
    }
    submitLock.current = true;
    if (await resumePendingCheckout()) {
      submitLock.current = false;
      return;
    }
    routedRef.current = false;
    setSubmitting(true);
    setProcessingOnline(true);
    setActionError(null);

    try {
      if (!confirmed) {
        submitLock.current = false;
        setSubmitting(false);
        setProcessingOnline(false);
        openAddressFlow();
        return;
      }
      const currentProducts = await refreshCatalog();
      if (!currentProducts) {
        submitLock.current = false;
        setSubmitting(false);
        setProcessingOnline(false);
        setActionError({
          title: 'Could not refresh products',
          body: 'Reconnect to the product catalogue and try again so prices and availability can be checked.',
        });
        return;
      }
      const productsById = new Map(currentProducts.map((product) => [product.id, product]));
      const revalidatedLines = lines.flatMap((line) => {
        const product = productsById.get(line.product.id);
        return product ? [{ product, quantity: line.quantity }] : [];
      });
      if (revalidatedLines.length !== lines.length) {
        submitLock.current = false;
        setSubmitting(false);
        setProcessingOnline(false);
        setActionError({
          title: 'A product is no longer available',
          body: 'Review your cart and remove products that are no longer in the catalogue.',
        });
        return;
      }
      if (revalidatedLines.some(({ product }) => !isProductInStock(product))) {
        submitLock.current = false;
        setSubmitting(false);
        setProcessingOnline(false);
        setActionError({
          title: 'A product is out of stock',
          body: 'Review your cart and remove unavailable products before paying.',
        });
        return;
      }
      if (
        revalidatedLines.some(({ product, quantity }) => {
          const stock = resolveProductStock(product);
          return quantity > stock.max;
        })
      ) {
        submitLock.current = false;
        setSubmitting(false);
        setProcessingOnline(false);
        setActionError({
          title: 'Not enough stock',
          body: 'Reduce the quantity of products with limited stock and try again.',
        });
        return;
      }
      if (revalidatedLines.some((line, index) => line.product.price !== lines[index].product.price)) {
        submitLock.current = false;
        setSubmitting(false);
        setProcessingOnline(false);
        setActionError({
          title: 'Product prices changed',
          body: 'The latest prices are now shown. Review the updated total and try again.',
        });
        return;
      }
      const revalidatedBillLines = reviewCartLines(
        revalidatedLines.map((line) => ({
          id: line.product.id,
          product: line.product,
          quantity: line.quantity,
        })),
      ).billLines;
      const revalidatedProvisional = buildCheckoutBillForMode(revalidatedBillLines, {
        previewMode: UI_PREVIEW_MODE,
        discount: 0,
      });
      let revalidatedCouponOff = 0;
      let revalidatedCouponCode = liveCouponCode;
      if (UI_PREVIEW_MODE && previewCoupon) {
        revalidatedCouponOff = computeDemoCouponDiscount(
          previewCoupon,
          revalidatedProvisional.itemTotal,
        );
      } else if (!UI_PREVIEW_MODE && applied?.code) {
        const quoteResult = await previewCode(
          applied.code,
          revalidatedProvisional.itemTotal,
          buildCouponCartLines(revalidatedBillLines),
        );
        if (!quoteResult.ok) {
          showToast('warning', quoteResult.message);
          clearCoupon();
          revalidatedCouponCode = undefined;
          revalidatedCouponOff = 0;
        } else {
          applyQuote(quoteResult.quote);
          revalidatedCouponOff = quoteResult.quote.discountAmount;
          revalidatedCouponCode = quoteResult.quote.code;
        }
      }
      const revalidatedBill = buildCheckoutBillForMode(revalidatedBillLines, {
        previewMode: UI_PREVIEW_MODE,
        discount: revalidatedCouponOff,
      });
      const itemSummary = revalidatedLines.map((line) => ({
        id: line.product.id,
        name: line.product.name,
        quantity: line.quantity,
        unit: line.product.unit,
      }));
      const snapshotSaved = await savePendingPayment({
        orderId: clientOrderId.current,
        paymentMode: 'ONLINE',
        amount: revalidatedBill.grandTotal,
        currency: 'INR',
        createdAt: Date.now(),
        customerPhone,
        addressTitle: addressLabel,
        addressLine: addressLine ?? '',
        ...(deliveryCoordinates ? { deliveryCoordinates } : {}),
        ...(deliveryHandoff ? { deliveryHandoff } : {}),
        isBuyNow,
        itemSummary,
        submitToken: buildSubmitToken(),
      });
      if (!snapshotSaved) {
        throw new Error('Unable to safely save this checkout attempt. Try again.');
      }
      const created = await createCashfreePaymentOrder(
        buildCashfreePaymentRequest({
          customerId,
          customerName,
          customerPhone,
          customerEmail,
          paymentMode: 'ONLINE',
          currency: 'INR',
          bill: revalidatedBill,
          location: confirmed,
          lines: revalidatedLines,
          isCartCheckout: !isBuyNow,
          extraInstructions,
          clientOrderId: clientOrderId.current,
          couponCode: revalidatedCouponCode,
        }),
      );

      if (created.status === 'Pending') {
        activeOrderId.current = created.orderId;
        activePurchaseItems.current = {
          orderId: created.orderId,
          isBuyNow,
          items: itemSummary,
        };
        await savePendingPayment({
          orderId: created.orderId,
          paymentMode: 'ONLINE',
          amount: created.orderAmount,
          currency: created.currency,
          createdAt: Date.now(),
          customerPhone,
          addressTitle: addressLabel,
          addressLine: addressLine ?? '',
          ...(deliveryCoordinates ? { deliveryCoordinates } : {}),
          ...(deliveryHandoff ? { deliveryHandoff } : {}),
          isBuyNow,
          itemSummary,
          submitToken: buildSubmitToken(),
        });
        submitLock.current = false;
        setSubmitting(false);
        setProcessingOnline(false);
        showToast('warning', 'Payment order status is unclear. Checking with the server before any retry.');
        router.replace({
          pathname: '/payment-pending',
          params: {
            orderId: created.orderId,
            amount: String(created.orderAmount),
            currency: created.currency,
            auto: '1',
          },
        });
        return;
      }

      if (created.status !== 'Success') {
        if (created.status === 'Failed') {
          await clearPendingPayment(clientOrderId.current);
        }
        submitLock.current = false;
        setSubmitting(false);
        setProcessingOnline(false);
        setActionError({
          title: 'Could not start payment',
          body: created.message,
          actionLabel: 'Try again',
          onAction: () => setActionError(null),
        });
        return;
      }

      activeOrderId.current = created.orderId;
      activePurchaseItems.current = {
        orderId: created.orderId,
        isBuyNow,
        items: itemSummary,
      };
      await savePendingPayment({
        orderId: created.orderId,
        paymentSessionId: created.paymentSessionId,
        paymentMode: 'ONLINE',
        amount: created.orderAmount,
        currency: created.currency,
        createdAt: Date.now(),
        customerPhone,
        addressTitle: addressLabel,
        addressLine: addressLine ?? '',
        ...(deliveryCoordinates ? { deliveryCoordinates } : {}),
        ...(deliveryHandoff ? { deliveryHandoff } : {}),
        isBuyNow,
        itemSummary,
        submitToken: buildSubmitToken(),
      });

      if (isCashfreeNativeCheckoutAvailable()) {
        const started = startCashfreeNativeCheckout(
          { paymentSessionId: created.paymentSessionId, orderId: created.orderId },
          {
            onVerify: (orderId) => {
              void verifyAndRoute(orderId);
            },
            onError: (_message, orderId) => {
              void verifyAndRoute(orderId);
            },
          },
        );
        if (started.ok) {
          setSubmitting(false);
          nativeHandoffTimer.current = setTimeout(() => {
            nativeHandoffTimer.current = null;
            const pendingOrderId = activeOrderId.current;
            if (!pendingOrderId || routedRef.current) return;
            unbindCashfreeCheckoutCallbacks();
            submitLock.current = false;
            setProcessingOnline(false);
            showToast(
              'warning',
              'Checkout took too long to respond. Checking payment status before retrying.',
            );
            router.replace({
              pathname: '/payment-pending',
              params: {
                orderId: pendingOrderId,
                amount: String(created.orderAmount),
                currency: created.currency,
                auto: '1',
              },
            });
          }, 90000);
          return;
        }
      }

      submitLock.current = false;
      setSubmitting(false);
      setProcessingOnline(false);
      router.push({
        pathname: '/payment-checkout',
        params: {
          orderId: created.orderId,
          paymentSessionId: created.paymentSessionId,
          amount: String(created.orderAmount),
          currency: created.currency,
        },
      });
    } catch {
      submitLock.current = false;
      setSubmitting(false);
      setProcessingOnline(false);
      setActionError({
        title: 'Payment error',
        body: 'Something went wrong starting Cashfree checkout. No order was marked paid.',
      });
    }
  }, [
    addressLabel,
    addressLine,
    applied,
    applyQuote,
    bill,
    clearCoupon,
    complete,
    confirmed,
    customerEmail,
    customerId,
    customerName,
    customerPhone,
    deliveryCoordinates,
    deliveryHandoff,
    extraInstructions,
    isBuyNow,
    lines,
    liveCouponCode,
    missingCount,
    openAddressFlow,
    outOfStockCount,
    previewCode,
    previewCoupon,
    processingOnline,
    refreshCatalog,
    resumePendingCheckout,
    showToast,
    submitting,
    verifyAndRoute,
  ]);

  const submitCheckout = useCallback(() => {
    // Drop stale ERR_NETWORK cooldown from earlier API downtime before placing.
    clearApiNetworkCooldown();
    if (method.usesCashfree) {
      void startOnlinePayment();
      return;
    }
    if (method.id === 'cod') {
      void placeCodOrder();
      return;
    }
    setActionError({
      title: 'Payment method unavailable',
      body: 'Choose an available payment method.',
    });
  }, [method.id, method.usesCashfree, placeCodOrder, startOnlinePayment]);

  return {
    submitting,
    processingOnline,
    actionError,
    setActionError,
    submitCheckout,
    method,
  };
}
