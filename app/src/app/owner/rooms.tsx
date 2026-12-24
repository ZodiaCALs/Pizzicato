import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { keys, listActive, listRooms } from '@/lib/api';
import { Empty, HeaderButton, IconTile, ListRow, ListSection, QueryView, Screen, StatusPill, useColors } from '@/ui';

export default function OwnerRooms() {
  const c = useColors();
  const rooms = useQuery({ queryKey: keys.rooms, queryFn: () => listRooms(true) });
  const visits = useQuery({ queryKey: keys.active('room'), queryFn: () => listActive('room') });
  const refresh = () => {
    void rooms.refetch();
    void visits.refetch();
  };
  return (
    <Screen
      largeTitle="Rooms"
      tabs
      refreshing={rooms.isRefetching || visits.isRefetching}
      onRefresh={refresh}
      headerRight={
        <>
          <HeaderButton icon="add" accessibilityLabel="Add room" onPress={() => router.push('/room-edit')} prominent />
          <HeaderActions />
        </>
      }
    >
      <QueryView query={visits}>
        {(list) =>
          list.length || rooms.data?.length ? (
            <ListSection header="Approved Visits" prominent>
              {list.length ? (
                list.map((r) => <RequestRow key={r.id} request={r} showRequester />)
              ) : (
                <ListRow title="No upcoming visits." disabled />
              )}
            </ListSection>
          ) : null
        }
      </QueryView>
      <QueryView query={rooms}>
        {(list) =>
          list.length ? (
            <ListSection header="All Rooms" prominent footer="Tap a room to edit it, or to stop members from asking for it.">
              {list.map((room) => (
                <ListRow
                  key={room.id}
                  title={room.name}
                  subtitle={
                    [room.capacity ? `Up to ${room.capacity} ${room.capacity === 1 ? 'person' : 'people'}` : null, room.description]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
                  leading={<IconTile name="key" color={room.is_active ? c.blue : c.gray} />}
                  trailing={room.is_active ? undefined : <StatusPill label="Hidden" tone="neutral" />}
                  accessory="chevron"
                  onPress={() => router.push({ pathname: '/room-edit', params: { id: room.id } })}
                />
              ))}
            </ListSection>
          ) : (
            <Empty icon="key-outline" title="No Rooms Yet" message="Add the rooms members can ask to enter with the + button." />
          )
        }
      </QueryView>
    </Screen>
  );
}
