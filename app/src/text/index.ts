// The texts of the app in its language. Read them where they are used, as in t.settings.title.
import { en, type Texts } from './en.ts';
import { es } from './es.ts';
import { ja } from './ja.ts';
import { ko } from './ko.ts';
import { ru } from './ru.ts';
import { zh } from './zh.ts';

export type { Day, Texts } from './en.ts';

export type Language = 'en' | 'es' | 'ja' | 'zh' | 'ko' | 'ru';

const TEXTS: Record<Language, Texts> = { en, es, ja, zh, ko, ru };

// Every language under the name that its speakers know it by, whatever the app's language is.
export const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'ja', label: '日本語' },
  { value: 'zh', label: '简体中文' },
  { value: 'ko', label: '한국어' },
  { value: 'ru', label: 'Русский' },
];

// Filled when the app starts (lib/language.ts). It is an object that stays the same, not a variable
// that changes, because Metro may copy the value of a variable into the files that use it.
export const t: Texts = { ...en };

export function setLanguage(language: Language): void {
  Object.assign(t, TEXTS[language]);
}

// The first of these languages that the app has, or English. They come as "ja-JP", "zh-Hant-TW" or "es".
export function pickLanguage(tags: readonly string[]): Language {
  for (const tag of tags) {
    const [main] = tag.toLowerCase().split(/[-_]/);
    if (main in TEXTS) return main as Language;
  }
  return 'en';
}

// The name of a language for Android and for browsers. Chinese has two scripts, so its name says which one.
export const tagOf = (language: Language) => (language === 'zh' ? 'zh-Hans' : language);
