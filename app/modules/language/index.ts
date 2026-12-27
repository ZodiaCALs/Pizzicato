import { requireOptionalNativeModule } from 'expo';

export interface LanguageModule {
  /** The languages that people want the app in, such as "ja-JP": the chosen one, then those of the phone. */
  languages(): string[];
  /** The language chosen for the app. Null while it follows the phone. */
  chosen(): string | null;
  /** Chooses a language for the app. With null, it follows the phone again. */
  choose(tag: string | null): void;
  /** Draws Chinese characters, which several languages share, in the way of this one. */
  draw(tag: string): void;
  /** What a language calls the city of a time zone. */
  cityOf(zone: string, tag: string): string | null;
}

// Null where the app runs without its own Android code. It is in English there.
export default requireOptionalNativeModule<LanguageModule>('PizzicatoLanguage');
