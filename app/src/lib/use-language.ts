import { useState } from 'react';

import { LANGUAGES, type Language } from '@/text';

import { chooseLanguage, chosenLanguage, LANGUAGE_AT_START } from './language';
import { useRestart } from './phone-watch';

// The app's language, and a way to choose another. Null stands for the language of the phone.
export function useLanguage() {
  const [chosen, setChosen] = useState(chosenLanguage);
  const restart = useRestart();

  const choose = (language: Language | null) => {
    chooseLanguage(language);
    setChosen(language);
    restart(); // unless the app is in this language already
  };
  const name = LANGUAGES.find(({ value }) => value === LANGUAGE_AT_START)?.label ?? '';
  return { name, chosen, choose };
}
