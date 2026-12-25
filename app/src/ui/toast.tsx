// A short message in a capsule at the top of the screen, like the banners iOS
// shows for "Copied" or "Saved". It stays below the bar, whose buttons people
// often need next.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NATIVE_DRIVER, useAnimatedValue } from './anim';
import { BAR_HEIGHT } from './metrics';
import { Text } from './text';
import { useColors } from './theme';

let current: { id: number; message: string } | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

export function toast(message: string) {
  current = { id: nextId++, message };
  for (const l of listeners) l();
}

function clear(id: number) {
  if (current?.id !== id) return;
  current = null;
  for (const l of listeners) l();
}

export function useToast(): (message: string) => void {
  return toast;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function ToastHost() {
  const item = useSyncExternalStore(subscribe, () => current, () => current);
  return item ? <ToastView key={item.id} id={item.id} message={item.message} /> : null;
}

function ToastView({ id, message }: { id: number; message: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const progress = useAnimatedValue(0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    // Its time counts from when it is really there: after a start, a slow phone may draw nothing for a while.
    Animated.spring(progress, { toValue: 1, useNativeDriver: NATIVE_DRIVER, speed: 18, bounciness: 6 }).start(() => {
      timer = setTimeout(() => setLeaving(true), Math.min(6000, 2200 + message.length * 30));
    });
    return () => clearTimeout(timer);
  }, [message, progress]);

  useEffect(() => {
    if (!leaving) return;
    Animated.timing(progress, { toValue: 0, duration: 220, useNativeDriver: NATIVE_DRIVER }).start(() => clear(id));
  }, [id, leaving, progress]);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + BAR_HEIGHT }]}>
      <Animated.View
        style={{
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) }],
        }}
      >
        <Pressable
          onPress={() => setLeaving(true)}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.toast, { backgroundColor: c.elevated, borderColor: c.glassBorder }]}
        >
          <Text variant="subheadline" weight="medium" align="center">
            {message}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: {
    minHeight: 46,
    borderRadius: 23,
    paddingHorizontal: 20,
    paddingVertical: 12,
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 8px 28px rgba(0,0,0,0.16)',
  },
});
