import { StyleSheet, View } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { keys, listMyRequests, meetingTimes, type MeetingTimes } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { MEETING_LENGTH } from '@/lib/meetings';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { requestState } from '@/lib/status';
import { useNow } from '@/lib/use-now';
import { clockDifference, clockHere, otherTime, zoneName } from '@/lib/zones';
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
    .flatMap((r) => (r.meeting && requestState(r, now).active ? [{ r, at: Date.parse(r.meeting.starts_at) }] : []))
    .sort((a, b) => a.at - b.at);

  return (
    <Screen largeTitle="Meetings" tabs headerRight={<HeaderActions />} shows={[times, requests]}>
      <QueryView query={times}>{(answer) => <Host answer={answer} />}</QueryView>
      {open.length ? (
        <ListSection header="Your Meetings" prominent>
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
  const name = answer.owner_name ?? 'the owner';
  const next = answer.times.at(0);
  if (!next || !answer.timezone) {
    return (
      <Empty
        icon="calendar-outline"
        title="No Free Times"
        message={
          answer.has_hours
            ? `${answer.owner_name ?? 'The owner'} has no time for meetings in the next 60 days.`
            : `${answer.owner_name ?? 'The owner'} has not set any times for meetings yet.`
        }
      />
    );
  }
  const here = clockHere(next.starts_at);
  const there = otherTime(here, next.there);
  return (
    <ListSection style={styles.card}>
      <View style={styles.host}>
        <IconTile name="calendar" color={c.purple} size={44} />
        <View style={styles.text}>
          <Text variant="title3">{`Meet with ${name}`}</Text>
          <Text variant="subheadline" color="secondaryLabel">
            {`Next free time: ${fmtDateTime(next.starts_at)}`}
          </Text>
          {there ? (
            <Text variant="subheadline" color="secondaryLabel">
              {`${there} in ${zoneName(answer.timezone)}, ${clockDifference(here, next.there)}`}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.action}>
        <Button
          title="Book a Meeting"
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
