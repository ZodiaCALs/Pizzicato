import { StyleSheet, View } from 'react-native';

import { Text, useColors } from '@/ui';

import { MAP_CREDIT } from './style';

// Who made the map. It is free for everybody who says so.
export function MapCredit({ bottom = 6 }: { bottom?: number }) {
  const c = useColors();
  return (
    <View pointerEvents="none" style={[styles.box, { bottom, backgroundColor: c.dark ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.65)' }]}>
      <Text maxFontSizeMultiplier={1} style={[styles.text, { color: c.dark ? '#C7C7CC' : '#48484A' }]}>
        {MAP_CREDIT}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute', left: 6, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  text: { fontSize: 9, lineHeight: 12, letterSpacing: 0 },
});
