import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { keys, listActive, listRooms } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { t } from '@/text';
import { Empty, HeaderButton, IconTile, ListRow, ListSection, QueryView, Screen, StatusPill, useColors } from '@/ui';

export default function OwnerRooms() {
  const c = useColors();
  const rooms = useScreenQuery({ queryKey: keys.rooms, queryFn: () => listRooms(true) });
  const visits = useScreenQuery({ queryKey: keys.active('room'), queryFn: () => listActive('room') });
  return (
    <Screen
      largeTitle={t.tabs.rooms}
      tabs
      shows={[visits, rooms]}
      headerRight={
        <>
          <HeaderButton icon="add" accessibilityLabel={t.rooms.add} onPress={() => openScreen('/room-edit')} prominent />
          <HeaderActions />
        </>
      }
    >
      <QueryView query={visits}>
        {(list) =>
          list.length || rooms.data?.length ? (
            <ListSection header={t.rooms.visits} prominent>
              {list.length ? (
                list.map((r) => <RequestRow key={r.id} request={r} showRequester />)
              ) : (
                <ListRow title={t.rooms.noVisits} disabled />
              )}
            </ListSection>
          ) : null
        }
      </QueryView>
      <QueryView query={rooms}>
        {(list) =>
          list.length ? (
            <ListSection header={t.rooms.all} prominent footer={t.rooms.allText}>
              {list.map((room) => (
                <ListRow
                  key={room.id}
                  title={room.name}
                  subtitle={
                    [room.capacity ? t.rooms.upTo(room.capacity) : null, room.description].filter(Boolean).join(' · ') ||
                    undefined
                  }
                  leading={<IconTile name="key" color={room.is_active ? c.blue : c.gray} />}
                  trailing={room.is_active ? undefined : <StatusPill label={t.rooms.hidden} tone="neutral" />}
                  accessory="chevron"
                  onPress={() => openScreen({ pathname: '/room-edit', params: { id: room.id } })}
                />
              ))}
            </ListSection>
          ) : (
            <Empty icon="key-outline" title={t.rooms.none} message={t.rooms.noneOwnerText} />
          )
        }
      </QueryView>
    </Screen>
  );
}
