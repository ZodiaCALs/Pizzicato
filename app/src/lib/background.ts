// Checks for news every 15 minutes or so while the app is closed (Android
// decides the exact time). Imported first by index.ts so the task is defined
// when Android starts the app in the background.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { showNewNotifications } from './notify';

const CHECK_TASK = 'pizzicato-check-updates';

TaskManager.defineTask(CHECK_TASK, async () => {
  try {
    await showNewNotifications();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function startBackgroundChecks(): Promise<void> {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (!(await TaskManager.isTaskRegisteredAsync(CHECK_TASK))) {
      await BackgroundTask.registerTaskAsync(CHECK_TASK, { minimumInterval: 15 });
    }
  } catch {
    // Background checks are a convenience; the app works without them.
  }
}

export async function stopBackgroundChecks(): Promise<void> {
  try {
    if (await TaskManager.isTaskRegisteredAsync(CHECK_TASK)) {
      await BackgroundTask.unregisterTaskAsync(CHECK_TASK);
    }
  } catch {
    // Nothing to stop.
  }
}
