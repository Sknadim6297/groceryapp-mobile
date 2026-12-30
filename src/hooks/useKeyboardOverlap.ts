import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform, type KeyboardEvent } from 'react-native';

/**
 * Android uses `softwareKeyboardLayoutMode: resize` (adjustResize). The window
 * already shrinks with the keyboard — never add manual bottom inset on Android.
 */
export const androidKeyboardResizesWindow = Platform.OS === 'android';

const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

/** True while the soft keyboard is visible (all native platforms). */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    const show = Keyboard.addListener(showEvent, () => setVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return visible;
}

/**
 * Extra bottom space still covered by the keyboard after layout.
 * Always 0 on Android resize and web. On iOS, used only when the window does
 * not shrink (KAV handles most forms; lists/sheets may read this sparingly).
 */
export function useKeyboardOverlap(): number {
  const [overlap, setOverlap] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'web' || androidKeyboardResizesWindow) {
      return;
    }

    function onShow(event: KeyboardEvent) {
      const windowHeight = Dimensions.get('window').height;
      const covered = Math.max(0, Math.round(windowHeight - event.endCoordinates.screenY));
      setOverlap(covered);
    }

    const show = Keyboard.addListener(showEvent, onShow);
    const hide = Keyboard.addListener(hideEvent, () => setOverlap(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return overlap;
}