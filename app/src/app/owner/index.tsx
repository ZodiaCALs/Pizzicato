import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { keys, listInbox, type InboxFilter } from '@/lib/api';
import { Empty, ListSection, QueryView, Screen, Segmented } from '@/ui';

export default function OwnerInbox() {
  const [filter, setFilter] = useState<InboxFilter>('pending');
  const inbox = useQuery({ queryKey: keys.inbox(filter), queryFn: () => listInbox(filter) });
  return (
    <Screen
      largeTitle="Requests"
      tabs
      headerRight={<HeaderActions />}
      refreshing={inbox.isRefetching}
      onRefresh={() => void inbox.refetch()}
    >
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
            <ListSection style={styles.list}>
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
  segments: { marginHorizontal: 16, marginTop: 12 },
  list: { marginTop: 16 },
});
