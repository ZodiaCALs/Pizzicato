import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { FreeTime } from '@/lib/api';
import { fmtTime } from '@/lib/format';
import { clockHere, otherTime } from '@/lib/zones';
import { t } from '@/text';
import { Text, useColors } from '@/ui';

// The free times of one day: large on this phone's clock, small on the other person's.
export function TimeGrid({
  times,
  value,
  onChange,
  place,
}: {
  times: FreeTime[];
  value: string | null;
  onChange: (startsAt: string) => void;
  place: string;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const cell = { width: width < 400 ? '33.33%' : '25%' } as const;
  return (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {times.map(({ starts_at, there }) => {
        const on = starts_at === value;
        const time = fmtTime(starts_at);
        const other = otherTime(clockHere(starts_at), there);
        return (
          <View key={starts_at} style={[styles.cell, cell]}>
            <Pressable
              onPress={() => onChange(starts_at)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={other ? `${time}, ${t.zones.timeIn(other, place)}` : time}
              style={({ pressed }) => [
                styles.time,
                { backgroundColor: on ? c.tintFill : c.tertiaryFill, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text variant="headline" tabular color={on ? c.onTint : c.label} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {time}
              </Text>
              {other ? (
                <Text
                  variant="caption1"
                  tabular
                  color={on ? c.onTint : c.secondaryLabel}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.2}
                >
                  {other}
                </Text>
              ) : null}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12 },
  cell: { padding: 4 },
  time: { minHeight: 48, borderRadius: 14, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
});
