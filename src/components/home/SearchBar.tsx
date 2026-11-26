import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { SearchSuggestions } from '@/components/home/SearchSuggestions';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, control, fonts, iconSizes, radii } from '@/constants/theme';

export function SearchBar() {
  const [query, setQuery] = useState('');

  return (
    <View style={styles.wrap}>
      <View style={styles.field}>
        <AppIcon name="search" color={colors.textSecondary} size={iconSizes.input} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search groceries, brands, etc."
          placeholderTextColor="#94A3B8"
          maxFontSizeMultiplier={1.25}
          style={styles.input}
          returnKeyType="search"
          onSubmitEditing={() => {
            const next = query.trim();
            if (next.length > 0) {
              router.push({ pathname: '/shop', params: { q: next } });
            }
          }}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          textContentType="none"
          importantForAutofill="no"
          accessibilityLabel="Search products"
          clearButtonMode="while-editing"
          testID="home-search"
          cursorColor={colors.primaryInk}
          selectionColor={colors.primaryInk}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scan QR code"
          hitSlop={8}
          onPress={() => router.push('/scan-qr')}
          style={({ pressed }) => [styles.scanBtn, pressed && styles.scanPressed]}
          testID="home-search-scan-qr">
          <AppIcon name="scan" color={colors.text} size={iconSizes.input} />
        </Pressable>
      </View>
      <SearchSuggestions query={query} style={styles.suggestions} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  field: {
    minHeight: control.input,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 10,
    gap: 10,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    paddingVertical: 8,
  },
  scanBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanPressed: {
    opacity: 0.7,
  },
  suggestions: {
    marginTop: 2,
  },
});
