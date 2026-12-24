import { router, type Href } from 'expo-router';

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
