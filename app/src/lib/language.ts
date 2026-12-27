// The language that the app is in: the one chosen in its settings, or the phone's.
import phone from '../../modules/language';
import { pickLanguage, setLanguage, tagOf, type Language } from '../text';

import { nameCities } from './zones';

export function languageNow(): Language {
  try {
    return pickLanguage(phone?.languages() ?? []);
  } catch {
    return 'en';
  }
}

// Null while the app follows the phone.
export function chosenLanguage(): Language | null {
  const tag = phone?.chosen();
  return tag ? pickLanguage([tag]) : null;
}

export const chooseLanguage = (language: Language | null) => phone?.choose(language && tagOf(language));

// From now on, texts are in the language that the app should be in.
export function followLanguage(): Language {
  const language = languageNow();
  const tag = tagOf(language);
  setLanguage(language);
  phone?.draw(tag);
  // Android's own names have it as "Nueva York" and "東京". In English, zones.ts knows them.
  nameCities(language === 'en' ? null : (zone) => phone?.cityOf(zone, tag) ?? null);
  return language;
}

// index.ts imports this file before everything else.
export const LANGUAGE_AT_START = followLanguage();
