import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { picker } from '@/components/location/pickerTheme';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts } from '@/constants/theme';
import { KeyboardFormAvoidingView } from '@/components/ui/KeyboardFormAvoidingView';
import {
  DELIVERY_DETAIL_LIMITS,
  hasDeliveryDetails,
  normalizeDeliveryDetails,
  type DeliveryDetails,
} from '@/utils/deliveryDetails';

type TextInputHandle = ComponentRef<typeof TextInput>;

type DeliveryDetailsSheetProps = {
  visible: boolean;
  initial: DeliveryDetails;
  /** Readable address for the pinned point (geocoded or searched — never invented). */
  addressText: string;
  approximate: boolean;
  /** When false the hint avoids map and pin instructions. */
  mapAvailable?: boolean;
  busy?: boolean;
  confirmLabel?: string;
  onConfirm: (details: DeliveryDetails) => void;
  onClose: () => void;
};

/**
 * House / building / landmark / instructions typed by the customer.
 * These are never inferred from GPS or geocoding.
 */
export function DeliveryDetailsSheet({
  visible,
  initial,
  addressText,
  approximate,
  mapAvailable = true,
  busy = false,
  confirmLabel = 'Confirm & Set Location',
  onConfirm,
  onClose,
}: DeliveryDetailsSheetProps) {
  const insets = useSafeAreaInsets();
  // The parent remounts this sheet (new `key`) each time it opens, so `initial` seeds fresh state.
  const [details, setDetails] = useState<DeliveryDetails>(initial);
  const buildingRef = useRef<TextInputHandle | null>(null);
  const landmarkRef = useRef<TextInputHandle | null>(null);
  const instructionsRef = useRef<TextInputHandle | null>(null);

  const missingHome = !hasDeliveryDetails(normalizeDeliveryDetails(details));

  function update<K extends keyof DeliveryDetails>(key: K, value: DeliveryDetails[K]) {
    setDetails((current) => ({ ...current, [key]: value }));
  }

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close delivery details">
        <KeyboardFormAvoidingView style={styles.keyboard}>
          <Pressable
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
            onPress={(event) => event.stopPropagation()}>
            <View style={styles.handle} />
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={styles.title}>
                Delivery details
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose}>
                <AppIcon name="close" color={colors.textSecondary} size={22} />
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.body}>
              <View style={styles.addressBox}>
                <AppIcon name="stores" color={picker.brandInk} size={18} />
                <View style={styles.addressCopy}>
                  <Text style={styles.addressText} numberOfLines={3}>
                    {addressText}
                  </Text>
                  <Text style={styles.addressNote}>
                    {!mapAvailable
                      ? `${approximate ? 'Approximate address.' : 'Selected address.'} Wrong? Close this and choose another.`
                      : approximate
                        ? 'Approximate address from the map. Wrong? Close this and move the pin.'
                        : 'Address from your pin. Wrong? Close this and move the pin.'}
                  </Text>
                </View>
              </View>

              <Field label="House / Flat No.">
                <TextInput
                  value={details.houseNumber}
                  onChangeText={(value) => update('houseNumber', value)}
                  placeholder="e.g. 12B"
                  placeholderTextColor={colors.textSecondary}
                  maxLength={DELIVERY_DETAIL_LIMITS.houseNumber}
                  returnKeyType="next"
                  onSubmitEditing={() => buildingRef.current?.focus()}
                  style={styles.input}
                  accessibilityLabel="House or flat number"
                />
              </Field>
              <Field label="Building / Floor">
                <TextInput
                  ref={buildingRef}
                  value={details.buildingStreet}
                  onChangeText={(value) => update('buildingStreet', value)}
                  placeholder="e.g. Lotus Apartments, 3rd floor"
                  placeholderTextColor={colors.textSecondary}
                  maxLength={DELIVERY_DETAIL_LIMITS.buildingStreet}
                  returnKeyType="next"
                  onSubmitEditing={() => landmarkRef.current?.focus()}
                  style={styles.input}
                  accessibilityLabel="Building or floor"
                />
              </Field>
              <Field label="Nearby landmark">
                <TextInput
                  ref={landmarkRef}
                  value={details.landmark}
                  onChangeText={(value) => update('landmark', value)}
                  placeholder="e.g. Opposite the temple gate"
                  placeholderTextColor={colors.textSecondary}
                  maxLength={DELIVERY_DETAIL_LIMITS.landmark}
                  returnKeyType="next"
                  onSubmitEditing={() => instructionsRef.current?.focus()}
                  style={styles.input}
                  accessibilityLabel="Nearby landmark"
                />
              </Field>
              <Field label="Delivery instructions (optional)">
                <TextInput
                  ref={instructionsRef}
                  value={details.instructions}
                  onChangeText={(value) => update('instructions', value)}
                  placeholder="e.g. Ring the bell twice, leave at the gate"
                  placeholderTextColor={colors.textSecondary}
                  maxLength={DELIVERY_DETAIL_LIMITS.instructions}
                  returnKeyType="done"
                  style={styles.input}
                  accessibilityLabel="Delivery instructions"
                />
              </Field>

              {missingHome ? (
                <Text style={styles.hint}>
                  Add a house/flat number or building so the delivery partner can find your door.
                </Text>
              ) : null}
            </ScrollView>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              accessibilityState={{ disabled: busy, busy }}
              disabled={busy}
              onPress={() => onConfirm(normalizeDeliveryDetails(details))}
              style={({ pressed }) => [styles.confirm, pressed && styles.pressed, busy && styles.busy]}>
              <AppIcon name="check" color={picker.onBrand} size={20} />
              <Text style={styles.confirmLabel}>{busy ? 'Setting…' : confirmLabel}</Text>
            </Pressable>
          </Pressable>
        </KeyboardFormAvoidingView>
      </Pressable>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  keyboard: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '92%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 19,
    color: colors.text,
  },
  body: {
    gap: 12,
    paddingBottom: 4,
  },
  addressBox: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: picker.soft,
    borderWidth: 1,
    borderColor: picker.softBorder,
  },
  addressCopy: {
    flex: 1,
    gap: 4,
  },
  addressText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  addressNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  field: {
    gap: 6,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.text,
  },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: picker.warnText,
  },
  confirm: {
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: picker.brand,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  confirmLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: picker.onBrand,
  },
  pressed: {
    opacity: 0.88,
  },
  busy: {
    opacity: 0.7,
  },
});
