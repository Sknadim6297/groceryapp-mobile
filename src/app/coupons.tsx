import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CouponDetailsSheet } from '@/components/coupons/CouponDetailsSheet';
import { CouponTicketCard } from '@/components/coupons/CouponTicketCard';
import { DemoBanner } from '@/components/preview/DemoBanner';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { useToast } from '@/components/ui/AppToast';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii } from '@/constants/theme';
import { useCoupon } from '@/context/CouponContext';
import { useMockCart } from '@/context/MockCartContext';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { DEMO_COUPONS, isCouponExpired } from '@/data/demoCoupons';
import { useCheckoutLines } from '@/hooks/useResolvedCartLines';
import {
  activateDeviceCouponCollectionStore,
  loadCollectedCouponIds,
  saveCollectedCouponIds,
} from '@/services/couponCollectionStore';
import { buildCouponCartLines, listLiveCoupons, type LiveCoupon } from '@/services/couponsApi';
import type { DemoCoupon } from '@/types/coupons';
import { reviewCartLines } from '@/utils/cartReview';
import { buildCheckoutBillForMode } from '@/utils/demoCheckoutBill';

type CouponFilter = 'available' | 'collected' | 'expired';

const FILTERS: { id: CouponFilter; label: string }[] = [
  { id: 'available', label: 'Available' },
  { id: 'collected', label: 'Collected' },
  { id: 'expired', label: 'Expired' },
];

export default function CouponsScreen() {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { couponId, setCouponId } = usePreviewSession();
  const { applied, applyQuote, clearCoupon, previewCode, toTicket } = useCoupon();
  const { isBuyNow } = useMockCart();
  const { known } = useCheckoutLines();

  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState<CouponFilter>('available');
  const [collectedIds, setCollectedIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<DemoCoupon | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [codeStatus, setCodeStatus] = useState<string | null>(null);
  const [liveCoupons, setLiveCoupons] = useState<LiveCoupon[]>([]);
  const [liveLoading, setLiveLoading] = useState(!UI_PREVIEW_MODE);
  const [applying, setApplying] = useState(false);

  const billLines = useMemo(() => reviewCartLines(known).billLines, [known]);
  const provisional = buildCheckoutBillForMode(billLines, { previewMode: UI_PREVIEW_MODE, discount: 0 });
  const cartLines = useMemo(() => buildCouponCartLines(billLines), [billLines]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!UI_PREVIEW_MODE) {
        setLiveLoading(true);
        try {
          const rows = await listLiveCoupons();
          if (!cancelled) setLiveCoupons(rows);
        } catch (error) {
          if (!cancelled) {
            setLiveCoupons([]);
            showToast(
              'warning',
              error instanceof Error ? error.message : 'Could not load coupons.',
            );
          }
        } finally {
          if (!cancelled) {
            setLiveLoading(false);
            setReady(true);
          }
        }
        return;
      }
      if (Platform.OS !== 'web') {
        await activateDeviceCouponCollectionStore();
      }
      const ids = await loadCollectedCouponIds();
      if (cancelled) return;
      setCollectedIds(ids);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const collectedSet = useMemo(() => new Set(collectedIds), [collectedIds]);

  const liveTickets = useMemo(
    () => liveCoupons.map((row) => toTicket(row)),
    [liveCoupons, toTicket],
  );

  const visibleCoupons = useMemo(() => {
    if (!UI_PREVIEW_MODE) {
      return liveTickets;
    }
    return DEMO_COUPONS.filter((coupon) => {
      const expired = isCouponExpired(coupon);
      const collected = collectedSet.has(coupon.id);
      if (filter === 'expired') return expired;
      if (filter === 'collected') return collected && !expired;
      return !expired && !collected;
    });
  }, [collectedSet, filter, liveTickets]);

  const persistCollected = useCallback(async (next: string[]) => {
    setCollectedIds(next);
    await saveCollectedCouponIds(next);
  }, []);

  const handleCollect = useCallback(
    async (coupon: DemoCoupon) => {
      if (!UI_PREVIEW_MODE) return;
      if (isCouponExpired(coupon)) {
        showToast('warning', 'Expired demo coupons cannot be collected.');
        return;
      }
      if (collectedSet.has(coupon.id)) {
        showToast('info', 'Already collected (demo).');
        return;
      }
      await persistCollected([...collectedIds, coupon.id]);
      showToast('success', `${coupon.title} collected locally — not redeemed on a server.`);
    },
    [collectedIds, collectedSet, persistCollected, showToast],
  );

  const handleApplyPreview = useCallback(
    (coupon: DemoCoupon) => {
      if (isCouponExpired(coupon) || !collectedSet.has(coupon.id)) {
        showToast('warning', 'Collect this demo coupon before applying it in preview.');
        return;
      }
      const next = couponId === coupon.id ? null : coupon.id;
      setCouponId(next);
      showToast(
        'success',
        next ? `${coupon.title} applied to preview checkout only.` : 'Preview coupon removed.',
      );
      setSelected(null);
      if (next) {
        if (router.canGoBack()) router.back();
        else router.replace('/checkout');
      }
    },
    [collectedSet, couponId, setCouponId, showToast],
  );

  const handleApplyLive = useCallback(
    async (coupon: DemoCoupon) => {
      if (applying) return;
      if (billLines.length === 0) {
        showToast('warning', 'Add items to your cart before applying a coupon.');
        return;
      }
      if (applied?.code === coupon.code) {
        clearCoupon();
        showToast('info', 'Coupon removed.');
        setSelected(null);
        return;
      }
      setApplying(true);
      setCodeStatus(null);
      try {
        const result = await previewCode(coupon.code, provisional.itemTotal, cartLines);
        if (!result.ok) {
          setCodeStatus(result.message);
          showToast('warning', result.message);
          return;
        }
        applyQuote(result.quote);
        showToast('success', `${result.quote.code} applied · saved ₹${result.quote.discountAmount.toFixed(0)}`);
        setSelected(null);
        if (router.canGoBack()) router.back();
        else router.replace('/checkout');
      } finally {
        setApplying(false);
      }
    },
    [
      applying,
      applied?.code,
      applyQuote,
      billLines.length,
      cartLines,
      clearCoupon,
      previewCode,
      provisional.itemTotal,
      showToast,
    ],
  );

  async function checkCode() {
    const clean = codeInput.trim().toUpperCase();
    if (!clean) {
      setCodeStatus('Enter a coupon code to check.');
      return;
    }
    if (UI_PREVIEW_MODE) {
      const matched = DEMO_COUPONS.find((entry) => entry.code.toUpperCase() === clean);
      if (!matched) {
        setCodeStatus(`No preview coupon matches "${clean}".`);
        return;
      }
      setSelected(matched);
      setCodeStatus(null);
      return;
    }
    if (billLines.length === 0) {
      setCodeStatus('Add items to your cart before validating a coupon.');
      return;
    }
    setApplying(true);
    setCodeStatus(null);
    try {
      const result = await previewCode(clean, provisional.itemTotal, cartLines);
      if (!result.ok) {
        setCodeStatus(result.message);
        showToast('warning', result.message);
        return;
      }
      applyQuote(result.quote);
      setCodeStatus(`Applied ${result.quote.code} · save ₹${result.quote.discountAmount.toFixed(0)}`);
      showToast('success', `${result.quote.code} applied.`);
      if (router.canGoBack()) router.back();
      else router.replace('/checkout');
    } finally {
      setApplying(false);
    }
  }

  if (!ready) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }

  const appliedLive = !UI_PREVIEW_MODE && applied != null;
  const appliedPreview = UI_PREVIEW_MODE && couponId != null;

  return (
    <View style={styles.screen} testID="coupons-screen">
      <AppScreenHeader
        title="Coupon Code"
        right={
          <View style={styles.headerIcon} accessibilityElementsHidden>
            <AppIcon name="ticket" color={colors.text} size={22} />
          </View>
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 24 + insets.bottom },
          visibleCoupons.length === 0 ? styles.grow : null,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {UI_PREVIEW_MODE ? (
          <DemoBanner message="Demo / Preview coupons — collect locally only. Nothing is redeemed on a live bill." />
        ) : null}

        <View style={styles.entryCard}>
          <Text style={styles.entryTitle}>Have a coupon code?</Text>
          <View style={styles.entryRow}>
            <TextInput
              value={codeInput}
              onChangeText={(next) => {
                setCodeInput(next);
                setCodeStatus(null);
              }}
              placeholder="Enter coupon code"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.entryInput}
              accessibilityLabel="Enter coupon code"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Apply coupon code"
              disabled={applying}
              onPress={() => {
                void checkCode();
              }}
              style={({ pressed }) => [styles.entryBtn, pressed && styles.pressed, applying && styles.disabled]}
              testID="coupons-check-code">
              <Text style={styles.entryBtnLabel}>{applying ? '…' : 'Apply'}</Text>
            </Pressable>
          </View>
          {codeStatus ? (
            <Text style={styles.entryStatus} accessibilityRole="text">
              {codeStatus}
            </Text>
          ) : null}
          {!UI_PREVIEW_MODE && billLines.length === 0 ? (
            <Text style={styles.entryHint}>
              {isBuyNow
                ? 'Start Buy Now or add cart items to validate savings against your order.'
                : 'Add cart items so eligibility and savings can be calculated.'}
            </Text>
          ) : null}
        </View>

        {UI_PREVIEW_MODE ? (
          <View style={styles.filters} accessibilityRole="tablist">
            {FILTERS.map((item) => {
              const active = filter === item.id;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setFilter(item.id)}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                  testID={`coupon-filter-${item.id}`}>
                  <Text style={[styles.filterLabel, active && styles.filterLabelActive]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {(appliedLive || appliedPreview) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove coupon"
            onPress={() => {
              if (UI_PREVIEW_MODE) {
                setCouponId(null);
                showToast('info', 'Preview coupon cleared.');
              } else {
                clearCoupon();
                showToast('info', 'Coupon removed.');
              }
            }}
            style={styles.clearRow}>
            <Text style={styles.clearLabel}>
              {UI_PREVIEW_MODE
                ? 'Clear preview checkout coupon'
                : `Remove ${applied?.code ?? 'coupon'} (−₹${(applied?.discountAmount ?? 0).toFixed(0)})`}
            </Text>
          </Pressable>
        ) : null}

        {liveLoading ? (
          <View style={styles.empty}>
            <ActivityIndicator color={colors.primaryInk} />
            <Text style={styles.emptyTitle}>Loading coupons</Text>
          </View>
        ) : visibleCoupons.length === 0 ? (
          <View style={styles.empty} testID="coupons-empty">
            <AppIcon name="ticket" color={colors.textSecondary} size={36} />
            <Text style={styles.emptyTitle}>
              {!UI_PREVIEW_MODE
                ? 'No coupons available'
                : filter === 'collected'
                  ? 'No collected coupons'
                  : filter === 'expired'
                    ? 'No expired coupons'
                    : 'No available coupons'}
            </Text>
            <Text style={styles.emptyBody}>
              {!UI_PREVIEW_MODE
                ? 'Active store coupons will appear here when published by Mayapur Bazar.'
                : filter === 'collected'
                  ? 'Tap Collect on an available demo offer to save it locally.'
                  : filter === 'expired'
                    ? 'Expired demo offers appear here and cannot be redeemed.'
                    : 'All available demo offers are collected — check the Collected tab.'}
            </Text>
            {!UI_PREVIEW_MODE ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Browse Shop"
                onPress={() => router.push('/shop')}
                style={({ pressed }) => [styles.shopBtn, pressed && styles.pressed]}>
                <Text style={styles.shopBtnLabel}>Browse Shop</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          visibleCoupons.map((coupon) => {
            const expired = UI_PREVIEW_MODE ? isCouponExpired(coupon) : false;
            const collected = collectedSet.has(coupon.id);
            const isApplied = UI_PREVIEW_MODE
              ? couponId === coupon.id
              : applied?.code === coupon.code;
            return (
              <CouponTicketCard
                key={coupon.id}
                coupon={coupon}
                collected={collected}
                expired={expired}
                applied={isApplied}
                liveMode={!UI_PREVIEW_MODE}
                onPress={() => setSelected(coupon)}
                onCollect={() => {
                  void handleCollect(coupon);
                }}
                onApply={() => {
                  if (UI_PREVIEW_MODE) {
                    handleApplyPreview(coupon);
                    return;
                  }
                  void handleApplyLive(coupon);
                }}
              />
            );
          })
        )}
      </ScrollView>

      <CouponDetailsSheet
        coupon={selected}
        collected={selected ? collectedSet.has(selected.id) : false}
        expired={selected ? (UI_PREVIEW_MODE ? isCouponExpired(selected) : false) : false}
        applied={
          selected
            ? UI_PREVIEW_MODE
              ? couponId === selected.id
              : applied?.code === selected.code
            : false
        }
        liveMode={!UI_PREVIEW_MODE}
        onClose={() => setSelected(null)}
        onCollect={() => {
          if (selected) void handleCollect(selected);
        }}
        onApply={() => {
          if (!selected) return;
          if (UI_PREVIEW_MODE) {
            handleApplyPreview(selected);
            return;
          }
          void handleApplyLive(selected);
        }}
        onCopied={() =>
          showToast('success', UI_PREVIEW_MODE ? 'Demo coupon code copied.' : 'Coupon code copied.')
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.softBackground,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: homeLayout.gutter,
    paddingTop: 12,
    gap: 12,
    maxWidth: homeLayout.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  grow: {
    flexGrow: 1,
  },
  entryCard: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    padding: 14,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  entryTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  entryInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: radii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.softBackground,
    paddingHorizontal: 12,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  entryBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radii.sm,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryBtnLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  entryStatus: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.primaryInk,
  },
  entryHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  filters: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryDark,
  },
  filterLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  filterLabelActive: {
    fontFamily: fonts.semibold,
    color: colors.text,
  },
  clearRow: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  clearLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.primaryInk,
  },
  empty: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  shopBtn: {
    marginTop: 6,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopBtnLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.6,
  },
});
