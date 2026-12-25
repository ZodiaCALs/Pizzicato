// Keeps the times on the screen on the phone's clock: after a move to another time zone the app starts again.
import { reloadAppAsync } from 'expo';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { toast } from '@/ui';

import { keepTap } from './notify';
import { hasMoved, ZONE_AT_START } from './phone-zone';
import { readSaved, writeSaved } from './store';
import { sameClock, zoneTime } from './zones';

const NAME = 'time-zone';

// keep: saves what is on the screen, as a start without a connection has nothing else to show.
export function useZoneWatch(keep: () => void): void {
  useEffect(() => {
    let starting = false;
    const check = () => {
      if (starting || !hasMoved()) return;
      starting = true;
      keep();
      keepTap();
      void reloadAppAsync('The time zone has changed');
    };
    check(); // the background check may have started JavaScript long ago
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') check();
    }, 60_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [keep]);

  // Says so when times look different from the last time the app was open.
  useEffect(() => {
    if (!ZONE_AT_START || hasMoved()) return;
    const before = readSaved(NAME);
    if (before === ZONE_AT_START) return;
    writeSaved(NAME, ZONE_AT_START);
    if (typeof before === 'string' && !sameClock(before, ZONE_AT_START)) {
      toast(`All times are now in ${zoneTime(ZONE_AT_START)}.`);
    }
  }, []);
}
