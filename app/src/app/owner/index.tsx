import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { KIND_SYMBOL, kindColor } from '@/components/symbols';
import { getMeetingSettings, keys, listActive, listInbox, type InboxFilter } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { requestState, requestWhen } from '@/lib/status';
import { useNow } from '@/lib/use-now';
import { Empty, ListRow, ListSection, QueryView, Screen, Segmented, useColors } from '@/ui';

export default function OwnerInbox() {
  const c = useColors();
  const [filter, setFilter] = useState<InboxFilter>('pending');
  const inbox = useScreenQuery({ queryKey: keys.inbox(filter), queryFn: () => listInbox(filter) });
  const meetings = useScreenQuery({ queryKey: keys.active('meeting'), queryFn: () => listActive('meeting') });
  const hours = useScreenQuery({ queryKey: keys.meetingSettings, queryFn: getMeetingSettings });
  const now = useNow();
  const next = meetings.data?.find((r) => requestState(r, now).active);
  return (
    <Screen largeTitle="Requests" tabs headerRight={<HeaderActions />} shows={[inbox, meetings, hours]}>
      {/* The tab bar is full, so meetings have their place here. */}
      <ListSection style={styles.meetings}>
        <ListRow
          title="Meetings"
          subtitle={
            next
              ? `${requestWhen(next)} with ${next.requester?.display_name ?? 'a member'}`
              : hours.data?.hours.length === 0
                ? 'Set your hours, and members can book a time'
                : meetings.data
                  ? 'No upcoming meetings'
                  : ' ' // keeps its place
          }
          icon={KIND_SYMBOL.meeting}
          iconColor={kindColor(c, 'meeting')}
          accessory="chevron"
          onPress={() => openScreen('/meetings')}
        />
      </ListSection>
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'pending', label: 'To decide' },
          { value: 'approved', label: 'Approved' },
          { value: 'all', label: 'All' },
        ]}
        style={styles.segments}
      />
      <QueryView query={inbox}>
        {(list) =>
          list.length ? (
            <ListSection key={filter} style={styles.list}>
              {list.map((r) => (
                <RequestRow key={r.id} request={r} showRequester />
              ))}
            </ListSection>
          ) : (
            <Empty
              icon="file-tray-outline"
              title={filter === 'pending' ? 'Nothing to Decide' : 'No Requests'}
              message={filter === 'pending' ? 'New requests from your members appear here.' : undefined}
            />
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  meetings: { marginTop: 12 },
  segments: { marginHorizontal: 16, marginTop: 16 },
  list: { marginTop: 16 },
});
