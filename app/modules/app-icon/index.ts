import { requireOptionalNativeModule } from 'expo';

export interface AppIconModule {
  /** The name of the icon on the home screen, or of the chosen one that will be there soon. */
  getIcon(): string | null;
  /** Puts another icon on the home screen, once the person has left the app. */
  setIcon(name: string): void;
}

// Null where the app runs without its own Android code. Settings has to open there as well.
export default requireOptionalNativeModule<AppIconModule>('PizzicatoAppIcon');
