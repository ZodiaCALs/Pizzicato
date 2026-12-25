import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DurationPicker } from '@/components/pickers';
import { getMeetingSettings, keys, memberClocks, saveMeetingSettings, type MemberClock } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { AppError } from '@/lib/errors';
import { addMinutes, dayKey, fmtTime, startOfDay } from '@/lib/format';
import { hoursElsewhere, isAllDay, MEETING_LENGTHS, NOTICES, noticeText, WEEKDAYS } from '@/lib/meetings';
import { phoneZone } from '@/lib/phone-zone';
import { useScreenQuery } from '@/lib/query';
import type { DaysOff, HoursBlock, MeetingSettings } from '@/lib/types';
import { sameClock, zoneName, zoneTime } from '@/lib/zones';
import {
  CheckRow,
  DateTimeRow,
  FormError,
  HeaderTextButton,
  Icon,
  ListRow,
  ListSection,
  PickerRow,
  QueryView,
  RowSeparator,
  Screen,
  Text,
  toast,
  useColors,
} from '@/ui';

const OFFICE_HOURS: HoursBlock = { weekdays: [1, 2, 3, 4, 5], starts: '09:00', ends: '17:00' };

export default function MeetingHoursScreen() {
  const settings = useScreenQuery({ queryKey: keys.meetingSettings, queryFn: getMeetingSettings });
  // Starts over if the server turns out to have other values.
  if (settings.data) return <HoursForm key={JSON.stringify(settings.data)} settings={settings.data} />;
  return (
    <Screen title="Meeting Hours" modal scroll={false}>
      <QueryView query={settings}>{() => null}</QueryView>
    </Screen>
  );
}

// Clock times and days of no particular moment, for the wheels and the calendar.
const atTime = (time: string) => new Date(`2000-01-01T${time}:00`);
const atDay = (day: string) => new Date(`${day}T12:00:00`);

function HoursForm({ settings }: { settings: MeetingSettings }) {
  const queryClient = useQueryClient();
  const here = phoneZone() ?? 'UTC';
  const [hours, setHours] = useState(settings.timezone ? settings.hours : [OFFICE_HOURS]);
  const [daysOff, setDaysOff] = useState(settings.days_off);
  const [timezone, setTimezone] = useState(settings.timezone ?? here);
  const [longest, setLongest] = useState(settings.max_minutes);
  const [notice, setNotice] = useState(settings.notice_minutes);
  const clocks = useScreenQuery({ queryKey: keys.memberClocks(timezone), queryFn: () => memberClocks(timezone) });

  const save = useMutation({
    mutationFn: () => {
      if (hours.some((block) => !block.weekdays.length)) {
        throw new AppError('invalid_hours', 'Choose the days for each part of your hours, or remove it.');
      }
      return saveMeetingSettings({
        hours,
        days_off: daysOff,
        timezone,
        max_minutes: longest,
        notice_minutes: notice,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.meetingSettings });
      toast('Meeting hours saved');
    },
    onError: sayError,
  });

  const change = <T,>(list: T[], index: number, values: Partial<T>) =>
    list.map((item, i) => (i === index ? { ...item, ...values } : item));

  return (
    <Screen
      title="Meeting Hours"
      modal
      headerRight={
        <HeaderTextButton
          title="Save"
          prominent
          loading={save.isPending}
          onPress={() => save.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      {hours.map((block, i) => (
        <ListSection
          key={i}
          header={i ? undefined : 'When Members Can Meet You'}
          footer={blockNote(block, clocks.data ?? [])}
          style={i ? styles.next : undefined}
        >
          <Weekdays value={block.weekdays} onChange={(weekdays) => setHours(change(hours, i, { weekdays }))} />
          <DateTimeRow
            label="From"
            value={atTime(block.starts)}
            onChange={(d) => setHours(change(hours, i, { starts: fmtTime(d) }))}
            timeOnly
          />
          <DateTimeRow
            label="Until"
            value={atTime(block.ends)}
            onChange={(d) => setHours(change(hours, i, { ends: fmtTime(d) }))}
            timeOnly
          />
          <RemoveRow title="Remove These Hours" onPress={() => setHours(hours.filter((_, n) => n !== i))} />
        </ListSection>
      ))}
      <ListSection
        style={hours.length ? styles.next : undefined}
        header={hours.length ? undefined : 'When Members Can Meet You'}
        footer={hours.length ? undefined : 'Without hours, members cannot book a meeting.'}
      >
        <AddRow title="Add Hours" onPress={() => setHours([...hours, OFFICE_HOURS])} />
      </ListSection>

      <ListSection
        header="Time Zone"
        footer="Your hours stay on this clock when you travel, and when daylight saving starts or ends."
      >
        {settings.timezone && !sameClock(settings.timezone, here) ? (
          [settings.timezone, here].map((zone) => (
            <CheckRow
              key={zone}
              title={zoneName(zone)}
              subtitle={zone === here ? 'Where this phone is now' : 'Your hours so far'}
              checked={zone === timezone}
              multiple={false}
              onPress={() => setTimezone(zone)}
            />
          ))
        ) : (
          <ListRow title="Your hours are in" value={zoneTime(timezone)} />
        )}
      </ListSection>

      <ListSection header="Rules" footer="Members must ask at least this long before, so that you have time to answer.">
        <DurationPicker label="Longest meeting" value={longest} onChange={setLongest} options={MEETING_LENGTHS} />
        <PickerRow
          label="Shortest notice"
          value={notice}
          onChange={setNotice}
          options={NOTICES.map((value) => ({ value, label: noticeText(value) }))}
        />
      </ListSection>

      {daysOff.map((off, i) => (
        <ListSection key={i} header={i ? undefined : 'Days Off'} style={i ? styles.next : undefined}>
          <DateTimeRow
            label="First day"
            value={atDay(off.first)}
            onChange={(d) => setDaysOff(change(daysOff, i, spanFrom(dayKey(d), off)))}
            minimumDate={startOfDay(new Date())}
            dateOnly
          />
          <DateTimeRow
            label="Last day"
            value={atDay(off.last)}
            onChange={(d) => setDaysOff(change(daysOff, i, { last: dayKey(d) }))}
            minimumDate={atDay(off.first)}
            dateOnly
          />
          <RemoveRow title="Remove These Days" onPress={() => setDaysOff(daysOff.filter((_, n) => n !== i))} />
        </ListSection>
      ))}
      <ListSection
        header={daysOff.length ? undefined : 'Days Off'}
        footer="No meetings can be booked on these days. Meetings that are approved already stay."
        style={daysOff.length ? styles.next : undefined}
      >
        <AddRow
          title="Add Days Off"
          onPress={() => {
            const tomorrow = dayKey(addMinutes(atDay(dayKey(new Date())), 1440));
            setDaysOff([...daysOff, { first: tomorrow, last: tomorrow }]);
          }}
        />
      </ListSection>
      <FormError error={save.error} />
    </Screen>
  );
}

// A new first day after the last one moves the last one along.
const spanFrom = (first: string, { last }: DaysOff): DaysOff => ({ first, last: last < first ? first : last });

// What these hours are on the clocks of members who live elsewhere.
function blockNote(block: HoursBlock, clocks: MemberClock[]): string | undefined {
  if (isAllDay(block)) return 'All day.';
  const lines = clocks.map(({ minutes, names, timezone }) => {
    const people = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ');
    return `${hoursElsewhere(block, minutes)} for ${people} (${zoneName(timezone)})`;
  });
  if (block.ends <= block.starts && block.ends !== '00:00') lines.unshift('Ends on the next day.');
  return lines.join('\n') || undefined;
}

// The seven days as round buttons, as in the alarms of a phone.
function Weekdays({ value, onChange }: { value: number[]; onChange: (weekdays: number[]) => void }) {
  const c = useColors();
  return (
    <View style={styles.days}>
      <RowSeparator />
      {WEEKDAYS.map((name, i) => {
        const day = i + 1;
        const on = value.includes(day);
        return (
          <Pressable
            key={name}
            onPress={() => onChange(on ? value.filter((d) => d !== day) : [...value, day].sort())}
            accessibilityRole="checkbox"
            accessibilityLabel={name}
            accessibilityState={{ checked: on }}
            hitSlop={4}
            style={[styles.day, { backgroundColor: on ? c.tintFill : c.tertiaryFill }]}
          >
            <Text variant="subheadline" weight="semibold" color={on ? c.onTint : c.label} maxFontSizeMultiplier={1.2}>
              {name.charAt(0)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function AddRow({ title, onPress }: { title: string; onPress: () => void }) {
  const c = useColors();
  return (
    <ListRow
      title={title}
      tint
      leading={<Icon name="add-circle" size={26} color={c.green} />}
      leadingWidth={26}
      onPress={onPress}
    />
  );
}

function RemoveRow({ title, onPress }: { title: string; onPress: () => void }) {
  const c = useColors();
  return (
    <ListRow
      title={title}
      destructive
      leading={<Icon name="remove-circle" size={26} color={c.red} />}
      leadingWidth={26}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  next: { marginTop: 14 },
  days: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
