import timeZone from '../../modules/time-zone';
import { newsText } from '../text/server';

import type { AppNotification } from './types';
import { clockHere, fillTimes } from './zones';

// Where this phone is, such as "America/New_York".
export function phoneZone(): string | null {
  try {
    return timeZone ? timeZone.current() : Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

// Where it was when this code started, which can be long before the app is opened.
export const ZONE_AT_START = phoneZone();

// JavaScript reads the time zone when it starts and keeps it, so its dates are wrong once the phone has moved.
export const hasMoved = () => phoneZone() !== ZONE_AT_START;

const phoneClock = (ms: number) =>
  timeZone ? new Date(ms + timeZone.offset(ms) * 60_000).toISOString().slice(0, 16) : clockHere(ms);

// A notification in the app's language, with its times on this phone's clock.
export function newsHere(n: Pick<AppNotification, 'title' | 'body'>): { title: string; body: string } {
  const { title, body } = newsText(n.title, n.body);
  return { title, body: fillTimes(body, phoneZone(), phoneClock) };
}
