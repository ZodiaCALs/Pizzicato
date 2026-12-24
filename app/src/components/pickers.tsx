import { StyleSheet, View } from 'react-native';
import { Checkbox, Chip, IconButton, Text, TextInput, useTheme } from 'react-native-paper';

import { fmtMinutes } from '@/lib/format';
import type { Account, Feature } from '@/lib/types';

export const DURATIONS = [15, 30, 60, 120, 240, 480, 1440, 4320, 10080];

export function DurationPicker({
  value,
  onChange,
  options = DURATIONS,
}: {
  value: number;
  onChange: (minutes: number) => void;
  options?: number[];
}) {
  return (
    <View style={styles.chips}>
      {options.map((minutes) => (
        <Chip key={minutes} selected={value === minutes} showSelectedOverlay onPress={() => onChange(minutes)}>
          {fmtMinutes(minutes)}
        </Chip>
      ))}
    </View>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min = 1,
  max = 10000,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <View style={styles.stepper}>
      <Text variant="bodyLarge" style={styles.flex}>
        {label}
      </Text>
      <IconButton
        icon="minus"
        mode="outlined"
        disabled={value <= min}
        onPress={() => onChange(clamp(value - 1))}
        accessibilityLabel={`Fewer ${label.toLowerCase()}`}
      />
      <TextInput
        mode="outlined"
        dense
        value={String(value)}
        keyboardType="number-pad"
        onChangeText={(text) => {
          const n = parseInt(text.replace(/\D/g, ''), 10);
          if (Number.isFinite(n)) onChange(clamp(n));
        }}
        style={styles.number}
        accessibilityLabel={label}
      />
      <IconButton
        icon="plus"
        mode="outlined"
        disabled={value >= max}
        onPress={() => onChange(clamp(value + 1))}
        accessibilityLabel={`More ${label.toLowerCase()}`}
      />
    </View>
  );
}

export function MemberPicker({
  members,
  selected,
  onChange,
  feature,
}: {
  members: Account[];
  selected: string[];
  onChange: (ids: string[]) => void;
  feature: Feature;
}) {
  const theme = useTheme();
  if (!members.length) {
    return <Text style={{ color: theme.colors.onSurfaceVariant }}>No member accounts yet.</Text>;
  }
  return (
    <View>
      {members.map((m) => {
        const allowed = m.is_active && m.features.includes(feature);
        const checked = selected.includes(m.id);
        return (
          <Checkbox.Item
            key={m.id}
            label={allowed ? m.display_name : `${m.display_name} (${m.is_active ? `${feature} is off` : 'disabled'})`}
            status={checked ? 'checked' : 'unchecked'}
            disabled={!allowed}
            onPress={() => onChange(checked ? selected.filter((id) => id !== m.id) : [...selected, m.id])}
            mode="android"
            position="leading"
            labelStyle={styles.left}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  number: { width: 72, textAlign: 'center' },
  flex: { flex: 1 },
  left: { textAlign: 'left' },
});
