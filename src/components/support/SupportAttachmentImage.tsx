import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { LIVE_API_BASE_URL } from '@/constants/api';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import { loadAuthSession } from '@/services/authSession';
import { colors, radii } from '@/constants/theme';

type Props = {
  attachmentId: number;
  onPress?: () => void;
};

export function SupportAttachmentImage({ attachmentId, onPress }: Props) {
  const [source, setSource] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const session = await loadAuthSession();
      const token = session?.value?.trim();
      if (!token) {
        setFailed(true);
        return;
      }
      const uri =
        `${LIVE_API_BASE_URL}/api/values/support/attachments/${attachmentId}?company=${encodeURIComponent(PRODUCTS_COMPANY)}`;
      if (Platform.OS === 'web') {
        try {
          const response = await fetch(uri, { headers: { Authorization: `Bearer ${token}` } });
          if (!response.ok) throw new Error('failed');
          const blob = await response.blob();
          const objectUrl = URL.createObjectURL(blob);
          if (!cancelled) setSource({ uri: objectUrl });
        } catch {
          if (!cancelled) setFailed(true);
        }
        return;
      }
      if (!cancelled) setSource({ uri, headers: { Authorization: `Bearer ${token}` } });
    })();
    return () => {
      cancelled = true;
    };
  }, [attachmentId]);

  if (failed || !source) {
    return (
      <View style={styles.placeholder}>
        <ActivityIndicator color={colors.primaryInk} />
      </View>
    );
  }

  const image = <Image source={source} style={styles.image} contentFit="cover" transition={200} />;

  if (!onPress) return <View style={styles.wrap}>{image}</View>;
  return (
    <Pressable accessibilityRole="imagebutton" onPress={onPress} style={styles.wrap}>
      {image}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radii.md,
    overflow: 'hidden',
    marginTop: 6,
  },
  image: {
    width: 200,
    height: 200,
    borderRadius: radii.md,
    backgroundColor: colors.border,
  },
  placeholder: {
    width: 200,
    height: 120,
    borderRadius: radii.md,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
});