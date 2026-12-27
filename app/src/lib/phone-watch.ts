// Keeps the app on the phone's clock and in the right language: when one of them changes, the app starts again.
import { reloadAppAsync } from 'expo';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';

import { t } from '@/text';
import { toast } from '@/ui';

import { keepUnlocked } from './lock';
import { needsRestart } from './needs-restart';
import { keepTap } from './notify';
import { hasMoved, ZONE_AT_START } from './phone-zone';
import { useSession } from './session';
import { readSaved, writeSaved } from './store';
import { sameClock, zoneTime } from './zones';

const NAME = 'time-zone';

let starting = false;

// Starts the app again if it has to, on the page that it opens with.
export function useRestart(): () => void {
  const { keep } = useSession();
  return useCallback(() => {
    if (starting || !needsRestart()) return;
    starting = true;
    keep(); // a start without a connection has nothing else to show
    keepTap();
    keepUnlocked();
    void reloadAppAsync('The time zone or the language has changed');
  }, [keep]);
}

export function usePhoneWatch(): void {
  const restart = useRestart();
  useEffect(() => {
    restart(); // the background check may have started JavaScript long ago
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') restart();
    }, 60_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') restart();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [restart]);

  // Says so when times look different from the last time the app was open.
  useEffect(() => {
    if (!ZONE_AT_START || hasMoved()) return;
    const before = readSaved(NAME);
    if (before === ZONE_AT_START) return;
    writeSaved(NAME, ZONE_AT_START);
    if (typeof before === 'string' && !sameClock(before, ZONE_AT_START)) {
      toast(t.zones.changed(zoneTime(ZONE_AT_START)));
    }
  }, []);
}
