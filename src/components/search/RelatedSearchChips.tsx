import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, fonts, radii } from '@/constants/theme';

type RelatedSearchChipsProps = {
  terms: readonly string[];
  onSelect: (term: string) => void;
};

export function RelatedSearchChips({ terms, onSelect }: RelatedSearchChipsProps) {
  if (terms.length === 0) {
    return null;
  }

  return (
    <View style={styles.wrap} testID="related-searches">
      <Text style={styles.title}>Related searches</Text>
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
            style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
            <AppIcon name="search" color={colors.textSecondary} size={13} />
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
    paddingHorizontal: 2,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  row: {
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 200,
    paddingHorizontal: 12,
    minHeight: 34,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.softBackground,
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