// The owner's free times, to choose one for a meeting: how long, on which day, and when.
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { keys, meetingTimes, type FreeTime, type MeetingTimes } from '@/lib/api';
import { AppError, errorCode } from '@/lib/errors';
import { addMinutes, dayKey, dayPerLine, fmtDateTime, fmtDay, fmtMinutes, fmtRange, minutesBetween } from '@/lib/format';
import { MEETING_LENGTH, MEETING_LENGTHS } from '@/lib/meetings';
import { phoneZone } from '@/lib/phone-zone';
import { useScreenQuery } from '@/lib/query';
import { clockDifference, clockHere, otherTime, zoneName, zoneTime } from '@/lib/zones';
import { t } from '@/text';
import { Calendar, Empty, ErrorView, ListSection, Loading, Notice, QueryView } from '@/ui';

import { DurationChips } from './pickers';
import { TimeGrid } from './TimeGrid';

// The free times under the days on which they start on this phone's clock.
function byDay(times: FreeTime[]): Map<string, FreeTime[]> {
  const days = new Map<string, FreeTime[]>();
  for (const time of times) {
    const day = dayKey(time.starts_at);
    const list = days.get(day);
    if (list) list.push(time);
    else days.set(day, [time]);
  }
  return days;
}

interface Span {
  starts_at: string;
  ends_at: string;
}

/** Another time for a meeting that is asked for or booked already. */
interface Change {
  requestId: string;
  /** When it is so far. The first one is where the choice begins; none of them can be chosen again. */
  soFar: Span[];
}

export function useTimeChoice(change?: Change) {
  const requestId = change?.requestId ?? null;
  const [first] = change?.soFar ?? [];
  const [length, setLength] = useState(() => {
    const minutes = first ? minutesBetween(first.starts_at, first.ends_at) : 0;
    return MEETING_LENGTHS.includes(minutes) ? minutes : MEETING_LENGTH;
  });
  const [pickedDay, setPickedDay] = useState(first ? dayKey(first.starts_at) : null);
  const [pickedTime, setPickedTime] = useState<string | null>(null);
  const times = useScreenQuery<MeetingTimes>({
    queryKey: keys.meetingTimes(length, requestId),
    queryFn: () => meetingTimes(length, requestId),
    refetchInterval: 60_000, // others are booking too
  });
  // The last answer stays, and with it what was typed, while the times for another length
  // are loaded, and also if that does not work.
  const [answer, setAnswer] = useState(times.data);
  if (times.data && times.data !== answer) setAnswer(times.data);

  const minutes = Math.min(length, answer?.max_minutes ?? length);
  const isSoFar = ({ starts_at }: FreeTime) =>
    change?.soFar.some((s) => Date.parse(s.starts_at) === Date.parse(starts_at) && minutesBetween(s.starts_at, s.ends_at) === minutes);
  const all = (answer?.times ?? []).filter((time) => !isSoFar(time));
  const days = byDay(all);
  const isOld = answer !== undefined && answer.minutes !== minutes; // these times are for the length before
  // What was picked, for as long as it is free.
  const day = pickedDay && days.has(pickedDay) ? pickedDay : [...days.keys()].at(0);
  const free = (day && days.get(day)) || [];
  const time = all.find(({ starts_at }) => starts_at === pickedTime) ?? null;

  return {
    times,
    answer,
    minutes,
    setLength,
    days,
    day,
    free,
    time,
    pickedTime,
    isOld,
    isLost: pickedTime !== null && !time && !isOld,
    // How far the owner's clock is from the one here, if they differ.
    difference: free.length ? clockDifference(clockHere(free[0].starts_at), free[0].there) : null,
    pickDay: (date: Date) => {
      const next = dayKey(date);
      if (next !== day) setPickedTime(null);
      setPickedDay(next);
    },
    pickTime: (startsAt: string) => {
      setPickedTime(startsAt);
      setPickedDay(dayKey(startsAt)); // so that it stays if an earlier day is free again
    },
    /** The time that was chosen. Says what is missing if there is none. */
    chosen: (): FreeTime => {
      if (isOld) throw new AppError('not_loaded', t.meetings.notLoaded);
      if (!time) throw new AppError('time_required', t.meetings.timeRequired);
      return time;
    },
  };
}

export type TimeChoice = ReturnType<typeof useTimeChoice>;

/** children: the rest of the form, which only makes sense once there are times. */
export function TimePicker({ choice, children }: { choice: TimeChoice; children: ReactNode }) {
  const { times, answer, minutes, day, isOld, difference } = choice;
  if (!answer) return <QueryView query={times}>{() => null}</QueryView>;

  const owner = answer.owner_name;
  const lengths = (
    <ListSection header={t.meetings.howLong}>
      <DurationChips
        value={minutes}
        onChange={choice.setLength}
        options={MEETING_LENGTHS.filter((m) => m <= answer.max_minutes)}
      />
    </ListSection>
  );
  if (isOld && times.error) {
    return (
      <>
        {lengths}
        <ErrorView error={times.error} onRetry={() => void times.refetch()} />
      </>
    );
  }
  if (!day || !answer.timezone) {
    if (isOld) return <>{lengths}<Loading /></>;
    return (
      <>
        {lengths}
        <Empty icon="calendar-outline" title={t.meetings.noFreeTimes} message={t.meetings.noTimeThisLong(owner)} />
      </>
    );
  }

  const chosenDay = new Date(`${day}T12:00:00`);
  const here = phoneZone();
  const place = zoneName(answer.timezone);
  return (
    <>
      {lengths}
      <ListSection header={t.meetings.day}>
        <View style={styles.calendar}>
          <Calendar
            key={day.slice(0, 7)} // turns to the month of a day that was not tapped
            value={chosenDay}
            onChange={choice.pickDay}
            minimumDate={new Date(answer.times[0].starts_at)}
            maximumDate={new Date(answer.times[answer.times.length - 1].starts_at)}
            only={choice.days}
          />
        </View>
      </ListSection>
      <ListSection
        header={fmtDay(chosenDay)}
        footer={difference ? t.meetings.legend(here && zoneName(here), owner, place, difference) : undefined}
      >
        <TimeGrid times={choice.free} value={choice.pickedTime} onChange={choice.pickTime} place={place} />
      </ListSection>
      {children}
    </>
  );
}

/** What was chosen, on both clocks, above the button that sends it. */
export function ChosenTime({ choice }: { choice: TimeChoice }) {
  const { answer, time, minutes } = choice;
  if (time && answer?.timezone) {
    const other = otherTime(clockHere(time.starts_at), time.there);
    return (
      <Notice icon="calendar" style={styles.notice}>
        {[
          dayPerLine(fmtRange(time.starts_at, addMinutes(time.starts_at, minutes))),
          other ? t.meetings.timeFor(other, answer.owner_name, zoneTime(answer.timezone)) : null,
        ]
          .filter(Boolean)
          .join('\n')}
      </Notice>
    );
  }
  if (!choice.isLost || !choice.pickedTime) return null;
  return (
    <Notice tone="warning" style={styles.notice}>
      {t.meetings.taken(fmtDateTime(choice.pickedTime), fmtMinutes(minutes))}
    </Notice>
  );
}

/** That somebody else was faster is said by ChosenTime already. */
export const errorToShow = (choice: TimeChoice, error: unknown) =>
  choice.isLost && errorCode(error) === 'time_not_free' ? null : error;

const styles = StyleSheet.create({
  calendar: { marginLeft: 16 },
  notice: { marginHorizontal: 16, marginTop: 22 },
});
