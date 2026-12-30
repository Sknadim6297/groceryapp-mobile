import { router, useIsFocused } from 'expo-router';
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { SearchSuggestions } from '@/components/home/SearchSuggestions';
import { AppIcon } from '@/components/ui/AppIcon';
import { easeOut, PressScale, RollingValue } from '@/components/ui/Motion';
import { HOME_ALL_CATEGORY } from '@/constants/homeCatalogBrowse';
import { colors, control, fonts, iconSizes, motion, radii, shadow } from '@/constants/theme';
import { useCatalogData } from '@/context/CatalogContext';
import { useOptionalHomeCatalogBrowse } from '@/context/HomeCatalogBrowseContext';
import type { DemoProduct } from '@/types/catalog';

const DEFAULT_PLACEHOLDER = 'Search groceries, brands, etc.';
const HINT_MS = 2800;
const MAX_HINTS = 5;

export type SearchBarHandle = { focus: () => void; blur: () => void };

type SearchBarProps = {
  ref?: Ref<SearchBarHandle>;
  /** Controlled mode for listing screens. The host renders its own suggestions. */
  controlled?: {
    value: string;
    onChange: (next: string) => void;
    onSubmit: (next: string) => void;
    onFocusChange?: (focused: boolean) => void;
    placeholder: string;
    /** Products the rotating hints are drawn from. */
    hintSource?: readonly DemoProduct[];
    testID: string;
  };
};

function cleanHint(value: string | undefined): string {
  const text = (value ?? '').trim().replace(/\s+/g, ' ');
  if (!text || text.length > 24) {
    return '';
  }
  return text === text.toUpperCase() ? text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : text;
}

export function SearchBar({ ref, controlled }: SearchBarProps) {
  const [localQuery, setLocalQuery] = useState('');
  const query = controlled ? controlled.value : localQuery;
  const setQuery = controlled ? controlled.onChange : setLocalQuery;
  const placeholder = controlled?.placeholder ?? DEFAULT_PLACEHOLDER;
  const testID = controlled?.testID ?? 'home-search';
  const hintSource = controlled?.hintSource;
  const isControlled = controlled !== undefined;
  const [focused, setFocused] = useState(false);
  const [tick, setTick] = useState(0);
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const reduced = useReducedMotion();
  const screenFocused = useIsFocused();
  const { products } = useCatalogData();
  const selected = useOptionalHomeCatalogBrowse()?.selectedCategory ?? null;
  const category = selected && selected.id !== HOME_ALL_CATEGORY.id ? selected.name : null;

  useImperativeHandle(
    ref,
    () => ({ focus: () => inputRef.current?.focus(), blur: () => inputRef.current?.blur() }),
    [],
  );

  // Hints come only from the loaded catalogue, scoped to the chosen category when possible.
  const hints = useMemo(() => {
    if (isControlled) {
      const found = new Set<string>();
      for (const product of hintSource ?? []) {
        const hint = cleanHint(product.subcategory || product.name);
        if (hint) {
          found.add(hint);
        }
        if (found.size >= MAX_HINTS) {
          break;
        }
      }
      return [...found];
    }
    const wanted = category?.trim().toLowerCase();
    const scope = wanted ? products.filter((p) => p.category?.trim().toLowerCase() === wanted) : products;
    const source = scope.length > 0 ? scope : products;
    const seen = new Set<string>();
    for (const product of source) {
      const hint = cleanHint(scope.length > 0 && category ? product.name : (product.subcategory || product.name));
      if (hint) {
        seen.add(hint);
      }
      if (seen.size >= MAX_HINTS) {
        break;
      }
    }
    return [...seen];
  }, [category, hintSource, isControlled, products]);

  const rotating = hints.length > 0 && !reduced;
  const cycling = rotating && hints.length > 1 && screenFocused && !focused && query.length === 0;

  useEffect(() => {
    if (!cycling) {
      return;
    }
    const timer = setInterval(() => setTick((value) => value + 1), HINT_MS);
    return () => clearInterval(timer);
  }, [cycling]);

  const focus = useSharedValue(0);
  useEffect(() => {
    const target = focused ? 1 : 0;
    focus.set(reduced ? target : withTiming(target, { duration: motion.enter, easing: easeOut }));
  }, [focus, focused, reduced]);

  const fieldStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(focus.get(), [0, 1], [colors.borderWarm, colors.primaryInk]),
  }));

  function changeFocus(next: boolean) {
    setFocused(next);
    controlled?.onFocusChange?.(next);
  }

  function clear() {
    setQuery('');
    controlled?.onSubmit('');
  }

  function submit() {
    const next = query.trim();
    if (controlled) {
      controlled.onSubmit(next);
      inputRef.current?.blur();
      return;
    }
    router.push({
      pathname: '/search',
      params: next.length > 0 ? { q: next } : { focus: '1' },
    });
  }

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.field, isControlled && styles.fieldCompact, fieldStyle]}>
        <AppIcon name="search" color={focused ? colors.primaryInk : colors.textSecondary} size={iconSizes.input} />
        <View style={styles.inputWrap}>
          {rotating && query.length === 0 ? (
            <View
              pointerEvents="none"
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.hint}>
              <RollingValue
                value={tick}
                label={`Search "${hints[tick % hints.length]}"`}
                lineHeight={20}
                style={styles.hintText}
              />
            </View>
          ) : null}
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            onFocus={() => changeFocus(true)}
            onBlur={() => changeFocus(false)}
            onKeyPress={(event) => {
              if (event.nativeEvent.key === 'Escape') {
                if (isControlled && query.length === 0) {
                  inputRef.current?.blur();
                }
                clear();
              }
            }}
            placeholder={rotating ? undefined : placeholder}
            placeholderTextColor={colors.textSecondary}
            maxFontSizeMultiplier={1.25}
            style={styles.input}
            returnKeyType="search"
            onSubmitEditing={submit}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            textContentType="none"
            importantForAutofill="no"
            accessibilityLabel="Search products"
            accessibilityHint={placeholder}
            testID={testID}
            cursorColor={colors.primaryInk}
            selectionColor={colors.primaryInk}
          />
        </View>
        {query.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={8}
            onPress={() => {
              clear();
              inputRef.current?.focus();
            }}
            style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
            testID={`${testID}-clear`}>
            <AppIcon name="close" color={colors.text} size={14} strokeWidth={2.2} />
          </Pressable>
        ) : null}
        {isControlled ? null : <View style={styles.divider} />}
        {isControlled ? null : <PressScale
          accessibilityRole="button"
          accessibilityLabel="Scan QR code"
          hitSlop={6}
          pressedScale={0.9}
          onPress={() => router.push('/scan-qr')}
          style={styles.scanBtn}
          testID="home-search-scan-qr">
          <AppIcon name="scan" color={colors.text} size={iconSizes.input} />
        </PressScale>}
      </Animated.View>
      {isControlled ? null : <SearchSuggestions query={query} style={styles.suggestions} onSubmitAll={submit} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  field: {
    minHeight: control.input + 4,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 6,
    gap: 10,
    ...shadow.card,
  },
  fieldCompact: {
    minHeight: control.input,
    paddingRight: 10,
  },
  inputWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  hint: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
  },
  hintText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  input: {
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    paddingVertical: 10,
    paddingHorizontal: 0,
    // The field border shows focus, so the browser outline is redundant.
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null),
  },
  clear: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  divider: {
    width: 1,
    height: 22,
    backgroundColor: colors.border,
  },
  scanBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestions: {
    marginTop: 2,
  },
});
