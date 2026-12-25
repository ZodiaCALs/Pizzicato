// The time that the screens go by, such as whether something is still unlocked. React keeps what it
// has drawn until something changes, so the time has to be something that changes.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

const STEP = 30_000;
const listeners = new Set<() => void>();
const tick = () => listeners.forEach((listener) => listener());
let timer: ReturnType<typeof setInterval> | null = null;

// One timer for all of them. It stands still while the app is closed, so opening it counts as well.
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  timer ??= setInterval(tick, STEP);
  return () => {
    listeners.delete(listener);
    if (listeners.size || !timer) return;
    clearInterval(timer);
    timer = null;
  };
}
AppState.addEventListener('change', tick);

const now = () => Math.floor(Date.now() / STEP) * STEP;

// The current time in milliseconds, up to half a minute old.
export const useNow = (): number => useSyncExternalStore(subscribe, now, now);
