// Small animation helpers shared by the kit.
import { useState } from 'react';
import { Animated, Platform } from 'react-native';

/** Animations run on the native thread on the phone; the web has no native driver. */
export const NATIVE_DRIVER = Platform.OS !== 'web';

/** An Animated.Value made once per component (React Native's own hook is missing on the web). */
export function useAnimatedValue(initial: number): Animated.Value {
  const [value] = useState(() => new Animated.Value(initial));
  return value;
}
