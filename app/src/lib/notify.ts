// Phone notifications. They are created on this phone (no push service is
// needed): the app checks for news while it is open and every 15 minutes in
// the background.
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { takeNewNotifications } from './inbox-sync';
import { hasMoved, textHere } from './phone-zone';
import { deleteSaved, readSaved, writeSaved } from './store';

const CHANNEL = 'updates';
const TAPPED = 'tapped';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function setupNotifications(): Promise<boolean> {
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Requests and updates',
      importance: AndroidImportance.HIGH,
    });
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export async function showNewNotifications(): Promise<number> {
  const list = await takeNewNotifications();
  for (const n of list) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: n.title,
        body: textHere(n.body ?? ''),
        data: { requestId: n.request_id, notificationId: n.id },
      },
      trigger: { channelId: CHANNEL },
    }).catch(() => undefined);
  }
  return list.length;
}

// Android does this when it gets to it, which can take a minute right after the phone was switched on.
// Nothing should wait for that.
export function clearShownNotifications(): void {
  deleteSaved(TAPPED);
  void Notifications.dismissAllNotificationsAsync().catch(() => undefined);
}

interface Tapped {
  requestId?: string | null;
}

function open(tapped: Tapped): void {
  // Not push: the app may have been left on this very page, which would then be there twice.
  if (tapped.requestId) router.navigate({ pathname: '/request/[id]', params: { id: tapped.requestId } });
  else router.navigate('/notifications');
}

function onTap(response: Notifications.NotificationResponse | null): void {
  if (!response) return;
  Notifications.clearLastNotificationResponse();
  const tapped = (response.notification.request.content.data ?? {}) as Tapped;
  // The app is about to start again (zone-watch), and opens it after that.
  if (hasMoved()) writeSaved(TAPPED, tapped);
  else open(tapped);
}

// Opens the related request when a notification is tapped.
export function useNotificationTaps(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const kept = readSaved(TAPPED) as Tapped | null;
    if (kept) {
      deleteSaved(TAPPED);
      open(kept);
    }
    onTap(Notifications.getLastNotificationResponse());
    const subscription = Notifications.addNotificationResponseReceivedListener(onTap);
    return () => subscription.remove();
  }, [enabled]);
}

// Before the app starts again: a tap that nothing has opened yet, or that arrives right now.
export function keepTap(): void {
  onTap(Notifications.getLastNotificationResponse());
  Notifications.addNotificationResponseReceivedListener(onTap);
}
