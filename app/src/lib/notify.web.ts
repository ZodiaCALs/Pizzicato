import { takeNewNotifications } from './inbox-sync';

export async function setupNotifications(): Promise<boolean> {
  return false;
}

export async function showNewNotifications(): Promise<number> {
  return (await takeNewNotifications()).length;
}

export function clearShownNotifications(): void {}

export function useNotificationTaps(_enabled: boolean): void {}

export function keepTap(): void {}
