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
import { BackendStatusBanner } from '@/components/ui/BackendStatusBanner';
import { UI_PREVIEW_MODE } from '@/constants/preview';
import { colors, fonts, homeLayout, radii } from '@/constants/theme';
import { usePreviewSession } from '@/context/PreviewSessionContext';
import { DEMO_COUPONS, isCouponExpired } from '@/data/demoCoupons';
import {
  activateDeviceCouponCollectionStore,
  loadCollectedCouponIds,
  saveCollectedCouponIds,
} from '@/services/couponCollectionStore';
import type { DemoCoupon } from '@/types/coupons';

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
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState<CouponFilter>('available');
  const [collectedIds, setCollectedIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<DemoCoupon | null>(null);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoStatus, setPromoStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!UI_PREVIEW_MODE) {
        if (!cancelled) {
          setCollectedIds([]);
          setReady(true);
        }
        return;
      }
      if (Platform.OS !== 'web') {
        await activateDeviceCouponCollectionStore();
      }
      const ids = await loadCollectedCouponIds();
      if (cancelled) {
        return;
      }
      setCollectedIds(ids);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const collectedSet = useMemo(() => new Set(collectedIds), [collectedIds]);

  const visibleCoupons = useMemo(() => {
    if (!UI_PREVIEW_MODE) {
      return [];
    }
    return DEMO_COUPONS.filter((coupon) => {
      const expired = isCouponExpired(coupon);
      const collected = collectedSet.has(coupon.id);
      if (filter === 'expired') {
        return expired;
      }
      if (filter === 'collected') {
        return collected && !expired;
      }
      return !expired && !collected;
    });
  }, [collectedSet, filter]);

  const persistCollected = useCallback(async (next: string[]) => {
    setCollectedIds(next);
    await saveCollectedCouponIds(next);
  }, []);

  const handleCollect = useCallback(
    async (coupon: DemoCoupon) => {
      if (!UI_PREVIEW_MODE) {
        return;
      }
      if (isCouponExpired(coupon)) {
        showToast('warning', 'Expired demo coupons cannot be collected.');
        return;
      }
      if (collectedSet.has(coupon.id)) {
        showToast('info', 'Already collected (demo).');
        return;
      }
      const next = [...collectedIds, coupon.id];
      await persistCollected(next);
      showToast('success', `${coupon.title} collected locally — not redeemed on a server.`);
    },
    [collectedIds, collectedSet, persistCollected, showToast],
  );

  const handleApply = useCallback(
    (coupon: DemoCoupon) => {
      if (!UI_PREVIEW_MODE) {
        return;
      }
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
      if (next && router.canGoBack()) {
        router.back();
      }
    },
    [collectedSet, couponId, setCouponId, showToast],
  );

  function checkPromoCode() {
    const clean = promoCodeInput.trim().toUpperCase();
    if (!clean) {
      setPromoStatus('Enter a promo code to check.');
      return;
    }
    if (!UI_PREVIEW_MODE) {
      setPromoStatus(
        `Promo validation API is not published yet. "${clean}" cannot be validated or applied to a live bill.`,
      );
      showToast('info', 'Promo validation backend integration is pending.');
      return;
    }
    const matched = DEMO_COUPONS.find((entry) => entry.code.toUpperCase() === clean);
    if (!matched) {
      setPromoStatus(`No preview coupon matches "${clean}".`);
      return;
    }
    setSelected(matched);
    setPromoStatus(null);
  }

  if (!ready) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }

  return (
    <View style={styles.screen} testID="coupons-screen">
      <AppScreenHeader
        title="Promocode"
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
          <DemoBanner message="Demo / Preview promocodes — collect locally only. Nothing is redeemed on a live bill." />
        ) : (
          <BackendStatusBanner
            title="Promocodes Backend Integration Pending"
            badgeLabel="Coming Soon"
            icon="ticket"
            message="Live coupon listing, promo code validation, and server discount calculation require a backend promotions API. Checkout bills remain exact without unverified discounts."
          />
        )}

        <View style={styles.entryCard}>
          <Text style={styles.entryTitle}>Have a promo code?</Text>
          <View style={styles.entryRow}>
            <TextInput
              value={promoCodeInput}
              onChangeText={(next) => {
                setPromoCodeInput(next);
                setPromoStatus(null);
              }}
              placeholder="Enter promo code"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.entryInput}
              accessibilityLabel="Enter promo code"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Check promo code"
              onPress={checkPromoCode}
              style={({ pressed }) => [styles.entryBtn, pressed && styles.pressed]}
              testID="coupons-check-code">
              <Text style={styles.entryBtnLabel}>Check</Text>
            </Pressable>
          </View>
          {promoStatus ? (
            <Text style={styles.entryStatus} accessibilityRole="text">
              {promoStatus}
            </Text>
          ) : null}
        </View>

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

        {UI_PREVIEW_MODE && couponId ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove preview coupon"
            onPress={() => {
              setCouponId(null);
              showToast('info', 'Preview coupon cleared.');
            }}
            style={styles.clearRow}>
            <Text style={styles.clearLabel}>Clear preview checkout coupon</Text>
          </Pressable>
        ) : null}

        {visibleCoupons.length === 0 ? (
          <View style={styles.empty} testID="coupons-empty">
            <AppIcon name="ticket" color={colors.textSecondary} size={36} />
            <Text style={styles.emptyTitle}>
              {!UI_PREVIEW_MODE
                ? 'No live promocodes available'
                : filter === 'collected'
                  ? 'No collected coupons'
                  : filter === 'expired'
                    ? 'No expired coupons'
                    : 'No available coupons'}
            </Text>
            <Text style={styles.emptyBody}>
              {!UI_PREVIEW_MODE
                ? 'Active offers and redeemable promo codes will appear here once the backend promotions service is published.'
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
            const expired = isCouponExpired(coupon);
            const collected = collectedSet.has(coupon.id);
            return (
              <CouponTicketCard
                key={coupon.id}
                coupon={coupon}
                collected={collected}
                expired={expired}
                applied={couponId === coupon.id}
                onPress={() => setSelected(coupon)}
                onCollect={() => {
                  void handleCollect(coupon);
                }}
              />
            );
          })
        )}
      </ScrollView>

      <CouponDetailsSheet
        coupon={selected}
        collected={selected ? collectedSet.has(selected.id) : false}
        expired={selected ? isCouponExpired(selected) : false}
        applied={selected ? couponId === selected.id : false}
        onClose={() => setSelected(null)}
        onCollect={() => {
          if (selected) {
            void handleCollect(selected);
          }
        }}
        onApply={() => {
          if (selected) {
            handleApply(selected);
          }
        }}
        onCopied={() => showToast('success', 'Demo coupon code copied.')}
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
});
