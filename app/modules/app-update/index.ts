import { requireOptionalNativeModule } from 'expo';

/** What an APK says about itself. */
export interface ApkInfo {
  packageName: string;
  versionName: string | null;
  versionCode: number;
  /** Whether it is signed with the same key as this app. Null when that is not known. */
  isSameKey: boolean | null;
}

export interface AppUpdateModule {
  /** Adds up a file, and looks into it. `app` is null when this Android cannot read it. */
  look(path: string): Promise<{ sha256: string; app: ApkInfo | null }>;
  /** Opens Android's installer, which asks the person. False when the phone has none for apps. */
  install(contentUri: string): Promise<boolean>;
}

// Null where the app runs without its own Android code.
export default requireOptionalNativeModule<AppUpdateModule>('PizzicatoAppUpdate');
