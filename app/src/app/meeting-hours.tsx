import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DurationPicker } from '@/components/pickers';
import { getMeetingSettings, keys, memberClocks, saveMeetingSettings, type MemberClock } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { AppError } from '@/lib/errors';
import { addMinutes, dayKey, fmtTime, startOfDay } from '@/lib/format';
import { hoursElsewhere, isAllDay, MEETING_LENGTHS, NOTICES, noticeText } from '@/lib/meetings';
import { phoneZone } from '@/lib/phone-zone';
import { useScreenQuery } from '@/lib/query';
import type { DaysOff, HoursBlock, MeetingSettings } from '@/lib/types';
import { sameClock, zoneName, zoneTime } from '@/lib/zones';
import { t } from '@/text';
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
    <Screen title={t.meetingHours.title} modal scroll={false}>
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
        throw new AppError('invalid_hours', t.meetingHours.daysRequired);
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
      toast(t.meetingHours.saved);
    },
    onError: sayError,
  });

  const change = <T,>(list: T[], index: number, values: Partial<T>) =>
    list.map((item, i) => (i === index ? { ...item, ...values } : item));

  return (
    <Screen
      title={t.meetingHours.title}
      modal
      headerRight={
        <HeaderTextButton
          title={t.rooms.save}
          prominent
          loading={save.isPending}
          onPress={() => save.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      {hours.map((block, i) => (
        <ListSection
          key={i}
          header={i ? undefined : t.meetingHours.canMeet}
          footer={blockNote(block, clocks.data ?? [])}
          style={i ? styles.next : undefined}
        >
          <Weekdays value={block.weekdays} onChange={(weekdays) => setHours(change(hours, i, { weekdays }))} />
          <DateTimeRow
            label={t.meetingHours.from}
            value={atTime(block.starts)}
            onChange={(d) => setHours(change(hours, i, { starts: fmtTime(d) }))}
            timeOnly
          />
          <DateTimeRow
            label={t.meetingHours.until}
            value={atTime(block.ends)}
            onChange={(d) => setHours(change(hours, i, { ends: fmtTime(d) }))}
            timeOnly
          />
          <RemoveRow title={t.meetingHours.removeHours} onPress={() => setHours(hours.filter((_, n) => n !== i))} />
        </ListSection>
      ))}
      <ListSection
        style={hours.length ? styles.next : undefined}
        header={hours.length ? undefined : t.meetingHours.canMeet}
        footer={hours.length ? undefined : t.meetingHours.noHoursText}
      >
        <AddRow title={t.meetingHours.addHours} onPress={() => setHours([...hours, OFFICE_HOURS])} />
      </ListSection>

      <ListSection header={t.meetings.timeZone} footer={t.meetingHours.timeZoneText}>
        {settings.timezone && !sameClock(settings.timezone, here) ? (
          [settings.timezone, here].map((zone) => (
            <CheckRow
              key={zone}
              title={zoneName(zone)}
              subtitle={zone === here ? t.meetingHours.zoneHere : t.meetingHours.zoneSoFar}
              checked={zone === timezone}
              multiple={false}
              onPress={() => setTimezone(zone)}
            />
          ))
        ) : (
          <ListRow title={t.meetingHours.zoneIs} value={zoneTime(timezone)} />
        )}
      </ListSection>

      <ListSection header={t.meetingHours.rules} footer={t.meetingHours.rulesText}>
        <DurationPicker label={t.meetingHours.longest} value={longest} onChange={setLongest} options={MEETING_LENGTHS} />
        <PickerRow
          label={t.meetingHours.notice}
          value={notice}
          onChange={setNotice}
          options={NOTICES.map((value) => ({ value, label: noticeText(value) }))}
        />
      </ListSection>

      {daysOff.map((off, i) => (
        <ListSection key={i} header={i ? undefined : t.meetingHours.daysOff} style={i ? styles.next : undefined}>
          <DateTimeRow
            label={t.meetingHours.firstDay}
            value={atDay(off.first)}
            onChange={(d) => setDaysOff(change(daysOff, i, spanFrom(dayKey(d), off)))}
            minimumDate={startOfDay(new Date())}
            dateOnly
          />
          <DateTimeRow
            label={t.meetingHours.lastDay}
            value={atDay(off.last)}
            onChange={(d) => setDaysOff(change(daysOff, i, { last: dayKey(d) }))}
            minimumDate={atDay(off.first)}
            dateOnly
          />
          <RemoveRow title={t.meetingHours.removeDaysOff} onPress={() => setDaysOff(daysOff.filter((_, n) => n !== i))} />
        </ListSection>
      ))}
      <ListSection
        header={daysOff.length ? undefined : t.meetingHours.daysOff}
        footer={t.meetingHours.daysOffText}
        style={daysOff.length ? styles.next : undefined}
      >
        <AddRow
          title={t.meetingHours.addDaysOff}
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
  const texts = t.meetingHours;
  if (isAllDay(block)) return texts.allDay;
  const lines = clocks.map(({ minutes, names, timezone }) => {
    const people = names.length > 3 ? texts.people(names.slice(0, 2), names.length - 2) : texts.people(names, 0);
    return texts.hoursFor(hoursElsewhere(block, minutes), people, zoneName(timezone));
  });
  if (block.ends <= block.starts && block.ends !== '00:00') lines.unshift(texts.endsNextDay);
  return lines.join('\n') || undefined;
}

// The seven days as round buttons, as in the alarms of a phone.
function Weekdays({ value, onChange }: { value: number[]; onChange: (weekdays: number[]) => void }) {
  const c = useColors();
  return (
    <View style={styles.days}>
      <RowSeparator />
      {t.dates.weekdays.map((name, i) => {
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
              {t.dates.weekdayLetters[i]}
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
