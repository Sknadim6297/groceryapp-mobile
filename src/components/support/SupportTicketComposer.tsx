import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts, radii, space } from '@/constants/theme';
import { uploadSupportTicketAttachment } from '@/services/supportTicketsApi';

type PendingImage = {
  localUri: string;
  attachmentId?: number;
  uploading?: boolean;
  error?: string;
};

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  onSend: (input: { body: string; attachmentIds: number[] }) => Promise<void>;
  disabled?: boolean;
  sending?: boolean;
  ticketNumber: string;
};

export function SupportTicketComposer({
  value,
  onChangeText,
  onSend,
  disabled,
  sending,
  ticketNumber,
}: Props) {
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);

  const attachmentIds = pending.filter((p) => p.attachmentId).map((p) => p.attachmentId as number);
  const uploading = pending.some((p) => p.uploading);
  const canSend =
    !disabled && !sending && !uploading && (value.trim().length > 0 || attachmentIds.length > 0);

  async function pickImage(source: 'camera' | 'library') {
    setSendError(null);
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setSendError('Allow camera or photos access to attach images.');
      return;
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85 });
    if (result.canceled || !result.assets[0]?.uri) return;
    if (pending.length >= 3) {
      setSendError('You can attach up to 3 images per message.');
      return;
    }
    const localUri = result.assets[0].uri;
    const slot: PendingImage = { localUri, uploading: true };
    setPending((prev) => [...prev, slot]);
    const upload = await uploadSupportTicketAttachment(ticketNumber, localUri, (ratio) => {
      setPending((prev) =>
        prev.map((item) => (item.localUri === localUri ? { ...item, uploading: true } : item)),
      );
      void ratio;
    });
    setPending((prev) =>
      prev.map((item) => {
        if (item.localUri !== localUri) return item;
        if (!upload.ok) return { ...item, uploading: false, error: upload.message };
        return { ...item, uploading: false, attachmentId: upload.attachmentId };
      }),
    );
  }

  function removePending(uri: string) {
    setPending((prev) => prev.filter((item) => item.localUri !== uri));
  }

  async function submit() {
    if (!canSend) return;
    setSendError(null);
    try {
      await onSend({ body: value.trim(), attachmentIds });
      setPending([]);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Message was not sent.');
    }
  }

  return (
    <View style={styles.box}>
      {pending.length > 0 ? (
        <View style={styles.previewRow}>
          {pending.map((item) => (
            <View key={item.localUri} style={styles.previewItem}>
              <Image source={{ uri: item.localUri }} style={styles.preview} />
              {item.uploading ? (
                <View style={styles.previewOverlay}>
                  <ActivityIndicator color={colors.white} />
                </View>
              ) : null}
              {item.error ? (
                <Text style={styles.previewError} numberOfLines={2}>
                  {item.error}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove image"
                onPress={() => removePending(item.localUri)}
                style={styles.remove}>
                <AppIcon name="close" color={colors.white} size={14} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {sendError ? <Text style={styles.error}>{sendError}</Text> : null}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add photo from gallery"
          onPress={() => void pickImage('library')}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          disabled={disabled || sending}>
          <AppIcon name="image" color={colors.primaryInk} size={20} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Take photo"
          onPress={() => void pickImage('camera')}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          disabled={disabled || sending}>
          <AppIcon name="camera" color={colors.primaryInk} size={20} />
        </Pressable>
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder="Add a message for support"
        placeholderTextColor={colors.textSecondary}
        style={styles.input}
        multiline
        maxLength={4000}
        editable={!disabled && !sending}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send message"
        disabled={!canSend}
        onPress={() => void submit()}
        style={({ pressed }) => [
          styles.sendBtn,
          !canSend && styles.sendDisabled,
          pressed && canSend && styles.pressed,
        ]}>
        {sending ? (
          <ActivityIndicator color={colors.text} size="small" />
        ) : (
          <Text style={styles.sendLabel}>Send</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  input: {
    minHeight: 72,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    textAlignVertical: 'top',
  },
  sendBtn: {
    alignSelf: 'flex-end',
    minWidth: 88,
    minHeight: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  sendDisabled: { opacity: 0.45 },
  sendLabel: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
  previewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  previewItem: { position: 'relative' },
  preview: { width: 72, height: 72, borderRadius: radii.sm },
  previewOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
  },
  previewError: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    fontSize: 9,
    color: colors.danger,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  remove: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    padding: 2,
  },
  error: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger },
  pressed: { opacity: 0.88 },
});