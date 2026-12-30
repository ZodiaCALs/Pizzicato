// Phone notifications. They are created on this phone (no push service is
// needed): the app checks for news while it is open and every 15 minutes in
// the background.
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { t } from '@/text';

import { takeNewNotifications } from './inbox-sync';
import { isConfirmed, keepMessages } from './messages';
import { needsRestart } from './needs-restart';
import { openLocation } from './open-screen';
import { newsHere } from './phone-zone';
import { deleteSaved, readSaved, writeSaved } from './store';
import type { Role } from './types';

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

// Android shows it in its settings for the app.
const makeChannel = () =>
  Notifications.setNotificationChannelAsync(CHANNEL, { name: t.notifications.channel, importance: AndroidImportance.HIGH });

export async function setupNotifications(): Promise<boolean> {
  try {
    await makeChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Whether the person lets the app show anything, without asking. */
export const mayNotify = (): Promise<boolean> =>
  Notifications.getPermissionsAsync().then(
    ({ granted }) => granted,
    () => true,
  );

export async function showNewNotifications(): Promise<number> {
  const list = await takeNewNotifications();
  keepMessages(list);
  for (const n of list) {
    await Notifications.scheduleNotificationAsync({
      content: {
        ...newsHere(n),
        data: { requestId: n.request_id, notificationId: n.id, messageId: n.message_id, page: n.page },
      },
      trigger: { channelId: CHANNEL },
    }).catch(() => undefined);
  }
  return list.length;
}

/** A new version of the app is there, or loaded already (update.ts). False if the person cannot see that yet. */
export async function tellAboutUpdate(version: string, isLoaded: boolean): Promise<boolean> {
  try {
    if (!(await mayNotify())) return false;
    await makeChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: t.update.newsTitle(version),
        body: isLoaded ? t.update.newsLoaded : t.update.newsText,
        data: { page: 'update' },
      },
      trigger: { channelId: CHANNEL },
    });
    return true;
  } catch {
    return false;
  }
}

// Android does this when it gets to it, which can take a minute right after the phone was switched on.
// Nothing should wait for that.
export function clearShownNotifications(): void {
  deleteSaved(TAPPED);
  void Notifications.dismissAllNotificationsAsync().catch(() => undefined);
}

interface Tapped {
  requestId?: string | null;
  messageId?: string | null;
  page?: string | null;
}

let role: Role = 'member';

function open({ requestId, messageId, page }: Tapped): void {
  // Not push: the app may have been left on this very page, which would then be there twice.
  if (requestId) router.navigate({ pathname: '/request/[id]', params: { id: requestId } });
  else if (page === 'location') openLocation(role);
  else if (page === 'update') router.navigate('/update');
  // A message that waits to be confirmed covers the app by itself.
  else if (messageId) {
    if (isConfirmed(messageId)) router.navigate({ pathname: '/message/[id]', params: { id: messageId } });
  } else router.navigate('/notifications');
}

function onTap(response: Notifications.NotificationResponse | null): void {
  if (!response) return;
  Notifications.clearLastNotificationResponse();
  const tapped = (response.notification.request.content.data ?? {}) as Tapped;
  // The app is about to start again (phone-watch.ts), and opens it after that.
  if (needsRestart()) writeSaved(TAPPED, tapped);
  else open(tapped);
}

// Opens what a notification is about when it is tapped.
export function useNotificationTaps(enabled: boolean, who: Role): void {
  useEffect(() => {
    role = who;
    if (!enabled) return;
    const kept = readSaved(TAPPED) as Tapped | null;
    if (kept) {
      deleteSaved(TAPPED);
      open(kept);
    }
    onTap(Notifications.getLastNotificationResponse());
    const subscription = Notifications.addNotificationResponseReceivedListener(onTap);
    return () => subscription.remove();
  }, [enabled, who]);
}

// Before the app starts again: a tap that nothing has opened yet, or that arrives right now.
export function keepTap(): void {
  onTap(Notifications.getLastNotificationResponse());
  Notifications.addNotificationResponseReceivedListener(onTap);
}
