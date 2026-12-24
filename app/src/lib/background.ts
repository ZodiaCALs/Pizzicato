// Checks for news every 15 minutes or so while the app is closed (Android
// decides the exact time). Imported first by index.ts so the task is defined
// when Android starts the app in the background.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import android7 from '../../modules/background-check';

import { showNewNotifications } from './notify';

const CHECK_TASK = 'pizzicato-check-updates';
const EVERY_MINUTES = 15;

TaskManager.defineTask(CHECK_TASK, async () => {
  // A phone that has just woken up may not be quite connected yet, and the next check may be 45 minutes away.
  for (const pause of [5_000, 20_000, 0]) {
    try {
      await showNewNotifications();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
  return BackgroundTask.BackgroundTaskResult.Failed;
});

export async function startBackgroundChecks(): Promise<void> {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (!(await TaskManager.isTaskRegisteredAsync(CHECK_TASK))) {
      await BackgroundTask.registerTaskAsync(CHECK_TASK, { minimumInterval: EVERY_MINUTES });
    }
    android7?.start(EVERY_MINUTES);
  } catch (error) {
    // Background checks are a convenience; the app works without them.
    console.warn('The background check could not be planned', error);
  }
}

export async function stopBackgroundChecks(): Promise<void> {
  try {
    if (await TaskManager.isTaskRegisteredAsync(CHECK_TASK)) {
      await BackgroundTask.unregisterTaskAsync(CHECK_TASK);
    }
    android7?.stop();
  } catch {
    // Nothing to stop.
  }
}
