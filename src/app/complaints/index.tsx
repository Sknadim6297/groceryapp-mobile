import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountScreenShell } from '@/components/account/AccountScreenShell';
import { AccountSectionCard } from '@/components/account/AccountSectionCard';
import { SupportStatusBadge } from '@/components/support/SupportStatusBadge';
import { AppIcon } from '@/components/ui/AppIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { colors, fonts, radii, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { canEnterTemporaryUi } from '@/services/temporaryUiLogin';
import { accountRoutes, complaintDetailsHref } from '@/navigation/accountRoutes';
import { profileRoutes } from '@/navigation/profileRoutes';
import { fetchSupportTickets } from '@/services/supportTicketsApi';
import type { SupportTicketSummary } from '@/types/supportTicket';

function formatWhen(iso: string) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function ComplaintsListScreen() {
  const { session } = useAuthSession();
  const signedIn = canEnterTemporaryUi(session);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<SupportTicketSummary[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (nextPage: number, append: boolean) => {
      if (!signedIn) {
        setItems([]);
        setError('Sign in to view your support requests.');
        setLoading(false);
        return;
      }
      if (append) setLoadingMore(true);
      else setLoading(true);
      const result = await fetchSupportTickets(undefined, nextPage, 15);
      if (append) setLoadingMore(false);
      else setLoading(false);
      if (!result.ok) {
        if (!append) {
          setItems([]);
          setError(result.message);
        }
        return;
      }
      setError(null);
      setPage(result.page);
      setHasMore(result.hasMore);
      setItems((current) => (append ? [...current, ...result.items] : result.items));
    },
    [signedIn],
  );

  useFocusEffect(
    useCallback(() => {
      void load(1, false);
    }, [load]),
  );

  return (
    <AccountScreenShell
      title="My requests"
      fallbackHref={profileRoutes.help}
      footer={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Raise a support request"
          onPress={() => router.push(accountRoutes.complaintNew)}
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          testID="complaints-raise">
          <Text style={styles.primaryLabel}>New request</Text>
        </Pressable>
      }>
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <AppIcon name="headset" color={colors.primaryInk} size={28} />
        </View>
        <Text style={styles.heroTitle}>We’re here to help</Text>
        <Text style={styles.heroBody}>
          Track order issues, payments, and app questions. Our team replies on your request thread.
        </Text>
      </View>

      <AccountSectionCard title="Quick help">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open FAQs"
          onPress={() => router.push(profileRoutes.help)}
          style={({ pressed }) => [styles.quick, pressed && styles.pressed]}>
          <AppIcon name="help" color={colors.primaryInk} size={18} />
          <Text style={styles.quickLabel}>Help topics & FAQs</Text>
          <AppIcon name="chevron" color={colors.textSecondary} size={18} />
        </Pressable>
      </AccountSectionCard>

      <AccountSectionCard title="My requests">
        {loading ? (
          <View style={styles.centered} testID="complaints-loading">
            <ActivityIndicator color={colors.primaryInk} />
          </View>
        ) : error ? (
          <EmptyState title="Could not load requests" body={error} />
        ) : items.length === 0 ? (
          <View style={styles.empty} testID="complaints-empty">
            <Text style={styles.emptyTitle}>No requests yet</Text>
            <Text style={styles.emptyBody}>
              When you raise a support request, it appears here with a ticket number and status updates.
            </Text>
          </View>
        ) : (
          <>
            {items.map((item) => (
              <Pressable
                key={item.ticketNumber}
                accessibilityRole="button"
                accessibilityLabel={`Request ${item.subject}`}
                onPress={() => router.push(complaintDetailsHref(item.ticketNumber))}
                style={({ pressed }) => [styles.ticket, pressed && styles.pressed]}
                testID={`complaint-row-${item.ticketNumber}`}>
                <View style={styles.ticketTop}>
                  <View style={styles.ticketIdRow}>
                    {(item.unreadAgentMessages ?? 0) > 0 ? <View style={styles.unreadDot} /> : null}
                    <Text style={styles.ticketId}>{item.ticketNumber}</Text>
                  </View>
                  <SupportStatusBadge status={item.status} />
                </View>
                <Text style={styles.ticketSubject} numberOfLines={1}>
                  {item.subject}
                </Text>
                <Text style={styles.ticketMeta}>
                  {item.category}
                  {item.orderId ? ` · Order ${item.orderId}` : ''}
                </Text>
                <Text style={styles.ticketMeta}>Updated {formatWhen(item.updatedAtUtc)}</Text>
              </Pressable>
            ))}
            {hasMore ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Load more requests"
                onPress={() => void load(page + 1, true)}
                style={styles.loadMore}>
                {loadingMore ? (
                  <ActivityIndicator color={colors.primaryInk} />
                ) : (
                  <Text style={styles.loadMoreLabel}>Load more</Text>
                )}
              </Pressable>
            ) : null}
          </>
        )}
      </AccountSectionCard>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.md,
  },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text,
  },
  heroBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: space.md,
  },
  quick: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  quickLabel: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.text,
  },
  centered: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  empty: {
    paddingVertical: 20,
    gap: 6,
    alignItems: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  emptyBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  ticket: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 4,
  },
  ticketTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ticketIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primaryInk,
  },
  ticketId: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
  },
  ticketSubject: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  ticketMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
  },
  loadMore: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
  },
  loadMoreLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  primaryBtn: {
    minHeight: 50,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: space.lg,
  },
  primaryLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  pressed: {
    opacity: 0.82,
  },
});