import { RequestRow } from '@/components/RequestCard';
import { getMeetingSettings, keys, listActive } from '@/lib/api';
import { fmtDay, fmtMinutes } from '@/lib/format';
import { daysText, hoursText, noticeText } from '@/lib/meetings';
import { openScreen } from '@/lib/open-screen';
import { phoneZone } from '@/lib/phone-zone';
import { useScreenQuery } from '@/lib/query';
import type { DaysOff, MeetingSettings } from '@/lib/types';
import { sameClock, zoneName, zoneTime } from '@/lib/zones';
import { t } from '@/text';
import { Button, Empty, ListRow, ListSection, Notice, QueryView, Screen } from '@/ui';

// The owner's meetings, and the hours in which members can book one.
export default function MeetingsScreen() {
  const meetings = useScreenQuery({ queryKey: keys.active('meeting'), queryFn: () => listActive('meeting') });
  const settings = useScreenQuery({ queryKey: keys.meetingSettings, queryFn: getMeetingSettings });
  const hasHours = Boolean(settings.data?.hours.length);
  return (
    <Screen title={t.meetings.title} shows={[meetings, settings]}>
      <QueryView query={meetings}>
        {(list) =>
          list.length || hasHours ? (
            <ListSection header={t.meetings.approved} prominent>
              {list.length ? (
                list.map((r) => <RequestRow key={r.id} request={r} showRequester />)
              ) : (
                <ListRow title={t.meetings.noUpcoming} disabled />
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
const daysOffText = ({ first, last }: DaysOff) => (first === last ? day(first) : `${day(first)}${t.dates.toDay}${day(last)}`);

function Hours({ settings }: { settings: MeetingSettings }) {
  const here = phoneZone();
  if (!settings.hours.length || !settings.timezone) {
    return (
      <Empty
        icon="calendar-outline"
        title={t.meetings.noHours}
        message={t.meetings.noHoursText}
        action={<Button title={t.meetings.setHours} onPress={() => openScreen('/meeting-hours')} />}
      />
    );
  }
  return (
    <>
      {here && !sameClock(here, settings.timezone) ? (
        <Notice icon="airplane" style={{ marginHorizontal: 16, marginTop: 26 }}>
          {t.meetings.travelling(zoneTime(here), zoneTime(settings.timezone))}
        </Notice>
      ) : null}
      <ListSection
        header={t.meetings.yourHours}
        prominent
        footer={t.meetings.yourHoursText(zoneTime(settings.timezone))}
      >
        {settings.hours.map((block, i) => (
          <ListRow key={i} title={daysText(block.weekdays)} value={hoursText(block)} />
        ))}
        {settings.days_off.map((off) => (
          <ListRow key={off.first + off.last} title={t.meetings.off} value={daysOffText(off)} />
        ))}
        <ListRow title={t.meetings.timeZone} value={zoneName(settings.timezone)} />
        <ListRow title={t.meetings.longest} value={fmtMinutes(settings.max_minutes)} />
        <ListRow title={t.meetings.notice} value={noticeText(settings.notice_minutes)} />
        <ListRow title={t.meetings.changeHours} icon="create-outline" tint onPress={() => openScreen('/meeting-hours')} />
      </ListSection>
    </>
  );
}
