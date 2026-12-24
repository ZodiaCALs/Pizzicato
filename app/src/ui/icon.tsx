// Icons from Ionicons, which follow the look of Apple's symbols, and the
// colored rounded squares iOS uses in settings lists.
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colorOf, type ColorName } from './text';
import { useColors } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({
  name,
  size = 22,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color?: ColorName | (string & {});
  style?: ComponentProps<typeof Ionicons>['style'];
}) {
  const c = useColors();
  return <Ionicons name={name} size={size} color={colorOf(c, color)} style={style} accessible={false} />;
}

// A white symbol on a colored rounded square, like the icons in Settings.
export function IconTile({
  name,
  color,
  size = 30,
  style,
}: {
  name: IconName;
  color: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[styles.tile, { width: size, height: size, borderRadius: size * 0.27, backgroundColor: color }, style]}
    >
      <Ionicons name={name} size={Math.round(size * 0.62)} color="#FFFFFF" accessible={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center' },
});
