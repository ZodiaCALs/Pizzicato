import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';

import type { AppIcon, IconColors, IconDesign } from '@/lib/app-icons';
import { useColors } from '@/ui';

const IMAGES: Record<IconDesign, Record<IconColors, ImageSourcePropType>> = {
  face: {
    gold_on_black: require('@/assets/app-icons/face_gold_on_black.webp'),
    black_on_gold: require('@/assets/app-icons/face_black_on_gold.webp'),
  },
  line: {
    gold_on_black: require('@/assets/app-icons/line_gold_on_black.webp'),
    black_on_gold: require('@/assets/app-icons/line_black_on_gold.webp'),
  },
  snout: {
    gold_on_black: require('@/assets/app-icons/snout_gold_on_black.webp'),
    black_on_gold: require('@/assets/app-icons/snout_black_on_gold.webp'),
  },
  note: {
    gold_on_black: require('@/assets/app-icons/note_gold_on_black.webp'),
    black_on_gold: require('@/assets/app-icons/note_black_on_gold.webp'),
  },
  string: {
    gold_on_black: require('@/assets/app-icons/string_gold_on_black.webp'),
    black_on_gold: require('@/assets/app-icons/string_black_on_gold.webp'),
  },
  pattern: {
    gold_on_black: require('@/assets/app-icons/pattern_gold_on_black.webp'),
    black_on_gold: require('@/assets/app-icons/pattern_black_on_gold.webp'),
  },
};

const CORNER = 0.225; // of the width, as in design/icons/make.py

// An app icon as it looks on an iPhone. The images have round corners already.
export function AppIconImage({ icon, size }: { icon: AppIcon; size: number }) {
  const c = useColors();
  return (
    <View style={{ width: size, height: size }}>
      <Image source={IMAGES[icon.design][icon.colors]} style={{ width: size, height: size }} />
      {/* In dark mode, a hairline keeps the black icons apart from the page. */}
      {c.dark ? <View style={[styles.edge, { borderRadius: size * CORNER, borderColor: c.separator }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: StyleSheet.hairlineWidth },
});
