// Icons from Ionicons, which follow the look of Apple's symbols, and the
// colored rounded squares iOS uses in settings lists.
import GLYPHS from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { colorOf, type ColorName } from './text';
import { useColors } from './theme';

export type IconName = keyof typeof GLYPHS;

// One text view with one character of the icon font in it, which screen readers skip.
function Glyph({
  name,
  size,
  color,
  style,
}: {
  name: IconName;
  size: number;
  color: string;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text
      accessible={false}
      importantForAccessibility="no"
      allowFontScaling={false}
      selectable={false}
      style={[styles.glyph, { fontSize: size, color }, style]}
    >
      {String.fromCodePoint(GLYPHS[name])}
    </Text>
  );
}

export function Icon({
  name,
  size = 22,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color?: ColorName | (string & {});
  style?: StyleProp<TextStyle>;
}) {
  const c = useColors();
  return <Glyph name={name} size={size} color={colorOf(c, color)} style={style} />;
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
      <Glyph name={name} size={Math.round(size * 0.62)} color="#FFFFFF" />
    </View>
  );
}

const styles = StyleSheet.create({
  glyph: { fontFamily: 'Ionicons' },
  tile: { alignItems: 'center', justifyContent: 'center' },
});
