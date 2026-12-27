import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DurationChips } from '@/components/pickers';
import { TimeGrid } from '@/components/TimeGrid';
import { keys, meetingTimes, submitMeetingRequest, type FreeTime, type MeetingTimes } from '@/lib/api';
import { AppError, errorCode } from '@/lib/errors';
import { addMinutes, dayKey, dayPerLine, fmtDateTime, fmtDay, fmtMinutes, fmtRange } from '@/lib/format';
import { MEET_BY, MEETING_LENGTH, MEETING_LENGTHS } from '@/lib/meetings';
import { phoneZone } from '@/lib/phone-zone';
import { useScreenQuery } from '@/lib/query';
import type { MeetBy } from '@/lib/types';
import { clockDifference, clockHere, otherTime, zoneName, zoneTime } from '@/lib/zones';
import { t } from '@/text';
import {
  Button,
  Calendar,
  Empty,
  ErrorView,
  FieldRow,
  FormError,
  ListSection,
  Loading,
  Notice,
  QueryView,
  Screen,
  Segmented,
  toast,
} from '@/ui';

export default function MeetingRequestScreen() {
  const [length, setLength] = useState(MEETING_LENGTH);
  const times = useScreenQuery<MeetingTimes>({
    queryKey: keys.meetingTimes(length),
    queryFn: () => meetingTimes(length),
    refetchInterval: 60_000, // others are booking too
  });
  // The last answer stays, and with it what was typed, while the times for another length
  // are loaded, and also if that does not work.
  const [answer, setAnswer] = useState(times.data);
  if (times.data && times.data !== answer) setAnswer(times.data);
  return (
    <Screen title={t.meetings.book} modal shows={[times]}>
      {answer ? (
        <MeetingForm
          answer={answer}
          days={byDay(answer.times)}
          minutes={Math.min(length, answer.max_minutes)}
          onMinutes={setLength}
          error={times.error}
          onRetry={() => void times.refetch()}
        />
      ) : (
        <QueryView query={times}>{() => null}</QueryView>
      )}
    </Screen>
  );
}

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

function MeetingForm({
  answer,
  days,
  minutes,
  onMinutes,
  error,
  onRetry,
}: {
  answer: MeetingTimes;
  days: Map<string, FreeTime[]>;
  minutes: number;
  onMinutes: (minutes: number) => void;
  error: unknown;
  onRetry: () => void;
}) {
  const queryClient = useQueryClient();
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [pickedTime, setPickedTime] = useState<string | null>(null);
  const [pickedWay, setPickedWay] = useState<MeetBy | null>(null);
  const [details, setDetails] = useState<Record<MeetBy, string>>({ in_person: '', phone: '', video: '' });
  const [purpose, setPurpose] = useState('');

  const { times, timezone, owner_name: owner } = answer;
  const old = answer.minutes !== minutes; // these times are for the length before
  // What was picked, for as long as it is free.
  const day = pickedDay && days.has(pickedDay) ? pickedDay : [...days.keys()].at(0);
  const free = (day && days.get(day)) || [];
  const time = times.find(({ starts_at }) => starts_at === pickedTime);
  const lost = pickedTime !== null && !time && !old;
  const difference = free.length ? clockDifference(clockHere(free[0].starts_at), free[0].there) : null;
  // People with other clocks are rarely in the same place.
  const way = pickedWay ?? (difference ? 'video' : 'in_person');

  const pickDay = (date: Date) => {
    const next = dayKey(date);
    if (next !== day) setPickedTime(null);
    setPickedDay(next);
  };
  const pickTime = (startsAt: string) => {
    setPickedTime(startsAt);
    setPickedDay(dayKey(startsAt)); // so that it stays if an earlier day is free again
  };

  const submit = useMutation({
    mutationFn: () => {
      if (old) throw new AppError('not_loaded', t.meetings.notLoaded);
      if (!time) throw new AppError('time_required', t.meetings.timeRequired);
      if (!purpose.trim()) throw new AppError('purpose_required', t.meetings.topicRequired);
      return submitMeetingRequest({ startsAt: time.starts_at, minutes, purpose, meetBy: way, details: details[way] });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.requests });
      toast(t.request.sent);
    },
    onError: (e) => {
      // Somebody was faster: show what is left.
      if (errorCode(e) === 'time_not_free') void queryClient.invalidateQueries({ queryKey: keys.requests });
    },
  });

  const lengths = (
    <ListSection header={t.meetings.howLong}>
      <DurationChips
        value={minutes}
        onChange={onMinutes}
        options={MEETING_LENGTHS.filter((m) => m <= answer.max_minutes)}
      />
    </ListSection>
  );
  if (old && error) {
    return (
      <>
        {lengths}
        <ErrorView error={error} onRetry={onRetry} />
      </>
    );
  }
  if (!day || !timezone) {
    if (old) return <>{lengths}<Loading /></>;
    return (
      <>
        {lengths}
        <Empty icon="calendar-outline" title={t.meetings.noFreeTimes} message={t.meetings.noTimeThisLong(owner)} />
      </>
    );
  }

  const chosenDay = new Date(`${day}T12:00:00`);
  const here = phoneZone();
  const place = zoneName(timezone);
  const other = time ? otherTime(clockHere(time.starts_at), time.there) : null;

  return (
    <>
      {lengths}

      <ListSection header={t.meetings.day}>
        <View style={styles.calendar}>
          <Calendar
            key={day.slice(0, 7)} // turns to the month of a day that was not tapped
            value={chosenDay}
            onChange={pickDay}
            minimumDate={new Date(times[0].starts_at)}
            maximumDate={new Date(times[times.length - 1].starts_at)}
            only={days}
          />
        </View>
      </ListSection>

      <ListSection
        header={fmtDay(chosenDay)}
        footer={
          difference ? t.meetings.legend(here && zoneName(here), owner, place, difference) : undefined
        }
      >
        <TimeGrid times={free} value={pickedTime} onChange={pickTime} place={place} />
      </ListSection>

      <ListSection header={t.meetings.howToMeet}>
        <View style={styles.ways}>
          <Segmented
            value={way}
            onChange={setPickedWay}
            options={MEET_BY.map((value) => ({ value, label: t.meetBy[value].label }))}
          />
        </View>
        <FieldRow
          key={way}
          placeholder={t.meetBy[way].question}
          value={details[way]}
          onChangeText={(text) => setDetails({ ...details, [way]: text })}
          keyboardType={way === 'phone' ? 'phone-pad' : way === 'video' ? 'url' : 'default'}
          autoCapitalize={way === 'video' ? 'none' : 'sentences'}
          autoCorrect={false}
          maxLength={500}
        />
      </ListSection>

      <ListSection header={t.meetings.topic}>
        <FieldRow placeholder={t.meetings.topicQuestion} value={purpose} onChangeText={setPurpose} multiline maxLength={2000} />
      </ListSection>

      {time ? (
        <Notice icon="calendar" style={styles.notice}>
          {[
            dayPerLine(fmtRange(time.starts_at, addMinutes(time.starts_at, minutes))),
            other ? t.meetings.timeFor(other, owner, zoneTime(timezone)) : null,
          ]
            .filter(Boolean)
            .join('\n')}
        </Notice>
      ) : lost ? (
        <Notice tone="warning" style={styles.notice}>
          {t.meetings.taken(fmtDateTime(pickedTime), fmtMinutes(minutes))}
        </Notice>
      ) : null}
      <FormError error={lost && errorCode(submit.error) === 'time_not_free' ? null : submit.error} />
      <Button
        title={t.request.send}
        icon="paper-plane-outline"
        loading={submit.isPending}
        onPress={() =>
          submit.mutate(undefined, {
            // Not if the form was closed meanwhile.
            onSuccess: (id) => router.replace({ pathname: '/request/[id]', params: { id } }),
          })
        }
        style={styles.button}
      />
    </>
  );
}

const styles = StyleSheet.create({
  calendar: { marginLeft: 16 },
  ways: { padding: 12 },
  notice: { marginHorizontal: 16, marginTop: 22 },
  button: { marginHorizontal: 16, marginTop: 14 },
});
