import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { accountText, nameOf } from '@/lib/account-text';
import { fmtMinutes } from '@/lib/format';
import type { Account, Feature } from '@/lib/types';
import { t } from '@/text';
import { CheckRow, ListRow, PickerRow, RowSeparator, Text, useColors } from '@/ui';

export const DURATIONS = [15, 30, 60, 120, 240, 480, 1440, 4320, 10080];

export function DurationPicker({
  label,
  value,
  onChange,
  options = DURATIONS,
}: {
  label: string;
  value: number;
  onChange: (minutes: number) => void;
  options?: number[];
}) {
  return (
    <PickerRow
      label={label}
      value={value}
      onChange={onChange}
      options={options.map((m) => ({ value: m, label: fmtMinutes(m) }))}
    />
  );
}

const CHIP_SLOP = { top: 7, bottom: 7, left: 4, right: 4 };

// Lengths side by side, to choose one with a single tap.
export function DurationChips({
  value,
  onChange,
  options,
}: {
  value: number;
  onChange: (minutes: number) => void;
  options: number[];
}) {
  const c = useColors();
  return (
    <View>
      <RowSeparator />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.chips}
      >
        {options.map((m) => {
          const on = value === m;
          return (
            <Pressable
              key={m}
              onPress={() => onChange(m)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              hitSlop={CHIP_SLOP}
              style={[styles.chip, { backgroundColor: on ? c.tintFill : c.tertiaryFill }]}
            >
              <Text variant="subheadline" weight="semibold" color={on ? c.onTint : c.label}>
                {fmtMinutes(m)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

// Members to choose, with a round check each. Members who may not use the
// function (if it is about one), or are disabled, are shown but cannot be chosen.
export function MemberRows({
  members,
  selected,
  onChange,
  feature,
}: {
  members: Account[];
  selected: string[];
  onChange: (ids: string[]) => void;
  feature?: Feature;
}) {
  if (!members.length) return <ListRow title={t.accounts.noMembers} disabled />;
  return (
    <>
      {members.map((m) => {
        const allowed = m.is_active && (!feature || m.features.includes(feature));
        const checked = selected.includes(m.id);
        return (
          <CheckRow
            key={m.id}
            title={nameOf(m)}
            subtitle={
              allowed
                ? accountText(m)
                : m.is_active && feature
                  ? t.accounts.functionOff(t.features[feature].label)
                  : t.accounts.accountDisabled
            }
            checked={checked}
            disabled={!allowed}
            onPress={() => onChange(checked ? selected.filter((id) => id !== m.id) : [...selected, m.id])}
          />
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  chip: { minHeight: 34, borderRadius: 20, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
});
