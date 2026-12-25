import { requireOptionalNativeModule } from 'expo';

export interface BackgroundCheckModule {
  /** From now on, Android runs this task of expo-task-manager every 15 minutes or so while the app is closed. */
  start(task: string): Promise<void>;
  stop(task: string): Promise<void>;
}

// Null where the app runs without its own Android code.
export default requireOptionalNativeModule<BackgroundCheckModule>('PizzicatoBackgroundCheck');
