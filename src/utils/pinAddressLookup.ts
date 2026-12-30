/**
 * Debounced, latest-wins address lookup for the center-pin map picker.
 * No react-native imports, so Node tests can run it.
 */

export type PinCoords = { latitude: number; longitude: number };

export type PinLookupHandlers<R extends PinCoords, T> = {
  lookup: (target: R) => Promise<T>;
  onResolved: (target: R, result: T) => void;
  onFailed: (target: R) => void;
  onBusyChange: (busy: boolean) => void;
};

export function createPinAddressLookup<R extends PinCoords, T>(initial: PinLookupHandlers<R, T>) {
  let handlers = initial;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let target: R | null = null;
  let held = false;
  let busy = false;

  function setBusy(next: boolean) {
    if (busy !== next) {
      busy = next;
      handlers.onBusyChange(next);
    }
  }

  function invalidate() {
    generation += 1;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  async function run(next: R, id: number) {
    let result: T;
    try {
      result = await handlers.lookup(next);
    } catch {
      if (id === generation) {
        target = null;
        handlers.onFailed(next);
        setBusy(false);
      }
      return;
    }
    if (id !== generation) {
      return;
    }
    target = null;
    handlers.onResolved(next, result);
    setBusy(false);
  }

  function start(next: R, delayMs: number) {
    invalidate();
    held = false;
    target = next;
    setBusy(true);
    const id = generation;
    if (delayMs <= 0) {
      void run(next, id);
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      void run(next, id);
    }, delayMs);
  }

  return {
    /** Supersedes any earlier lookup at once and starts a new one after `delayMs`. */
    schedule: start,
    /** Pauses the current lookup while the map is moving, so its answer cannot land mid-drag. */
    hold() {
      if (target) {
        invalidate();
        held = true;
      }
    },
    /** Restarts a held lookup. Returns false when nothing was held. */
    resume(delayMs: number): boolean {
      if (!held || !target) {
        return false;
      }
      start(target, delayMs);
      return true;
    },
    cancel() {
      invalidate();
      held = false;
      target = null;
      setBusy(false);
    },
    /** Stops all work without notifying the host. */
    dispose() {
      invalidate();
      held = false;
      target = null;
      busy = false;
    },
    pending: () => target,
    setHandlers(next: PinLookupHandlers<R, T>) {
      handlers = next;
    },
  };
}
