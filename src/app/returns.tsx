import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountScreenShell } from '@/components/account/AccountScreenShell';
import { CatalogImage } from '@/components/home/CatalogImage';
import { OrderReturnRefundModal } from '@/components/orders/OrderReturnRefundModal';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon } from '@/components/ui/AppIcon';
import { useToast } from '@/components/ui/AppToast';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import {
  cancelReturnRequest,
  createReturnRequest,
  fetchEligibleOrders,
  fetchOrderReturnItems,
  fetchReturnDetail,
  fetchReturnHistory,
  fetchReturnReasons,
  stageReturnAttachment,
  type EligibleOrderSummary,
  type ReturnDetail,
  type ReturnReasonOption,
  type ReturnSummary,
  type ReturnableLine,
} from '@/services/returnsApi';
import { colors, fonts, radii, shadow, space } from '@/constants/theme';
import { useCatalogActions } from '@/context/CatalogContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { canReturnOrderStatus } from '@/data/orderReturnReasons';
import { accountRoutes, complaintDetailsHref, complaintNewHref } from '@/navigation/accountRoutes';
import { profileRoutes } from '@/navigation/profileRoutes';
import type { SimulatedOrder } from '@/types/order';
import { formatRupee } from '@/utils/cartBill';
import { orderItemCount, orderStatusLabel } from '@/utils/orderListing';

const PREVIEW_POLICY_POINTS = [
  'Returns apply to delivered preview orders only on this device.',
  'Product photos are required so the refund team can review the item condition.',
  'Refund timing depends on a future payments API — nothing is paid out here.',
  'Duplicate return requests for the same order are blocked.',
] as const;

const LIVE_POLICY_POINTS = [
  'Return requests apply to delivered orders within the store return window.',
  'Upload clear product photos when the store policy requires them.',
  'Approved refunds show status and reference when payout is processed.',
  'You can cancel while every line is still waiting for review.',
] as const;

const TRACK_STEPS = ['Requested', 'Under Review', 'Approved', 'Refunded'] as const;

const formatIst = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });
  } catch {
    return iso;
  }
};

export default function ReturnsRefundsScreen() {
  const { openReturn } = useLocalSearchParams<{ openReturn?: string }>();
  const { showToast } = useToast();
  const { orders, requestReturn } = usePreviewSession();
  const [returnOrderId, setReturnOrderId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingLive, setLoadingLive] = useState(!UI_PREVIEW_MODE);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveHistory, setLiveHistory] = useState<ReturnSummary[]>([]);
  const [liveEligible, setLiveEligible] = useState<EligibleOrderSummary[]>([]);
  const [liveReturnLines, setLiveReturnLines] = useState<ReturnableLine[]>([]);
  const [liveReasons, setLiveReasons] = useState<ReturnReasonOption[]>([]);
  const [liveDetail, setLiveDetail] = useState<ReturnDetail | null>(null);
  const [policySummary, setPolicySummary] = useState<string | null>(null);

  const loadLive = useCallback(async () => {
    if (UI_PREVIEW_MODE) return;
    setLoadingLive(true);
    setLiveError(null);
    try {
      const [history, eligibleOrders, reasons] = await Promise.all([
        fetchReturnHistory(1),
        fetchEligibleOrders(),
        fetchReturnReasons(),
      ]);
      setLiveHistory(history.items.filter((item) => item.status !== 'cancelled'));
      setLiveEligible(eligibleOrders);
      setLiveReasons(reasons);
    } catch (error) {
      setLiveError(error instanceof Error ? error.message : 'Could not load returns.');
    } finally {
      setLoadingLive(false);
    }
  }, []);

  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  useEffect(() => {
    const target = typeof openReturn === 'string' ? openReturn.trim() : '';
    if (UI_PREVIEW_MODE || !target) return;
    void fetchReturnDetail(target)
      .then((detail) => {
        if (detail) setLiveDetail(detail);
      })
      .catch(() => undefined);
  }, [openReturn]);

  useEffect(() => {
    if (UI_PREVIEW_MODE || !returnOrderId) {
      setLiveReturnLines([]);
      setPolicySummary(null);
      return;
    }
    void fetchOrderReturnItems(returnOrderId)
      .then((result) => {
        setLiveReturnLines(result.items);
        setPolicySummary(result.eligibility.policySummary ?? null);
        if (!result.eligibility.eligible) {
          showToast('error', result.eligibility.message);
          setReturnOrderId(null);
        }
      })
      .catch((error) => {
        showToast('error', error instanceof Error ? error.message : 'Could not load order items.');
        setReturnOrderId(null);
      });
  }, [returnOrderId, showToast]);

  const requested = useMemo(
    () => (UI_PREVIEW_MODE ? orders.filter((order) => order.returnRequested) : liveHistory),
    [orders, liveHistory],
  );
  const eligible = useMemo(
    () =>
      UI_PREVIEW_MODE
        ? orders.filter((order) => canReturnOrderStatus(order.status, order.returnRequested))
        : liveEligible,
    [orders, liveEligible],
  );

  const activeReturn =
    UI_PREVIEW_MODE && returnOrderId ? orders.find((order) => order.id === returnOrderId) : null;
  const policyPoints = UI_PREVIEW_MODE ? PREVIEW_POLICY_POINTS : LIVE_POLICY_POINTS;

  return (
    <AccountScreenShell title="Returns & Refunds" fallbackHref={profileRoutes.profile}>
      {UI_PREVIEW_MODE ? (
        <DemoBanner message="Demo returns only — requests stay on this device and never trigger a bank refund." />
      ) : null}

      <LinearGradient
        colors={['#FFF7CC', '#FFE566', '#FACC15']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}>
        <View style={styles.heroIcon}>
          <AppIcon name="returns" color={colors.text} size={22} />
        </View>
        <Text style={styles.heroTitle}>Need a return?</Text>
        <Text style={styles.heroBody}>
          {UI_PREVIEW_MODE
            ? 'Pick products, share clear photos, and submit a refund review — all in a few taps.'
            : policySummary ?? 'Review your return requests, eligible delivered orders, and store refund guidelines.'}
        </Text>
        <View style={styles.heroStats}>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatValue}>{eligible.length}</Text>
            <Text style={styles.heroStatLabel}>Eligible</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStat}>
            <Text style={styles.heroStatValue}>{requested.length}</Text>
            <Text style={styles.heroStatLabel}>Requested</Text>
          </View>
        </View>
      </LinearGradient>

      {!UI_PREVIEW_MODE && loadingLive ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.primaryInk} />
          <Text style={styles.emptyBody}>Loading your return requests…</Text>
        </View>
      ) : null}
      {!UI_PREVIEW_MODE && liveError ? (
        <View style={styles.inlineNotice}>
          <Text style={styles.emptyBody}>{liveError}</Text>
          <Pressable onPress={() => void loadLive()} style={({ pressed }) => [styles.ordersBtn, pressed && styles.pressed]}>
            <Text style={styles.ordersBtnLabel}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Your return requests</Text>
        {requested.length === 0 ? (
          <View style={styles.emptyCard} testID="returns-empty">
            <View style={styles.emptyIcon}>
              <AppIcon name="box" color={colors.primaryInk} size={26} />
            </View>
            <Text style={styles.emptyTitle}>No returns yet</Text>
            <Text style={styles.emptyBody}>
              {UI_PREVIEW_MODE
                ? 'Delivered orders with product photos will appear here after you request a return.'
                : 'Submitted return requests will appear here with status updates from the store.'}
            </Text>
          </View>
        ) : UI_PREVIEW_MODE ? (
          requested.map((order) => <ReturnRequestCard key={(order as SimulatedOrder).id} order={order as SimulatedOrder} />)
        ) : (
          (requested as ReturnSummary[]).map((row) => (
            <LiveReturnRequestCard
              key={row.returnNumber}
              summary={row}
              detail={liveDetail?.returnNumber === row.returnNumber ? liveDetail : null}
              onOpen={() => {
                void fetchReturnDetail(row.returnNumber)
                  .then(setLiveDetail)
                  .catch(() => showToast('error', 'Could not load return details.'));
              }}
              onCancel={
                row.canCancel
                  ? () => {
                      void cancelReturnRequest(row.returnNumber)
                        .then(() => {
                          showToast('success', 'Return request cancelled.');
                          void loadLive();
                        })
                        .catch((error) =>
                          showToast('error', error instanceof Error ? error.message : 'Could not cancel.'),
                        );
                    }
                  : undefined
              }
            />
          ))
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Eligible for return</Text>
        {eligible.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyBody}>
              {UI_PREVIEW_MODE
                ? 'No delivered preview orders are eligible right now.'
                : 'No delivered orders are eligible for a return right now. Check My Orders or your return window.'}
            </Text>
            {!UI_PREVIEW_MODE ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open My Orders"
                onPress={() => router.push('/orders')}
                style={({ pressed }) => [styles.ordersBtn, pressed && styles.pressed]}>
                <Text style={styles.ordersBtnLabel}>View My Orders</Text>
              </Pressable>
            ) : null}
          </View>
        ) : UI_PREVIEW_MODE ? (
          (eligible as SimulatedOrder[]).map((order) => (
            <Pressable
              key={order.id}
              accessibilityRole="button"
              accessibilityLabel={`Request return for order ${order.id}`}
              onPress={() => setReturnOrderId(order.id)}
              style={({ pressed }) => [styles.eligibleCard, pressed && styles.pressed]}
              testID={`returns-eligible-${order.id}`}>
              <ProductThumbStack order={order} />
              <View style={styles.eligibleCopy}>
                <Text style={styles.orderId}>#{order.id}</Text>
                <Text style={styles.meta}>
                  {orderStatusLabel[order.status]} · {orderItemCount(order)} items · {formatRupee(order.total)}
                </Text>
                <Text style={styles.eligibleHint}>Photos required for refund review</Text>
              </View>
              <View style={styles.requestPill}>
                <Text style={styles.requestPillLabel}>Return</Text>
                <AppIcon name="chevron" color={colors.primaryInk} size={16} />
              </View>
            </Pressable>
          ))
        ) : (
          (eligible as EligibleOrderSummary[]).map((order) => (
            <Pressable
              key={order.orderId}
              accessibilityRole="button"
              accessibilityLabel={`Request return for order ${order.orderId}`}
              onPress={() => setReturnOrderId(order.orderId)}
              style={({ pressed }) => [styles.eligibleCard, pressed && styles.pressed]}
              testID={`returns-eligible-${order.orderId}`}>
              <View style={styles.eligibleIcon}>
                <AppIcon name="box" color={colors.primaryInk} size={22} />
              </View>
              <View style={styles.eligibleCopy}>
                <Text style={styles.orderId}>#{order.orderId}</Text>
                <Text style={styles.meta}>
                  {order.returnableLineCount} returnable line{order.returnableLineCount === 1 ? '' : 's'}
                </Text>
                <Text style={styles.eligibleHint}>Tap to choose items and photos</Text>
              </View>
              <View style={styles.requestPill}>
                <Text style={styles.requestPillLabel}>Return</Text>
                <AppIcon name="chevron" color={colors.primaryInk} size={16} />
              </View>
            </Pressable>
          ))
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>How refunds work</Text>
        <View style={styles.policyCard}>
          {policyPoints.map((point) => (
            <View key={point} style={styles.policyRow}>
              <View style={styles.policyCheck}>
                <AppIcon name="check" color={colors.text} size={12} />
              </View>
              <Text style={styles.policyText}>{point}</Text>
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open help FAQs"
            onPress={() => router.push(accountRoutes.help)}
            style={({ pressed }) => [styles.faqLink, pressed && styles.pressed]}>
            <Text style={styles.faqLinkLabel}>Browse Help FAQs</Text>
            <AppIcon name="chevron" color={colors.primaryInk} size={18} />
          </Pressable>
        </View>
      </View>

      {UI_PREVIEW_MODE && activeReturn ? (
        <OrderReturnRefundModal
          visible
          orderId={activeReturn.id}
          items={activeReturn.items}
          submitting={submitting}
          onClose={() => {
            if (!submitting) {
              setReturnOrderId(null);
            }
          }}
          onConfirm={(payload) => {
            setSubmitting(true);
            const ok = requestReturn(activeReturn.id, payload);
            setSubmitting(false);
            setReturnOrderId(null);
            if (ok) {
              showToast('success', 'Return request saved with product photos.');
            } else {
              showToast('error', 'A return cannot be requested for this order.');
            }
          }}
        />
      ) : null}
      {!UI_PREVIEW_MODE && returnOrderId && liveReturnLines.length > 0 ? (
        <OrderReturnRefundModal
          visible
          orderId={returnOrderId}
          items={[]}
          returnLines={liveReturnLines}
          reasons={liveReasons}
          submitting={submitting}
          onClose={() => {
            if (!submitting) setReturnOrderId(null);
          }}
          onConfirm={(payload) => {
            void (async () => {
              setSubmitting(true);
              try {
                const attachmentIds: number[] = [];
                for (const uri of payload.photoUris) {
                  const uploaded = await stageReturnAttachment(returnOrderId, uri);
                  if (!uploaded.ok) throw new Error(uploaded.message);
                  attachmentIds.push(uploaded.attachmentId);
                }
                const detail = await createReturnRequest({
                  orderId: returnOrderId,
                  lines: payload.lines,
                  reasonSlugs: payload.reasonSlugs,
                  attachmentIds,
                });
                showToast('success', `Return ${detail.returnNumber} submitted.`);
                setReturnOrderId(null);
                void loadLive();
              } catch (error) {
                showToast('error', error instanceof Error ? error.message : 'Could not submit return.');
              } finally {
                setSubmitting(false);
              }
            })();
          }}
        />
      ) : null}
    </AccountScreenShell>
  );
}

function ProductThumbStack({ order }: { order: SimulatedOrder }) {
  const { findProduct } = useCatalogActions();
  const preview = order.items.slice(0, 3);
  const extra = Math.max(0, order.items.length - preview.length);
  return (
    <View style={styles.thumbs}>
      {preview.map((item, index) => {
        const product = findProduct(item.id);
        return (
          <View key={`${item.id}-${index}`} style={[styles.thumb, index > 0 ? styles.thumbOverlap : null]}>
            {product ? (
              <CatalogImage source={product.image} style={styles.thumbImage} contentFit="contain" framed inset={3} />
            ) : (
              <AppIcon name="bag" color={colors.primaryInk} size={14} />
            )}
          </View>
        );
      })}
      {extra > 0 ? (
        <View style={[styles.thumb, styles.thumbMore, styles.thumbOverlap]}>
          <Text style={styles.thumbMoreLabel}>+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

function LiveReturnRequestCard({
  summary,
  detail,
  onOpen,
  onCancel,
}: {
  summary: ReturnSummary;
  detail: ReturnDetail | null;
  onOpen: () => void;
  onCancel?: () => void;
}) {
  const statusLabel = summary.status.replace(/_/g, ' ');
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [styles.statusCard, pressed && styles.pressed]}>
      <View style={styles.statusHead}>
        <Text style={styles.orderId}>{summary.returnNumber}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeLabel}>{statusLabel}</Text>
        </View>
      </View>
      <Text style={styles.meta}>
        Order #{summary.orderId} · {summary.lineCount} line{summary.lineCount === 1 ? '' : 's'} ·{' '}
        {formatRupee(summary.indicativeSubtotal)}
      </Text>
      {detail ? (
        <View style={styles.track}>
          {detail.pickupStatus ? (
            <Text style={styles.progressNote}>
              Pickup: {detail.pickupStatus.replace(/_/g, ' ')}
              {detail.pickupScheduledAtUtc ? ` · ${formatIst(detail.pickupScheduledAtUtc)}` : ''}
            </Text>
          ) : null}
          {detail.inspectionStatus ? (
            <Text style={styles.progressNote}>Inspection: {detail.inspectionStatus.replace(/_/g, ' ')}</Text>
          ) : null}
          {detail.erpPostingStatus ? (
            <Text style={styles.progressNote}>ERP: {detail.erpPostingStatus.replace(/_/g, ' ')}</Text>
          ) : null}
          {detail.refundStatus ? (
            <Text style={styles.progressNote}>
              Refund: {detail.refundStatus.replace(/_/g, ' ')}
              {detail.refundAmountApproved != null ? ` · ${formatRupee(detail.refundAmountApproved)}` : ''}
            </Text>
          ) : null}
          {(detail.refunds ?? []).map((r) => (
            <Text key={r.refundNumber} style={styles.progressNote}>
              {r.channel.toUpperCase()} refund {r.status.replace(/_/g, ' ')} · {formatRupee(r.amount)}
              {r.transactionReference ? ` · ref ${r.transactionReference}` : ''}
            </Text>
          ))}
          {detail.lines.map((line) => {
            const lineStatus = (line.lineStatus ?? 'pending').replace(/_/g, ' ');
            const qty =
              line.lineStatus === 'approved' || line.lineStatus === 'partially_approved'
                ? ` · approved ${line.qtyApproved ?? 0}/${line.qtyRequested}`
                : '';
            return (
              <Text key={`${line.orderItemRowId}-${line.productId}`} style={styles.progressNote}>
                {line.productName}: {lineStatus}
                {qty}
                {line.customerVisibleReason ? ` — ${line.customerVisibleReason}` : ''}
              </Text>
            );
          })}
          {detail.statusHistory.slice(-4).map((step) => (
            <Text key={`${step.createdAtUtc}-${step.status}-${step.note ?? ''}`} style={styles.progressNote}>
              {step.status.replace(/_/g, ' ')}
              {step.note ? ` — ${step.note}` : ''} · {formatIst(step.createdAtUtc)}
            </Text>
          ))}
          {(detail.supportTickets ?? []).length > 0 ? (
            <View style={styles.helpBlock}>
              <Text style={styles.helpTitle}>Related support</Text>
              {detail.supportTickets!.map((ticket) => (
                <Pressable
                  key={ticket.ticketNumber}
                  accessibilityRole="button"
                  onPress={(event) => {
                    event.stopPropagation();
                    router.push(complaintDetailsHref(ticket.ticketNumber));
                  }}
                  style={({ pressed }) => [styles.helpLink, pressed && styles.pressed]}>
                  <Text style={styles.helpLinkLabel}>
                    {ticket.ticketNumber} · {ticket.status.replace(/_/g, ' ')}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Get help with this return"
            onPress={(event) => {
              event.stopPropagation();
              router.push(
                complaintNewHref({
                  orderId: summary.orderId,
                  returnNumber: summary.returnNumber,
                  category: 'return_refund',
                  subject: `Return ${summary.returnNumber}`,
                }),
              );
            }}
            style={({ pressed }) => [styles.viewOrder, pressed && styles.pressed]}>
            <Text style={styles.viewOrderLabel}>Get help with this return</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.progressNote}>Tap for line outcomes and progress</Text>
      )}
      {onCancel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel return request"
          onPress={(event) => {
            event.stopPropagation();
            onCancel();
          }}
          style={({ pressed }) => [styles.viewOrder, pressed && styles.pressed]}>
          <Text style={styles.viewOrderLabel}>Cancel request</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function ReturnRequestCard({ order }: { order: SimulatedOrder }) {
  const { findProduct } = useCatalogActions();
  const returnedItems = order.items.filter((item) =>
    order.returnItemIds?.length ? order.returnItemIds.includes(item.id) : true,
  );
  const photos = order.returnPhotoUris ?? [];

  return (
    <View style={styles.statusCard}>
      <View style={styles.statusHead}>
        <Text style={styles.orderId}>#{order.id}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeLabel}>Under Review</Text>
        </View>
      </View>

      <View style={styles.returnedProducts}>
        {returnedItems.slice(0, 4).map((item) => {
          const product = findProduct(item.id);
          return (
            <View key={`${order.id}-${item.id}`} style={styles.returnedRow}>
              <View style={styles.returnedThumb}>
                {product ? (
                  <CatalogImage source={product.image} style={styles.returnedThumbImage} contentFit="contain" framed inset={3} />
                ) : (
                  <AppIcon name="bag" color={colors.primaryInk} size={16} />
                )}
              </View>
              <View style={styles.returnedCopy}>
                <Text style={styles.returnedName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.meta}>
                  Qty {item.quantity}
                  {item.unit ? ` · ${item.unit}` : ''}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      {photos.length > 0 ? (
        <View style={styles.photoStrip}>
          {photos.map((uri) => (
            <Image key={uri} source={{ uri }} style={styles.photoThumb} contentFit="cover" />
          ))}
        </View>
      ) : null}

      <Text style={styles.meta}>
        {returnedItems.length} item{returnedItems.length === 1 ? '' : 's'} · {formatRupee(order.total)}
      </Text>
      <Text style={styles.progressNote}>
        Requested on this device. Approved / Refunded appear only when a live refunds API confirms them.
      </Text>

      <View style={styles.track}>
        {TRACK_STEPS.map((step, index) => (
          <View key={step} style={styles.trackStep}>
            <View style={[styles.dot, index <= 1 && styles.dotOn]} />
            <Text style={[styles.trackLabel, index <= 1 && styles.trackLabelOn]}>{step}</Text>
          </View>
        ))}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open order ${order.id}`}
        onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
        style={({ pressed }) => [styles.viewOrder, pressed && styles.pressed]}>
        <Text style={styles.viewOrderLabel}>View order</Text>
        <AppIcon name="chevron" color={colors.primaryInk} size={16} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radii.sheet,
    padding: space.lg,
    gap: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
    overflow: 'hidden',
    ...shadow.soft,
  },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 30,
    color: colors.text,
  },
  heroBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(17,24,39,0.72)',
  },
  heroStats: {
    marginTop: 8,
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderRadius: radii.md,
    paddingVertical: 12,
  },
  heroStat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  heroStatDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  heroStatValue: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text,
  },
  heroStatLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.textSecondary,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  loadingCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    padding: space.lg,
    alignItems: 'center',
    gap: 10,
    marginBottom: space.md,
    ...shadow.soft,
  },
  inlineNotice: {
    borderRadius: radii.md,
    backgroundColor: colors.white,
    padding: space.md,
    gap: 10,
    marginBottom: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  eligibleIcon: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.warmBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.lg,
    alignItems: 'center',
    gap: 8,
    ...shadow.soft,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  ordersBtn: {
    marginTop: 4,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ordersBtnLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  statusCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.md,
    gap: 10,
    ...shadow.soft,
  },
  statusHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  orderId: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  badge: {
    borderRadius: 999,
    backgroundColor: colors.softYellow,
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.primaryInk,
  },
  returnedProducts: {
    gap: 8,
  },
  returnedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  returnedThumb: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.softYellow,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  returnedThumbImage: {
    width: 44,
    height: 44,
  },
  returnedCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  returnedName: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  photoStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  photoThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: colors.softBackground,
  },
  meta: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  progressNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  track: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  trackStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  dotOn: {
    backgroundColor: colors.primaryDark,
  },
  trackLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.textSecondary,
  },
  trackLabelOn: {
    color: colors.primaryInk,
  },
  helpBlock: {
    marginTop: space.sm,
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 6,
  },
  helpTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  helpLink: {
    paddingVertical: 4,
  },
  helpLinkLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primaryInk,
  },
  viewOrder: {
    minHeight: 42,
    borderRadius: radii.md,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  viewOrderLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.primaryInk,
  },
  eligibleCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...shadow.soft,
  },
  eligibleCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  eligibleHint: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.primaryInk,
  },
  requestPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.softYellow,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  requestPillLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primaryInk,
  },
  thumbs: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.softYellow,
    borderWidth: 2,
    borderColor: colors.white,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbOverlap: {
    marginLeft: -10,
  },
  thumbImage: {
    width: 40,
    height: 40,
  },
  thumbMore: {
    backgroundColor: colors.ink,
  },
  thumbMoreLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.white,
  },
  policyCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.md,
    gap: 12,
    ...shadow.soft,
  },
  policyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  policyCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  policyText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  faqLink: {
    minHeight: 46,
    borderRadius: radii.md,
    backgroundColor: colors.softYellow,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  faqLinkLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  pressed: {
    opacity: 0.8,
  },
});
