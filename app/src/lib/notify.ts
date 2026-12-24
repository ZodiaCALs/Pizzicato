// Phone notifications. They are created on this phone (no push service is
// needed): the app checks for news while it is open and every 15 minutes in
// the background.
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { takeNewNotifications } from './inbox-sync';

const CHANNEL = 'updates';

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
        body: n.body ?? '',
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
  void Notifications.dismissAllNotificationsAsync().catch(() => undefined);
}

// Opens the related request when a notification is tapped.
export function useNotificationTaps(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const data = response.notification.request.content.data as { requestId?: string | null } | undefined;
      // Not push: the app may have been left on this very page, which would then be there twice.
      if (data?.requestId) router.navigate({ pathname: '/request/[id]', params: { id: data.requestId } });
      else router.navigate('/notifications');
      Notifications.clearLastNotificationResponse();
    };
    open(Notifications.getLastNotificationResponse());
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [enabled]);
}
