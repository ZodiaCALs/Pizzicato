// Installed copies of the app have the fonts built in (the expo-font plugin in
// app.json), so text can be drawn at once. Only Expo Go, used while developing,
// has to load them when the app starts.
import { useFonts } from 'expo-font';

// Required inside the condition, so the fonts are not packed a second time.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const FONTS: Parameters<typeof useFonts>[0] = __DEV__ ? require('./font-files').FONT_FILES : {};

export function useFontsReady(): boolean {
  const [loaded, error] = useFonts(FONTS);
  return loaded || error !== null;
}
