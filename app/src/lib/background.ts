// Checks for news every 15 minutes or so while the app is closed (Android
// decides the exact time). Imported first by index.ts so the task is defined
// when Android starts the app in the background.
import * as TaskManager from 'expo-task-manager';

import backgroundCheck from '../../modules/background-check';

import { followLanguage } from './language';
import { tellServer } from './messages';
import { showNewNotifications } from './notify';
import { reportMove } from './register-device';
import { planRemindersInBackground } from './reminders';
import { lookByItself } from './update';

const CHECK_TASK = 'pizzicato-check-updates';

TaskManager.defineTask(CHECK_TASK, async () => {
  followLanguage(); // this may have been started long ago
  // A phone that has just woken up may not be quite connected yet, and the next check may be half an hour away.
  for (const pause of [5_000, 20_000, 0]) {
    try {
      await showNewNotifications();
      await tellServer();
      await reportMove();
      await planRemindersInBackground();
      await lookByItself();
      return;
    } catch {
      if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
});

export async function startBackgroundChecks(): Promise<void> {
  try {
    await backgroundCheck?.start(CHECK_TASK);
  } catch (error) {
    // Background checks are a convenience; the app works without them.
    console.warn('The background check could not be planned', error);
  }
}

export async function stopBackgroundChecks(): Promise<void> {
  try {
    await backgroundCheck?.stop(CHECK_TASK);
  } catch {
    // Nothing to stop.
  }
}
