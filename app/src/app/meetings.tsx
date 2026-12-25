import { RequestRow } from '@/components/RequestCard';
import { getMeetingSettings, keys, listActive } from '@/lib/api';
import { fmtDay, fmtMinutes } from '@/lib/format';
import { daysText, hoursText, noticeText } from '@/lib/meetings';
import { openScreen } from '@/lib/open-screen';
import { phoneZone } from '@/lib/phone-zone';
import { useScreenQuery } from '@/lib/query';
import type { DaysOff, MeetingSettings } from '@/lib/types';
import { sameClock, zoneName, zoneTime } from '@/lib/zones';
import { Button, Empty, ListRow, ListSection, Notice, QueryView, Screen } from '@/ui';

// The owner's meetings, and the hours in which members can book one.
export default function MeetingsScreen() {
  const meetings = useScreenQuery({ queryKey: keys.active('meeting'), queryFn: () => listActive('meeting') });
  const settings = useScreenQuery({ queryKey: keys.meetingSettings, queryFn: getMeetingSettings });
  const hasHours = Boolean(settings.data?.hours.length);
  return (
    <Screen title="Meetings" shows={[meetings, settings]}>
      <QueryView query={meetings}>
        {(list) =>
          list.length || hasHours ? (
            <ListSection header="Approved Meetings" prominent>
              {list.length ? (
                list.map((r) => <RequestRow key={r.id} request={r} showRequester />)
              ) : (
                <ListRow title="No upcoming meetings." disabled />
              )}
            </ListSection>
          ) : null
        }
      </QueryView>
      <QueryView query={settings}>{(s) => <Hours settings={s} />}</QueryView>
    </Screen>
  );
}

const day = (text: string) => fmtDay(`${text}T12:00:00`);
const daysOffText = ({ first, last }: DaysOff) => (first === last ? day(first) : `${day(first)} – ${day(last)}`);

function Hours({ settings }: { settings: MeetingSettings }) {
  const here = phoneZone();
  if (!settings.hours.length || !settings.timezone) {
    return (
      <Empty
        icon="calendar-outline"
        title="No Meeting Hours Yet"
        message="Say when you have time. Members then book a free time, shown on their own clock, and you approve it."
        action={<Button title="Set Meeting Hours" onPress={() => openScreen('/meeting-hours')} />}
      />
    );
  }
  return (
    <>
      {here && !sameClock(here, settings.timezone) ? (
        <Notice icon="airplane" style={{ marginHorizontal: 16, marginTop: 26 }}>
          {`This phone is now on ${zoneTime(here)}. Your meeting hours are still in ${zoneTime(settings.timezone)}.`}
        </Notice>
      ) : null}
      <ListSection
        header="Your Meeting Hours"
        prominent
        footer={`These are in ${zoneTime(settings.timezone)}. Members see them on their own clock.`}
      >
        {settings.hours.map((block, i) => (
          <ListRow key={i} title={daysText(block.weekdays)} value={hoursText(block)} />
        ))}
        {settings.days_off.map((off) => (
          <ListRow key={off.first + off.last} title="Off" value={daysOffText(off)} />
        ))}
        <ListRow title="Time Zone" value={zoneName(settings.timezone)} />
        <ListRow title="Longest Meeting" value={fmtMinutes(settings.max_minutes)} />
        <ListRow title="Shortest Notice" value={noticeText(settings.notice_minutes)} />
        <ListRow title="Change Hours" icon="create-outline" tint onPress={() => openScreen('/meeting-hours')} />
      </ListSection>
    </>
  );
}
