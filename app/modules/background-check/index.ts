import { requireOptionalNativeModule } from 'expo';

export interface BackgroundCheckModule {
  /** Plans the check on Android 7. From Android 8 on, expo-background-task does it right, and this does nothing. */
  start(minutes: number): void;
  stop(): void;
}

// Null where the app runs without its own Android code.
export default requireOptionalNativeModule<BackgroundCheckModule>('PizzicatoBackgroundCheck');
