// The browser version always loads the fonts.
import { useFonts } from 'expo-font';

import { FONT_FILES } from './font-files';

export function useFontsReady(): boolean {
  const [loaded, error] = useFonts(FONT_FILES);
  return loaded || error !== null;
}
