import { StyleSheet, View } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { keys, listMyRequests, meetingTimes, type MeetingTimes } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { MEETING_LENGTH } from '@/lib/meetings';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { meetingTime, requestState } from '@/lib/status';
import { useNow } from '@/lib/use-now';
import { clockDifference, clockHere, otherTime, zoneName } from '@/lib/zones';
import { t } from '@/text';
import { Button, Empty, IconTile, ListSection, QueryView, Screen, Text, useColors } from '@/ui';

export default function MemberMeetings() {
  const profile = useProfile();
  const times = useScreenQuery({
    queryKey: keys.meetingTimes(MEETING_LENGTH),
    queryFn: () => meetingTimes(MEETING_LENGTH),
  });
  const now = useNow();
  const requests = useScreenQuery({ queryKey: keys.myRequests, queryFn: () => listMyRequests(profile.id) });
  const open = (requests.data ?? [])
    .flatMap((r) => {
      const meeting = meetingTime(r);
      return meeting && requestState(r, now, 'member').active ? [{ r, at: Date.parse(meeting.starts_at) }] : [];
    })
    .sort((a, b) => a.at - b.at);

  return (
    <Screen largeTitle={t.tabs.meetings} tabs headerRight={<HeaderActions />} shows={[times, requests]}>
      <QueryView query={times}>{(answer) => <Host answer={answer} />}</QueryView>
      {open.length ? (
        <ListSection header={t.meetings.yours} prominent>
          {open.map(({ r }) => (
            <RequestRow key={r.id} request={r} />
          ))}
        </ListSection>
      ) : null}
    </Screen>
  );
}

// Whom to meet, how their clock differs, and when there is time.
function Host({ answer }: { answer: MeetingTimes }) {
  const c = useColors();
  const owner = answer.owner_name;
  const next = answer.times.at(0);
  if (!next || !answer.timezone) {
    return (
      <Empty
        icon="calendar-outline"
        title={t.meetings.noFreeTimes}
        message={answer.has_hours ? t.meetings.noTime(owner) : t.meetings.noTimesSet(owner)}
      />
    );
  }
  const here = clockHere(next.starts_at);
  const there = otherTime(here, next.there);
  const difference = clockDifference(here, next.there);
  return (
    <ListSection style={styles.card}>
      <View style={styles.host}>
        <IconTile name="calendar" color={c.purple} size={44} />
        <View style={styles.text}>
          <Text variant="title3">{t.meetings.meetWith(owner)}</Text>
          <Text variant="subheadline" color="secondaryLabel">
            {t.meetings.nextFree(fmtDateTime(next.starts_at))}
          </Text>
          {there && difference ? (
            <Text variant="subheadline" color="secondaryLabel">
              {t.meetings.nextFreeThere(t.zones.timeIn(there, zoneName(answer.timezone)), difference)}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.action}>
        <Button
          title={t.meetings.book}
          icon="calendar-outline"
          size="medium"
          onPress={() => openScreen('/meeting-request')}
        />
      </View>
    </ListSection>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14 },
  host: { flexDirection: 'row', gap: 14, padding: 16, paddingBottom: 12 },
  text: { flex: 1, gap: 2 },
  action: { paddingHorizontal: 16, paddingBottom: 16, alignItems: 'flex-start' },
});
