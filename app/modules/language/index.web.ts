import type { LanguageModule } from './index';

const KEY = 'pizzicato.language';

const chosen = () => globalThis.localStorage?.getItem(KEY) ?? null;

const browser: LanguageModule = {
  languages: () => [chosen(), ...globalThis.navigator.languages].filter((tag) => tag !== null),
  chosen,
  choose: (tag) => (tag ? globalThis.localStorage?.setItem(KEY, tag) : globalThis.localStorage?.removeItem(KEY)),
  draw: (tag) => {
    document.documentElement.lang = tag;
  },
  cityOf: () => null, // browsers do not tell
};

export default browser;
