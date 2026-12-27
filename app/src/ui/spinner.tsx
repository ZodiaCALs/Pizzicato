// The iOS activity indicator: eight spokes that turn in steps.
import { useEffect } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { t } from '@/text';

import { NATIVE_DRIVER, useAnimatedValue } from './anim';
import { useColors } from './theme';

const SPOKES = 8;

export function Spinner({ size = 20, color }: { size?: number; color?: string }) {
  const c = useColors();
  const turn = useAnimatedValue(0);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 1000,
        easing: (part) => Math.floor(part * SPOKES) / SPOKES,
        useNativeDriver: NATIVE_DRIVER,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [turn]);

  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const spokeWidth = Math.max(2, size * 0.12);
  const spokeHeight = size * 0.3;

  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel={t.kit.loading}
      style={{ width: size, height: size, transform: [{ rotate }] }}
    >
      {Array.from({ length: SPOKES }, (_, k) => (
        <View key={k} style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${k * (360 / SPOKES)}deg` }] }]}>
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: (size - spokeWidth) / 2,
              width: spokeWidth,
              height: spokeHeight,
              borderRadius: spokeWidth / 2,
              backgroundColor: color ?? c.secondaryLabel,
              opacity: 0.25 + (0.75 * (k === 0 ? SPOKES : k)) / SPOKES,
            }}
          />
        </View>
      ))}
    </Animated.View>
  );
}
