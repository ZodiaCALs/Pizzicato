// What is among the phone's notifications.
import * as Notifications from 'expo-notifications';

/** Takes away the notification of a message that has been confirmed. */
export async function takeDown(messageId: string): Promise<void> {
  try {
    for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
      if (request.content.data?.messageId === messageId) await Notifications.dismissNotificationAsync(request.identifier);
    }
  } catch {
    // It stays until somebody swipes it away.
  }
}
