import { router, type Href } from 'expo-router';

import type { Role } from './types';

let last = { screen: '', at: 0 };

// Opens a screen on top of this one. A fast double tap opens it only once: the
// second tap still lands on this screen, before the new one covers it.
export function openScreen(href: Href) {
  const screen = JSON.stringify(href);
  const now = Date.now();
  if (screen === last.screen && now - last.at < 800) return;
  last = { screen, at: now };
  router.push(href);
}

// The half of the location page with the place that a member has shared, or was asked for (see use-side.ts).
export function openLocation(who: Role) {
  const at = String(Date.now());
  if (who === 'owner') router.navigate({ pathname: '/owner/location', params: { show: 'members', at } });
  else router.navigate({ pathname: '/member/location', params: { show: 'mine', at } });
}
