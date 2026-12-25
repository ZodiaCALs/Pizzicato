import { StyleSheet, View } from 'react-native';

import { Text, useColors } from '@/ui';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

// A round monogram, like a contact without a photo.
export function Avatar({ name, size = 40, dimmed }: { name: string; size?: number; dimmed?: boolean }) {
  const c = useColors();
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: dimmed ? c.fill : c.dark ? '#5A5A5F' : '#A2A5AD' },
        dimmed ? null : styles.shade,
      ]}
    >
      <Text
        variant={size >= 72 ? 'largeTitle' : size >= 44 ? 'headline' : 'subheadline'}
        weight="semibold"
        color="#FFFFFF"
        maxFontSizeMultiplier={1}
        style={size >= 72 ? { fontSize: size * 0.4, lineHeight: size * 0.5 } : undefined}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  // Lighter at the top, like a contact without a photo.
  shade: { backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(0,0,0,0.10) 100%)' },
});
