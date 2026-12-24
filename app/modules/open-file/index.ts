import { requireOptionalNativeModule } from 'expo';

export interface OpenFileModule {
  /** Opens a file in an app that can show it. False when the phone has none. */
  open(contentUri: string, mimeType: string): Promise<boolean>;
}

// Null where the app runs without its own Android code.
export default requireOptionalNativeModule<OpenFileModule>('PizzicatoOpenFile');
