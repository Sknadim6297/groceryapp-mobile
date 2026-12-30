import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/constants/theme';
import { SUPPORT_STATUS_LABELS, type SupportTicketStatus } from '@/types/supportTicket';

const TONE: Record<SupportTicketStatus, { bg: string; ink: string }> = {
  open: { bg: colors.softYellow, ink: colors.primaryInk },
  in_progress: { bg: '#E0F2FE', ink: '#0369A1' },
  resolved: { bg: '#DCFCE7', ink: '#166534' },
  closed: { bg: '#F1F5F9', ink: colors.textSecondary },
};

export function SupportStatusBadge({ status }: { status: SupportTicketStatus }) {
  const tone = TONE[status] ?? TONE.open;
  return (
    <View style={[styles.pill, { backgroundColor: tone.bg }]}>
      <Text style={[styles.label, { color: tone.ink }]}>{SUPPORT_STATUS_LABELS[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
});