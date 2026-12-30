import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccountSectionCard } from '@/components/account/AccountSectionCard';
import { AccountScreenShell } from '@/components/account/AccountScreenShell';
import { SupportAttachmentImage } from '@/components/support/SupportAttachmentImage';
import { SupportOrderSummaryCard } from '@/components/support/SupportOrderSummaryCard';
import { SupportStatusBadge } from '@/components/support/SupportStatusBadge';
import { SupportTicketComposer } from '@/components/support/SupportTicketComposer';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/AppToast';
import { colors, fonts, radii, space } from '@/constants/theme';
import { accountRoutes } from '@/navigation/accountRoutes';
import {
  fetchSupportTicketDetail,
  postSupportTicketMessage,
} from '@/services/supportTicketsApi';
import type { SupportTicketDetail, SupportTimelineEntry } from '@/types/supportTicket';
import { SUPPORT_STATUS_LABELS } from '@/types/supportTicket';

function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

function formatWhen(iso: string) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function TimelineBlock({ entry }: { entry: SupportTimelineEntry }) {
  if (entry.kind === 'status') {
    return (
      <View style={styles.statusEvent}>
        <Text style={styles.statusEventLabel}>
          Status · {SUPPORT_STATUS_LABELS[entry.toStatus]}
        </Text>
        {entry.note ? <Text style={styles.statusEventNote}>{entry.note}</Text> : null}
        <Text style={styles.time}>{formatWhen(entry.createdAtUtc)}</Text>
      </View>
    );
  }

  const isCustomer = entry.senderType === 'customer';
  const isAgent = entry.senderType === 'agent' || entry.senderType === 'support';
  const attachments = 'attachments' in entry ? entry.attachments ?? [] : [];
  return (
    <View style={[styles.bubble, isCustomer ? styles.bubbleCustomer : styles.bubbleAgent]}>
      <Text style={styles.bubbleSender}>
        {isCustomer ? 'You' : isAgent ? entry.senderLabel ?? 'Mayapur Bazaar Support' : entry.senderLabel ?? 'Support'}
      </Text>
      {entry.body?.trim() ? <Text style={styles.bubbleBody}>{entry.body}</Text> : null}
      {attachments.map((file) => (
        <SupportAttachmentImage key={file.id} attachmentId={file.id} />
      ))}
      <Text style={styles.time}>{formatWhen(entry.createdAtUtc)}</Text>
    </View>
  );
}

export default function ComplaintDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const ticketNumber = firstParam(id);
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [ticket, setTicket] = useState<SupportTicketDetail | null | undefined>(undefined);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const sendLock = useRef(false);

  const reload = useCallback(async () => {
    if (!ticketNumber) {
      setTicket(null);
      return;
    }
    setLoadError(null);
    const result = await fetchSupportTicketDetail(ticketNumber);
    if (!result.ok) {
      setLoadError(result.message);
      setTicket(null);
      return;
    }
    setTicket(result.ticket);
  }, [ticketNumber]);

  useFocusEffect(
    useCallback(() => {
      setTicket(undefined);
      void reload();
    }, [reload]),
  );

  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        void reload();
      }, 12000);
      return () => clearInterval(timer);
    }, [reload]),
  );

  async function sendMessage(input: { body: string; attachmentIds: number[] }) {
    if (!ticket || !ticket.canReply || sendLock.current) return;
    if (!input.body && input.attachmentIds.length === 0) return;
    sendLock.current = true;
    setSending(true);
    const result = await postSupportTicketMessage(
      ticket.ticketNumber,
      input.body,
      undefined,
      input.attachmentIds,
    );
    setSending(false);
    sendLock.current = false;
    if (!result.ok) {
      showToast('error', result.message);
      throw new Error(result.message);
    }
    setMessage('');
    showToast('success', 'Message sent.');
    await reload();
  }

  async function onRefresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  if (!ticketNumber) {
    return <Redirect href={accountRoutes.complaints} />;
  }

  if (ticket === undefined) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }

  if (!ticket) {
    return (
      <AccountScreenShell title="Request details" fallbackHref={accountRoutes.complaints}>
        <EmptyState
          title="Request not found"
          body={loadError ?? 'This ticket may have been removed or is not linked to your account.'}
        />
      </AccountScreenShell>
    );
  }

  const timeline = ticket.timeline.length > 0 ? ticket.timeline : ticket.messages.map((m) => ({
    kind: 'message' as const,
    senderType: m.senderType,
    senderLabel: m.senderLabel,
    body: m.body,
    createdAtUtc: m.createdAtUtc,
  }));

  return (
    <AccountScreenShell title="Request details" fallbackHref={accountRoutes.complaints}>
      {refreshing ? (
        <View style={styles.refreshRow}>
          <ActivityIndicator color={colors.primaryInk} size="small" />
          <Text style={styles.refreshLabel}>Refreshing…</Text>
        </View>
      ) : null}
      <AccountSectionCard>
        <View style={styles.head}>
          <Text style={styles.ticketNumber}>{ticket.ticketNumber}</Text>
          <SupportStatusBadge status={ticket.status} />
        </View>
        <Text style={styles.subject}>{ticket.subject}</Text>
        {ticket.order ? (
          <View style={styles.orderBlock}>
            <SupportOrderSummaryCard order={ticket.order} compact />
          </View>
        ) : null}
        <Text style={styles.meta}>
          {ticket.category}
          {ticket.orderId ? ` · Order ${ticket.orderId}` : ''}
        </Text>
        <Text style={styles.meta}>Opened {formatWhen(ticket.createdAtUtc)}</Text>
      </AccountSectionCard>

      <AccountSectionCard title="Conversation">
        <View style={styles.thread}>
          {timeline.map((entry, index) => (
            <TimelineBlock key={`${entry.kind}-${index}-${entry.createdAtUtc}`} entry={entry} />
          ))}
        </View>
      </AccountSectionCard>

      {ticket.canReply ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <SupportTicketComposer
              ticketNumber={ticket.ticketNumber}
              value={message}
              onChangeText={setMessage}
              sending={sending}
              onSend={sendMessage}
            />
          </View>
        </KeyboardAvoidingView>
      ) : (
        <Text style={styles.closedNote}>This request is closed. Open a new request if you need more help.</Text>
      )}
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  refreshRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  refreshLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  refreshBtn: {
    alignSelf: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  refreshBtnLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.warmBackground,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ticketNumber: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
  },
  subject: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  orderBlock: {
    marginTop: 8,
  },
  meta: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  thread: {
    gap: 10,
  },
  bubble: {
    borderRadius: radii.md,
    padding: 12,
    gap: 4,
  },
  bubbleCustomer: {
    backgroundColor: colors.softYellow,
    alignSelf: 'flex-end',
    maxWidth: '92%',
  },
  bubbleAgent: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    alignSelf: 'flex-start',
    maxWidth: '92%',
  },
  bubbleSender: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.primaryInk,
  },
  bubbleBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  statusEvent: {
    alignSelf: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 2,
    maxWidth: '96%',
  },
  statusEventLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  statusEventNote: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  time: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
  },
  composer: {
    gap: 8,
    paddingTop: space.sm,
  },
  composerInput: {
    minHeight: 88,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  sendBtn: {
    alignSelf: 'flex-end',
    minHeight: 42,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  sendLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  closedNote: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: space.md,
  },
  pressed: {
    opacity: 0.85,
  },
});