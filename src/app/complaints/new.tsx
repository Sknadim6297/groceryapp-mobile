import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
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

import { SupportOrderPicker } from '@/components/support/SupportOrderPicker';
import { SupportOrderSummaryCard } from '@/components/support/SupportOrderSummaryCard';
import { SupportStatusBadge } from '@/components/support/SupportStatusBadge';
import { AppIcon } from '@/components/ui/AppIcon';
import { AppScreenHeader } from '@/components/ui/AppScreenHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/AppToast';
import { colors, fonts, homeLayout, radii, space } from '@/constants/theme';
import { useAuthSession } from '@/context/AuthSessionContext';
import { canEnterTemporaryUi } from '@/services/temporaryUiLogin';
import { useCustomerProfile } from '@/context/CustomerProfileContext';
import { KeyboardFormAvoidingView } from '@/components/ui/KeyboardFormAvoidingView';
import { accountRoutes, complaintDetailsHref } from '@/navigation/accountRoutes';
import {
  createSupportTicket,
  fetchSupportIssueCategories,
  fetchSupportTicketsForOrder,
} from '@/services/supportTicketsApi';
import type { SupportIssueCategory, SupportOrderPickerItem, SupportOrderSummary } from '@/types/supportTicket';

function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

function pickerToSummary(order: SupportOrderPickerItem): SupportOrderSummary {
  return {
    orderId: order.orderId,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    totalAmount: String(order.totalAmount),
    createdDate: order.createdDate,
  };
}

export default function NewComplaintScreen() {
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    returnNumber?: string | string[];
    category?: string | string[];
    subject?: string | string[];
  }>();
  const lockedOrderId = firstParam(params.orderId);
  const lockedReturnNumber = firstParam(params.returnNumber);

  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { session } = useAuthSession();
  const signedIn = canEnterTemporaryUi(session);

  const [categories, setCategories] = useState<SupportIssueCategory[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [category, setCategory] = useState('');
  const [subject, setSubject] = useState(() => firstParam(params.subject));
  const [description, setDescription] = useState('');
  const [orderId, setOrderId] = useState<string | undefined>(lockedOrderId || undefined);
  const [orderSummary, setOrderSummary] = useState<SupportOrderSummary | null>(null);
  const [orderTicketsLoading, setOrderTicketsLoading] = useState(Boolean(lockedOrderId));
  const [activeTicketNumber, setActiveTicketNumber] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cats = await fetchSupportIssueCategories();
      if (cancelled) return;
      setCategories(cats);
      const preferred = firstParam(params.category) || (lockedReturnNumber ? 'return_refund' : '');
      if (preferred && cats.some((item) => item.id === preferred)) {
        setCategory(preferred);
      } else if (cats[0]) {
        setCategory(cats[0].id);
      }
      setLoadingMeta(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [params.category]);

  useEffect(() => {
    if (!signedIn || !orderId) {
      setOrderSummary(null);
      setActiveTicketNumber(null);
      setOrderTicketsLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      setOrderTicketsLoading(true);
      const result = await fetchSupportTicketsForOrder(orderId);
      if (cancelled) return;
      setOrderTicketsLoading(false);
      if (result.ok) {
        setActiveTicketNumber(result.activeTicketNumber);
        if (result.order) setOrderSummary(result.order);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orderId, signedIn]);

  const selectedCategory = useMemo(
    () => categories.find((item) => item.id === category),
    [categories, category],
  );
  const requiresOrder = selectedCategory?.requiresOrder === true;
  const orderLocked = Boolean(lockedOrderId);

  const canSubmit =
    signedIn &&
    category.length > 0 &&
    subject.trim().length >= 3 &&
    description.trim().length >= 8 &&
    !submitting &&
    !activeTicketNumber &&
    (!requiresOrder || Boolean(orderId));

  async function submit() {
    if (!signedIn) {
      showToast('info', 'Sign in to raise a support request.');
      return;
    }
    if (activeTicketNumber) {
      showToast('info', 'You already have an open request for this order.');
      router.push(complaintDetailsHref(activeTicketNumber));
      return;
    }
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    const result = await createSupportTicket({
      category,
      subject: subject.trim(),
      description: description.trim(),
      orderId,
      returnNumber: lockedReturnNumber || undefined,
    });
    setSubmitting(false);
    if (!result.ok) {
      const message =
        result.errorCode === 'DUPLICATE_ORDER_TICKET'
          ? 'You already have an open request for this order. Check My Requests.'
          : result.errorCode === 'DUPLICATE_TICKET'
            ? 'A similar request was submitted recently. Check My Requests.'
            : result.message;
      setError(message);
      showToast('error', message);
      return;
    }
    showToast('success', `Request ${result.ticket.ticketNumber} created.`);
    router.replace(complaintDetailsHref(result.ticket.ticketNumber));
  }

  return (
    <View style={styles.screen} testID="complaint-new-screen">
      <AppScreenHeader title="New support request" fallbackHref={accountRoutes.complaints} />
      <KeyboardFormAvoidingView>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            {
              paddingBottom: 24 + Math.max(insets.bottom, 12),
              maxWidth: homeLayout.maxWidth,
              alignSelf: 'center',
              width: '100%',
            },
          ]}
          showsVerticalScrollIndicator={false}>
          {!signedIn ? (
            <EmptyState
              title="Sign in required"
              body="Sign in with your registered mobile number to open a support request."
            />
          ) : loadingMeta ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.primaryInk} />
            </View>
          ) : categories.length === 0 ? (
            <EmptyState
              title="Categories unavailable"
              body="Support issue categories are not configured yet. Try again later or use Help Center FAQs."
            />
          ) : (
            <>
              <Text style={styles.label}>What do you need help with?</Text>
              <View style={styles.chips}>
                {categories.map((item) => {
                  const active = category === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => setCategory(item.id)}
                      style={[styles.chip, active && styles.chipOn]}>
                      <Text style={[styles.chipLabel, active && styles.chipLabelOn]}>{item.title}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>
                Related order{requiresOrder ? '' : ' (optional)'}
                {requiresOrder ? <Text style={styles.required}> *</Text> : null}
              </Text>
              {orderSummary ? <SupportOrderSummaryCard order={orderSummary} compact /> : null}
              {orderTicketsLoading ? (
                <ActivityIndicator color={colors.primaryInk} style={styles.inlineSpinner} />
              ) : null}
              {activeTicketNumber ? (
                <View style={styles.warnBox}>
                  <Text style={styles.warnTitle}>Open request for this order</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push(complaintDetailsHref(activeTicketNumber))}
                    style={({ pressed }) => [styles.warnLink, pressed && styles.pressed]}>
                    <Text style={styles.warnLinkLabel}>{activeTicketNumber}</Text>
                    <SupportStatusBadge status="open" />
                  </Pressable>
                  <Text style={styles.warnHint}>Finish or wait for resolution before opening another complaint.</Text>
                </View>
              ) : orderLocked ? (
                <Text style={styles.hint}>Order linked from your order screen.</Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={orderId ? 'Change selected order' : 'Select an order'}
                  onPress={() => setPickerOpen(true)}
                  style={({ pressed }) => [styles.orderPickBtn, pressed && styles.pressed]}>
                  <AppIcon name="bag" color={colors.primaryInk} size={18} />
                  <Text style={styles.orderPickLabel}>
                    {orderId ? `Order ${orderId}` : requiresOrder ? 'Select order' : 'Link an order (optional)'}
                  </Text>
                  <AppIcon name="chevron" color={colors.primaryInk} size={16} />
                </Pressable>
              )}
              {!orderLocked && orderId ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setOrderId(undefined);
                    setOrderSummary(null);
                  }}
                  style={({ pressed }) => [styles.clearOrder, pressed && styles.pressed]}>
                  <Text style={styles.clearOrderLabel}>Remove order link</Text>
                </Pressable>
              ) : null}

              <Text style={styles.label}>Subject</Text>
              <TextInput
                value={subject}
                onChangeText={setSubject}
                placeholder="Short summary of the issue"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
                maxLength={200}
              />

              <Text style={styles.label}>Details</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Describe what happened so we can help"
                placeholderTextColor={colors.textSecondary}
                style={[styles.input, styles.textarea]}
                multiline
                textAlignVertical="top"
                maxLength={4000}
              />

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Submit support request"
                accessibilityState={{ disabled: !canSubmit }}
                disabled={!canSubmit}
                onPress={() => void submit()}
                style={({ pressed }) => [
                  styles.submit,
                  !canSubmit && styles.submitDisabled,
                  pressed && canSubmit && styles.pressed,
                ]}
                testID="complaint-submit">
                {submitting ? (
                  <ActivityIndicator color={colors.text} />
                ) : (
                  <Text style={styles.submitLabel}>Submit request</Text>
                )}
              </Pressable>
              <Text style={styles.hint}>Category: {selectedCategory?.title ?? category}</Text>
            </>
          )}
        </ScrollView>
      </KeyboardFormAvoidingView>

      <SupportOrderPicker
        visible={pickerOpen}
        selectedOrderId={orderId}
        onClose={() => setPickerOpen(false)}
        onSelect={(row) => {
          setOrderId(row.orderId);
          setOrderSummary(pickerToSummary(row));
        }}
      />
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
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.sm,
  },
  loading: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
    marginTop: 8,
  },
  required: {
    color: colors.danger,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipOn: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.softYellow,
  },
  chipLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  chipLabelOn: {
    color: colors.text,
  },
  input: {
    minHeight: 48,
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
  textarea: {
    minHeight: 120,
  },
  orderPickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  orderPickLabel: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text,
  },
  clearOrder: {
    alignSelf: 'flex-start',
  },
  clearOrderLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primaryInk,
  },
  inlineSpinner: {
    alignSelf: 'flex-start',
  },
  warnBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.softYellow,
    padding: space.md,
    gap: space.xs,
  },
  warnTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  warnLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  warnLinkLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.primaryInk,
  },
  warnHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
  },
  error: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.danger,
  },
  submit: {
    marginTop: 12,
    minHeight: 50,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitDisabled: {
    opacity: 0.45,
  },
  submitLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  pressed: {
    opacity: 0.85,
  },
});