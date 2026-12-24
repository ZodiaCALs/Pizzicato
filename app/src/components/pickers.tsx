import { fmtMinutes } from '@/lib/format';
import type { Account, Feature } from '@/lib/types';
import { CheckRow, ListRow, PickerRow } from '@/ui';

export const DURATIONS = [15, 30, 60, 120, 240, 480, 1440, 4320, 10080];

export function DurationPicker({
  label = 'For',
  value,
  onChange,
  options = DURATIONS,
}: {
  label?: string;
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

// Members to choose, with a round check each. Members who may not use the
// function, or are disabled, are shown but cannot be chosen.
export function MemberRows({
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
  if (!members.length) return <ListRow title="No member accounts yet." disabled />;
  return (
    <>
      {members.map((m) => {
        const allowed = m.is_active && m.features.includes(feature);
        const checked = selected.includes(m.id);
        return (
          <CheckRow
            key={m.id}
            title={m.display_name}
            subtitle={allowed ? `@${m.username}` : m.is_active ? `${feature} is off for this account` : 'Account disabled'}
            checked={checked}
            disabled={!allowed}
            onPress={() => onChange(checked ? selected.filter((id) => id !== m.id) : [...selected, m.id])}
          />
        );
      })}
    </>
  );
}
