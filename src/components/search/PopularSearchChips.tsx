import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts, radii } from '@/constants/theme';

type PopularSearchChipsProps = {
  terms: readonly string[];
  onSelect: (term: string) => void;
};

/** Shown only when `terms` come from the loaded catalogue. */
export function PopularSearchChips({ terms, onSelect }: PopularSearchChipsProps) {
  if (terms.length === 0) {
    return null;
  }

  return (
    <View style={styles.wrap} testID="popular-searches">
      <Text style={styles.title}>Popular in store</Text>
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}>
        {terms.map((term) => (
          <Pressable
            key={term.toLowerCase()}
            accessibilityRole="button"
            accessibilityLabel={`Search for ${term}`}
            onPress={() => onSelect(term)}
            style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            testID={`popular-search-${term}`}>
            <AppIcon name="tag" color={colors.primaryInk} size={14} />
            <Text numberOfLines={1} style={styles.label}>
              {term}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  row: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 200,
    paddingHorizontal: 12,
    minHeight: 36,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 16,
    color: colors.text,
    flexShrink: 1,
  },
  pressed: {
    backgroundColor: colors.cream,
  },
});