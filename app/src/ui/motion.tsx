// How things move: with the curves and times of an iPhone. The pages themselves are moved by Android
// (plugins/withTransitions.js), with the same curve.
import { useNavigation } from 'expo-router';
import { createContext, use, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type StyleProp, type ViewStyle } from 'react-native';

import { NATIVE_DRIVER, useAnimatedValue } from './anim';

/** Quick at first, then a long, soft end. */
export const GLIDE = Easing.bezier(0.32, 0.72, 0, 1);

export const QUICK = 200;
export const NORMAL = 320;
export const SLOW = 460;

// People can turn animations off in the phone's settings. Then things only appear and disappear.
let isStill = false;
void AccessibilityInfo.isReduceMotionEnabled().then((still) => (isStill = still), () => undefined);
AccessibilityInfo.addEventListener('reduceMotionChanged', (still) => (isStill = still));

export function glide(value: Animated.Value, toValue: number, duration: number, delay = 0): Animated.CompositeAnimation {
  return Animated.timing(value, {
    toValue,
    duration: isStill ? 0 : duration,
    delay: isStill ? 0 : delay,
    easing: GLIDE,
    useNativeDriver: NATIVE_DRIVER,
  });
}

/** Goes a little too far and comes back, as things do that have some weight. */
export function bounce(value: Animated.Value, toValue: number): Animated.CompositeAnimation {
  if (isStill) return glide(value, toValue, 0);
  return Animated.spring(value, { toValue, stiffness: 340, damping: 26, mass: 1, useNativeDriver: NATIVE_DRIVER });
}

/**
 * Keeps something on the screen until it has moved out. `progress` is 1 while it is there and 0 when it is gone.
 * What is there from the start is there at once.
 */
export function usePresence<T>(value: T | null, times: { enter: number; leave: number }): { shown: T | null; progress: Animated.Value } {
  const [shown, setShown] = useState(value);
  const progress = useAnimatedValue(value === null ? 0 : 1);
  const isThere = value !== null;
  if (isThere && value !== shown) setShown(value);
  const was = useRef(isThere);
  useLayoutEffect(() => {
    if (was.current === isThere) return;
    was.current = isThere;
    if (isThere && !times.enter) {
      progress.stopAnimation();
      progress.setValue(1);
      return;
    }
    glide(progress, isThere ? 1 : 0, isThere ? times.enter : times.leave).start(({ finished }) => {
      if (finished && !isThere) setShown(null);
    });
  }, [isThere, progress, times.enter, times.leave]);
  return { shown, progress };
}

/** What is new on a page comes in softly, from a little below (or above, if `from` is negative). */
export function Appear({ children, from = 12, style }: { children: ReactNode; from?: number; style?: StyleProp<ViewStyle> }) {
  const progress = useAnimatedValue(0);
  useEffect(() => glide(progress, 1, NORMAL).start(), [progress]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [from, 0] });
  return <Animated.View style={[{ opacity: progress, transform: [{ translateY }] }, style]}>{children}</Animated.View>;
}

/** A part of a page that a switch above it changes: `id` is what the switch says. What is there at first does not move. */
export function Swap({ id, children, style }: { id: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [first] = useState(id);
  const [hasChanged, setHasChanged] = useState(false);
  if (id !== first && !hasChanged) setHasChanged(true);
  if (!hasChanged && id === first) return <View style={style}>{children}</View>;
  return (
    <Appear key={id} from={6} style={style}>
      {children}
    </Appear>
  );
}

/** Around what has come after a wait. The sections in it fade in, so that nothing pops up. */
export const CameLate = createContext(false);

/** The style for the outermost view of something that may come late. */
export function useFadeIn(): { opacity: Animated.Value } | null {
  const [isLate] = useState(use(CameLate));
  const opacity = useAnimatedValue(isLate ? 0 : 1);
  useEffect(() => {
    if (isLate) glide(opacity, 1, NORMAL).start();
  }, [isLate, opacity]);
  return isLate ? { opacity } : null;
}

/** A button gives way a little under the finger, and gets lighter. */
export function useSquish(by = 0.965) {
  const scale = useAnimatedValue(1);
  return {
    style: {
      opacity: scale.interpolate({ inputRange: [by, 1], outputRange: [0.65, 1], extrapolate: 'clamp' }),
      transform: [{ scale }],
    },
    onPressIn: () => glide(scale, by, 120).start(),
    onPressOut: () => bounce(scale, 1).start(),
  };
}

/** Whether the page has arrived. Something heavy, such as a map, waits for that, so that the page moves smoothly. */
export function useArrived(): boolean {
  const navigation = useNavigation();
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const arrive = () => setArrived(true);
    const unsubscribe = navigation.addListener('transitionEnd' as never, arrive);
    const timer = setTimeout(arrive, 700); // where nothing moves, nothing ends
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [navigation]);
  return arrived;
}
