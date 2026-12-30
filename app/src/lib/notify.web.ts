import { takeNewNotifications } from './inbox-sync';
import type { Role } from './types';

export async function setupNotifications(): Promise<boolean> {
  return false;
}

export const mayNotify = async () => true;

export async function showNewNotifications(): Promise<number> {
  return (await takeNewNotifications()).length;
}

export async function tellAboutUpdate(_version: string, _isLoaded: boolean): Promise<boolean> {
  return false;
}

export function clearShownNotifications(): void {}

export function useNotificationTaps(_enabled: boolean, _who: Role): void {}

export function keepTap(): void {}
