import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SegmentedButtons } from 'react-native-paper';

import { RequestCard } from '@/components/RequestCard';
import { Empty, Gap, QueryView, Screen } from '@/components/ui';
import { keys, listInbox, type InboxFilter } from '@/lib/api';

export default function OwnerInbox() {
  const [filter, setFilter] = useState<InboxFilter>('pending');
  const inbox = useQuery({ queryKey: keys.inbox(filter), queryFn: () => listInbox(filter) });
  return (
    <Screen refreshing={inbox.isRefetching} onRefresh={() => void inbox.refetch()}>
      <SegmentedButtons
        value={filter}
        onValueChange={(v) => setFilter(v as InboxFilter)}
        buttons={[
          { value: 'pending', label: 'To decide' },
          { value: 'approved', label: 'Approved' },
          { value: 'all', label: 'All' },
        ]}
      />
      <Gap />
      <QueryView query={inbox}>
        {(list) =>
          list.length ? (
            list.map((r) => <RequestCard key={r.id} request={r} showRequester />)
          ) : (
            <Empty
              icon="inbox-outline"
              title={filter === 'pending' ? 'Nothing to decide' : 'No requests'}
              message={filter === 'pending' ? 'New requests from your members appear here.' : undefined}
            />
          )
        }
      </QueryView>
    </Screen>
  );
}
