import { useEffect, useRef, useState } from 'react';

/**
 * Debounces a value and ignores stale updates when `value` changes faster than the delay.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  const latest = useRef(value);
  const generation = useRef(0);

  useEffect(() => {
    latest.current = value;
    const token = ++generation.current;
    const timer = setTimeout(() => {
      if (token === generation.current) {
        setDebounced(latest.current);
      }
    }, delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, value]);

  return debounced;
}