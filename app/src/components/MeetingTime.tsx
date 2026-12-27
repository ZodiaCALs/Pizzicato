import { StyleSheet } from 'react-native';

import { keys, meetingCheck } from '@/lib/api';
import { fmtRange, startOfDay } from '@/lib/format';
import { MEETING_LENGTHS } from '@/lib/meetings';
import { useScreenQuery } from '@/lib/query';
import { requestElsewhere } from '@/lib/status';
import type { RequestRow } from '@/lib/types';
import { clockHere, fmtClockRange, zoneName } from '@/lib/zones';
import { t } from '@/text';
import { DateTimeRow, ListSection, Notice } from '@/ui';

import { DurationPicker } from './pickers';

// What a time would mean for a meeting: the member's clock, and other meetings it overlaps.
export function useMeetingCheck(r: RequestRow, from: Date, minutes: number) {
  const check = useScreenQuery({
    queryKey: keys.meetingCheck(r.id, from.toISOString(), minutes),
    queryFn: () => meetingCheck(r.id, from, minutes),
    enabled: r.kind === 'meeting',
  });
  return check.data;
}

// Where the owner chooses when a meeting is, with the same moment on the member's clock.
export function MeetingTime({
  r,
  from,
  minutes,
  onFrom,
  onMinutes,
  check,
  now,
}: {
  r: RequestRow;
  from: Date;
  minutes: number;
  onFrom: (from: Date) => void;
  onMinutes: (minutes: number) => void;
  check: ReturnType<typeof useMeetingCheck>;
  now: number;
}) {
  const there = check?.there;
  const zone = r.meeting?.there?.timezone;
  const other = there ? there.starts_at !== clockHere(from) : requestElsewhere(r) !== null;
  const lengths = MEETING_LENGTHS.includes(minutes) ? MEETING_LENGTHS : [...MEETING_LENGTHS, minutes].sort((a, b) => a - b);
  return (
    <>
      <ListSection
        header={t.decision.meetingTime}
        footer={
          other && zone
            ? t.decision.memberTime(
                r.requester?.display_name ?? null,
                zoneName(zone),
                there ? fmtClockRange(there.starts_at, there.ends_at) : '…',
              )
            : undefined
        }
      >
        <DateTimeRow label={t.decision.starts} value={from} onChange={onFrom} minimumDate={startOfDay(new Date())} />
        <DurationPicker label={t.decision.length} value={minutes} onChange={onMinutes} options={lengths} />
      </ListSection>
      {from.getTime() <= now ? (
        <Notice tone="danger" style={styles.notice}>
          {t.decision.timePassed}
        </Notice>
      ) : check?.overlaps.length ? (
        <Notice tone="warning" style={styles.notice}>
          {t.decision.overlaps(
            t.dates.list(check.overlaps.map((o) => t.decision.booking(o.name, fmtRange(o.starts_at, o.ends_at)))),
          )}
        </Notice>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  notice: { marginHorizontal: 16, marginTop: 14 },
});
