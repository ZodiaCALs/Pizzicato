import type { AppIconModule } from './index';

const KEY = 'pizzicato.app_icon';

// A browser has no home screen. It only remembers the choice, so the setting can be tried there.
const browser: AppIconModule = {
  getIcon: () => globalThis.localStorage?.getItem(KEY) ?? null,
  setIcon: (name) => globalThis.localStorage?.setItem(KEY, name),
};

export default browser;
