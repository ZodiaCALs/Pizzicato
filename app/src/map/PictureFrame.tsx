import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/text';
import { useColors } from '@/ui';

import { MapCredit } from './MapCredit';
import { MapPin } from './MapPin';

// What is around a still map: its size, the pin in the middle and who made the map.
export function PictureFrame({
  height,
  onWidth,
  onPress,
  children,
}: {
  height: number;
  onWidth?: (width: number) => void;
  onPress?: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={onPress ? t.location.showMap : t.location.map}
      onLayout={(e) => onWidth?.(Math.round(e.nativeEvent.layout.width))}
      style={[styles.frame, { height, backgroundColor: c.dark ? '#1E1F22' : '#F1EDE5' }]}
    >
      {children}
      <View pointerEvents="none" style={styles.middle}>
        <MapPin />
      </View>
      <MapCredit />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  // The lower end of the pin is in the middle.
  middle: { position: 'absolute', left: 0, right: 0, bottom: '50%', alignItems: 'center' },
});
