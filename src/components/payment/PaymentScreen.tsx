import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  type AppStateStatus,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckoutPayFooter } from '@/components/checkout/CheckoutPayFooter';
import { CheckoutStepStrip } from '@/components/checkout/CheckoutStepStrip';
import {
  CHECKOUT_PAYMENT_METHODS,
  getCheckoutPaymentMethod,
  resolveCheckoutPaymentMethodId,
  type CheckoutPaymentMethodId,
} from '@/components/payment/checkoutPaymentMethods';
import { PaymentMethodSelectCard } from '@/components/payment/PaymentMethodSelectCard';
import { PaymentOrderSummary } from '@/components/payment/PaymentOrderSummary';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { SoftIcon } from '@/components/ui/SoftIcon';
import { useToast } from '@/components/ui/AppToast';
import {
  CASHFREE_IS_SANDBOX,
  LIVE_CASHFREE_CHECKOUT_BLOCKED,
  LIVE_PAYMENT_BLOCKED_MESSAGE,
} from '@/constants/cashfree';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii, shadow, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCatalog } from '@/context/CatalogContext';
import { useCustomerProfile } from '@/context/CustomerProfileContext';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useMockCart } from '@/context/MockCartContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { computeDemoCouponDiscount, demoCouponById, isCouponExpired } from '@/data/demoCoupons';
import { isProductInStock } from '@/data/resolveWishlistProducts';
import { useCheckoutLines } from '@/hooks/useResolvedCartLines';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { locationRoutes } from '@/navigation/locationRoutes';
import {
  isCashfreeNativeCheckoutAvailable,
  startCashfreeNativeCheckout,
  unbindCashfreeCheckoutCallbacks,
} from '@/services/cashfreeCheckout';
import { canUseDevelopmentHome } from '@/services/devOtp';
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
import { formatRupee } from '@/utils/cartBill';
import { isCompleteDeliveryLocation } from '@/utils/deliveryAddress';
import { deliveryCoordinatesOf } from '@/utils/deliveryCoordinates';
import { buildDeliveryHandoff } from '@/utils/deliveryHandoff';
import {
  buildCheckoutBillForMode,
  isVerifiedPaymentAmountAcceptable,
} from '@/utils/demoCheckoutBill';
import {
  buildVerifiedCashfreeOrder,
  finalizeVerifiedCashfreeOrderOnce,
} from '@/utils/finalizeVerifiedCashfreeOrder';

type ActionError = {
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
  const randomPart = Array.from({ length: 8 }, () => Math.floor(Math.random() * 16).toString(16)).join('').toUpperCase();
  return `A${timestamp}${randomPart}`;
}

export function PaymentScreen() {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, homeLayout.maxWidth);

  const { hydrated: authHydrated, session, devSession } = useAuthSession();
  const { profile } = useCustomerProfile();
  const { isBuyNow, clearBuyNow, clearPurchasedItems, completeServerOrder } = useMockCart();
  const { refresh: refreshCatalog } = useCatalog();
  const { known, missing } = useCheckoutLines();
  const { confirmed, beginLocationEdit } = useDeliveryLocation();
  const { couponId, recordVerifiedPaidOrder } = usePreviewSession();
  const params = useLocalSearchParams<{
    method?: string | string[];
    instructions?: string | string[];
    leaveAtDoor?: string | string[];
  }>();

  const checkoutNote = (Array.isArray(params.instructions) ? params.instructions[0] : params.instructions)?.trim() ?? '';
  const checkoutLeaveAtDoor =
    (Array.isArray(params.leaveAtDoor) ? params.leaveAtDoor[0] : params.leaveAtDoor) === '1';
  const extraDeliveryInstructions = useMemo(
    () =>
      [checkoutLeaveAtDoor ? 'Leave at door or gate' : '', checkoutNote]
        .filter((part) => part.length > 0)
        .join(' · '),
    [checkoutLeaveAtDoor, checkoutNote],
  );

  const initialMethod = useMemo(() => {
    // Prefer COD when the route omits a method — online depends on Cashfree being enabled server-side.
    return resolveCheckoutPaymentMethodId(params.method, 'cod');
  }, [params.method]);
  const [methodId, setMethodId] = useState<CheckoutPaymentMethodId>(initialMethod);
  const [seenInitialMethod, setSeenInitialMethod] = useState(initialMethod);
  if (initialMethod !== seenInitialMethod) {
    setSeenInitialMethod(initialMethod);
    setMethodId(initialMethod);
  }
  const [billExpanded, setBillExpanded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [processingOnline, setProcessingOnline] = useState(false);
  const [actionError, setActionError] = useState<ActionError | null>(null);
  const submitLock = useRef(false);
  const clientOrderId = useRef(buildClientOrderId());
  const nativeHandoffTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeOrderId = useRef<string | null>(null);
  const activePurchaseItems = useRef<{
    orderId: string;
    isBuyNow: boolean;
    items: { id: string; name: string; quantity: number; unit?: string }[];
  } | null>(null);
  /** Native callback and AppState resume can both fire — only route once per attempt. */
  const routedRef = useRef(false);
  const deliveryCoordinates = deliveryCoordinatesOf(confirmed);
  const deliveryHandoff = useMemo(() => {
    const base = buildDeliveryHandoff(confirmed);
    if (!base) {
      return undefined;
    }
    const mergedInstructions = [base.instructions, extraDeliveryInstructions]
      .filter((part, index, list): part is string => Boolean(part && part.length > 0 && list.indexOf(part) === index))
      .join(' · ');
    return mergedInstructions ? { ...base, instructions: mergedInstructions } : base;
  }, [confirmed, extraDeliveryInstructions]);

  const inStockKnown = useMemo(
    () => known.filter((line) => isProductInStock(line.product)),
    [known],
  );
  const outOfStockCount = known.length - inStockKnown.length;
  const lines = useMemo(
    () => inStockKnown.map((line) => ({ product: line.product, quantity: line.quantity })),
    [inStockKnown],
  );

  const foundCoupon = UI_PREVIEW_MODE ? demoCouponById(couponId) : undefined;
  const coupon = foundCoupon && !isCouponExpired(foundCoupon) ? foundCoupon : undefined;
  const provisional = buildCheckoutBillForMode(lines, { previewMode: UI_PREVIEW_MODE, discount: 0 });
  const couponOff = coupon ? computeDemoCouponDiscount(coupon, provisional.itemTotal) : 0;
  const bill = buildCheckoutBillForMode(lines, { previewMode: UI_PREVIEW_MODE, discount: couponOff });
  const availableMethods = CHECKOUT_PAYMENT_METHODS;
  const method = getCheckoutPaymentMethod(methodId);

  const complete = isCompleteDeliveryLocation(confirmed);
  const addressLine = complete && confirmed ? formatDeliveryAddress(confirmed) : null;
  const addressLabel = confirmed?.label?.trim()
    ? `Delivery to ${confirmed.label}`
    : 'Delivery address';

  const customerPhone =
    profile?.mobile?.trim() || session?.mobile?.trim() || devSession?.mobile?.trim() || '';
  const customerName =
    profile?.name?.trim() || session?.name?.trim() || 'Mayapur Bazaar Customer';
  const customerEmail = profile?.email?.trim() || '';
  const customerId = session?.customerId?.trim() || customerPhone;

  const openAddressFlow = useCallback(() => {
    beginLocationEdit('change', { returnTo: '/payment' });
    router.push(locationRoutes.search);
  }, [beginLocationEdit]);

  const resumePendingCheckout = useCallback(async () => {
    try {
      await activateDevicePendingPaymentStore();
      const pending = await loadPendingPayment();
      if (!pending) return false;
      if (pending.customerPhone.replace(/\D/g, '').slice(-10) !== customerPhone.replace(/\D/g, '').slice(-10)) {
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

  const selectMethod = useCallback((id: CheckoutPaymentMethodId) => {
    setMethodId(id);
    setActionError(null);
    router.setParams({ method: id });
  }, []);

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
            items: purchasedOrder?.items ?? lines.map((line) => ({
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
      if (routedRef.current) {
        return;
      }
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
    if (missing.length > 0 || outOfStockCount > 0) {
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
        extraInstructions: extraDeliveryInstructions,
        clientOrderId: clientOrderId.current,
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
        router.replace({ pathname: '/order/[id]', params: { id: result.orderId } });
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
    addressLabel, addressLine, bill, clearBuyNow, clearPurchasedItems, complete, completeServerOrder, confirmed,
    customerEmail, customerId, customerName, customerPhone, extraDeliveryInstructions,
    deliveryCoordinates, deliveryHandoff, isBuyNow, lines, missing.length, outOfStockCount,
    processingOnline, resumePendingCheckout, session, showToast, submitting,
  ]);

  const startOnlinePayment = useCallback(async () => {
    if (submitLock.current || submitting || processingOnline) {
      return;
    }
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
    if (missing.length > 0 || outOfStockCount > 0) {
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
      if (revalidatedLines.some(({ product, quantity }) =>
        product.stockQuantity !== undefined && quantity > product.stockQuantity,
      )) {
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
      const revalidatedBillLines = revalidatedLines.map((line) => ({
        product: line.product,
        quantity: line.quantity,
      }));
      const revalidatedProvisional = buildCheckoutBillForMode(revalidatedBillLines, {
        previewMode: UI_PREVIEW_MODE,
        discount: 0,
      });
      const revalidatedCouponOff = coupon
        ? computeDemoCouponDiscount(coupon, revalidatedProvisional.itemTotal)
        : 0;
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
          extraInstructions: extraDeliveryInstructions,
          clientOrderId: clientOrderId.current,
        }),
      );

      if (created.status === 'Pending') {
        activeOrderId.current = created.orderId;
        activePurchaseItems.current = {
          orderId: created.orderId,
          isBuyNow,
          items: revalidatedLines.map((line) => ({
            id: line.product.id,
            name: line.product.name,
            quantity: line.quantity,
            unit: line.product.unit,
          })),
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
        items: revalidatedLines.map((line) => ({
          id: line.product.id,
          name: line.product.name,
          quantity: line.quantity,
          unit: line.product.unit,
        })),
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

      // Native Cashfree PG SDK first (dev/release builds). Callbacks only trigger server
      // verification — the order is never marked paid from the client callback alone.
      if (isCashfreeNativeCheckoutAvailable()) {
        const started = startCashfreeNativeCheckout(
          { paymentSessionId: created.paymentSessionId, orderId: created.orderId },
          {
            onVerify: (orderId) => {
              void verifyAndRoute(orderId);
            },
            onError: (_message, orderId) => {
              // Cancelled / failed in the SDK: VerifyPayment decides the real outcome.
              void verifyAndRoute(orderId);
            },
          },
        );
        if (started.ok) {
          // Stay locked in "processing" so tapping again cannot start a duplicate Cashfree order.
          setSubmitting(false);
          nativeHandoffTimer.current = setTimeout(() => {
            nativeHandoffTimer.current = null;
            const pendingOrderId = activeOrderId.current;
            if (!pendingOrderId || routedRef.current) return;
            unbindCashfreeCheckoutCallbacks();
            submitLock.current = false;
            setProcessingOnline(false);
            showToast('warning', 'Checkout took too long to respond. Checking payment status before retrying.');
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

      // Fallback: official Cashfree session checkout in a WebView (Expo Go, web, or SDK start failure).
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
    bill,
    complete,
    confirmed,
    coupon,
    customerEmail,
    customerId,
    customerName,
    customerPhone,
    deliveryCoordinates,
    deliveryHandoff,
    extraDeliveryInstructions,
    isBuyNow,
    lines,
    missing,
    openAddressFlow,
    outOfStockCount,
    processingOnline,
    refreshCatalog,
    resumePendingCheckout,
    showToast,
    submitting,
    verifyAndRoute,
  ]);

  const onPrimaryAction = useCallback(() => {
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

  if (authHydrated && focused && !session && !canUseDevelopmentHome(devSession)) {
    return <Redirect href="/login" />;
  }

  const ctaLabel = !complete
    ? 'Add address to continue'
    : method.usesCashfree
      ? LIVE_CASHFREE_CHECKOUT_BLOCKED
        ? 'Payments Temporarily Disabled'
        : processingOnline
          ? 'Processing payment…'
          : 'Pay Securely'
        : 'Place COD Order';
  const footerEnabled =
    !submitting && !processingOnline && lines.length > 0 &&
    !(complete && method.usesCashfree && LIVE_CASHFREE_CHECKOUT_BLOCKED);

  const showEmptyCart = lines.length === 0;

  return (
    <View style={styles.screen}>
      <AppScreenHeader title="Payment" fallbackHref="/checkout" />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        {showEmptyCart ? (
          <View style={styles.empty}>
            <SoftIcon name="basket" size={56} />
            <Text style={styles.emptyTitle}>Nothing to pay for</Text>
            <Text style={styles.emptyCopy}>Your cart is empty. Add items, then return through checkout.</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Browse the shop"
              onPress={() => router.replace('/shop')}
              style={({ pressed }) => [styles.emptyButton, pressed && styles.pressed]}>
              <Text style={styles.emptyButtonLabel}>Browse shop</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[styles.content, { width: contentWidth, paddingBottom: 24 }]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              <CheckoutStepStrip active="payment" />

              {UI_PREVIEW_MODE ? (
                <DemoBanner message="Preview checkout. Online payment uses the configured Cashfree integration." />
              ) : LIVE_CASHFREE_CHECKOUT_BLOCKED ? (
                <View style={styles.liveBanner} accessibilityRole="alert">
                  <AppIcon name="lock" color={colors.danger} size={16} />
                  <Text style={styles.liveBannerText}>{LIVE_PAYMENT_BLOCKED_MESSAGE}</Text>
                </View>
              ) : (
                <View style={styles.liveBanner}>
                  <AppIcon name="lock" color={colors.primaryInk} size={16} />
                  <Text style={styles.liveBannerText}>
                    Secured by Cashfree ({CASHFREE_IS_SANDBOX ? 'sandbox' : 'live'}). Orders confirm only after
                    server verification.
                  </Text>
                </View>
              )}

              <PaymentOrderSummary
                addressLabel={addressLabel}
                addressLine={addressLine}
                customerName={customerName}
                customerPhone={customerPhone || null}
                itemCount={bill.itemCount}
                bill={bill}
                expanded={billExpanded}
                onToggleExpand={() => setBillExpanded((value) => !value)}
                onChangeAddress={openAddressFlow}
              />

              {!complete ? (
                <View style={styles.alert}>
                  <AppIcon name="info" color={colors.danger} size={18} />
                  <View style={styles.alertCopy}>
                    <Text style={styles.alertTitle}>Delivery address needed</Text>
                    <Text style={styles.alertBody}>
                      A house-level address with city and PIN is required before you can place an order.
                    </Text>
                    <Pressable accessibilityRole="button" onPress={openAddressFlow}>
                      <Text style={styles.alertLink}>Add delivery address</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}

              {outOfStockCount > 0 ? (
                <View style={styles.alert}>
                  <AppIcon name="info" color={colors.danger} size={18} />
                  <View style={styles.alertCopy}>
                    <Text style={styles.alertTitle}>Out-of-stock items excluded</Text>
                    <Text style={styles.alertBody}>
                      {outOfStockCount} {outOfStockCount === 1 ? 'item is' : 'items are'} out of stock and removed from
                      this payable total.
                    </Text>
                  </View>
                </View>
              ) : null}

              <View style={styles.card}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionIcon}>
                    <AppIcon name="card" color={colors.primaryInk} size={18} />
                  </View>
                  <View style={styles.sectionCopy}>
                    <Text style={styles.sectionTitle}>Choose how to pay</Text>
                    <Text style={styles.sectionSub}>
                      Pay on delivery or use UPI, cards, and net banking via Cashfree
                    </Text>
                  </View>
                </View>
                <View style={styles.methodList}>
                  {availableMethods.map((option) => (
                    <PaymentMethodSelectCard
                      key={option.id}
                      method={option}
                      selected={option.id === methodId}
                      onSelect={() => selectMethod(option.id)}
                    />
                  ))}
                </View>
              </View>

              <View style={styles.card}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionIcon}>
                    <AppIcon name="shield" color={colors.primaryInk} size={18} />
                  </View>
                  <View style={styles.sectionCopy}>
                    <Text style={styles.detailTitle}>
                      {method.id === 'cod' ? 'Pay on delivery' : 'Secure online checkout'}
                    </Text>
                    <Text style={styles.detailBody}>
                      {method.id === 'cod'
                        ? 'Your order is confirmed after the store accepts it. Pay the delivery partner when it arrives.'
                        : 'We open Cashfree checkout, then confirm only after Mayapur Bazaar servers verify payment.'}
                    </Text>
                  </View>
                </View>
              </View>

              {actionError ? (
                <View style={styles.errorCard} accessibilityRole="alert">
                  <Text style={styles.errorTitle}>{actionError.title}</Text>
                  <Text style={styles.errorBody}>{actionError.body}</Text>
                  {actionError.actionLabel && actionError.onAction ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={actionError.onAction}
                      style={({ pressed }) => [styles.errorAction, pressed && styles.pressed]}>
                      <Text style={styles.errorActionLabel}>{actionError.actionLabel}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>

            <CheckoutPayFooter
              amountLabel={formatRupee(bill.grandTotal)}
              buttonLabel={ctaLabel}
              accessibilityLabel={`${ctaLabel} · ${formatRupee(bill.grandTotal)}`}
              disabled={!footerEnabled}
              loading={submitting}
              showArrow={complete && !processingOnline}
              bottomInset={insets.bottom}
              onPress={() => {
                if (!complete) {
                  openAddressFlow();
                  return;
                }
                onPrimaryAction();
              }}
            />
          </>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmBackground,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    paddingHorizontal: homeLayout.gutter,
    paddingTop: space.sm,
    gap: 10,
  },
  liveBanner: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: colors.softYellow,
    borderRadius: radii.md,
    padding: 12,
  },
  liveBannerText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 14,
    gap: 10,
    ...shadow.soft,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.iconBadge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  sectionSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  methodList: {
    gap: 10,
  },
  detailTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  detailBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  alert: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.dangerSoft,
  },
  alertCopy: {
    flex: 1,
    gap: 4,
  },
  alertTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.danger,
  },
  alertBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  alertLink: {
    marginTop: 2,
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.primaryInk,
  },
  errorCard: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 14,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#FECACA',
  },
  errorTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.danger,
  },
  errorBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  errorAction: {
    alignSelf: 'flex-start',
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorActionLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primaryInk,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyTitle: {
    marginTop: 8,
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.text,
  },
  emptyCopy: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  pressed: {
    opacity: 0.75,
  },
});
