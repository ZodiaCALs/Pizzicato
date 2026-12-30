import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { KIND_SYMBOL, kindColor } from '@/components/symbols';
import { confirmedText } from '@/lib/account-text';
import { getMeetingSettings, keys, listActive, listInbox, listMessages, type InboxFilter } from '@/lib/api';
import { fmtAgo } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { requestState, requestWhen } from '@/lib/status';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import { Empty, ListRow, ListSection, QueryView, Screen, Segmented, Swap, useColors } from '@/ui';

export default function OwnerInbox() {
  const c = useColors();
  const [filter, setFilter] = useState<InboxFilter>('pending');
  const inbox = useScreenQuery({ queryKey: keys.inbox(filter), queryFn: () => listInbox(filter) });
  const meetings = useScreenQuery({ queryKey: keys.active('meeting'), queryFn: () => listActive('meeting') });
  const hours = useScreenQuery({ queryKey: keys.meetingSettings, queryFn: getMeetingSettings });
  const messages = useScreenQuery({ queryKey: keys.messages, queryFn: listMessages });
  const now = useNow();
  const last = messages.data?.[0];
  const next = meetings.data?.find((r) => requestState(r, now, 'owner').active);
  return (
    <Screen largeTitle={t.tabs.requests} tabs headerRight={<HeaderActions />} shows={[inbox, meetings, hours, messages]}>
      {/* The tab bar is full, so meetings and messages have their place here. */}
      <ListSection style={styles.meetings}>
        <ListRow
          title={t.meetings.title}
          subtitle={
            next
              ? t.inbox.nextMeeting(requestWhen(next) ?? '', next.requester?.display_name ?? null)
              : hours.data?.hours.length === 0
                ? t.inbox.noHours
                : meetings.data
                  ? t.inbox.noMeetings
                  : ' ' // keeps its place
          }
          icon={KIND_SYMBOL.meeting}
          iconColor={kindColor(c, 'meeting')}
          accessory="chevron"
          onPress={() => openScreen('/meetings')}
        />
        <ListRow
          title={t.messages.title}
          subtitle={
            last
              ? `${fmtAgo(last.created_at, now)} · ${confirmedText(last)}`
              : messages.data || messages.error
                ? t.messages.noneShort
                : ' ' // keeps its place
          }
          icon="megaphone"
          iconColor={c.indigo}
          accessory="chevron"
          onPress={() => openScreen('/messages')}
        />
      </ListSection>
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'pending', label: t.inbox.toDecide },
          { value: 'approved', label: t.inbox.approved },
          { value: 'all', label: t.inbox.all },
        ]}
        style={styles.segments}
      />
      <Swap id={filter} style={styles.rest}>
        <QueryView query={inbox}>
          {(list) =>
            list.length ? (
              <ListSection style={styles.list}>
                {list.map((r) => (
                  <RequestRow key={r.id} request={r} showRequester />
                ))}
              </ListSection>
            ) : (
              <Empty
                icon="file-tray-outline"
                title={filter === 'pending' ? t.inbox.nothingToDecide : t.inbox.noRequests}
                message={filter === 'pending' ? t.inbox.nothingToDecideText : undefined}
              />
            )
          }
        </QueryView>
      </Swap>
    </Screen>
  );
}

const styles = StyleSheet.create({
  meetings: { marginTop: 12 },
  segments: { marginHorizontal: 16, marginTop: 16 },
  list: { marginTop: 16 },
  rest: { flexGrow: 1 },
});
